import base64
from decimal import Decimal

import pytest

from vpn_agent.peers import InvalidDesired, Peer, validate_desired


def key(n: int) -> str:
    return base64.b64encode(bytes([n]) * 32).decode()


def peer(n: int, **over):
    p = {"id": f"p{n}", "name": f"n{n}", "publicKey": key(n), "address": f"10.66.66.{n + 1}"}
    p.update(over)
    return p


def item(peers, version=Decimal(3)):
    return {"pk": "desired", "version": version, "settings": {"x": 1}, "peers": peers}


def test_accepts_valid_desired():
    v, peers = validate_desired(item([peer(1), peer(2)]))
    assert v == 3 and type(v) is int
    assert peers == [Peer(key(1), "10.66.66.2"), Peer(key(2), "10.66.66.3")]


@pytest.mark.parametrize("missing", [None, {}])
def test_missing_item_is_version_0_no_peers(missing):
    assert validate_desired(missing) == (0, [])


def test_accepts_int_version_and_missing_peers():
    assert validate_desired({"version": 5}) == (5, [])


@pytest.mark.parametrize(
    "bad",
    [
        peer(1, publicKey=key(1) + "\nPostUp = id"),
        peer(1, publicKey=key(1) + "\n"),
        peer(1, publicKey="A" * 43),
        peer(1, publicKey="A" * 43 + "B"),  # 44 chars but no "=" padding: fails the regex
        peer(1, publicKey="A" * 42 + "B="),  # passes regex, decodes to 32 bytes; non-zero padding bits fail only the round-trip
        peer(1, address="10.66.66.2/32, 0.0.0.0/0"),
        peer(1, address="10.66.66.1"),
        peer(1, address="10.66.66.255"),
        peer(1, address="10.66.66.0"),
        peer(1, address="10.66.67.2"),
        peer(1, address="10.66.66.02"),
    ],
)
def test_refuses_injection_and_route_widening(bad):
    with pytest.raises(InvalidDesired):
        validate_desired(item([bad]))


def test_refuses_duplicate_key_and_address():
    with pytest.raises(InvalidDesired):
        validate_desired(item([peer(1), peer(2, publicKey=key(1))]))
    with pytest.raises(InvalidDesired):
        validate_desired(item([peer(1), peer(2, address="10.66.66.2")]))


def test_refuses_too_many_peers():
    peers = [{"publicKey": "!", "address": "x"}] * 254  # count checked before per-peer work
    with pytest.raises(InvalidDesired, match="too many"):
        validate_desired(item(peers))


def test_accepts_253_peers():
    peers = [
        {"publicKey": base64.b64encode(i.to_bytes(32, "big")).decode(), "address": f"10.66.66.{i + 2}"}
        for i in range(253)
    ]
    assert len(validate_desired(item(peers))[1]) == 253


@pytest.mark.parametrize(
    "bad_item",
    [
        item("notalist"),
        item({"a": 1}),
        item(None),
        item([None]),
        item(["x"]),
        item([{"address": "10.66.66.2"}]),
        item([{"publicKey": key(1)}]),
        item([peer(1, publicKey=b"x" * 44)]),
        item([peer(1, publicKey=None)]),
        item([peer(1, address=b"10.66.66.2")]),
        item([peer(1, address=None)]),
        item([peer(1, address=5)]),
        item([peer(1, address="10.66.66")]),
        item([peer(1, publicKey="!" * 44)]),
        item([peer(1)], version=True),
        item([peer(1)], version=Decimal("1.5")),
        item([peer(1)], version=-1),
        item([peer(1)], version="3"),
        item([peer(1)], version=1.0),
        item([peer(1)], version=None),
        item([peer(1)], version=Decimal("NaN")),
        item([peer(1)], version=Decimal("Infinity")),
    ],
)
def test_malformed_shapes_raise_invalid_desired(bad_item):
    with pytest.raises(InvalidDesired):
        validate_desired(bad_item)


def test_non_dict_item_raises():
    with pytest.raises(InvalidDesired):
        validate_desired([])
