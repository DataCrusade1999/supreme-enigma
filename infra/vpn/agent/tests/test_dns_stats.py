import json
from pathlib import Path

from vpn_agent.dns_stats import (
    active_upstream,
    build_item,
    counter_deltas,
    mode,
    pihole_numbers,
    roll_hourly,
    ten_minute_series,
    window_sum,
)

FX = Path(__file__).parent / "fixtures"


def load(name):
    return json.loads((FX / name).read_text())


def test_mode():
    assert mode(True, False) == "pihole"
    assert mode(False, True) == "fallback"
    assert mode(True, True) == "both"
    assert mode(False, False) == "none"


def test_active_upstream_prefers_unbound_then_quad9():
    up = lambda n, s: {"name": n, "state": s}
    assert active_upstream([up("pihole", "up"), up("unbound", "up"), up("quad9-a", "up")]) == "unbound"
    assert active_upstream([up("unbound", "down"), up("quad9-a", "down"), up("quad9-b", "up")]) == "quad9"
    assert active_upstream([up("unbound", "down"), up("quad9-a", "down")]) == "none"


def test_active_upstream_from_fixture_and_dnsdist_down_state():
    servers = load("dnsdist_servers.json")["servers"]
    assert active_upstream(servers) == "unbound"
    # dnsdist reports a dead backend as "DOWN"
    assert active_upstream([{"name": "unbound", "state": "DOWN"}, {"name": "quad9-a", "state": "up"}]) == "quad9"


def test_counter_deltas_survive_a_restart():
    assert counter_deltas({"dot-queries": 900}, {"dot-queries": 40}) == {"dot-queries": 40}
    assert counter_deltas({"dot-queries": 900}, {"dot-queries": 950}) == {"dot-queries": 50}
    assert counter_deltas(None, {"dot-queries": 950}) == {"dot-queries": 0}


def test_window_sum_drops_entries_older_than_24h():
    now = 1_000_000
    window = [[now - 86401, 5, 1], [now - 86399, 7, 2], [now - 10, 3, 4]]
    assert window_sum(window, now) == [10, 6]
    assert window_sum([], now) == []


def test_ten_minute_series_from_fixture():
    rows = load("pihole_history.json")["history"]
    s = ten_minute_series({"history": rows})
    assert len(rows) > 144  # the capture has more than a day of buckets
    assert s["step"] == 600
    assert len(s["queries"]) == len(s["blocked"]) == 144
    # Pi-hole stamps each bucket at its midpoint (600n + 300); the series starts on the boundary.
    assert s["start"] == rows[-144]["timestamp"] // 600 * 600
    assert s["queries"] == [r["total"] for r in rows[-144:]]


def test_ten_minute_series_fills_gaps_with_zero():
    h = {"history": [{"timestamp": 0, "total": 1, "blocked": 0}, {"timestamp": 1200, "total": 3, "blocked": 1}]}
    s = ten_minute_series(h)
    assert s["queries"] == [1, 0, 3] and s["blocked"] == [0, 0, 1]


def test_roll_hourly_keeps_168_complete_hours():
    base = 3600 * 1000
    # 24 hours of ten-minute buckets plus one partial hour at the end.
    n = 24 * 6 + 3
    series = {"start": base, "step": 600, "queries": [1] * n, "blocked": [1] * n}
    now = base + n * 600
    out = roll_hourly(None, series, now)
    assert out["step"] == 3600 and out["start"] == base
    assert out["queries"] == [6] * 24 and out["blocked"] == [6] * 24  # partial hour excluded
    # Roll forward a week: older hours are kept, the list is capped at 168.
    cur = out
    for week_hour in range(0, 200):
        s = {"start": base + (24 + week_hour) * 3600, "step": 600, "queries": [2] * 6, "blocked": [0] * 6}
        cur = roll_hourly(cur, s, base + (25 + week_hour) * 3600)
    assert len(cur["queries"]) == len(cur["blocked"]) == 168
    assert cur["queries"][-1] == 12
    assert cur["start"] == base + (24 + 199 + 1) * 3600 - 168 * 3600


def test_top_blocked_at_most_ten():
    top = load("pihole_top_blocked.json")
    top["domains"] = [{"domain": f"ads{i}.example.net", "count": 100 - i} for i in range(12)]
    p = pihole_numbers(load("pihole_summary.json"), top)
    assert len(p["topBlocked"]) == 10
    assert p["topBlocked"][0] == {"domain": "ads0.example.net", "count": 100}


def test_pihole_numbers_from_fixture():
    summary, top = load("pihole_summary.json"), load("pihole_top_blocked.json")
    p = pihole_numbers(summary, top)
    q, g = summary["queries"], summary["gravity"]
    assert p["queries24h"] == q["total"] and p["blocked24h"] == q["blocked"] and p["cached24h"] == q["cached"]
    assert p["blocklistDomains"] == g["domains_being_blocked"] and p["gravityUpdatedAt"] == g["last_update"]
    assert p["topBlocked"] == top["domains"][:10]


def parts(**over):
    summary = load("pihole_summary.json")
    p = pihole_numbers(summary, load("pihole_top_blocked.json"))
    p["imageCreatedAt"] = None
    base = dict(
        collected_at=1733000000,
        hostname="abcdefghijklmnop.dns.ashutosh-pandey.com",
        mode="pihole",
        dnsdist=True,
        unbound=True,
        upstream="unbound",
        tls_not_after=1800000000,
        tls_renewed_at=1790000000,
        pihole=p,
        dot={"queries24h": 5, "refused24h": 1, "rateLimited24h": 0, "distinctSources24h": 3, "latencyAvgUs": 1480},
        vm={
            "load5Pct": 3, "memUsedMb": 900, "memTotalMb": 6000, "diskUsedGb": 10, "diskTotalGb": 40,
            "uptimeS": 5000, "rebootPending": False, "month": "2026-12", "txBytesMonth": 12345,
        },
        history={
            "tenMin": ten_minute_series(load("pihole_history.json")),
            "hourly": {"start": 0, "step": 3600, "queries": [100] * 168, "blocked": [20] * 168},
        },
    )
    base.update(over)
    return build_item(**base)


def walk(v):
    if isinstance(v, dict):
        for k, x in v.items():
            assert isinstance(k, str)
            yield from walk(x)
    elif isinstance(v, list):
        for x in v:
            yield from walk(x)
    else:
        yield v


def test_item_has_only_ints_strs_bools_none_lists_dicts():
    for leaf in walk(parts()):
        assert leaf is None or isinstance(leaf, (int, str, bool))
        assert not isinstance(leaf, float)


def test_item_has_no_client_addresses():
    text = json.dumps(parts())
    assert "192.168.1.23" not in text and "phone" not in text
    assert "pk" not in parts()


def test_item_under_20kb_with_full_history():
    ten = {"start": 1, "step": 600, "queries": [99999] * 144, "blocked": [99999] * 144}
    hourly = {"start": 1, "step": 3600, "queries": [999999] * 168, "blocked": [999999] * 168}
    item = parts(history={"tenMin": ten, "hourly": hourly})
    assert len(json.dumps(item)) < 20_000


def test_unreadable_source_is_null_not_zero():
    item = parts(pihole=None, dot=None)
    assert item["pihole"] is None
    assert item["dot"] is None


def test_write_atomic_modes_and_load_state(tmp_path):
    from vpn_agent.dns_stats import load_state, write_atomic

    p = str(tmp_path / "state.json")
    assert load_state(p) == {}
    write_atomic(p, {"a": 1}, 0o600)
    assert load_state(p) == {"a": 1}
    assert not (tmp_path / "state.json.tmp").exists()


def _run_main(monkeypatch, tmp_path, pihole, dnsdist):
    from vpn_agent import dns_stats as d

    monkeypatch.setattr(d, "STATE_DIR", str(tmp_path))
    monkeypatch.setattr(d, "ITEM_PATH", str(tmp_path / "item.json"))
    monkeypatch.setattr(d, "STATE_PATH", str(tmp_path / "state.json"))
    monkeypatch.setattr(d, "ensure_state_dir", lambda: None)
    monkeypatch.setattr(d.shutil, "chown", lambda *a, **k: None)
    monkeypatch.setattr(d, "read_pihole", lambda: pihole)
    monkeypatch.setattr(d, "read_dnsdist", lambda: dnsdist)
    monkeypatch.setattr(d, "unit_active", lambda unit: unit in ("dnsdist.service", "unbound.service"))
    monkeypatch.setattr(d, "tls_times", lambda: (1800000000, 1790000000))
    monkeypatch.setattr(d, "hostname", lambda: "abcdefghijklmnop.dns.ashutosh-pandey.com")
    monkeypatch.setattr(d, "image_created_at", lambda: None)
    monkeypatch.setattr(d, "vm_numbers", lambda now, state: {"month": "2026-12", "txBytesMonth": 0})
    d.main()
    item = json.loads((tmp_path / "item.json").read_text())
    state = json.loads((tmp_path / "state.json").read_text())
    return item, state


def test_main_with_both_sources_down_writes_nulls(monkeypatch, tmp_path):
    item, state = _run_main(monkeypatch, tmp_path, None, None)
    assert item["pihole"] is None and item["dot"] is None
    assert item["upstream"] == "none" and item["mode"] == "none"
    assert item["dnsdist"] is True and item["unbound"] is True
    assert not (tmp_path / "item.json.tmp").exists()
    assert "counters" not in state


def test_main_with_both_sources_up_writes_the_item_and_state(monkeypatch, tmp_path):
    pihole = (load("pihole_summary.json"), load("pihole_top_blocked.json"), load("pihole_history.json"))
    dnsdist = (load("dnsdist_stats.json"), load("dnsdist_servers.json")["servers"])
    item, state = _run_main(monkeypatch, tmp_path, pihole, dnsdist)
    stats = dnsdist[0]
    assert item["pihole"]["queries24h"] == pihole[0]["queries"]["total"]
    assert len(item["pihole"]["topBlocked"]) == len(pihole[1]["domains"][:10])
    assert item["dot"]["queries24h"] == 0  # first run has no previous counters: delta 0
    assert item["dot"]["distinctSources24h"] == stats["distinct-sources-24h"]
    assert item["dot"]["latencyAvgUs"] == 14413  # latency-dot-avg1000, not the UDP latency-avg1000
    assert item["upstream"] == "unbound"
    assert item["history"]["tenMin"]["step"] == 600 and item["history"]["hourly"]["step"] == 3600
    assert state["counters"] == {k: stats[k] for k in ("dot-queries", "sni-refused", "rate-limited")}
    assert len(state["window"]) == 1
    for leaf in walk(item):
        assert not isinstance(leaf, float)
    assert "192.168.1.23" not in json.dumps(item)


def test_empty_pihole_history_gives_an_empty_series():
    s = ten_minute_series({"history": []})
    assert s["step"] == 600 and s["queries"] == [] and s["blocked"] == []


def test_main_keeps_pihole_numbers_when_history_is_empty(monkeypatch, tmp_path):
    pihole = (load("pihole_summary.json"), load("pihole_top_blocked.json"), {"history": []})
    item, _ = _run_main(monkeypatch, tmp_path, pihole, None)
    assert item["pihole"]["queries24h"] == pihole[0]["queries"]["total"]
    assert item["history"]["tenMin"]["queries"] == []


def test_logout_failure_is_logged_and_data_still_returned(monkeypatch, capsys):
    from vpn_agent import dns_stats as d

    def fake_http(url, *, method="GET", headers=None, body=None):
        if method == "DELETE":
            raise TimeoutError("secret-body")
        if method == "POST":
            return {"session": {"sid": "sid123"}}
        return {"x": 1}

    monkeypatch.setattr(d, "_read", lambda p: "hunter2\n")
    monkeypatch.setattr(d, "_http", fake_http)
    assert d.read_pihole() is not None
    err = capsys.readouterr().err
    assert "logout" in err and "TimeoutError" in err
    assert "hunter2" not in err and "secret-body" not in err and "sid123" not in err
