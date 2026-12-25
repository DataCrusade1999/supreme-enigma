import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { renderEmail } from "./access-mail-layout";

const base = {
  heading: "Welcome",
  rows: [
    {
      tool: "News Desk",
      detail: "News Desk ask · 20 uses · until 20 Nov 2026, 6:43 pm IST",
      button: { label: "Open News Desk", href: "https://ashutosh-pandey.com/tools/news-desk" },
    },
  ],
  footer: ["Questions? Reply to this email."],
};

describe("renderEmail", () => {
  it("escapes data in the html", () => {
    const { html } = renderEmail({ ...base, heading: "A & <b>" });
    expect(html).toContain("A &amp; &lt;b&gt;");
    expect(html).not.toContain("<b>");
  });

  it("escapes a quote in a button URL", () => {
    const { html } = renderEmail({ ...base, rows: [{ ...base.rows[0], button: { label: "x", href: 'https://a/"onclick="x' } }] });
    expect(html).not.toContain('"onclick="x');
  });

  it("is a 600px table with inline styles only", () => {
    const { html } = renderEmail(base);
    expect(html).toContain("<table");
    expect(html).toContain('width="600"');
    expect(html).not.toContain("<style");
  });

  // The width attribute is for Outlook; every other program follows the style.
  it("narrows to fit a phone", () => {
    expect(renderEmail(base).html).toContain('width="600" style="width:100%;max-width:600px;"');
  });

  // lib/portfolio-tokens.test.ts checks their contrast.
  it("uses the site's colours and no others", () => {
    const css = readFileSync(join(__dirname, "../app/globals.css"), "utf8");
    const site = new Set([...css.matchAll(/--site-\w+(?:-\w+)?:\s*(#[0-9a-f]{6});/g)].map((match) => match[1]));
    const { html } = renderEmail({ ...base, celebrate: "You're in", intro: "Hello", after: "Bye" });
    const used = [...html.matchAll(/(?<!&)#[0-9a-f]{3,8}\b/gi)].map((match) => match[0]);
    expect(used.length).toBeGreaterThan(5);
    expect(used.filter((colour) => !site.has(colour))).toEqual([]);
  });

  it("adds a word on the first card and flags for good news, and nothing to the plain text", () => {
    const quiet = renderEmail({ ...base, rows: [base.rows[0], base.rows[0]] });
    const good = renderEmail({ ...base, rows: [base.rows[0], base.rows[0]], celebrate: "You're <in>" });
    expect(good.html.split("You&#39;re &lt;in&gt;")).toHaveLength(2);
    // Without flags, the footer is the only blue.
    const blue = (html: string) => html.split('bgcolor="#1a0be0"').length - 1;
    expect(blue(quiet.html)).toBe(1);
    expect(blue(good.html)).toBeGreaterThan(1);
    expect(good.text).toBe(quiet.text);
  });

  // Gmail links a bare address itself, in a blue that can't be read on the blue footer.
  it("links the site's address in the colour of the text around it", () => {
    const line = "Shown at dev.ashutosh-pandey.com/tools.";
    const { html, text } = renderEmail({ ...base, heading: line, intro: line, after: line, footer: [line] });
    const links = [...html.matchAll(/<a href="([^"]*)" style="color:(#\w+);[^"]*">dev\.ashutosh-pandey\.com\/tools<\/a>\./g)];
    expect(links.map((link) => link[1])).toEqual(Array(4).fill("https://dev.ashutosh-pandey.com/tools"));
    expect(links.map((link) => link[2])).toEqual(["#d91e00", "#0a0a0f", "#0a0a0f", "#ffffff"]);
    expect(text.split(line)).toHaveLength(5);
  });

  it("asks for no picture or font, which many mail programs block", () => {
    const { html } = renderEmail(base);
    expect(html).not.toMatch(/<img|url\(|<link/);
  });

  it("puts the button URL and every row's detail in the text", () => {
    const { text } = renderEmail(base);
    expect(text).toContain("https://ashutosh-pandey.com/tools/news-desk");
    expect(text).toContain(base.rows[0].detail);
    expect(text).toContain("Questions? Reply to this email.");
  });

  it("renders without rows", () => {
    const { html, text } = renderEmail({ heading: "Ended", rows: [], footer: ["f"] });
    expect(html).toContain("Ended");
    expect(text).toContain("Ended");
  });
});
