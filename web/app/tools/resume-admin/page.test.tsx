import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import ResumeAdminPage from "./page";

// CommandBar (rendered here because the tool sits outside the (site) group)
// calls useRouter, which has no app router mounted under jsdom.
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/tools/resume-admin" }));

const VALID = {
  headline: { name: "A", title: "B", summary: "C" },
  work: [{ role: "R", org: "O", start: "2025", end: "Present", bullets: ["did a thing"] }],
  skills: [{ group: "Languages", items: ["TypeScript"] }],
};

function choosePdf(name: string) {
  const file = new File(["%PDF"], name, { type: "application/pdf" });
  const input = screen.getByLabelText(/resume pdf/i, { selector: "input" });
  fireEvent.change(input, { target: { files: [file] } });
}

const drop = (name: string, type = "application/pdf") =>
  fireEvent.drop(screen.getByRole("button", { name: /choose/i }).closest(".tool-drop")!, {
    dataTransfer: { files: [new File(["%PDF"], name, { type })] },
  });

// riso-tape's buttons say they are disabled with aria-disabled, not `disabled`.
const isOff = (button: HTMLElement | null) => button === null || button.getAttribute("aria-disabled") === "true";

describe("Resume admin page", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it("keeps both actions off while a second upload is in flight", async () => {
    // draftId flips to the new draft as soon as the presign returns, but the
    // editor still holds the previous draft's JSON until extraction comes back.
    // Saving in that window would PUT draft A's content under draft B's id;
    // publishing would promote it alongside B's freshly uploaded PDF.
    const fetchMock = vi
      .fn()
      // Draft A: presign, upload, extract.
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ draftId: "A", uploadUrl: "https://s3/A" }),
      })
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ draftId: "A", resume: VALID }) })
      // Draft B: presign returns, then the upload never settles.
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ draftId: "B", uploadUrl: "https://s3/B" }),
      })
      .mockReturnValueOnce(new Promise(() => {}));
    vi.stubGlobal("fetch", fetchMock);

    render(<ResumeAdminPage />);

    choosePdf("a.pdf");
    const save = await screen.findByRole("button", { name: /save draft/i });
    await waitFor(() => expect(isOff(save)).toBe(false));

    choosePdf("b.pdf");

    // Re-queried each time: clearing draftId unmounts the panel, so it is gone
    // for part of this window and the handle above detaches. Either way there
    // is nothing actionable until B's extraction returns.
    await waitFor(() => {
      const button = screen.queryByRole("button", { name: /save draft/i });
      expect(isOff(button)).toBe(true);
    });
    const publish = screen.queryByRole("button", { name: /^publish$/i });
    expect(isOff(publish)).toBe(true);
    if (publish) fireEvent.click(publish);
    // Only the five calls above — no draft PUT slipped through.
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it("does not leave the previous draft's JSON actionable after a failed upload", async () => {
    // `error` is a settled state, so `busy` is false again — but draftId has
    // already advanced. Saving here would write draft A's content under B's id;
    // publishing would promote it beside B's PDF. handleFile clears the editor
    // at the source so there is nothing to act on.
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ draftId: "A", uploadUrl: "https://s3/A" }),
      })
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ draftId: "A", resume: VALID }) })
      // Draft B: presign and upload land, extraction fails with a non-422.
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ draftId: "B", uploadUrl: "https://s3/B" }),
      })
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce({
        ok: false,
        status: 502,
        json: async () => ({ error: "the model was unreachable" }),
      });
    vi.stubGlobal("fetch", fetchMock);

    render(<ResumeAdminPage />);

    choosePdf("a.pdf");
    const save = await screen.findByRole("button", { name: /save draft/i });
    await waitFor(() => expect(isOff(save)).toBe(false));

    choosePdf("b.pdf");

    await waitFor(() => expect(screen.getByText(/model was unreachable/i)).toBeInTheDocument());
    // Re-queried, not reused: clearing draftId unmounts the panel, so the
    // handle above is detached by now.
    for (const name of [/save draft/i, /^publish$/i]) {
      expect(isOff(screen.getByRole("button", { name }))).toBe(true);
      fireEvent.click(screen.getByRole("button", { name }));
    }
    expect(screen.getByRole("textbox")).toHaveValue("");
    expect(fetchMock).toHaveBeenCalledTimes(6);
  });

  it("takes a dropped PDF, but not while another is being read", async () => {
    const fetchMock = vi.fn().mockReturnValue(new Promise(() => {}));
    vi.stubGlobal("fetch", fetchMock);
    render(<ResumeAdminPage />);

    drop("a.pdf");
    expect(await screen.findByText("a.pdf")).toBeInTheDocument();
    drop("b.pdf");
    expect(screen.queryByText("b.pdf")).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("keeps the draft and its edits when something other than a PDF is dropped", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ draftId: "A", uploadUrl: "https://s3/A" }) })
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ draftId: "A", resume: VALID }) });
    vi.stubGlobal("fetch", fetchMock);
    render(<ResumeAdminPage />);
    choosePdf("a.pdf");
    await screen.findByText("Read, check it");
    const edited = JSON.stringify({ ...VALID, skills: [] });
    fireEvent.change(screen.getByRole("textbox"), { target: { value: edited } });

    drop("picture.png", "image/png");
    expect(screen.getByRole("alert")).toHaveTextContent("That file isn't a PDF.");
    expect(screen.getByRole("textbox")).toHaveValue(edited);
    expect(screen.getByText("a.pdf")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("takes no new file while a publish is running", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ draftId: "A", uploadUrl: "https://s3/A" }) })
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ draftId: "A", resume: VALID }) })
      .mockReturnValue(new Promise(() => {}));
    vi.stubGlobal("fetch", fetchMock);
    render(<ResumeAdminPage />);
    choosePdf("a.pdf");
    await screen.findByText("Read, check it");
    fireEvent.click(screen.getByRole("button", { name: /^publish$/i }));
    await screen.findByText("Publishing…");

    drop("b.pdf");
    expect(screen.queryByText("b.pdf")).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("doesn't call a failed file read once something is typed", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ draftId: "A", uploadUrl: "https://s3/A" }) })
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce({ ok: false, status: 502, json: async () => ({ error: "the model was unreachable" }) });
    vi.stubGlobal("fetch", fetchMock);
    render(<ResumeAdminPage />);
    choosePdf("a.pdf");
    await screen.findByText(/model was unreachable/i);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "{" } });
    expect(screen.queryByText("Read, check it")).not.toBeInTheDocument();
    expect(screen.getByText(/model was unreachable/i)).toBeInTheDocument();
  });

  it("says what is wrong with an edit and keeps it from being saved", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ draftId: "A", uploadUrl: "https://s3/A" }) })
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ draftId: "A", resume: VALID }) });
    vi.stubGlobal("fetch", fetchMock);
    render(<ResumeAdminPage />);
    choosePdf("a.pdf");
    await screen.findByText("Read, check it");

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "{" } });
    expect(screen.getByText("Not valid JSON")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /save draft/i }));
    fireEvent.click(screen.getByRole("button", { name: /^publish$/i }));
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("surfaces a network failure during publish instead of wedging the page", async () => {
    // Both buttons are disabled while status is "publishing", so a throw
    // escaping publish() would leave them disabled under a permanent
    // "Publishing…" with no way back but a page reload.
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ draftId: "A", uploadUrl: "https://s3/A" }),
      })
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ draftId: "A", resume: VALID }) })
      .mockRejectedValueOnce(new TypeError("fetch failed"));
    vi.stubGlobal("fetch", fetchMock);

    render(<ResumeAdminPage />);

    choosePdf("a.pdf");
    const publish = await screen.findByRole("button", { name: /^publish$/i });
    await waitFor(() => expect(isOff(publish)).toBe(false));

    fireEvent.click(publish);

    await waitFor(() => expect(screen.getByText(/fetch failed/i)).toBeInTheDocument());
    expect(screen.queryByText(/publishing…/i)).not.toBeInTheDocument();
    expect(isOff(screen.getByRole("button", { name: /^publish$/i }))).toBe(false);
  });

  it("shows the server's reason for a refused publish", async () => {
    // Previews publish to their own bucket now, so pointing the owner at
    // production would send them to a deployment that can't see this draft.
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ draftId: "A", uploadUrl: "https://s3/A" }),
      })
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ draftId: "A", resume: VALID }) })
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce({
        ok: false,
        status: 403,
        json: async () => ({ error: "publishing is only available on deployed environments" }),
      });
    vi.stubGlobal("fetch", fetchMock);

    render(<ResumeAdminPage />);

    choosePdf("a.pdf");
    const publish = await screen.findByRole("button", { name: /^publish$/i });
    await waitFor(() => expect(isOff(publish)).toBe(false));

    fireEvent.click(publish);

    await waitFor(() =>
      expect(screen.getByText(/only available on deployed environments/i)).toBeInTheDocument(),
    );
    expect(screen.queryByText(/production deployment/i)).not.toBeInTheDocument();
  });

  it.each([
    [false, 504],
    [true, 200],
  ])("says the extraction failed when the answer isn't JSON (ok: %s)", async (ok, status) => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce({ ok: true, json: async () => ({ draftId: "A", uploadUrl: "https://s3/A" }) })
        .mockResolvedValueOnce({ ok: true })
        .mockResolvedValueOnce({ ok, status, json: () => Promise.reject(new SyntaxError("Unexpected token")) }),
    );
    render(<ResumeAdminPage />);
    choosePdf("a.pdf");
    expect(await screen.findByText("Extraction failed.")).toBeInTheDocument();
  });

  it.each([
    ["the upload", 0],
    ["reading it", 2],
    ["saving the draft", 3],
    ["publishing", 4],
  ])("says in words why %s was refused", async (_, refusedAt) => {
    const answers: unknown[] = [
      { ok: true, json: async () => ({ draftId: "A", uploadUrl: "https://s3/A" }) },
      { ok: true },
      { ok: true, json: async () => ({ draftId: "A", resume: VALID }) },
      { ok: true },
      { ok: true },
    ];
    answers[refusedAt] = { ok: false, status: 401, json: async () => ({ error: "unauthorized" }) };
    const fetchMock = vi.fn();
    answers.forEach((answer) => fetchMock.mockResolvedValueOnce(answer));
    vi.stubGlobal("fetch", fetchMock);

    render(<ResumeAdminPage />);
    choosePdf("a.pdf");
    if (refusedAt > 2) {
      const publish = await screen.findByRole("button", { name: /^publish$/i });
      await waitFor(() => expect(isOff(publish)).toBe(false));
      fireEvent.click(publish);
    }
    expect(await screen.findByRole("alert")).toHaveTextContent("You've been signed out. Sign in again");
    expect(screen.getByRole("link", { name: "Sign in again" })).toBeInTheDocument();
  });
});
