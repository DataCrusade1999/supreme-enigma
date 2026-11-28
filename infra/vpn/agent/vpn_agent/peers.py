"""Validation of the `desired` item the agent reads from DynamoDB."""

import base64
import binascii
import ipaddress
import re
from dataclasses import dataclass
from decimal import Decimal

SUBNET = ipaddress.IPv4Network("10.66.66.0/24")
SERVER_ADDRESS = ipaddress.IPv4Address("10.66.66.1")
MAX_PEERS = 253
_KEY_RE = re.compile(r"[A-Za-z0-9+/]{43}=")


class InvalidDesired(ValueError):
    pass


@dataclass(frozen=True)
class Peer:
    public_key: str
    address: str


def _version(raw) -> int:
    if isinstance(raw, bool) or not isinstance(raw, (int, Decimal)):
        raise InvalidDesired("version is not a number")
    if isinstance(raw, Decimal) and not raw.is_finite():
        raise InvalidDesired("version is not finite")
    if raw != int(raw) or raw < 0:
        raise InvalidDesired("version is not a non-negative integer")
    return int(raw)


def _key(raw) -> bytes:
    if not isinstance(raw, str) or not _KEY_RE.fullmatch(raw):
        raise InvalidDesired("publicKey is not a 44-character base64 string")
    try:
        decoded = base64.b64decode(raw, validate=True)
    except (binascii.Error, ValueError):
        raise InvalidDesired("publicKey is not valid base64") from None
    if len(decoded) != 32 or base64.b64encode(decoded).decode() != raw:
        raise InvalidDesired("publicKey is not a canonical 32-byte key")
    return decoded


def _address(raw) -> ipaddress.IPv4Address:
    if not isinstance(raw, str):
        raise InvalidDesired("address is not a string")
    try:
        addr = ipaddress.IPv4Address(raw)
    except ValueError:
        raise InvalidDesired("address is not an IPv4 address") from None
    if str(addr) != raw:
        raise InvalidDesired("address is not in canonical form")
    if addr not in SUBNET or addr == SERVER_ADDRESS or addr in (SUBNET.network_address, SUBNET.broadcast_address):
        raise InvalidDesired("address is outside the peer range")
    return addr


def validate_desired(item) -> tuple[int, list[Peer]]:
    """Return (version, peers). A missing item (None or {}) is version 0, no peers."""
    if item is None:
        item = {}
    if not isinstance(item, dict):
        raise InvalidDesired("desired item is not a mapping")
    version = _version(item.get("version", 0))
    raw_peers = item.get("peers", [])
    if not isinstance(raw_peers, list):
        raise InvalidDesired("peers is not a list")
    if len(raw_peers) > MAX_PEERS:
        raise InvalidDesired(f"too many peers: {len(raw_peers)} > {MAX_PEERS}")
    peers: list[Peer] = []
    keys: set[bytes] = set()
    addresses: set[ipaddress.IPv4Address] = set()
    for raw in raw_peers:
        if not isinstance(raw, dict):
            raise InvalidDesired("peer is not a mapping")
        key = _key(raw.get("publicKey"))
        addr = _address(raw.get("address"))
        if key in keys:
            raise InvalidDesired("duplicate publicKey")
        if addr in addresses:
            raise InvalidDesired("duplicate address")
        keys.add(key)
        addresses.add(addr)
        peers.append(Peer(raw["publicKey"], str(addr)))
    return version, peers
