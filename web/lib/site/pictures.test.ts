import { afterEach, expect, it, vi } from "vitest";
import { pictures, withFullAddresses } from "./pictures";

afterEach(() => {
  vi.useRealTimers();
});

it("saves pictures where the site serves them, at the address the text gets", () => {
  for (const collection of ["blog", "newsletter"] as const) {
    const { directory, publicPath } = pictures(collection);
    expect(directory).toBe(`web/public${publicPath}`);
  }
  expect(pictures("blog").publicPath).not.toBe(pictures("newsletter").publicPath);
});

it("gives a picture a name that is safe in an address", () => {
  vi.useFakeTimers({ now: 0 });
  const { transformFilename } = pictures("blog");
  expect(transformFilename("Screenshot 2026-12-24 (final) #1?.PNG")).toBe("screenshot-2026-12-24-final-1-0.png");
  expect(transformFilename("चित्र.jpg")).toBe("picture-0.jpg");
  expect(transformFilename("archive.tar.webp")).toBe("archive-tar-0.webp");
});

it("keeps two pictures of the same name apart, as every pasted one is image.png", () => {
  vi.useFakeTimers({ now: 1_000 });
  const { transformFilename } = pictures("blog");
  const first = transformFilename("image.png");
  vi.setSystemTime(2_000);
  expect(transformFilename("image.png")).not.toBe(first);
});

it("writes the site's own addresses out in full", () => {
  expect(
    withFullAddresses(
      'A ![chart](/pictures/newsletter/one/chart-0.png "Builds") and [a post](/blog/one).\n\n[![linked](/pictures/x.png)](/projects)',
      "example.com",
    ),
  ).toBe(
    'A ![chart](https://example.com/pictures/newsletter/one/chart-0.png "Builds") and [a post](https://example.com/blog/one).\n\n[![linked](https://example.com/pictures/x.png)](https://example.com/projects)',
  );
});

it("leaves every other address alone", () => {
  const text = "[a](https://a.example/b) [b](//cdn.example/c) [c](#top) [d](mailto:a@b.example) and/or (/tools)";
  expect(withFullAddresses(text, "example.com")).toBe(text);
});
