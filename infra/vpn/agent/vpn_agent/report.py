"""The `server` item the agent writes for the dashboard."""

from .wg import Stats


def server_item(
    *,
    server_public_key: str,
    endpoint: str,
    applied_version: int,
    now: int,
    cert_not_after: int,
    error: str | None,
    stats: dict[str, Stats],
) -> dict:
    return {
        "pk": "server",
        "publicKey": server_public_key,
        "endpoint": endpoint,
        "appliedVersion": int(applied_version),
        "lastSeen": int(now),
        "certNotAfter": int(cert_not_after),
        "error": error,
        "peers": {
            key: {
                "latestHandshake": int(s.latest_handshake),
                "rxBytes": int(s.rx_bytes),
                "txBytes": int(s.tx_bytes),
            }
            for key, s in stats.items()
        },
    }
