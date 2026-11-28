import base64
import logging
import subprocess
from decimal import Decimal

import pytest
from botocore.exceptions import ClientError, EndpointConnectionError

from vpn_agent.main import Agent, parse_not_after

PRIV = "PRIVATEKEYPRIVATEKEYPRIVATEKEYPRIVATEKEY0="
SRV = "SERVERPUBSERVERPUBSERVERPUBSERVERPUBSERV0="


def key(n: int) -> str:
    return base64.b64encode(bytes([n]) * 32).decode()


A, B = key(1), key(2)


def dump(*peers):
    lines = [f"{PRIV}\t{SRV}\t51820\toff"]
    for k, ips in peers:
        lines.append(f"{k}\t(none)\t1.2.3.4:5555\t{ips}\t1732789990\t10\t20\toff")
    return "\n".join(lines) + "\n"


def desired(version, *peers):
    return {
        "pk": "desired",
        "version": Decimal(version),
        "peers": [{"publicKey": k, "address": addr} for k, addr in peers],
    }


class FakeTable:
    def __init__(self, item=None, get_error=None, put_error=None):
        self.item = item
        self.get_error = get_error
        self.put_error = put_error
        self.gets = []
        self.puts = []

    def get_item(self, Key):
        self.gets.append(Key)
        if self.get_error:
            raise self.get_error
        return {"Item": self.item} if self.item is not None else {}

    def put_item(self, Item):
        if self.put_error:
            raise self.put_error
        self.puts.append(Item)


class FakeRun:
    """Serves a dump of `live` for wg show and applies `wg set` to it."""

    def __init__(self, live=None, fail_on=None, dump_error=None, dump_text=None):
        self.live = dict(live or {})
        self.calls = []
        self.fail_on = fail_on
        self.dump_error = dump_error
        self.dump_text = dump_text

    def __call__(self, argv):
        self.calls.append(argv)
        if argv[:3] == ["wg", "show", "wg0"]:
            if self.dump_error:
                raise self.dump_error
            if self.dump_text is not None:
                return self.dump_text
            return dump(*self.live.items())
        if self.fail_on and argv[4] == self.fail_on:
            raise subprocess.CalledProcessError(1, argv, output=PRIV, stderr=PRIV)
        if argv[5] == "remove":
            del self.live[argv[4]]
        else:
            self.live[argv[4]] = argv[6]
        return ""

    def sets(self):
        return [c for c in self.calls if c[:2] == ["wg", "set"]]


def agent(table, run):
    return Agent(table, run, clock=lambda: 1732790000, endpoint="1.2.3.4:51820", cert_not_after=1800000000)


def test_tick_applies_new_version_then_reports_applied_version():
    table = FakeTable(desired(5, (A, "10.66.66.2")))
    run = FakeRun(live={B: "10.66.66.9/32"})
    agent(table, run).tick_poll()
    assert run.sets() == [
        ["wg", "set", "wg0", "peer", B, "remove"],
        ["wg", "set", "wg0", "peer", A, "allowed-ips", "10.66.66.2/32"],
    ]
    assert table.gets == [{"pk": "desired"}]
    (item,) = table.puts
    assert item["pk"] == "server"
    assert item["appliedVersion"] == 5
    assert item["error"] is None
    assert item["publicKey"] == SRV
    assert item["endpoint"] == "1.2.3.4:51820"
    assert item["certNotAfter"] == 1800000000
    assert A in item["peers"]
    assert PRIV not in repr(item)


def test_tick_poll_writes_nothing_when_nothing_changed():
    table = FakeTable(desired(5, (A, "10.66.66.2")))
    run = FakeRun()
    a = agent(table, run)
    a.tick_poll()
    run.calls.clear()
    a.tick_poll()
    assert run.sets() == []
    assert len(table.puts) == 1


def test_tick_reapplies_after_reboot_even_if_version_unchanged():
    table = FakeTable(desired(5, (A, "10.66.66.2")))
    run = FakeRun()
    a = agent(table, run)
    a.tick_poll()
    run.live.clear()  # wg0 came back empty after a reboot
    a.tick_poll()
    assert run.live == {A: "10.66.66.2/32"}
    assert len(run.sets()) == 2
    assert len(table.puts) == 2


def test_fresh_agent_diffs_live_state_even_at_matching_version():
    table = FakeTable(desired(0))
    run = FakeRun(live={B: "10.66.66.9/32"})
    agent(table, run).tick_poll()
    assert run.sets() == [["wg", "set", "wg0", "peer", B, "remove"]]


def test_tick_keeps_peers_when_get_item_fails():
    table = FakeTable(get_error=EndpointConnectionError(endpoint_url="https://x"))
    run = FakeRun(live={A: "10.66.66.2/32"})
    agent(table, run).tick_poll()
    assert run.sets() == []
    assert run.live == {A: "10.66.66.2/32"}
    assert table.puts == []


def test_tick_keeps_peers_when_dump_fails():
    table = FakeTable(desired(5))
    run = FakeRun(live={A: "10.66.66.2/32"}, dump_error=subprocess.CalledProcessError(1, ["wg", "show"]))
    agent(table, run).tick_poll()
    assert run.sets() == []
    assert table.puts == []


def test_tick_keeps_peers_when_dump_is_malformed():
    table = FakeTable(desired(5))
    run = FakeRun(live={A: "10.66.66.2/32"}, dump_text="garbage\n")
    agent(table, run).tick_poll()
    assert run.sets() == []
    assert table.puts == []


def test_tick_survives_put_item_failure_and_retries():
    table = FakeTable(desired(5, (A, "10.66.66.2")), put_error=EndpointConnectionError(endpoint_url="https://x"))
    run = FakeRun()
    a = agent(table, run)
    a.tick_poll()
    table.put_error = None
    a.tick_poll()
    assert [p["appliedVersion"] for p in table.puts] == [5]


def test_tick_reports_invalid_desired_and_keeps_last_good():
    table = FakeTable(desired(5, (A, "10.66.66.2")))
    run = FakeRun()
    a = agent(table, run)
    a.tick_poll()
    table.item = {"pk": "desired", "version": Decimal(6), "peers": [{"publicKey": "nope", "address": "10.66.66.3"}]}
    run.calls.clear()
    a.tick_poll()
    assert run.sets() == []
    item = table.puts[-1]
    assert item["error"].startswith("invalid desired:")
    assert item["appliedVersion"] == 5
    assert run.live == {A: "10.66.66.2/32"}


def test_valid_version_clears_error():
    table = FakeTable({"pk": "desired", "version": Decimal(1), "peers": "x"})
    run = FakeRun()
    a = agent(table, run)
    a.tick_poll()
    assert table.puts[-1]["error"].startswith("invalid desired:")
    a.tick_poll()  # same error: no second write
    assert len(table.puts) == 1
    table.item = desired(2, (A, "10.66.66.2"))
    a.tick_poll()
    assert table.puts[-1]["error"] is None
    assert table.puts[-1]["appliedVersion"] == 2


def test_failed_set_stops_reports_error_and_does_not_advance_version(caplog):
    table = FakeTable(desired(5, (A, "10.66.66.2"), (B, "10.66.66.3")))
    run = FakeRun(fail_on=A)
    a = agent(table, run)
    with caplog.at_level(logging.DEBUG):
        a.tick_poll()
    assert len(run.sets()) == 1  # stopped at the first failure
    item = table.puts[-1]
    assert item["error"].startswith("apply failed:")
    assert item["appliedVersion"] == 0
    assert PRIV not in item["error"]
    assert PRIV not in caplog.text
    run.fail_on = None
    a.tick_poll()  # next poll converges
    assert run.live == {A: "10.66.66.2/32", B: "10.66.66.3/32"}
    assert table.puts[-1]["error"] is None
    assert table.puts[-1]["appliedVersion"] == 5


def test_tick_report_writes_every_time():
    table = FakeTable(desired(0))
    run = FakeRun(live={A: "10.66.66.2/32"})
    a = agent(table, run)
    a.tick_report()
    a.tick_report()
    assert len(table.puts) == 2
    assert A in table.puts[0]["peers"]


def test_tick_report_survives_failures():
    agent(FakeTable(put_error=EndpointConnectionError(endpoint_url="https://x")), FakeRun()).tick_report()
    agent(FakeTable(), FakeRun(dump_error=OSError("no wg"))).tick_report()


def test_parse_not_after():
    assert parse_not_after("notAfter=Nov 25 12:00:00 2027 GMT\n") == 1827144000
    assert parse_not_after("notAfter=Nov  5 12:00:00 2027 GMT") == 1827144000 - 20 * 86400


def test_parse_not_after_rejects_garbage():
    with pytest.raises(ValueError):
        parse_not_after("nothing here")


def test_run_forever_survives_a_raising_tick(monkeypatch):
    a = agent(FakeTable(), FakeRun())
    polls, reports = [], []

    def poll():
        polls.append(1)
        if len(polls) == 1:
            raise KeyError("bad item " + PRIV)

    monkeypatch.setattr(a, "tick_poll", poll)
    monkeypatch.setattr(a, "tick_report", lambda: reports.append(1))
    clock = iter(range(0, 1000, 31))  # each iteration is past the 30s poll deadline
    a.run_forever(sleep=lambda s: None, monotonic=lambda: next(clock), max_iterations=3)
    assert len(polls) == 3
    assert len(reports) >= 1


def test_run_forever_logs_type_only(monkeypatch, caplog):
    a = agent(FakeTable(), FakeRun())
    monkeypatch.setattr(a, "tick_poll", lambda: (_ for _ in ()).throw(ValueError(PRIV)))
    monkeypatch.setattr(a, "tick_report", lambda: None)
    with caplog.at_level(logging.DEBUG):
        a.run_forever(sleep=lambda s: None, monotonic=lambda: 0, max_iterations=1)
    assert "ValueError" in caplog.text
    assert PRIV not in caplog.text


def test_startup_logs_endpoint_and_cert_expiry(caplog):
    a = agent(FakeTable(), FakeRun())
    with caplog.at_level(logging.INFO):
        a.run_forever(sleep=lambda s: None, monotonic=lambda: 0, max_iterations=0)
    assert "1.2.3.4:51820" in caplog.text
    assert "1800000000" in caplog.text


def test_successful_report_and_apply_are_logged(caplog):
    table = FakeTable(desired(5, (A, "10.66.66.2")))
    run = FakeRun()
    with caplog.at_level(logging.INFO):
        agent(table, run).tick_poll()
    assert "apply ran 1 wg commands" in caplog.text
    assert "report written: applied version 5, 1 peers" in caplog.text
    assert PRIV not in caplog.text


def test_client_error_logs_code_but_not_message(caplog):
    err = ClientError({"Error": {"Code": "AccessDeniedException", "Message": PRIV}}, "PutItem")
    a = agent(FakeTable(desired(0), put_error=err), FakeRun())
    with caplog.at_level(logging.DEBUG):
        a.tick_report()
    assert "ClientError(AccessDeniedException)" in caplog.text
    assert PRIV not in caplog.text


def test_peer_with_the_servers_own_key_is_refused(caplog):
    table = FakeTable(desired(5, (A, "10.66.66.2")))
    run = FakeRun(dump_text=f"{PRIV}\t{A}\t51820\toff\n")  # the server's public key is A
    a = agent(table, run)
    with caplog.at_level(logging.DEBUG):
        a.tick_poll()
    assert run.sets() == []
    item = table.puts[-1]
    assert item["error"] == "invalid desired: a peer has the server's own public key"
    assert item["appliedVersion"] == 0
