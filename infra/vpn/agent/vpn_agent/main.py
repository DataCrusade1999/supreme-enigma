"""Poll the `desired` item, apply it to wg0, and report the `server` item."""

import calendar
import ipaddress
import json
import logging
import os
import subprocess
import sys
import time
import urllib.request
from datetime import datetime
from typing import Callable

from botocore.exceptions import ClientError

from .peers import InvalidDesired, validate_desired
from .report import server_item
from .wg import parse_dump, plan_changes

log = logging.getLogger("vpn_agent")

POLL_SECONDS = 30
REPORT_SECONDS = 60
CERT_PATH = "/var/lib/vpn-agent/cert.pem"
DNS_ITEM_PATH = "/var/lib/dns-stats/item.json"
DUMP = ["wg", "show", "wg0", "dump"]


def _describe(exc: Exception) -> str:
    """A log-safe description: never stdout/stderr, which can hold the dump."""
    if isinstance(exc, subprocess.CalledProcessError):
        return f"{' '.join(str(a) for a in exc.cmd[:3])} exited {exc.returncode}"
    name = type(exc).__name__
    if isinstance(exc, ClientError):
        return f"{name}({exc.response.get('Error', {}).get('Code', '?')})"
    return name


def _no_floats(value: object) -> bool:
    if isinstance(value, float):
        return False
    if isinstance(value, dict):
        return all(_no_floats(v) for v in value.values())
    if isinstance(value, list):
        return all(_no_floats(v) for v in value)
    return True


def dns_item_ok(data: object) -> bool:
    """A dict with no `pk` key and no float anywhere (DynamoDB rejects floats)."""
    return isinstance(data, dict) and "pk" not in data and _no_floats(data)


class Agent:
    def __init__(
        self,
        table,
        run: Callable[[list[str]], str],
        clock: Callable[[], int],
        endpoint: str,
        cert_not_after: int,
        dns_item_path: str = DNS_ITEM_PATH,
    ):
        self.table = table
        self.run = run
        self.clock = clock
        self.endpoint = endpoint
        self.cert_not_after = cert_not_after
        self.applied_version = 0
        self.error: str | None = None
        self._written = (0, None)  # (applied_version, error) as last stored
        self._write_pending = False
        self.dns_item_path = dns_item_path
        self._dns_done_mtime: int | None = None  # mtime_ns shipped or rejected

    def _dump(self):
        return parse_dump(self.run(DUMP))

    def _write(self, server_public_key: str, current: dict) -> None:
        item = server_item(
            server_public_key=server_public_key,
            endpoint=self.endpoint,
            applied_version=self.applied_version,
            now=self.clock(),
            cert_not_after=self.cert_not_after,
            error=self.error,
            stats={k: v[1] for k, v in current.items()},
        )
        try:
            self.table.put_item(Item=item)
        except Exception as exc:
            log.error("put_item failed: %s", _describe(exc))
            return
        log.info("report written: applied version %d, %d peers", self.applied_version, len(current))
        self._written = (self.applied_version, self.error)
        self._write_pending = False

    def tick_poll(self) -> None:
        try:
            item = self.table.get_item(Key={"pk": "desired"}).get("Item")
        except Exception as exc:
            log.error("get_item failed: %s", _describe(exc))
            return
        try:
            server_key, current = self._dump()
        except Exception as exc:
            log.error("wg dump failed: %s", _describe(exc))
            return

        ran = False
        commands = 0
        try:
            version, peers = validate_desired(item)
            if any(p.public_key == server_key for p in peers):
                raise InvalidDesired("a peer has the server's own public key")
        except InvalidDesired as exc:
            self.error = f"invalid desired: {exc}"
            log.warning(self.error)
        else:
            self.error = None
            failed = False
            for argv in plan_changes({k: v[0] for k, v in current.items()}, peers):
                ran = True
                commands += 1
                try:
                    self.run(argv)
                except Exception as exc:
                    self.error = f"apply failed: {_describe(exc)}"
                    log.error(self.error)
                    failed = True
                    break
            if not failed:
                self.applied_version = version
            if ran:
                log.info("apply ran %d wg commands", commands)
                try:
                    server_key, current = self._dump()
                except Exception as exc:
                    log.error("wg dump after apply failed: %s", _describe(exc))

        if ran:
            self._write_pending = True
        if self._write_pending or (self.applied_version, self.error) != self._written:
            self._write(server_key, current)

    def tick_report(self) -> None:
        try:
            server_key, current = self._dump()
        except Exception as exc:
            log.error("wg dump failed: %s", _describe(exc))
            return
        self._write(server_key, current)

    def tick_dns(self) -> None:
        try:
            mtime = os.stat(self.dns_item_path).st_mtime_ns
        except FileNotFoundError:
            return
        if mtime == self._dns_done_mtime:
            return
        try:
            with open(self.dns_item_path) as f:
                data = json.load(f)
        except (OSError, ValueError) as exc:
            log.error("dns item rejected: unreadable (%s)", type(exc).__name__)
            self._dns_done_mtime = mtime
            return
        if not dns_item_ok(data):
            log.error("dns item rejected: not a dict without pk or floats")
            self._dns_done_mtime = mtime
            return
        try:
            self.table.put_item(Item={"pk": "dns", **data})
        except Exception as exc:
            log.error("dns put_item failed: %s", _describe(exc))
            return
        log.info("dns item written")
        self._dns_done_mtime = mtime

    def _guarded(self, tick: Callable[[], None]) -> None:
        """Run one tick; nothing it raises may end the loop."""
        try:
            tick()
        except Exception as exc:
            log.error("%s failed: %s", tick.__name__, _describe(exc))

    def run_forever(self, sleep=time.sleep, monotonic=time.monotonic, max_iterations: int | None = None) -> None:
        log.info("vpn-agent starting: endpoint %s, certNotAfter %d", self.endpoint, self.cert_not_after)
        next_poll = next_report = monotonic()
        iterations = 0
        while max_iterations is None or iterations < max_iterations:
            iterations += 1
            now = monotonic()
            if now >= next_poll:
                self._guarded(self.tick_poll)
                next_poll = now + POLL_SECONDS
            if now >= next_report:
                self._guarded(self.tick_report)
                self._guarded(self.tick_dns)
                next_report = now + REPORT_SECONDS
            sleep(1)


def parse_not_after(text: str) -> int:
    """Parse openssl's `notAfter=Nov 25 12:00:00 2027 GMT` into epoch seconds."""
    _, sep, value = text.strip().partition("notAfter=")
    if not sep:
        raise ValueError("no notAfter line")
    return calendar.timegm(datetime.strptime(value.strip(), "%b %d %H:%M:%S %Y GMT").timetuple())


def cert_not_after(path: str) -> int:
    out = subprocess.run(
        ["openssl", "x509", "-enddate", "-noout", "-in", path],
        check=True,
        capture_output=True,
        text=True,
    ).stdout
    return parse_not_after(out)


def public_ip() -> str:
    with urllib.request.urlopen("https://checkip.amazonaws.com", timeout=10) as resp:
        body = resp.read().decode().strip()
    return str(ipaddress.IPv4Address(body))


def _run(argv: list[str]) -> str:
    return subprocess.run(argv, check=True, capture_output=True, text=True).stdout


def main() -> None:
    import boto3

    logging.basicConfig(stream=sys.stdout, level=logging.INFO, format="%(levelname)s %(message)s")
    table = boto3.resource("dynamodb", region_name="us-east-1").Table("bgm-looper-vpn")
    agent = Agent(
        table,
        _run,
        clock=lambda: int(time.time()),
        endpoint=f"{public_ip()}:51820",
        cert_not_after=cert_not_after(CERT_PATH),
    )
    agent.run_forever()


if __name__ == "__main__":
    main()
