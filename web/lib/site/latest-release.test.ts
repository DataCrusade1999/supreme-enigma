import { afterEach, describe, expect, it, vi } from "vitest";
import { releaseLine } from "./latest-release";

const answer = (body: unknown, status = 200) =>
  vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));

const PLAIN = "What you are looking at.";

afterEach(() => vi.unstubAllGlobals());

describe("releaseLine", () => {
  it("names the version and its date", async () => {
    vi.stubGlobal("fetch", answer({ tag_name: "v1.18.0", published_at: "2026-12-07T23:59:00Z" }));
    expect(await releaseLine()).toBe("v1.18.0, out since 7 December 2026.");
  });

  it("asks GitHub at most once an hour and gives up after a few seconds", async () => {
    const fetch = answer({ tag_name: "v1.18.0", published_at: "2026-12-07T10:00:00Z" });
    vi.stubGlobal("fetch", fetch);
    await releaseLine();
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe("https://api.github.com/repos/DataCrusade1999/supreme-enigma/releases/latest");
    expect(init.next).toEqual({ revalidate: 3600 });
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it.each([
    ["an error status", answer({ message: "rate limited" }, 403)],
    ["no connection", vi.fn().mockRejectedValue(new TypeError("fetch failed"))],
    ["a timeout", vi.fn().mockRejectedValue(new DOMException("timed out", "TimeoutError"))],
    ["a body that isn't JSON", vi.fn().mockResolvedValue(new Response("<html>"))],
    ["an empty answer", answer(null)],
    ["missing fields", answer({ tag_name: "v1.18.0" })],
    ["a tag that isn't a version", answer({ tag_name: "nightly", published_at: "2026-12-07T10:00:00Z" })],
    ["a date that isn't one", answer({ tag_name: "v1.18.0", published_at: "soon" })],
  ])("uses the plain sentence on %s", async (_, fetch) => {
    vi.stubGlobal("fetch", fetch);
    expect(await releaseLine()).toBe(PLAIN);
  });
});
