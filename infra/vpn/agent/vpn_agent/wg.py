"""Parsing `wg show wg0 dump` and diffing it against the desired peers."""

from dataclasses import dataclass

from .peers import Peer


@dataclass(frozen=True)
class Stats:
    latest_handshake: int
    rx_bytes: int
    tx_bytes: int


def parse_dump(text: str) -> tuple[str, dict[str, tuple[str, Stats]]]:
    """Return (server_public_key, {public_key: (allowed_ips, stats)}).

    The first line is `private-key public-key listen-port fwmark`; the private
    key is discarded and never returned.
    """
    lines = [line for line in text.splitlines() if line]
    server_public = lines[0].split("\t")[1]
    peers: dict[str, tuple[str, Stats]] = {}
    for line in lines[1:]:
        f = line.split("\t")
        peers[f[0]] = (f[3], Stats(int(f[4]), int(f[5]), int(f[6])))
    return server_public, peers


def plan_changes(current: dict[str, str], desired: list[Peer]) -> list[list[str]]:
    """Return `wg set` argv lists: removals first, then additions and changes."""
    want = {p.public_key: f"{p.address}/32" for p in desired}
    plan = [["wg", "set", "wg0", "peer", key, "remove"] for key in current if key not in want]
    for key, ips in want.items():
        if current.get(key) != ips:
            plan.append(["wg", "set", "wg0", "peer", key, "allowed-ips", ips])
    return plan
