from vpn_agent.peers import Peer
from vpn_agent.wg import Stats, parse_dump, plan_changes

PRIV = "PRIVATEKEYPRIVATEKEYPRIVATEKEYPRIVATEKEY0="
SRV = "SERVERPUBSERVERPUBSERVERPUBSERVERPUBSERV0="
A = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="
B = "BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB="
C = "CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC="


def test_parse_dump():
    text = (
        f"{PRIV}\t{SRV}\t51820\toff\n"
        f"{A}\t(none)\t1.2.3.4:5555\t10.66.66.2/32\t1732790000\t1024\t2048\t25\n"
        f"{B}\t(none)\t(none)\t10.66.66.3/32\t0\t0\t0\toff\n"
    )
    srv, peers = parse_dump(text)
    assert srv == SRV
    assert peers == {
        A: ("10.66.66.2/32", Stats(1732790000, 1024, 2048)),
        B: ("10.66.66.3/32", Stats(0, 0, 0)),
    }
    flat = [srv, *peers] + [v for ips, s in peers.values() for v in (ips, *vars(s).values())]
    assert PRIV not in flat
    assert PRIV not in repr((srv, peers))


def test_parse_dump_no_peers():
    assert parse_dump(f"{PRIV}\t{SRV}\t51820\toff\n") == (SRV, {})


def cmd(key, ips):
    return ["wg", "set", "wg0", "peer", key, "allowed-ips", ips]


def test_plan_changes_adds_removes_and_changes():
    current = {A: "10.66.66.2/32", B: "10.66.66.3/32", C: "10.66.66.9/32"}
    desired = [Peer(A, "10.66.66.2"), Peer(B, "10.66.66.4"), Peer("D" * 43 + "=", "10.66.66.5")]
    plan = plan_changes(current, desired)
    assert plan == [
        ["wg", "set", "wg0", "peer", C, "remove"],
        cmd(B, "10.66.66.4/32"),
        cmd("D" * 43 + "=", "10.66.66.5/32"),
    ]


def test_plan_changes_restores_all_after_reboot():
    plan = plan_changes({}, [Peer(A, "10.66.66.2"), Peer(B, "10.66.66.3")])
    assert plan == [cmd(A, "10.66.66.2/32"), cmd(B, "10.66.66.3/32")]


def test_plan_changes_noop_when_equal():
    assert plan_changes({A: "10.66.66.2/32"}, [Peer(A, "10.66.66.2")]) == []
