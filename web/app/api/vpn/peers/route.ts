import { NextResponse } from "next/server";
import { parseBody, withStore } from "@/lib/vpn/api";
import { addPeer, peerInputSchema, VpnError, type ServerReport } from "@/lib/vpn/model";
import { mutateDesired } from "@/lib/vpn/store";

export function POST(request: Request) {
  return withStore(async (store) => {
    const { name, publicKey } = await parseBody(request, peerInputSchema);
    const id = crypto.randomUUID();
    const now = Math.floor(Date.now() / 1000);
    // The report the successful attempt read; the client builds the config from it (#642).
    let server: ServerReport | null = null;
    const desired = await mutateDesired(store, (d, s) => {
      server = s;
      return addPeer(d, { id, name, publicKey, now }, s?.publicKey);
    });
    const peer = desired.peers.find((p) => p.id === id);
    if (!peer) throw new VpnError("conflict");
    return NextResponse.json({ desired, peer, server }, { status: 201 });
  });
}
