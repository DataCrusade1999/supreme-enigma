import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { DnsDashboard } from "./DnsDashboard";
import type { DnsReport } from "../../lib/dns/model";
import { getDnsStore } from "../../lib/dns/store";
import type { ServerReport } from "../../lib/vpn/model";

const now = () => Math.floor(Date.now() / 1000);
const HOST = "exampleexample0000.dns.ashutosh-pandey.com";

// The memory store's fresh sample, the same one e2e sees.
async function sample(over: Partial<DnsReport> = {}): Promise<DnsReport> {
  const base = await getDnsStore({ AUTHZ_MODE: "local" } as unknown as NodeJS.ProcessEnv)!.read();
  return { ...base!, ...over };
}
function server(over: Partial<ServerReport> = {}): ServerReport {
  return {
    pk: "server", publicKey: btoa("s".repeat(32)), endpoint: "1.2.3.4:51820", appliedVersion: 1,
    lastSeen: now(), certNotAfter: now() + 90 * 86400, error: null,
    peers: { [btoa("p".repeat(32))]: { latestHandshake: now() - 120, rxBytes: 2048, txBytes: 4096 } },
    ...over,
  };
}
const json = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));

const section = (name: string) => within(screen.getByRole("region", { name }));

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("DnsDashboard", () => {
  it("says when the data is a sample, and only then", async () => {
    const dns = await sample();
    fetchMock.mockImplementation(() => json({ dns, server: server() }));
    const { rerender } = render(<DnsDashboard sample />);
    expect(await screen.findByText(/^Sample data/)).toBeInTheDocument();
    // A made-up hostname would cut off the phone it was entered on.
    expect(await screen.findByText("Set up a phone from the live site.")).toBeInTheDocument();
    expect(screen.queryByText(HOST)).not.toBeInTheDocument();
    rerender(<DnsDashboard />);
    expect(screen.queryByText(/^Sample data/)).not.toBeInTheDocument();
    expect(screen.getByText(HOST)).toBeInTheDocument();
  });

  it("shows the fresh sample: hostname, blocked share, Pi-hole on, top blocked domain", async () => {
    const dns = await sample();
    fetchMock.mockImplementation(() => json({ dns, server: server() }));
    render(<DnsDashboard />);
    expect(await screen.findByText(HOST)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/dns");
    // 1134 of 4200.
    expect(section("Last 24 hours").getByText("27%")).toBeInTheDocument();
    expect(screen.getByText(/Pi-hole on/)).toBeInTheDocument();
    expect(screen.getByRole("rowheader", { name: "ads.example.com" })).toBeInTheDocument();
    expect(screen.getByText("8.2 ms")).toBeInTheDocument();
    expect(screen.getByRole("figure", { name: "Queries and blocked, last 24 hours" })).toBeInTheDocument();
    expect(screen.queryByText(/old/)).not.toBeInTheDocument();
  });

  it("splits the queries into blocked, cached and looked up", async () => {
    const dns = await sample();
    fetchMock.mockImplementation(() => json({ dns, server: server() }));
    render(<DnsDashboard />);
    const share = within(await screen.findByRole("region", { name: "Where the answers came from" }));
    const row = (name: string) => share.getByRole("rowheader", { name, hidden: true }).closest("tr")!;
    expect(row("Blocked")).toHaveTextContent("1,134");
    expect(row("From cache")).toHaveTextContent("1,500");
    // 4200 less the other two.
    expect(row("Looked up")).toHaveTextContent("1,566");
  });

  it("draws no share of a day without queries", async () => {
    const base = await sample();
    const pihole = { ...base.pihole!, queries24h: 0, blocked24h: 0, cached24h: 0, topBlocked: [] };
    fetchMock.mockImplementation(() => json({ dns: { ...base, pihole }, server: server() }));
    render(<DnsDashboard />);
    expect(await screen.findByText("Nothing asked in the last 24 hours.")).toBeInTheDocument();
  });

  it("lists VPN devices by name and address, as /tools/vpn does", async () => {
    const dns = await sample();
    const peers = [
      { name: "Pixel", address: "10.66.66.2", publicKey: btoa("p".repeat(32)) },
      { name: "Laptop", address: "10.66.66.3", publicKey: btoa("l".repeat(32)) },
    ];
    fetchMock.mockImplementation(() => json({ dns, server: server(), peers }));
    render(<DnsDashboard />);
    const vpn = within(await screen.findByRole("region", { name: "VPN" }));
    // The chart has its own list of names, so the row is found by its address.
    const pixel = vpn.getByText(/10\.66\.66\.2/).closest("li")!;
    expect(pixel).toHaveTextContent("Pixel");
    expect(pixel).toHaveTextContent("2 min ago");
    const traffic = vpn.getByRole("rowheader", { name: "Pixel", hidden: true }).closest("tr")!;
    expect(traffic).toHaveTextContent("2.0 KB");
    expect(traffic).toHaveTextContent("4.0 KB");
    // Never connected, so not in the chart.
    const laptop = vpn.getByText("Laptop").closest("li")!;
    expect(laptop).toHaveTextContent("10.66.66.3");
    expect(laptop).toHaveTextContent("never");
  });

  it("says expired for past TLS and VM certificates, never negative days", async () => {
    const dns = await sample({ tlsNotAfter: now() - 3 * 86400 });
    fetchMock.mockImplementation(() => json({ dns, server: server({ certNotAfter: now() - 86400 }), peers: [] }));
    render(<DnsDashboard />);
    expect(await screen.findAllByText("expired")).toHaveLength(2);
    expect(screen.queryByText(/-\d+ days/)).not.toBeInTheDocument();
  });

  it("shows outbound traffic in decimal units against the 10 TB allowance", async () => {
    const base = await sample();
    fetchMock.mockImplementation(() => json({ dns: { ...base, vm: { ...base.vm, txBytesMonth: 8_381_900_000_000 } }, server: server(), peers: [] }));
    render(<DnsDashboard />);
    expect(await screen.findByText("8.38 TB of 10 TB (84%)")).toBeInTheDocument();
    cleanup();
    fetchMock.mockImplementation(() => json({ dns: base, server: server(), peers: [] }));
    render(<DnsDashboard />);
    expect(await screen.findByText("2.5 GB of 10 TB (0.0%)")).toBeInTheDocument();
  });

  it("calls out the Quad9 backup", async () => {
    const dns = await sample({ upstream: "quad9" });
    fetchMock.mockImplementation(() => json({ dns, server: server() }));
    render(<DnsDashboard />);
    expect(await screen.findByText("Backup: Quad9")).toBeInTheDocument();
  });

  it("labels a stale report and marks its numbers as old", async () => {
    const dns = await sample({ collectedAt: now() - 1200 });
    fetchMock.mockImplementation(() => json({ dns, server: server() }));
    render(<DnsDashboard />);
    expect(await screen.findByText("Last report 20 min ago")).toBeInTheDocument();
    expect(screen.getByText(/The VM has stopped reporting, so the numbers below are old\./)).toBeInTheDocument();
  });

  it("keeps the report ageing, and marks it stale, while polls fail", async () => {
    // Only the interval and the clock are faked, so findBy* keeps its real setTimeout.
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    try {
      vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
      const dns = await sample({ collectedAt: now() });
      fetchMock.mockImplementation(() => json({ dns, server: server() }));
      render(<DnsDashboard />);
      expect(await screen.findByText(/^Last report/)).toBeInTheDocument();

      fetchMock.mockImplementation(() => json({ error: "unavailable" }, 503));
      await act(() => vi.advanceTimersByTimeAsync(20 * 60_000));
      expect(await screen.findByText("Last report 20 min ago")).toBeInTheDocument();
      expect(screen.getByText(/The VM has stopped reporting, so the numbers below are old\./)).toBeInTheDocument();
      expect(screen.getByRole("alert")).toHaveTextContent("Couldn't load the DNS state.");
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows the empty state, not zeros, when the VM has never reported", async () => {
    fetchMock.mockImplementation(() => json({ dns: null, server: null }));
    render(<DnsDashboard />);
    expect(await screen.findByText("The VM hasn't reported DNS numbers yet.")).toBeInTheDocument();
    expect(screen.queryByText(/^0/)).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Last 24 hours" })).not.toBeInTheDocument();
  });

  it("says the Pi-hole numbers include the health probe", async () => {
    const dns = await sample();
    fetchMock.mockImplementation(() => json({ dns, server: server() }));
    render(<DnsDashboard />);
    const note = "Includes the health probe: about 576 queries a day, half of them ad.doubleclick.net.";
    const day = await screen.findByRole("region", { name: "Last 24 hours" });
    expect(day).toHaveTextContent(note);
    expect(screen.getByRole("region", { name: "Top blocked" })).toHaveTextContent(note);
  });

  it("says Pi-hole is off instead of showing zeros", async () => {
    const dns = await sample({ mode: "fallback", pihole: null });
    fetchMock.mockImplementation(() => json({ dns, server: server() }));
    render(<DnsDashboard />);
    expect((await screen.findAllByText(/Pi-hole is off/)).length).toBeGreaterThan(0);
    expect(screen.queryByText("0%")).not.toBeInTheDocument();
    expect(screen.queryByText("ads.example.com")).not.toBeInTheDocument();
  });

  it("copies the hostname", async () => {
    const user = userEvent.setup();
    // user-event installs its own clipboard in setup(), so spy after it.
    const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
    const dns = await sample();
    fetchMock.mockImplementation(() => json({ dns, server: server() }));
    render(<DnsDashboard />);
    await user.click(await screen.findByRole("button", { name: "Copy hostname" }));
    expect(writeText).toHaveBeenCalledWith(HOST);
    expect(await screen.findByRole("status")).toHaveTextContent("Copied");
  });

  it("shows no chart axis for an empty history, and switches to 7 days", async () => {
    const empty = { start: 0, step: 600, queries: [], blocked: [] };
    const dns = await sample({ history: { tenMin: empty, hourly: (await sample()).history.hourly } });
    fetchMock.mockImplementation(() => json({ dns, server: server() }));
    const user = userEvent.setup();
    render(<DnsDashboard />);
    expect(await screen.findByText("No query history yet.")).toBeInTheDocument();
    expect(screen.queryByText(/1970/)).not.toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "7 days" }));
    expect(screen.getByRole("radio", { name: "7 days" })).toBeChecked();
    expect(screen.getByRole("figure", { name: "Queries and blocked, last 7 days" })).toBeInTheDocument();
  });

  it("shows an error when DNS isn't configured", async () => {
    fetchMock.mockImplementation(() => json({ error: "not_configured" }, 503));
    render(<DnsDashboard />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load the DNS state. It isn't set up on this site.");
  });

  it("offers to sign in again when the session has ended", async () => {
    fetchMock.mockImplementation(() => json({ error: "unauthorized" }, 401));
    render(<DnsDashboard />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load the DNS state. You've been signed out. Sign in again");
    expect(screen.getByRole("link", { name: "Sign in again" })).toBeInTheDocument();
  });
});
