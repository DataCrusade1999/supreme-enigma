import { describe, expect, it } from "vitest";
import { dnsStatus, percent, type DnsReport } from "./model";

const at = (collectedAt: number) => ({ collectedAt }) as DnsReport;

describe("dnsStatus", () => {
  it("is missing without a report", () => {
    expect(dnsStatus(null, 1_000_000)).toBe("missing");
  });

  it("is fresh at 899 s and stale at 901 s", () => {
    expect(dnsStatus(at(1_000_000 - 899), 1_000_000)).toBe("fresh");
    expect(dnsStatus(at(1_000_000 - 900), 1_000_000)).toBe("fresh");
    expect(dnsStatus(at(1_000_000 - 901), 1_000_000)).toBe("stale");
  });
});

describe("percent", () => {
  it("handles an empty whole", () => {
    expect(percent(0, 0)).toBe("0%");
  });

  it("uses whole numbers from 10 % and one decimal below", () => {
    expect(percent(27, 100)).toBe("27%");
    expect(percent(5, 1000)).toBe("0.5%");
    expect(percent(9, 100)).toBe("9.0%");
    expect(percent(1, 3)).toBe("33%");
  });

  it("says 10% for a share that rounds up to 10", () => {
    expect(percent(999, 10000)).toBe("10%");
    expect(percent(994, 10000)).toBe("9.9%");
  });
});
