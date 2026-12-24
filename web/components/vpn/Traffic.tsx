import { CompareBar } from "@datacrusade1999/riso-tape/react";
import { bytes } from "../../lib/format";
import type { ServerReport } from "../../lib/vpn/model";

/** What `/api/dns` sends of a VPN peer, and all this chart needs of one. */
export type NamedPeer = { name: string; address: string; publicKey: string };

/** The devices the server has seen. One that never connected has no numbers. */
export function trafficRows(peers: NamedPeer[], server: ServerReport | null) {
  return peers.flatMap(({ name, publicKey }) => {
    const seen = server?.peers?.[publicKey];
    return seen ? [{ label: name, slot: "plain" as const, before: seen.rxBytes, after: seen.txBytes }] : [];
  });
}

export function Traffic({ rows }: { rows: ReturnType<typeof trafficRows> }) {
  return (
    <CompareBar
      title="Received and sent by each device"
      beforeLabel="Received"
      afterLabel="Sent"
      groupLabel="Device"
      formatValue={bytes}
      rows={rows}
    />
  );
}
