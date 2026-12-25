import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("qrcode", () => ({ default: { toCanvas: vi.fn().mockResolvedValue(undefined) } }));

import { VpnDashboard } from "./VpnDashboard";
import type { Desired, ServerReport } from "../../lib/vpn/model";

const now = () => Math.floor(Date.now() / 1000);
const KEY = btoa("a".repeat(32));

function desired(over: Partial<Desired> = {}): Desired {
  return {
    pk: "desired", version: 1, settingsVersion: 1,
    settings: { dns: ["1.1.1.1"], tunnel: "full", cidrs: [] },
    peers: [], ...over,
  };
}
function server(over: Partial<ServerReport> = {}): ServerReport {
  return {
    pk: "server", publicKey: KEY, endpoint: "1.2.3.4:51820", appliedVersion: 1,
    lastSeen: now(), certNotAfter: now() + 90 * 86400, error: null, peers: {}, ...over,
  };
}
const json = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  URL.createObjectURL = vi.fn(() => "blob:test");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("VpnDashboard", () => {
  it("says when the data is a sample, and only then", async () => {
    fetchMock.mockImplementation(() => json({ desired: desired(), server: server() }));
    const { rerender } = render(<VpnDashboard sample />);
    expect(await screen.findByText(/^Sample data/)).toBeInTheDocument();
    rerender(<VpnDashboard />);
    expect(screen.queryByText(/^Sample data/)).not.toBeInTheDocument();
  });

  it("changes nothing on sample data", async () => {
    const peers = [{ id: "p1", name: "Pixel", publicKey: KEY, address: "10.66.66.2", createdAt: 1, settingsVersion: 1 }];
    fetchMock.mockImplementation(() => json({ desired: desired({ peers }), server: server() }));
    render(<VpnDashboard sample />);
    await userEvent.type(await screen.findByLabelText("Name"), "Laptop{Enter}");
    for (const name of ["Add peer", "Re-issue Pixel", "Remove Pixel", "Save settings"]) {
      expect(screen.getByRole("button", { name })).toHaveAttribute("aria-disabled", "true");
    }
    expect(fetchMock.mock.calls.filter(([, i]) => i?.method)).toHaveLength(0);
  });

  it("disables Add peer until the server has reported", async () => {
    const peers = [{ id: "p1", name: "Pixel", publicKey: KEY, address: "10.66.66.2", createdAt: 1, settingsVersion: 1 }];
    fetchMock.mockImplementation(() => json({ desired: desired({ peers }), server: null }));
    render(<VpnDashboard />);
    expect(await screen.findByText(/The VPN server hasn't reported yet/)).toBeInTheDocument();
    // A name is typed so the empty-name rule can't be what disables the button.
    await userEvent.type(screen.getByLabelText("Name"), "Laptop");
    expect(screen.getByRole("button", { name: "Add peer" })).toHaveAttribute("aria-disabled", "true");
    // Enter in the field gets past a disabled button.
    await userEvent.type(screen.getByLabelText("Name"), "{Enter}");
    expect(fetchMock.mock.calls.filter(([, i]) => i?.method === "POST")).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Re-issue Pixel" })).toHaveAttribute("aria-disabled", "true");
  });

  it("after adding, shows the QR and .conf once and never posts the private key", async () => {
    const user = userEvent.setup();
    const peer = { id: "p1", name: "Pixel", publicKey: "", address: "10.66.66.2", createdAt: 1, settingsVersion: 1 };
    fetchMock.mockImplementation((url: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        const body = JSON.parse(String(init.body));
        const p = { ...peer, publicKey: body.publicKey };
        return json({ desired: desired({ peers: [p] }), peer: p }, 201);
      }
      return json({ desired: desired(), server: server() });
    });
    const { container } = render(<VpnDashboard />);
    await user.type(await screen.findByLabelText("Name"), "Pixel");
    await waitFor(() => expect(screen.getByRole("button", { name: "Add peer" })).not.toHaveAttribute("aria-disabled", "true"));
    await user.click(screen.getByRole("button", { name: "Add peer" }));

    const dialog = await screen.findByRole("dialog");
    expect(dialog.querySelector("canvas")).not.toBeNull();
    expect(within(dialog).getByRole("link", { name: "Download .conf" })).toBeInTheDocument();

    const post = fetchMock.mock.calls.find(([, i]) => i?.method === "POST")!;
    const sent = JSON.parse(String(post[1].body));
    expect(Object.keys(sent).sort()).toEqual(["name", "publicKey"]);
    expect(post[0]).toBe("/api/vpn/peers");

    // The config text carries the private key; read it from the blob, then check it is gone after close.
    const blob = (URL.createObjectURL as ReturnType<typeof vi.fn>).mock.calls[0][0] as Blob;
    const text = await blob.text();
    const priv = /PrivateKey = (\S+)/.exec(text)![1];
    expect(container.textContent).not.toContain(priv);

    // A stray click beside the dialog, or Escape, must not lose a key that can't be shown again.
    await user.click(document.querySelector(".rt-dialog__scrim")!);
    await user.keyboard("{Escape}");
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("link", { name: "Download .conf" })).toBeNull();
    expect(document.body.innerHTML).not.toContain(priv);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:test");
  });

  it("says in words why a change was refused", async () => {
    const user = userEvent.setup();
    fetchMock.mockImplementation((_url: string, init?: RequestInit) =>
      init?.method === "POST" ? json({ error: "unauthorized" }, 401) : json({ desired: desired(), server: server() }),
    );
    render(<VpnDashboard />);
    await user.type(await screen.findByLabelText("Name"), "Pixel{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent("You've been signed out. Sign in again");
    expect(screen.getByRole("link", { name: "Sign in again" })).toBeInTheDocument();
  });

  it.each([
    ["full", 409, "Every address on the VPN is taken."],
    ["internal", 500, "The change failed."],
  ])("says %s in words", async (error, status, text) => {
    const user = userEvent.setup();
    fetchMock.mockImplementation((_url: string, init?: RequestInit) =>
      init?.method === "POST" ? json({ error }, status) : json({ desired: desired(), server: server() }),
    );
    render(<VpnDashboard />);
    await user.type(await screen.findByLabelText("Name"), "Pixel{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent(text);
  });

  it("says why the state can't be loaded, until a poll succeeds", async () => {
    vi.useFakeTimers();
    try {
      fetchMock.mockImplementation(() => json({ error: "unauthorized" }, 401));
      render(<VpnDashboard />);
      await act(() => vi.advanceTimersByTimeAsync(0));
      expect(screen.getByRole("alert")).toHaveTextContent("Couldn't load the VPN state. You've been signed out. Sign in again");
      expect(screen.queryByText("Loading…")).not.toBeInTheDocument();

      fetchMock.mockImplementation(() => json({ desired: desired(), server: server() }));
      await act(() => vi.advanceTimersByTimeAsync(15_000));
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows a load that fails beside an older change error, and drops a sign-out that is over", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      let refusal = { error: "full", status: 409 };
      let load = () => json({ desired: desired(), server: server() });
      fetchMock.mockImplementation((_url: string, init?: RequestInit) =>
        init?.method === "POST" ? json({ error: refusal.error }, refusal.status) : load(),
      );
      render(<VpnDashboard />);
      await user.type(await screen.findByLabelText("Name"), "Pixel{Enter}");
      expect(await screen.findByRole("alert")).toHaveTextContent("Every address on the VPN is taken.");

      load = () => json({ error: "unauthorized" }, 401);
      await act(() => vi.advanceTimersByTimeAsync(15_000));
      expect(screen.getByRole("alert")).toHaveTextContent(/Every address on the VPN is taken.*Couldn't load the VPN state\. You've been signed out/);

      refusal = { error: "unauthorized", status: 401 };
      await user.type(screen.getByLabelText("Name"), "{Enter}");
      load = () => json({ desired: desired(), server: server() });
      await act(() => vi.advanceTimersByTimeAsync(15_000));
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  // A poll can be 15 s old; right after a VM rebuild its key and endpoint are stale (#642).
  it("builds the config from the server report the add returned, not the polled one", async () => {
    const user = userEvent.setup();
    const fresh = server({ publicKey: btoa("b".repeat(32)), endpoint: "5.6.7.8:51820" });
    fetchMock.mockImplementation((_url: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        const body = JSON.parse(String(init.body));
        const p = { id: "p1", name: "Pixel", publicKey: body.publicKey, address: "10.66.66.2", createdAt: 1, settingsVersion: 1 };
        return json({ desired: desired({ peers: [p] }), peer: p, server: fresh }, 201);
      }
      return json({ desired: desired(), server: server() });
    });
    render(<VpnDashboard />);
    await user.type(await screen.findByLabelText("Name"), "Pixel");
    await waitFor(() => expect(screen.getByRole("button", { name: "Add peer" })).not.toHaveAttribute("aria-disabled", "true"));
    await user.click(screen.getByRole("button", { name: "Add peer" }));
    await screen.findByRole("dialog");
    const blob = (URL.createObjectURL as ReturnType<typeof vi.fn>).mock.calls[0][0] as Blob;
    const text = await blob.text();
    expect(text).toContain("Endpoint = 5.6.7.8:51820");
    expect(text).toContain(`PublicKey = ${fresh.publicKey}`);
    expect(text).not.toContain("1.2.3.4");
  });

  it("marks peers whose settingsVersion is older than the current one", async () => {
    const peers = [{ id: "p1", name: "Old", publicKey: KEY, address: "10.66.66.2", createdAt: 1, settingsVersion: 1 }];
    fetchMock.mockImplementation(() => json({ desired: desired({ settingsVersion: 2, peers }), server: server() }));
    render(<VpnDashboard />);
    expect(await screen.findByText("Out of date, re-issue")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Re-issue/ })).not.toHaveAttribute("aria-disabled", "true");
  });

  it("shows handshake time and bytes from the server report", async () => {
    const peers = [{ id: "p1", name: "Pixel", publicKey: KEY, address: "10.66.66.2", createdAt: 1, settingsVersion: 1 }];
    const s = server({ peers: { [KEY]: { latestHandshake: now() - 120, rxBytes: 2048, txBytes: 5 * 1024 * 1024 } } });
    fetchMock.mockImplementation(() => json({ desired: desired({ peers }), server: s }));
    render(<VpnDashboard />);
    expect(await screen.findByText("10.66.66.2, connected 2 min ago")).toBeInTheDocument();
    const row = screen.getByRole("rowheader", { name: "Pixel", hidden: true }).closest("tr")!;
    expect(row).toHaveTextContent("2.0 KB");
    expect(row).toHaveTextContent("5.0 MB");
  });

  it("keeps the server's last-seen time ageing while polls fail", async () => {
    // Only the interval and the clock are faked, so findBy* keeps its real setTimeout.
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    const visible = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    try {
      fetchMock.mockImplementation(() => json({ desired: desired(), server: server() }));
      render(<VpnDashboard />);
      expect(await screen.findByText(/^Last seen/)).toBeInTheDocument();

      fetchMock.mockImplementation(() => json({ error: "unavailable" }, 503));
      await act(() => vi.advanceTimersByTimeAsync(20 * 60_000));
      expect(await screen.findByText("Last seen 20 min ago")).toBeInTheDocument();
      expect(screen.getByRole("alert")).toHaveTextContent("Couldn't load the VPN state.");
    } finally {
      visible.mockRestore();
      vi.useRealTimers();
    }
  });

  it("still renders the peers when the server report has no peers field", async () => {
    const peers = [{ id: "p1", name: "Pixel", publicKey: KEY, address: "10.66.66.2", createdAt: 1, settingsVersion: 1 }];
    const noPeers: Partial<ServerReport> = server();
    delete noPeers.peers;
    fetchMock.mockImplementation(() => json({ desired: desired({ peers }), server: noPeers }));
    render(<VpnDashboard />);
    expect(await screen.findByText("Pixel")).toBeInTheDocument();
    expect(screen.getByText("10.66.66.2, never connected")).toBeInTheDocument();
  });

  // Polls read with eventual consistency (#625), so the GET right after a change can
  // still return the previous version.
  it("keeps a change on screen when the next poll returns an older version", async () => {
    const user = userEvent.setup();
    const peers = [{ id: "p1", name: "Pixel", publicKey: KEY, address: "10.66.66.2", createdAt: 1, settingsVersion: 1 }];
    fetchMock.mockImplementation((_url: string, init?: RequestInit) =>
      init?.method === "DELETE"
        ? json({ desired: desired({ version: 2, peers: [] }) })
        : json({ desired: desired({ version: 1, peers }), server: server() }),
    );
    render(<VpnDashboard />);
    await user.click(await screen.findByRole("button", { name: "Remove Pixel" }));
    await user.click(screen.getByRole("button", { name: "Confirm remove Pixel" }));
    await waitFor(() => expect(fetchMock.mock.calls.filter(([, i]) => !i?.method)).toHaveLength(2));
    // Let the stale GET's response settle before checking it was ignored.
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByText("Pixel")).not.toBeInTheDocument();
  });
});
