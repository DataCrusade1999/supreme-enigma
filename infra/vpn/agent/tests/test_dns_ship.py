import json
import logging
import os

from botocore.exceptions import EndpointConnectionError

from vpn_agent.main import Agent, dns_item_ok

DATA = {"queries": 120, "blocked": 7, "top": [{"domain": "ads.example", "count": 3}]}


class FakeTable:
    def __init__(self, put_error=None):
        self.put_error = put_error
        self.puts = []

    def put_item(self, Item):
        if self.put_error:
            raise self.put_error
        self.puts.append(Item)


def make_agent(table, path):
    return Agent(
        table,
        run=lambda argv: "",
        clock=lambda: 1000,
        endpoint="1.2.3.4:51820",
        cert_not_after=2000,
        dns_item_path=str(path),
    )


def write(path, data, mtime=None):
    path.write_text(data if isinstance(data, str) else json.dumps(data))
    if mtime is not None:
        os.utime(path, ns=(mtime, mtime))


def test_new_file_is_put_once_with_pk(tmp_path):
    path = tmp_path / "item.json"
    write(path, DATA, 1_000_000_000)
    table = FakeTable()
    agent = make_agent(table, path)
    agent.tick_dns()
    agent.tick_dns()
    assert table.puts == [{"pk": "dns", **DATA}]


def test_changed_mtime_is_put_again(tmp_path):
    path = tmp_path / "item.json"
    write(path, DATA, 1_000_000_000)
    table = FakeTable()
    agent = make_agent(table, path)
    agent.tick_dns()
    write(path, DATA, 2_000_000_000)
    agent.tick_dns()
    assert len(table.puts) == 2


def test_failed_put_is_retried_next_tick(tmp_path):
    path = tmp_path / "item.json"
    write(path, DATA, 1_000_000_000)
    table = FakeTable(put_error=EndpointConnectionError(endpoint_url="x"))
    agent = make_agent(table, path)
    agent.tick_dns()
    assert table.puts == []
    table.put_error = None
    agent.tick_dns()
    assert table.puts == [{"pk": "dns", **DATA}]


def test_missing_file_does_nothing_quietly(tmp_path, caplog):
    table = FakeTable()
    agent = make_agent(table, tmp_path / "absent.json")
    with caplog.at_level(logging.INFO):
        agent.tick_dns()
    assert table.puts == []
    assert not [r for r in caplog.records if r.levelno >= logging.ERROR]


def test_float_is_rejected(tmp_path, caplog):
    path = tmp_path / "item.json"
    write(path, {"queries": 1, "ratio": 0.5})
    table = FakeTable()
    agent = make_agent(table, path)
    with caplog.at_level(logging.INFO):
        agent.tick_dns()
    assert table.puts == []
    assert "dns item rejected" in caplog.text


def test_pk_key_is_rejected(tmp_path, caplog):
    path = tmp_path / "item.json"
    write(path, {"pk": "server", "queries": 1})
    table = FakeTable()
    agent = make_agent(table, path)
    with caplog.at_level(logging.INFO):
        agent.tick_dns()
    assert table.puts == []
    assert "dns item rejected" in caplog.text


def test_invalid_json_is_rejected(tmp_path, caplog):
    path = tmp_path / "item.json"
    write(path, "{not json")
    table = FakeTable()
    agent = make_agent(table, path)
    with caplog.at_level(logging.INFO):
        agent.tick_dns()
    assert table.puts == []
    assert "dns item rejected" in caplog.text


def test_dns_item_ok():
    assert dns_item_ok({"a": 1, "b": [{"c": 2}], "d": True})
    assert not dns_item_ok([1])
    assert not dns_item_ok({"pk": "dns"})
    assert not dns_item_ok({"a": [{"b": 1.0}]})


def test_tick_dns_raising_never_ends_run_forever(tmp_path, caplog):
    agent = make_agent(FakeTable(), tmp_path / "item.json")

    def boom():
        raise RuntimeError("boom")

    agent.tick_dns = boom
    agent.tick_poll = lambda: None
    agent.tick_report = lambda: None
    with caplog.at_level(logging.INFO):
        agent.run_forever(sleep=lambda s: None, monotonic=lambda: 0, max_iterations=3)
    assert "boom failed" in caplog.text
