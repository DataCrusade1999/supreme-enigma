import { beforeEach, describe, expect, it } from "vitest";
import { GET } from "./route";
import { DEFAULT_DESIRED } from "@/lib/vpn/model";
import { getVpnStore, resetMemoryVpnStore } from "@/lib/vpn/store";

beforeEach(() => {
  process.env.AUTHZ_MODE = "local";
  delete process.env.VERCEL;
  delete process.env.VPN_TABLE_NAME;
  delete process.env.DNS_TABLE_NAME;
  resetMemoryVpnStore();
});

describe("GET /api/dns", () => {
  it("returns the dns report and the server report from the memory stores", async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.dns.pk).toBe("dns");
    expect(body.server.pk).toBe("server");
    expect(body.peers).toEqual([]);
  });

  it("returns each desired peer's name, address and public key, and nothing else from desired", async () => {
    const key = btoa("p".repeat(32));
    const peer = { id: "p1", name: "Pixel", publicKey: key, address: "10.66.66.2", createdAt: 1, settingsVersion: 1 };
    await getVpnStore()!.writeDesired({ ...DEFAULT_DESIRED, version: 1, peers: [peer] }, 0);
    const body = await (await GET()).json();
    expect(Object.keys(body).sort()).toEqual(["dns", "peers", "server"]);
    expect(body.peers).toEqual([{ name: "Pixel", address: "10.66.66.2", publicKey: key }]);
  });

  it("answers 503 not_configured when no store is configured", async () => {
    process.env.VERCEL = "1";
    const res = await GET();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "not_configured" });
  });
});
