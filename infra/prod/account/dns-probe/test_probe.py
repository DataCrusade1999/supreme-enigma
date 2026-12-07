import struct
from decimal import Decimal
from pathlib import Path

import pytest

from probe import PROBE_OPTION, build_query, measure, parse_answer

NOW = 1_800_000_000
HOST = "abcdefghijklmnop.dns.ashutosh-pandey.com"


def boom(*a):
    raise AssertionError("must not be called")


QUESTION_END = -15  # build_query ends with a 15-byte OPT record

# A server's reply echoes an OPT record in the additional section.
OPT_REPLY = b"\x00" + struct.pack(">HHIH", 41, 1232, 0, 0)


def make_resp(qid, name, addrs, rcode=0):
    q = build_query(name, qid)[12:QUESTION_END]
    head = struct.pack(">HHHHHH", qid, 0x8180 | rcode, 1, len(addrs), 0, 1)
    out = head + q
    for a in addrs:
        out += b"\xc0\x0c" + struct.pack(">HHIH", 1, 1, 60, 4)
        out += bytes(int(x) for x in a.split("."))
    return out + OPT_REPLY


def item(**kw):
    base = {"hostname": HOST, "collectedAt": Decimal(NOW - 60), "mode": "pihole", "upstream": "unbound"}
    base.update(kw)
    return base


def lookup_for(ad="0.0.0.0", ex="93.184.215.14"):
    def lookup(host, name):
        assert host == HOST
        return 0, [ad if name == "ad.doubleclick.net" else ex]
    return lookup


def days(n):
    return lambda host: n


def test_query_round_trip():
    q = build_query("example.com", 0x1234)
    assert q[:2] == b"\x12\x34" and q[2] & 0x01
    assert parse_answer(make_resp(0x1234, "example.com", ["1.2.3.4"]), 0x1234) == (0, ["1.2.3.4"])


def test_query_carries_the_probe_option():
    q = build_query("example.com", 1)
    qd, an, ns, ar = struct.unpack(">HHHH", q[4:12])
    assert (qd, an, ns, ar) == (1, 0, 0, 1)
    opt = q[QUESTION_END:]
    name, rtype, payload, ttl, rdlen = struct.unpack(">BHHIH", opt[:11])
    assert (name, rtype, ttl, rdlen) == (0, 41, 0, 4)
    assert payload >= 512
    assert struct.unpack(">HH", opt[11:]) == (PROBE_OPTION, 0)
    assert 65001 <= PROBE_OPTION <= 65534


def test_dnsdist_skips_the_probe_option():
    conf = Path(__file__).resolve().parents[3] / "vpn" / "dns" / "dnsdist.conf"
    assert f"EDNSOptionRule({PROBE_OPTION})" in conf.read_text()


def test_parse_ignores_the_additional_opt_record():
    resp = make_resp(9, "example.com", ["1.2.3.4"])
    assert struct.unpack(">H", resp[10:12]) == (1,)
    assert parse_answer(resp, 9) == (0, ["1.2.3.4"])


def test_parse_rejects_wrong_id():
    with pytest.raises(ValueError):
        parse_answer(make_resp(1, "example.com", ["1.2.3.4"]), 2)


def test_parse_rejects_truncated():
    with pytest.raises(ValueError):
        parse_answer(make_resp(1, "example.com", ["1.2.3.4"])[:-len(OPT_REPLY) - 2], 1)
    with pytest.raises(ValueError):
        parse_answer(b"\x00\x01", 1)


def test_parse_returns_rcode():
    assert parse_answer(make_resp(7, "x.test", [], rcode=3), 7) == (3, [])


def test_no_item_is_unhealthy():
    assert measure(None, NOW, boom, boom) == (0, ["no hostname"])
    assert measure({"hostname": None}, NOW, boom, boom) == (0, ["no hostname"])


def test_healthy_with_pihole_blocking():
    assert measure(item(), NOW, lookup_for(), days(60)) == (1, [])


def test_ad_unblocked_while_pihole_on():
    assert measure(item(), NOW, lookup_for(ad="1.2.3.4"), days(60)) == (0, ["ad domain not blocked"])


def test_ad_must_be_blocked_in_both_mode():
    assert measure(item(mode="both"), NOW, lookup_for(ad="1.2.3.4"), days(60)) == (0, ["ad domain not blocked"])
    assert measure(item(mode="both"), NOW, lookup_for(), days(60)) == (1, [])


def test_ad_not_required_when_pihole_off():
    def lookup(host, name):
        assert name == "example.com"
        return 0, ["93.184.215.14"]
    assert measure(item(mode="fallback"), NOW, lookup, days(60)) == (1, [])


def test_stale_item_skips_ad_and_backup_checks():
    stale = item(collectedAt=Decimal(NOW - 901), upstream="quad9")
    assert measure(stale, NOW, lookup_for(ad="1.2.3.4"), days(60)) == (1, [])


def test_item_older_than_an_hour_is_a_stale_report():
    asked = []

    def lookup(host, name):
        asked.append(name)
        return 0, ["93.184.215.14"]
    old = item(collectedAt=Decimal(NOW - 3601), upstream="quad9")
    assert measure(old, NOW, lookup, days(60)) == (0, ["stale report"])
    assert asked == ["example.com"]


def test_item_without_collected_at_is_a_stale_report():
    no_time = item()
    del no_time["collectedAt"]
    assert measure(no_time, NOW, lookup_for(), days(60)) == (0, ["stale report"])


def test_item_an_hour_old_is_not_stale():
    assert measure(item(collectedAt=Decimal(NOW - 3600), mode="fallback"), NOW, lookup_for(), days(60)) == (1, [])


def test_stale_report_and_failed_lookup_both_reported():
    def raising(host, name):
        raise OSError("timed out")
    old = item(collectedAt=Decimal(NOW - 3601))
    assert measure(old, NOW, raising, boom) == (0, ["stale report", "lookup failed"])


def test_quad9_upstream_is_unhealthy():
    assert measure(item(upstream="quad9"), NOW, lookup_for(), days(60)) == (0, ["on the Quad9 backup"])


def test_certificate_under_14_days():
    assert measure(item(), NOW, lookup_for(), days(13)) == (0, ["certificate expires in 13 days"])
    assert measure(item(), NOW, lookup_for(), days(14)) == (1, [])


def test_control_domain_blocked_or_failing_is_lookup_failed():
    assert measure(item(), NOW, lookup_for(ex="0.0.0.0"), days(60)) == (0, ["lookup failed"])

    def servfail(host, name):
        return 2, []
    assert measure(item(mode="none"), NOW, servfail, days(60)) == (0, ["lookup failed"])


def test_lookup_exception():
    def raising(host, name):
        raise OSError("timed out")
    assert measure(item(), NOW, raising, boom) == (0, ["lookup failed"])


def test_lookup_failure_logs_exception_type_without_label(capsys):
    def raising(host, name):
        # Not OSError(111, ...): Linux maps errno 111 to ConnectionRefusedError, Windows doesn't.
        raise ConnectionRefusedError(111, f"refused by {host}")
    assert measure(item(), NOW, raising, boom) == (0, ["lookup failed"])
    out = capsys.readouterr().out
    assert "ConnectionRefusedError" in out and "111" in out
    assert "abcdefghijklmnop" not in out


def test_lookup_failure_logs_value_error_type(capsys):
    def raising(host, name):
        raise ValueError("mismatched ID")
    assert measure(item(), NOW, raising, boom) == (0, ["lookup failed"])
    assert "ValueError" in capsys.readouterr().out


def test_coding_bug_propagates():
    def raising(host, name):
        raise KeyError("bug")
    with pytest.raises(KeyError):
        measure(item(), NOW, raising, boom)


class FakeSock:
    def __init__(self, reply, step=1):
        self.reply, self.step, self.sent = reply, step, b""

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False

    def sendall(self, data):
        self.sent += data

    def recv(self, n):
        chunk, self.reply = self.reply[:min(n, self.step)], self.reply[self.step:]
        return chunk


def test_dot_lookup_framing(monkeypatch):
    import probe
    monkeypatch.setattr(probe.os, "urandom", lambda n: b"\x00\x2a")
    resp = make_resp(42, "example.com", ["1.2.3.4"])
    sock = FakeSock(struct.pack(">H", len(resp)) + resp)
    monkeypatch.setattr(probe, "_connect", lambda h: sock)
    assert probe.dot_lookup(HOST, "example.com") == (0, ["1.2.3.4"])
    query = build_query("example.com", 42)
    assert sock.sent == struct.pack(">H", len(query)) + query


def test_dot_lookup_eof_raises(monkeypatch):
    import probe
    monkeypatch.setattr(probe, "_connect", lambda h: FakeSock(b"\x00\x30abc"))
    with pytest.raises(ValueError):
        probe.dot_lookup(HOST, "example.com")


def test_handler_publishes_one_metric(monkeypatch):
    import sys
    import time
    import types
    import probe

    calls = {"put": [], "get": []}

    class Dynamo:
        def get_item(self, **kw):
            calls["get"].append(kw)
            return {"Item": {
                "pk": {"S": "dns"}, "hostname": {"S": HOST}, "mode": {"S": "pihole"},
                "upstream": {"S": "unbound"}, "collectedAt": {"N": str(int(time.time()) - 30)},
            }}

    class Cw:
        def put_metric_data(self, **kw):
            calls["put"].append(kw)

    class Deser:
        def deserialize(self, v):
            return Decimal(v["N"]) if "N" in v else v["S"]

    boto3 = types.ModuleType("boto3")
    boto3.client = lambda name: Dynamo() if name == "dynamodb" else Cw()
    ddb = types.ModuleType("boto3.dynamodb")
    ddb_types = types.ModuleType("boto3.dynamodb.types")
    ddb_types.TypeDeserializer = Deser
    monkeypatch.setitem(sys.modules, "boto3", boto3)
    monkeypatch.setitem(sys.modules, "boto3.dynamodb", ddb)
    monkeypatch.setitem(sys.modules, "boto3.dynamodb.types", ddb_types)
    monkeypatch.setenv("TABLE", "t")
    monkeypatch.setattr(probe, "dot_lookup", lambda h, n: (0, ["0.0.0.0" if "doubleclick" in n else "1.2.3.4"]))
    monkeypatch.setattr(probe, "dot_days_left", lambda h: 60)

    assert probe.handler({}, None) == {"healthy": 1, "reasons": []}
    assert calls["get"] == [{"TableName": "t", "Key": {"pk": {"S": "dns"}}}]
    assert len(calls["put"]) == 1
    put = calls["put"][0]
    assert put["Namespace"] == "bgm-looper/dns"
    assert [(m["MetricName"], m["Value"]) for m in put["MetricData"]] == [("Healthy", 1)]
