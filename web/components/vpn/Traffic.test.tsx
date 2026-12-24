import { expect, it } from "vitest";
import type { ServerReport } from "../../lib/vpn/model";
import { trafficRows } from "./Traffic";

const peer = (name: string, n: number) => ({ name, address: `10.66.66.${n}`, publicKey: `key-${n}` });
const seen = { latestHandshake: 1, rxBytes: 1, txBytes: 2 };

it("tells devices with the same name apart by address, and leaves out one never seen", () => {
  const server = { peers: { "key-2": seen, "key-3": seen, "key-4": seen } } as unknown as ServerReport;
  const rows = trafficRows([peer("Phone", 2), peer("Phone", 3), peer("Laptop", 4), peer("Tablet", 5)], server);
  expect(rows.map((row) => row.label)).toEqual(["Phone (10.66.66.2)", "Phone (10.66.66.3)", "Laptop"]);
});
