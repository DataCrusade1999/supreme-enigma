import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isButtondownConfigured, isIssueSent, listEmailSlugs, MAX_PAGES, sendIssue } from "./buttondown";

describe("buttondown", () => {
  beforeEach(() => {
    vi.stubEnv("BUTTONDOWN_API_KEY", "test-key");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  describe("isIssueSent", () => {
    it("returns true when an email with a matching slug exists", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue({
          ok: true,
          json: async () => ({
            results: [{ id: "1", slug: "issue-one", subject: "Issue One", status: "sent" }],
            next: null,
          }),
        }),
      );
      await expect(isIssueSent("issue-one")).resolves.toBe(true);
    });

    it("returns false when no email matches, following pagination", async () => {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            results: [{ id: "1", slug: "other-issue", subject: "Other", status: "sent" }],
            next: "https://api.buttondown.com/v1/emails?page=2",
          }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ results: [], next: null }),
        });
      vi.stubGlobal("fetch", fetchMock);
      await expect(isIssueSent("issue-one")).resolves.toBe(false);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("throws when the list request fails", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue({ ok: false, status: 401, text: async () => "unauthorized" }),
      );
      await expect(isIssueSent("issue-one")).rejects.toThrow();
    });
  });

  describe("list paging and back-off (#132)", () => {
    const page = (slugs: string[], next: string | null) => ({
      ok: true,
      status: 200,
      json: async () => ({
        results: slugs.map((slug, i) => ({ id: String(i), slug, subject: slug, status: "sent" })),
        next,
      }),
    });

    it("gives up after MAX_PAGES pages of a cursor that never ends", async () => {
      const fetchMock = vi.fn().mockImplementation(async () => page([], "https://api.buttondown.com/v1/emails?page=n"));
      vi.stubGlobal("fetch", fetchMock);
      await expect(isIssueSent("issue-one")).rejects.toThrow(/100 pages/);
      expect(fetchMock).toHaveBeenCalledTimes(MAX_PAGES);
    });

    it("waits out a 429 and carries on", async () => {
      vi.useFakeTimers();
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce({ ok: false, status: 429, headers: new Headers({ "retry-after": "2" }), text: async () => "" })
        .mockResolvedValueOnce(page(["issue-one"], null));
      vi.stubGlobal("fetch", fetchMock);

      const result = isIssueSent("issue-one");
      await vi.advanceTimersByTimeAsync(2000);

      await expect(result).resolves.toBe(true);
      expect(fetchMock).toHaveBeenCalledTimes(2);
      vi.useRealTimers();
    });

    it("reports a 429 that does not clear", async () => {
      vi.useFakeTimers();
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue({ ok: false, status: 429, headers: new Headers(), text: async () => "slow down" }),
      );

      const result = isIssueSent("issue-one");
      const assertion = expect(result).rejects.toThrow(/429/);
      await vi.advanceTimersByTimeAsync(1000 + 2000 + 4000);

      await assertion;
      vi.useRealTimers();
    });

    it("lists every slug in one walk", async () => {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(page(["a", "b"], "https://api.buttondown.com/v1/emails?page=2"))
        .mockResolvedValueOnce(page(["c"], null));
      vi.stubGlobal("fetch", fetchMock);
      expect(await listEmailSlugs()).toEqual(new Set(["a", "b", "c"]));
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
  });

  describe("sendIssue", () => {
    it("posts the expected request shape and headers", async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        status: 201,
        json: async () => ({ id: "1" }),
      });
      vi.stubGlobal("fetch", fetchMock);

      await sendIssue({ slug: "issue-one", subject: "Issue One", body: "Hello" });

      expect(fetchMock).toHaveBeenCalledWith(
        "https://api.buttondown.com/v1/emails",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({
            subject: "Issue One",
            slug: "issue-one",
            body: "Hello",
            status: "about_to_send",
          }),
        }),
      );
      const [, options] = fetchMock.mock.calls[0];
      expect(options.headers).toMatchObject({
        Authorization: "Token test-key",
        "X-API-Version": "2026-04-01",
        "X-Buttondown-Live-Dangerously": "true",
      });
    });

    // Buttondown runs only one request per key, whichever server sent it (#131).
    it("gives the same send the same idempotency key, and an edited one its own", async () => {
      const fetchMock = vi.fn().mockResolvedValue({ status: 201 });
      vi.stubGlobal("fetch", fetchMock);
      const now = vi.spyOn(Date, "now").mockReturnValue(1_800_000_000_000);
      const issue = { slug: "issue-one", subject: "Issue One", body: "Hello" };

      for (const send of [issue, issue, { ...issue, body: "Hello again" }, { ...issue, slug: "issue-two" }]) {
        await sendIssue(send);
      }
      now.mockRestore();

      const [first, repeat, edited, other] = fetchMock.mock.calls.map(([, o]) => o.headers["X-Idempotency-Key"]);
      expect(first).toMatch(/^.{16,200}$/);
      expect(repeat).toBe(first);
      expect(new Set([first, edited, other]).size).toBe(3);
    });

    // Buttondown may answer a key it knows with the earlier failure.
    it("uses a new idempotency key for a retry ten minutes later", async () => {
      const fetchMock = vi.fn().mockResolvedValue({ status: 201 });
      vi.stubGlobal("fetch", fetchMock);
      const now = vi.spyOn(Date, "now").mockReturnValue(1_800_000_000_000);
      const issue = { slug: "issue-one", subject: "Issue One", body: "Hello" };

      await sendIssue(issue);
      now.mockReturnValue(1_800_000_000_000 + 10 * 60 * 1000);
      await sendIssue(issue);
      now.mockRestore();

      const [first, later] = fetchMock.mock.calls.map(([, o]) => o.headers["X-Idempotency-Key"]);
      expect(later).not.toBe(first);
    });

    it("says so when another server is already sending the issue", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue({ status: 409, text: async () => '{"code":"idempotency_key_in_use"}' }),
      );
      await expect(sendIssue({ slug: "issue-one", subject: "Issue One", body: "Hello" })).resolves.toBe("in_progress");
    });

    it("throws when the response status is not 201", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue({ status: 409, text: async () => "conflict" }),
      );
      await expect(
        sendIssue({ slug: "issue-one", subject: "Issue One", body: "Hello" }),
      ).rejects.toThrow();
    });
  });

  it("throws when BUTTONDOWN_API_KEY is not set", async () => {
    vi.unstubAllEnvs();
    await expect(isIssueSent("issue-one")).rejects.toThrow("BUTTONDOWN_API_KEY");
  });

  describe("isButtondownConfigured", () => {
    // The admin page asks this *before* fanning out, so that a missing key is
    // reported as a missing key rather than as N identical thrown errors that
    // its per-issue catch would flatten into "status unknown".
    it("is true when the key is set", () => {
      expect(isButtondownConfigured()).toBe(true);
    });

    it("is false when the key is absent", () => {
      vi.unstubAllEnvs();
      expect(isButtondownConfigured()).toBe(false);
    });

    it("is false when the key is present but empty", () => {
      vi.stubEnv("BUTTONDOWN_API_KEY", "");
      expect(isButtondownConfigured()).toBe(false);
    });

    it("does not make a network request", () => {
      const fetchSpy = vi.fn();
      vi.stubGlobal("fetch", fetchSpy);
      isButtondownConfigured();
      expect(fetchSpy).not.toHaveBeenCalled();
    });
  });
});
