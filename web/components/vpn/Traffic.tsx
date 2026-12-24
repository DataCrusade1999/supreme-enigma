import { CompareBar } from "@datacrusade1999/riso-tape/react";
import { bytes } from "../../lib/format";
import type { ServerReport } from "../../lib/vpn/model";

/** What `/api/dns` sends of a VPN peer, and all this chart needs of one. */
export type NamedPeer = { name: string; address: string; publicKey: string };

/** The devices the server has seen. One that never connected has no numbers. */
export function trafficRows(peers: NamedPeer[], server: ServerReport | null) {
  return peers.flatMap(({ name, address, publicKey }) => {
    const seen = server?.peers?.[publicKey];
    // The chart tells its rows apart by label, and two devices may share a name.
    const label = peers.filter((p) => p.name === name).length > 1 ? `${name} (${address})` : name;
    return seen ? [{ label, slot: "plain" as const, before: seen.rxBytes, after: seen.txBytes }] : [];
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
