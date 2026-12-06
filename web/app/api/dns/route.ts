import { NextResponse } from "next/server";
import { getDnsStore } from "@/lib/dns/store";
import { respond } from "@/lib/vpn/api";
import { getVpnStore } from "@/lib/vpn/store";

export function GET() {
  return respond(async () => {
    const dnsStore = getDnsStore();
    const vpnStore = getVpnStore();
    if (dnsStore === null || vpnStore === null) {
      return NextResponse.json({ error: "not_configured" }, { status: 503 });
    }
    const [dns, { desired, server }] = await Promise.all([dnsStore.read(), vpnStore.read()]);
    // Only what the page needs to name devices; nothing else from desired.
    const peers = desired.peers.map(({ name, address, publicKey }) => ({ name, address, publicKey }));
    return NextResponse.json({ dns, server, peers });
  });
}
