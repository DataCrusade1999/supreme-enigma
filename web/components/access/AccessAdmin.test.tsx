import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AccessAdmin } from "./AccessAdmin";

/** The cells of the grant's row: its name, what is left and until when. */
const grantRow = (name: string, row = screen.getByRole("rowheader", { name }).closest("tr")!) => ({
  row,
  cells: Array.from(row.children, (cell) => cell.textContent).slice(0, 3),
});

const directory = {
  users: [
    { sub: "o", username: "o", email: "owner@example.com", createdAt: "2026-09-28T00:00:00Z", groups: ["owner"], status: "owner", grants: [] },
    {
      sub: "f", username: "Google_f", email: "friend@example.com", createdAt: "2026-10-01T00:00:00Z", groups: ["friends"], status: "member",
      grants: [{ sub: "f", action: "newsdesk:ask", email: "friend@example.com", limit: 20, used: 13, expiresAt: 1_791_504_000, grantedAt: 0 }],
    },
    {
      sub: "g", username: "Google_g", email: "other@example.com", createdAt: "2026-10-01T00:00:00Z", groups: ["friends"], status: "member", grants: [],
    },
    { sub: "p", username: "Google_p", email: "pending@example.com", createdAt: "2026-10-02T00:00:00Z", groups: [], status: "pending", grants: [] },
  ],
};

const fetchMock = vi.fn();
const NOW = 1_790_000_000;

beforeEach(() => {
  vi.spyOn(Date, "now").mockReturnValue(NOW * 1000);
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => ({
    ok: true,
    json: async () => (url === "/api/access/users" && !init?.method ? directory : { ok: true }),
  }));
  vi.stubGlobal("fetch", fetchMock);
});

describe("AccessAdmin", () => {
  it("reads a one-use limit in the singular", async () => {
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => ({
      ok: true,
      json: async () =>
        url === "/api/access/users" && !init?.method
          ? { users: directory.users.map((u) => ({ ...u, grants: u.grants.map((g) => (g.action === "newsdesk:ask" ? { ...g, limit: 1, used: 0 } : g)) })) }
          : { ok: true },
    }));
    render(<AccessAdmin />);
    const members = await screen.findByRole("region", { name: "Members" });
    expect(within(members).getByRole("cell", { name: "1 of 1 use" })).toBeInTheDocument();
  });

  it("splits users into Waiting, Members and You", async () => {
    render(<AccessAdmin />);
    const pending = await screen.findByRole("region", { name: "Waiting" });
    expect(within(pending).getByText("pending@example.com")).toBeInTheDocument();
    const members = screen.getByRole("region", { name: "Members" });
    expect(within(members).getByText("friend@example.com")).toBeInTheDocument();
    expect(grantRow("News Desk ask").cells).toEqual(["News Desk ask", "7 of 20 uses", "9 Oct 2026, 5:30 am IST"]);
    const you = screen.getByRole("region", { name: "You" });
    expect(within(you).getByText("owner@example.com")).toBeInTheDocument();
    expect(within(you).queryByRole("button")).not.toBeInTheDocument();
  });

  it("approves a pending user and reloads", async () => {
    render(<AccessAdmin />);
    await userEvent.click(await screen.findByRole("button", { name: "Approve pending@example.com" }));
    expect(fetchMock).toHaveBeenCalledWith("/api/access/members", expect.objectContaining({ method: "POST", body: JSON.stringify({ sub: "p" }) }));
    await waitFor(() => expect(fetchMock.mock.calls.filter(([u]) => u === "/api/access/users")).toHaveLength(2));
  });

  it("grants a metered action with the form's values", async () => {
    render(<AccessAdmin />);
    const form = await screen.findByRole("form", { name: "Grant to friend@example.com" });
    await userEvent.selectOptions(within(form).getByLabelText("Action"), "looper:process");
    await userEvent.clear(within(form).getByLabelText("Uses"));
    await userEvent.type(within(form).getByLabelText("Uses"), "5");
    await userEvent.click(within(form).getByRole("button", { name: "Grant" }));
    const call = fetchMock.mock.calls.find(([, init]) => init?.method === "PUT")!;
    expect(call[0]).toBe("/api/access/grants");
    expect(JSON.parse(call[1].body)).toEqual({ sub: "f", action: "looper:process", limit: 5, expiresInDays: 7, note: "" });
  });

  function withGrants(grants: object[]) {
    const f = directory.users[1];
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => ({
      ok: true,
      json: async () => (url === "/api/access/users" && !init?.method ? { users: [directory.users[0], { ...f, grants }, ...directory.users.slice(2)] } : { ok: true }),
    }));
  }
  const g = (o: object) => ({ sub: "f", email: "friend@example.com", grantedAt: 0, expiresAt: 1_791_504_000, ...o });

  it("shows a live time-only grant, a used-up grant and an expired grant", async () => {
    withGrants([
      g({ action: "moneyplanner:use" }),
      g({ action: "newsdesk:ask", limit: 20, used: 20 }),
      g({ action: "looper:process", limit: 5, used: 1, expiresAt: NOW - 86_400 }),
    ]);
    render(<AccessAdmin />);
    await screen.findByText("friend@example.com");
    const live = grantRow("Money Planner");
    expect(live.cells).toEqual(["Money Planner", "no limit", "9 Oct 2026, 5:30 am IST"]);
    expect(live.row).not.toHaveClass("tool-spent");
    const used = grantRow("News Desk ask");
    expect(used.cells).toEqual(["News Desk ask", "used up", "9 Oct 2026, 5:30 am IST"]);
    expect(used.row).toHaveClass("tool-spent");
    const expired = grantRow("BGM Looper processing");
    expect(expired.cells[1]).toBe("expired");
    expect(expired.cells[2]).toMatch(/^20 Sep/);
    expect(expired.row).toHaveClass("tool-spent");
    expect(screen.getByRole("button", { name: "Revoke News Desk ask for friend@example.com" })).toBeInTheDocument();
  });

  it("drops the Uses field for a time-only action and omits limit from the request", async () => {
    render(<AccessAdmin />);
    const form = await screen.findByRole("form", { name: "Grant to friend@example.com" });
    await userEvent.selectOptions(within(form).getByLabelText("Action"), "moneyplanner:use");
    expect(within(form).queryByLabelText("Uses")).not.toBeInTheDocument();
    await userEvent.click(within(form).getByRole("button", { name: "Grant" }));
    const call = fetchMock.mock.calls.find(([, init]) => init?.method === "PUT")!;
    expect(JSON.parse(call[1].body)).toEqual({ sub: "f", action: "moneyplanner:use", expiresInDays: 7, note: "" });
  });

  it("resets the form after a successful grant and keeps it after a failed one", async () => {
    render(<AccessAdmin />);
    const form = await screen.findByRole("form", { name: "Grant to friend@example.com" });
    const fill = async () => {
      await userEvent.selectOptions(within(form).getByLabelText("Action"), "looper:process");
      await userEvent.clear(within(form).getByLabelText("Uses"));
      await userEvent.type(within(form).getByLabelText("Uses"), "5");
      await userEvent.clear(within(form).getByLabelText("Days"));
      await userEvent.type(within(form).getByLabelText("Days"), "3");
      await userEvent.type(within(form).getByLabelText("Note"), "hello");
    };
    await fill();
    fetchMock.mockResolvedValueOnce({ ok: false, json: async () => ({ error: "nope" }) });
    await userEvent.click(within(form).getByRole("button", { name: "Grant" }));
    await screen.findByRole("alert");
    expect(within(form).getByLabelText("Uses")).toHaveValue(5);
    expect(within(form).getByLabelText("Days")).toHaveValue(3);
    expect(within(form).getByLabelText("Note")).toHaveValue("hello");
    await userEvent.click(within(form).getByRole("button", { name: "Grant" }));
    await waitFor(() => expect(within(form).getByLabelText("Uses")).toHaveValue(20));
    expect(within(form).getByLabelText("Action")).toHaveValue("newsdesk:ask");
    expect(within(form).getByLabelText("Days")).toHaveValue(7);
    expect(within(form).getByLabelText("Note")).toHaveValue("");
  });

  it("keeps one member's typed values out of another member's form", async () => {
    render(<AccessAdmin />);
    const a = await screen.findByRole("form", { name: "Grant to friend@example.com" });
    const b = screen.getByRole("form", { name: "Grant to other@example.com" });
    await userEvent.type(within(a).getByLabelText("Note"), "only for friend");
    expect(within(b).getByLabelText("Note")).toHaveValue("");
  });

  it("revokes a grant with the action encoded in the URL", async () => {
    render(<AccessAdmin />);
    await userEvent.click(await screen.findByRole("button", { name: "Revoke News Desk ask for friend@example.com" }));
    expect(fetchMock).toHaveBeenCalledWith("/api/access/grants/f/newsdesk%3Aask", expect.objectContaining({ method: "DELETE" }));
  });

  it("shows the API's error message", async () => {
    render(<AccessAdmin />);
    await screen.findByText("pending@example.com");
    fetchMock.mockResolvedValueOnce({ ok: false, json: async () => ({ error: "expected a pending user, found a member one" }) });
    await userEvent.click(screen.getByRole("button", { name: "Dismiss pending@example.com" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("expected a pending user, found a member one");
  });

  it("says in words why a change was refused", async () => {
    render(<AccessAdmin />);
    await screen.findByText("pending@example.com");
    fetchMock.mockResolvedValueOnce({ ok: false, json: async () => ({ error: "unauthorized" }) });
    await userEvent.click(screen.getByRole("button", { name: "Dismiss pending@example.com" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("You've been signed out. Sign in again");
    expect(screen.getByRole("link", { name: "Sign in again" })).toBeInTheDocument();
  });

  /** Answers the first directory load, holds every later one and every change
   * until released. */
  function held() {
    const releases: Array<(body?: object) => void> = [];
    let loads = 0;
    fetchMock.mockImplementation((url: string, init?: RequestInit) => {
      const isLoad = url === "/api/access/users" && !init?.method;
      if (isLoad && loads++ === 0) return Promise.resolve({ ok: true, json: async () => directory });
      return new Promise((resolve) => {
        releases.push((body) =>
          resolve({
            ok: true,
            json: async () =>
              body ?? (isLoad ? directory : init?.method === "PUT" ? { ok: true, grant: g({ action: "moneyplanner:use", ...JSON.parse(String(init.body)) }) } : { ok: true }),
          }),
        );
      });
    });
    return { release: (i: number, body?: object) => releases[i](body) };
  }

  it("shows the change running on its row and disables that row's buttons", async () => {
    const { release } = held();
    render(<AccessAdmin />);
    await userEvent.click(await screen.findByRole("button", { name: "Approve pending@example.com" }));
    expect(screen.getByText("Approving…")).toBeInTheDocument();
    const off = (name: string) => screen.getByRole("button", { name }).getAttribute("aria-disabled") === "true";
    expect(off("Approve pending@example.com")).toBe(true);
    expect(off("Dismiss pending@example.com")).toBe(true);
    expect(off("Remove friend@example.com")).toBe(false);
    const calls = fetchMock.mock.calls.length;
    await userEvent.click(screen.getByRole("button", { name: "Dismiss pending@example.com" }));
    expect(fetchMock).toHaveBeenCalledTimes(calls);
    release(0);
    await waitFor(() => expect(screen.queryByText("Approving…")).not.toBeInTheDocument());
  });

  it("moves an approved user to Members as soon as the change returns, before the reload", async () => {
    const { release } = held();
    render(<AccessAdmin />);
    await userEvent.click(await screen.findByRole("button", { name: "Approve pending@example.com" }));
    release(0); // the change; the reload stays held
    const members = screen.getByRole("region", { name: "Members" });
    expect(await within(members).findByText("pending@example.com")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Waiting" })).queryByText("pending@example.com")).not.toBeInTheDocument();
  });

  it("drops a dismissed or removed user and a revoked grant before the reload", async () => {
    const { release } = held();
    render(<AccessAdmin />);
    await userEvent.click(await screen.findByRole("button", { name: "Dismiss pending@example.com" }));
    release(0);
    await waitFor(() => expect(screen.queryByText("pending@example.com")).not.toBeInTheDocument());
    await userEvent.click(screen.getByRole("button", { name: "Revoke News Desk ask for friend@example.com" }));
    release(2);
    await waitFor(() => expect(screen.queryByRole("cell", { name: "7 of 20 uses" })).not.toBeInTheDocument());
    await userEvent.click(screen.getByRole("button", { name: "Remove other@example.com" }));
    release(4);
    await waitFor(() => expect(screen.queryByText("other@example.com")).not.toBeInTheDocument());
  });

  it("shows a new grant as soon as the change returns, before the reload", async () => {
    const { release } = held();
    render(<AccessAdmin />);
    const form = await screen.findByRole("form", { name: "Grant to other@example.com" });
    await userEvent.selectOptions(within(form).getByLabelText("Action"), "moneyplanner:use");
    await userEvent.click(within(form).getByRole("button", { name: "Grant" }));
    expect(screen.getByText("Granting…")).toBeInTheDocument();
    expect(within(form).getByRole("button", { name: "Grant" })).toHaveAttribute("aria-disabled", "true");
    // Neither the button nor Enter in a field sends a second one.
    const calls = fetchMock.mock.calls.length;
    await userEvent.click(within(form).getByRole("button", { name: "Grant" }));
    fireEvent.submit(form);
    expect(fetchMock).toHaveBeenCalledTimes(calls);
    release(0);
    expect(await screen.findByRole("rowheader", { name: "Money Planner" })).toBeInTheDocument();
  });

  it("ignores a reload that returns after a newer one", async () => {
    const { release } = held();
    render(<AccessAdmin />);
    await userEvent.click(await screen.findByRole("button", { name: "Dismiss pending@example.com" }));
    release(0); // dismiss returns; reload 1 starts (held)
    await waitFor(() => expect(screen.queryByText("pending@example.com")).not.toBeInTheDocument());
    await userEvent.click(screen.getByRole("button", { name: "Remove other@example.com" }));
    release(2); // remove returns; reload 2 starts (held)
    await waitFor(() => expect(screen.queryByText("other@example.com")).not.toBeInTheDocument());
    // Reload 2 answers first with both changes in it; then reload 1 answers with a
    // directory read before the remove. It must not bring other@ back.
    release(3, { users: directory.users.filter((u) => u.sub !== "p" && u.sub !== "g") });
    await screen.findByText("friend@example.com");
    release(1, { users: directory.users.filter((u) => u.sub !== "p") });
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByText("other@example.com")).not.toBeInTheDocument();
  });

  it("says so when the directory can't be loaded", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, json: async () => ({ error: "the change failed; nothing was changed" }) });
    render(<AccessAdmin />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load users");
  });

  it("offers to sign in again when the directory is refused", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, json: async () => ({ error: "unauthorized" }) });
    render(<AccessAdmin />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load users. You've been signed out. Sign in again");
    expect(screen.getByRole("link", { name: "Sign in again" })).toBeInTheDocument();
  });

  it("loads again on coming back from signing in", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, json: async () => ({ error: "unauthorized" }) });
    render(<AccessAdmin />);
    await screen.findByRole("alert");
    // React adds the listener in an effect that can run just after the alert shows (#845).
    await waitFor(() => {
      fireEvent(document, new Event("visibilitychange"));
      expect(screen.getByText("pending@example.com")).toBeInTheDocument();
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    fetchMock.mockResolvedValueOnce({ ok: false, json: async () => ({ error: "unauthorized" }) });
    await userEvent.click(screen.getByRole("button", { name: "Dismiss pending@example.com" }));
    await screen.findByRole("alert");
    await waitFor(() => {
      fireEvent(document, new Event("visibilitychange"));
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    const loads = () => fetchMock.mock.calls.filter(([u]) => u === "/api/access/users").length;
    // It drops the listener in an effect too, which can run just after the alert goes (#715).
    await waitFor(() => {
      const before = loads();
      fireEvent(document, new Event("visibilitychange"));
      expect(loads()).toBe(before);
    });
  });

  it.each([
    ["the request fails", () => Promise.reject(new TypeError("Failed to fetch"))],
    ["the answer isn't JSON", async () => ({ ok: true, json: () => Promise.reject(new SyntaxError("Unexpected token")) })],
  ])("stops loading and says so when %s", async (_, answer) => {
    fetchMock.mockImplementationOnce(answer);
    render(<AccessAdmin />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load users");
    expect(screen.queryByText("Loading…")).not.toBeInTheDocument();
  });

  it("ignores a reload that fails after a newer one started", async () => {
    render(<AccessAdmin />);
    await screen.findByText("pending@example.com");
    let failReload = () => {};
    fetchMock
      .mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true }) })
      .mockReturnValueOnce(new Promise((_, reject) => { failReload = () => reject(new TypeError("Failed to fetch")); }));
    await userEvent.click(screen.getByRole("button", { name: "Dismiss pending@example.com" }));
    await waitFor(() => expect(screen.queryByText("pending@example.com")).not.toBeInTheDocument());
    await userEvent.click(screen.getByRole("button", { name: "Remove other@example.com" }));
    await waitFor(() => expect(fetchMock.mock.calls.filter(([u]) => u === "/api/access/users")).toHaveLength(3));
    failReload();
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("says so when a change's request fails, and lets it be tried again", async () => {
    render(<AccessAdmin />);
    const approve = await screen.findByRole("button", { name: "Approve pending@example.com" });
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await userEvent.click(approve);
    expect(await screen.findByRole("alert")).toHaveTextContent("The change failed.");
    expect(screen.queryByText("Approving…")).not.toBeInTheDocument();
    await userEvent.click(approve);
    expect(fetchMock.mock.calls.filter(([u]) => u === "/api/access/members")).toHaveLength(2);
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });

  it("reloads the list after a change whose answer was lost", async () => {
    render(<AccessAdmin />);
    const approve = await screen.findByRole("button", { name: "Approve pending@example.com" });
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ users: directory.users.map((u) => (u.sub === "p" ? { ...u, status: "member" } : u)) }),
    });
    await userEvent.click(approve);
    const members = screen.getByRole("region", { name: "Members" });
    expect(await within(members).findByText("pending@example.com")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("The change failed.");
  });

  it("keeps saying the change failed when the reload after it fails too", async () => {
    render(<AccessAdmin />);
    const approve = await screen.findByRole("button", { name: "Approve pending@example.com" });
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    await userEvent.click(approve);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect(await screen.findByRole("alert")).toHaveTextContent("The change failed.");
  });

  it("drops the loading error once a later reload succeeds", async () => {
    let failReload = () => {};
    let answerSecond = () => {};
    render(<AccessAdmin />);
    await screen.findByText("pending@example.com");
    fetchMock
      .mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true }) }) // dismiss
      .mockReturnValueOnce(new Promise((_, reject) => { failReload = () => reject(new TypeError("Failed to fetch")); })) // its reload
      .mockReturnValueOnce(new Promise((resolve) => { answerSecond = () => resolve({ ok: true, json: async () => ({ ok: true }) }); })) // remove
      .mockResolvedValueOnce({ ok: true, json: async () => directory }); // its reload
    await userEvent.click(screen.getByRole("button", { name: "Dismiss pending@example.com" }));
    await userEvent.click(screen.getByRole("button", { name: "Remove other@example.com" }));
    failReload();
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load users");
    answerSecond();
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });
});
