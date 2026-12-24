"""Collects Pi-hole, dnsdist and VM numbers into /var/lib/dns-stats/item.json.

Runs as root every five minutes (dns-stats.timer). The unprivileged vpn-agent
ships item.json to DynamoDB; state.json (root only) carries what the next run
needs. The item holds ints, strings, bools, None, lists and dicts: never a
float, never a client address, never a credential.
"""

import json
import os
import shutil
import ssl
import subprocess
import sys
import time
import urllib.request
from datetime import datetime, timezone

STATE_DIR = "/var/lib/dns-stats"
ITEM_PATH = f"{STATE_DIR}/item.json"
STATE_PATH = f"{STATE_DIR}/state.json"
AGENT_GROUP = "vpn-agent"

PIHOLE_API = "http://127.0.0.1/api"
PIHOLE_PASSWORD_PATH = "/root/pihole-admin-password"
DNSDIST_API = "http://127.0.0.1:8083"
DNSDIST_KEY_PATH = "/etc/dnsdist/api-key"
LABEL_PATH = "/etc/dnsdist/label"
CERT_PATH = "/etc/dnsdist/tls/cert.pem"
HOSTNAME_SUFFIX = ".dns.ashutosh-pandey.com"
PIHOLE_IMAGE = "docker.io/pihole/pihole:latest"

DAY = 86400
TEN_MIN = 600
HOUR = 3600
MAX_HOURS = 168
# dnsdist counters kept in the 24 h window, in column order after the timestamp.
DOT_COUNTERS = ("dot-queries", "sni-refused", "rate-limited")


def mode(pihole_active: bool, fallback_active: bool) -> str:
    if pihole_active and fallback_active:
        return "both"
    if pihole_active:
        return "pihole"
    if fallback_active:
        return "fallback"
    return "none"


def active_upstream(servers: list[dict]) -> str:
    """dnsdist reports a backend's state as "up" or "DOWN"."""
    up = {s.get("name", ""): str(s.get("state", "")).lower() == "up" for s in servers}
    if up.get("unbound"):
        return "unbound"
    if any(ok for name, ok in up.items() if name.startswith("quad9-")):
        return "quad9"
    return "none"


def pihole_numbers(summary: dict, top_blocked: dict) -> dict:
    return {
        "queries24h": int(summary["queries"]["total"]),
        "blocked24h": int(summary["queries"]["blocked"]),
        "cached24h": int(summary["queries"]["cached"]),
        "blocklistDomains": int(summary["gravity"]["domains_being_blocked"]),
        "gravityUpdatedAt": int(summary["gravity"]["last_update"]),
        "topBlocked": [
            {"domain": str(d["domain"]), "count": int(d["count"])} for d in top_blocked.get("domains", [])[:10]
        ],
    }


def _bucketed(rows: list[tuple[int, int, int]], step: int) -> dict:
    """(timestamp, queries, blocked) rows -> a gap-free series from the first bucket."""
    if not rows:
        return {"start": 0, "step": step, "queries": [], "blocked": []}
    by_slot = {}
    for t, q, b in rows:
        by_slot[t // step] = (q, b)
    first, last = min(by_slot), max(by_slot)
    queries, blocked = [], []
    for slot in range(first, last + 1):
        q, b = by_slot.get(slot, (0, 0))
        queries.append(q)
        blocked.append(b)
    return {"start": first * step, "step": step, "queries": queries, "blocked": blocked}


def ten_minute_series(history: dict) -> dict:
    rows = [(int(h["timestamp"]), int(h["total"]), int(h["blocked"])) for h in history["history"]]
    rows = rows[-144:]
    return _bucketed(rows, TEN_MIN)


def roll_hourly(hourly: dict | None, series: dict, now: int) -> dict:
    """Fold the ten-minute series into hourly totals; keeps complete hours only."""
    hours: dict[int, tuple[int, int]] = {}
    if hourly:
        for i, (q, b) in enumerate(zip(hourly["queries"], hourly["blocked"])):
            hours[hourly["start"] + i * HOUR] = (q, b)
    buckets: dict[int, list[tuple[int, int]]] = {}
    for i, (q, b) in enumerate(zip(series["queries"], series["blocked"])):
        t = series["start"] + i * series["step"]
        buckets.setdefault(t - t % HOUR, []).append((q, b))
    per_hour = HOUR // series["step"]
    for hour, items in buckets.items():
        if len(items) == per_hour and hour + HOUR <= now:
            hours[hour] = (sum(q for q, _ in items), sum(b for _, b in items))
    if not hours:
        return {"start": (now // HOUR) * HOUR, "step": HOUR, "queries": [], "blocked": []}
    last = max(hours)
    first = max(min(hours), last - (MAX_HOURS - 1) * HOUR)
    queries, blocked = [], []
    for hour in range(first, last + 1, HOUR):
        q, b = hours.get(hour, (0, 0))
        queries.append(q)
        blocked.append(b)
    return {"start": first, "step": HOUR, "queries": queries, "blocked": blocked}


def counter_deltas(prev: dict | None, cur: dict) -> dict:
    """A counter that fell was reset by a restart; its delta is the new value."""
    out = {}
    for key, value in cur.items():
        if prev is None or key not in prev:
            out[key] = 0
        elif value < prev[key]:
            out[key] = int(value)
        else:
            out[key] = int(value - prev[key])
    return out


def window_sum(window: list[list[int]], now: int, seconds: int = DAY) -> list[int]:
    """Column sums of [t, a, b, ...] rows newer than now - seconds."""
    rows = [r for r in window if r[0] > now - seconds]
    if not rows:
        return []
    return [sum(r[i] for r in rows) for i in range(1, len(rows[0]))]


def build_item(
    *,
    collected_at: int,
    hostname: str | None,
    mode: str,
    dnsdist: bool,
    unbound: bool,
    upstream: str,
    tls_not_after: int | None,
    tls_renewed_at: int | None,
    pihole: dict | None,
    dot: dict | None,
    vm: dict,
    history: dict,
) -> dict:
    return {
        "collectedAt": collected_at,
        "hostname": hostname,
        "mode": mode,
        "dnsdist": dnsdist,
        "unbound": unbound,
        "upstream": upstream,
        "tlsNotAfter": tls_not_after,
        "tlsRenewedAt": tls_renewed_at,
        "pihole": pihole,
        "dot": dot,
        "vm": vm,
        "history": history,
    }


# --- I/O -------------------------------------------------------------------


def log(msg: str) -> None:
    print(msg, file=sys.stderr)


def _read(path: str) -> str:
    with open(path, encoding="utf-8") as f:
        return f.read()


def _http(url: str, *, method: str = "GET", headers: dict | None = None, body: dict | None = None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method, headers=headers or {})
    if data is not None:
        req.add_header("Content-Type", "application/json")
    with urllib.request.urlopen(req, timeout=10) as resp:
        raw = resp.read()
    return json.loads(raw) if raw else None


def read_pihole() -> tuple[dict, dict, dict] | None:
    """(summary, top blocked, history) or None when Pi-hole cannot be read."""
    sid = None
    try:
        password = _read(PIHOLE_PASSWORD_PATH).strip()
        auth = _http(f"{PIHOLE_API}/auth", method="POST", body={"password": password})
        sid = auth["session"]["sid"]
        h = {"X-FTL-SID": sid}
        summary = _http(f"{PIHOLE_API}/stats/summary", headers=h)
        top = _http(f"{PIHOLE_API}/stats/top_domains?blocked=true&count=10", headers=h)
        history = _http(f"{PIHOLE_API}/history", headers=h)
        return summary, top, history
    except Exception as e:  # unreadable source is null, not a failed run
        log(f"pihole unreadable: {type(e).__name__}")
        return None
    finally:
        if sid:
            try:
                _http(f"{PIHOLE_API}/auth", method="DELETE", headers={"X-FTL-SID": sid})
            except Exception as e:
                log(f"pihole logout failed: {type(e).__name__}")


def read_dnsdist() -> tuple[dict, list[dict]] | None:
    try:
        key = _read(DNSDIST_KEY_PATH).splitlines()[0].strip()
        h = {"X-API-Key": key}
        stats = _http(f"{DNSDIST_API}/jsonstat?command=stats", headers=h)
        servers = _http(f"{DNSDIST_API}/api/v1/servers/localhost", headers=h)["servers"]
        return stats, servers
    except Exception as e:
        log(f"dnsdist unreadable: {type(e).__name__}")
        return None


def unit_active(unit: str) -> bool:
    return subprocess.run(["systemctl", "is-active", "--quiet", unit], check=False).returncode == 0


def reboot_pending() -> bool:
    try:
        return subprocess.run(["needs-restarting", "-r"], capture_output=True, check=False).returncode == 1
    except FileNotFoundError:
        return False


def default_route_tx_bytes() -> int | None:
    try:
        for line in _read("/proc/net/route").splitlines()[1:]:
            f = line.split()
            if f[1] == "00000000":
                return int(_read(f"/sys/class/net/{f[0]}/statistics/tx_bytes"))
    except (OSError, IndexError, ValueError):
        pass
    return None


def tls_times() -> tuple[int | None, int | None]:
    try:
        out = subprocess.run(
            ["openssl", "x509", "-enddate", "-noout", "-in", CERT_PATH], check=True, capture_output=True, text=True
        ).stdout
        not_after = int(ssl.cert_time_to_seconds(out.strip().partition("notAfter=")[2]))
        return not_after, int(os.stat(CERT_PATH).st_mtime)
    except (OSError, subprocess.CalledProcessError, ValueError):
        return None, None


def image_created_at() -> int | None:
    try:
        out = subprocess.run(
            ["podman", "image", "inspect", "--format", "{{.Created.Unix}}", PIHOLE_IMAGE],
            check=True, capture_output=True, text=True,
        ).stdout
        return int(out.strip())
    except (OSError, subprocess.CalledProcessError, ValueError):
        return None


def hostname() -> str | None:
    try:
        label = _read(LABEL_PATH).splitlines()[0].strip()
    except (OSError, IndexError):
        return None
    return label + HOSTNAME_SUFFIX if label else None


def vm_numbers(now: int, state: dict) -> dict:
    meminfo = {}
    for line in _read("/proc/meminfo").splitlines():
        k, _, v = line.partition(":")
        meminfo[k] = int(v.split()[0])  # kB
    st = os.statvfs("/")
    month = datetime.fromtimestamp(now, timezone.utc).strftime("%Y-%m")
    tx = state.setdefault("tx", {"month": month, "last": None, "bytes": 0})
    if tx["month"] != month:
        tx.update(month=month, bytes=0)
    cur = default_route_tx_bytes()
    if cur is not None:
        if tx["last"] is not None:
            tx["bytes"] += cur if cur < tx["last"] else cur - tx["last"]  # a fall is a reboot
        tx["last"] = cur
    return {
        "load5Pct": round(float(_read("/proc/loadavg").split()[1]) / (os.cpu_count() or 1) * 100),
        "memUsedMb": (meminfo["MemTotal"] - meminfo["MemAvailable"]) // 1024,
        "memTotalMb": meminfo["MemTotal"] // 1024,
        "diskUsedGb": (st.f_blocks - st.f_bfree) * st.f_frsize // 10**9,
        "diskTotalGb": st.f_blocks * st.f_frsize // 10**9,
        "uptimeS": int(float(_read("/proc/uptime").split()[0])),
        "rebootPending": reboot_pending(),
        "month": month,
        "txBytesMonth": int(tx["bytes"]),
    }


def load_state(path: str = STATE_PATH) -> dict:
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def write_atomic(path: str, data: dict, mode: int, group: str | None = None) -> None:
    tmp = f"{path}.tmp"
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, mode)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(data, f, separators=(",", ":"))
    os.chmod(tmp, mode)
    if group:
        shutil.chown(tmp, group=group)
    os.replace(tmp, path)


def ensure_state_dir() -> None:
    os.makedirs(STATE_DIR, exist_ok=True)
    os.chmod(STATE_DIR, 0o750)
    shutil.chown(STATE_DIR, user="root", group=AGENT_GROUP)


def main() -> None:
    now = int(time.time())
    ensure_state_dir()
    state = load_state()

    pihole = None
    ten_min = None
    pi = read_pihole()
    if pi is not None:
        try:
            pihole = pihole_numbers(pi[0], pi[1])
            pihole["imageCreatedAt"] = image_created_at()
            ten_min = ten_minute_series(pi[2])
        except (KeyError, ValueError, TypeError) as e:
            log(f"pihole unreadable: {type(e).__name__}")
            pihole = None
    if ten_min is not None:
        state["hourly"] = roll_hourly(state.get("hourly"), ten_min, now)

    dot = None
    upstream = "none"
    dd = read_dnsdist()
    if dd is not None:
        stats, servers = dd
        try:
            cur = {k: int(stats[k]) for k in DOT_COUNTERS}
            deltas = counter_deltas(state.get("counters"), cur)
            window = [r for r in state.get("window", []) if r[0] > now - DAY]
            window.append([now, *(deltas[k] for k in DOT_COUNTERS)])
            sums = window_sum(window, now)
            state["counters"], state["window"] = cur, window
            dot = {
                "queries24h": sums[0],
                "refused24h": sums[1],
                "rateLimited24h": sums[2],
                "distinctSources24h": int(stats["distinct-sources-24h"]),
                "latencyAvgUs": round(float(stats["latency-dot-avg1000"])),
            }
            upstream = active_upstream(servers)
        except (KeyError, ValueError, TypeError) as e:
            log(f"dnsdist unreadable: {type(e).__name__}")

    not_after, renewed = tls_times()
    hourly = state.get("hourly") or {"start": (now // HOUR) * HOUR, "step": HOUR, "queries": [], "blocked": []}
    item = build_item(
        collected_at=now,
        hostname=hostname(),
        mode=mode(unit_active("pihole.service"), unit_active("dns-fallback.service")),
        dnsdist=unit_active("dnsdist.service"),
        unbound=unit_active("unbound.service"),
        upstream=upstream,
        tls_not_after=not_after,
        tls_renewed_at=renewed,
        pihole=pihole,
        dot=dot,
        vm=vm_numbers(now, state),
        history={
            "tenMin": ten_min or {"start": (now // TEN_MIN) * TEN_MIN, "step": TEN_MIN, "queries": [], "blocked": []},
            "hourly": hourly,
        },
    )
    write_atomic(STATE_PATH, state, 0o600)
    write_atomic(ITEM_PATH, item, 0o640, group=AGENT_GROUP)


if __name__ == "__main__":
    main()
