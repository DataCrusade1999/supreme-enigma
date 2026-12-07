"""Every 5 minutes: open DoT to the Private DNS hostname and publish one
CloudWatch metric, Healthy (1 or 0). Stdlib plus the runtime's boto3."""
import os
import socket
import ssl
import struct
import time

NAMESPACE = "bgm-looper/dns"
DOT_PORT = 853
TIMEOUT = 5
FRESH_SECONDS = 900
# Older than this, the collector or the agent has stopped: page.
STALE_SECONDS = 3600
CERT_MIN_DAYS = 14
AD_DOMAIN = "ad.doubleclick.net"
CONTROL_DOMAIN = "example.com"
BLOCKED = "0.0.0.0"
# EDNS0 option from the local/experimental range. dnsdist leaves queries that
# carry it out of dot-queries and the distinct-source count (dnsdist.conf).
PROBE_OPTION = 65053
EDNS_PAYLOAD = 1232


def build_query(name, qid):
    header = struct.pack(">HHHHHH", qid, 0x0100, 1, 0, 0, 1)
    qname = b"".join(
        bytes([len(p)]) + p.encode("ascii") for p in name.rstrip(".").split(".")
    ) + b"\x00"
    # One OPT record (type 41) holding the probe option with an empty payload.
    opt = b"\x00" + struct.pack(">HHIHHH", 41, EDNS_PAYLOAD, 0, 4, PROBE_OPTION, 0)
    return header + qname + struct.pack(">HH", 1, 1) + opt


def _skip_name(msg, pos):
    while True:
        length = msg[pos]
        if length == 0:
            return pos + 1
        if length & 0xC0 == 0xC0:
            return pos + 2
        pos += 1 + length


def parse_answer(resp, qid):
    try:
        rid, flags, qd, an, _, _ = struct.unpack(">HHHHHH", resp[:12])
        if rid != qid:
            raise ValueError("mismatched ID")
        rcode = flags & 0x0F
        pos = 12
        for _ in range(qd):
            pos = _skip_name(resp, pos) + 4
        addrs = []
        for _ in range(an):
            pos = _skip_name(resp, pos)
            rtype, rclass, _, rdlen = struct.unpack(">HHIH", resp[pos:pos + 10])
            pos += 10
            rdata = resp[pos:pos + rdlen]
            if len(rdata) != rdlen:
                raise ValueError("truncated message")
            pos += rdlen
            if rtype == 1 and rclass == 1 and rdlen == 4:
                addrs.append(socket.inet_ntoa(rdata))
        return rcode, addrs
    except (struct.error, IndexError) as e:
        raise ValueError("truncated message") from e


def measure(item, now, lookup, days_left):
    hostname = (item or {}).get("hostname")
    if not hostname:
        return 0, ["no hostname"]
    collected = item.get("collectedAt")
    age = None if collected is None else now - int(collected)
    fresh = age is not None and age <= FRESH_SECONDS
    reasons = [] if age is not None and age <= STALE_SECONDS else ["stale report"]
    try:
        rcode, addrs = lookup(hostname, CONTROL_DOMAIN)
        if rcode != 0 or not [a for a in addrs if a != BLOCKED]:
            reasons.append("lookup failed")
        if fresh and item.get("mode") in ("pihole", "both"):
            _, ad_addrs = lookup(hostname, AD_DOMAIN)
            if BLOCKED not in ad_addrs:
                reasons.append("ad domain not blocked")
        days = days_left(hostname)
    except (OSError, ValueError) as e:
        label = hostname.split(".")[0]
        detail = str(e).replace(hostname, "<host>").replace(label, "<label>")
        print(f"lookup failed: {type(e).__name__}: {detail}")
        return 0, reasons + ["lookup failed"]
    if days < CERT_MIN_DAYS:
        reasons.append(f"certificate expires in {days} days")
    if fresh and item.get("upstream") == "quad9":
        reasons.append("on the Quad9 backup")
    return (0 if reasons else 1), reasons


def _connect(hostname):
    ctx = ssl.create_default_context()
    ctx.minimum_version = ssl.TLSVersion.TLSv1_3
    ip = socket.getaddrinfo(hostname, DOT_PORT, socket.AF_INET, socket.SOCK_STREAM)[0][4][0]
    raw = socket.create_connection((ip, DOT_PORT), timeout=TIMEOUT)
    try:
        return ctx.wrap_socket(raw, server_hostname=hostname)
    except Exception:
        raw.close()
        raise


def _read_exact(sock, n):
    buf = b""
    while len(buf) < n:
        chunk = sock.recv(n - len(buf))
        if not chunk:
            raise ValueError("truncated message")
        buf += chunk
    return buf


def dot_lookup(hostname, name):
    qid = int.from_bytes(os.urandom(2), "big")
    query = build_query(name, qid)
    with _connect(hostname) as s:
        s.sendall(struct.pack(">H", len(query)) + query)
        (length,) = struct.unpack(">H", _read_exact(s, 2))
        return parse_answer(_read_exact(s, length), qid)


def dot_days_left(hostname):
    with _connect(hostname) as s:
        not_after = ssl.cert_time_to_seconds(s.getpeercert()["notAfter"])
    return int((not_after - time.time()) // 86400)


def handler(event, context):
    import boto3

    item = boto3.client("dynamodb").get_item(
        TableName=os.environ["TABLE"], Key={"pk": {"S": "dns"}}
    ).get("Item")
    if item is not None:
        from boto3.dynamodb.types import TypeDeserializer

        d = TypeDeserializer()
        item = {k: d.deserialize(v) for k, v in item.items()}
    healthy, reasons = measure(item, int(time.time()), dot_lookup, dot_days_left)
    boto3.client("cloudwatch").put_metric_data(
        Namespace=NAMESPACE,
        MetricData=[{"MetricName": "Healthy", "Value": healthy, "Unit": "Count"}],
    )
    print("healthy" if healthy else "unhealthy: " + "; ".join(reasons))
    return {"healthy": healthy, "reasons": reasons}
