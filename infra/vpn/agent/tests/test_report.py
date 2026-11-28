import json

from vpn_agent.report import server_item
from vpn_agent.wg import Stats

PRIV = "PRIVATEKEYPRIVATEKEYPRIVATEKEYPRIVATEKEY0="
SRV = "SERVERPUBSERVERPUBSERVERPUBSERVERPUBSERV0="
A = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="


def make(**over):
    args = dict(
        server_public_key=SRV,
        endpoint="1.2.3.4:51820",
        applied_version=3,
        now=1732790000,
        cert_not_after=1800000000,
        error=None,
        stats={A: Stats(1732789990, 10, 20)},
    )
    args.update(over)
    return server_item(**args)


def test_report_shape():
    assert make() == {
        "pk": "server",
        "publicKey": SRV,
        "endpoint": "1.2.3.4:51820",
        "appliedVersion": 3,
        "lastSeen": 1732790000,
        "certNotAfter": 1800000000,
        "error": None,
        "peers": {A: {"latestHandshake": 1732789990, "rxBytes": 10, "txBytes": 20}},
    }


def test_report_includes_cert_not_after():
    assert make(cert_not_after=1893456000)["certNotAfter"] == 1893456000


def test_report_carries_error_text():
    assert make(error="apply failed: x")["error"] == "apply failed: x"


def test_report_never_contains_private_key():
    assert PRIV not in json.dumps(make())


def test_report_numbers_are_plain_ints():
    item = make()
    values = [item["appliedVersion"], item["lastSeen"], item["certNotAfter"], *item["peers"][A].values()]
    assert all(type(v) is int for v in values)
