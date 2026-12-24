import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "@playwright/test";
import { signIn } from "./session";

// The tools behind the sign-in, with sample data on them.

const now = Math.floor(Date.now() / 1000);
const key = (letter: string) => btoa(letter.repeat(32));
const peers = ["Phone", "Laptop"].map((name, i) => ({
  id: `p${i}`,
  name,
  publicKey: key(String(i)),
  address: `10.66.66.${i + 2}`,
  createdAt: 1,
  settingsVersion: i + 1,
}));
const VPN = {
  desired: {
    pk: "desired",
    version: 2,
    settingsVersion: 2,
    settings: { dns: ["10.66.66.1"], tunnel: "split", cidrs: ["192.168.1.0/24"] },
    peers,
  },
  server: {
    pk: "server",
    publicKey: key("s"),
    endpoint: "203.0.113.10:51820",
    appliedVersion: 2,
    lastSeen: now - 70,
    certNotAfter: now + 90 * 86_400,
    error: null,
    peers: { [key("0")]: { latestHandshake: now - 120, rxBytes: 2.1e8, txBytes: 1.4e9 } },
  },
};
const ANSWER = {
  type: "answer",
  text: "It fell from 4.3% in January to 2.1% in March.",
  chart: {
    title: "Retail inflation, % a year",
    unit: "%",
    points: [4.3, 3.1, 2.1].map((value, i) => ({ period: `${["Jan", "Feb", "Mar"][i]} 2026`, value })),
  },
  pinnable: true,
  query: { title: "Retail inflation", unit: "%", dataset: "CPI", filters: {}, valueField: "inflation" },
};
const PLAN = {
  v: 1,
  balance: 42_000,
  salary: 65_000,
  payDay: 1,
  expenses: [{ id: "e1", name: "Rent", amount: 22_000, everyMonths: 1, nextDue: "2027-01-01", anchorDay: 1 }],
  target: { name: "Laptop", price: 120_000 },
};
const LOOP = {
  downloadUrl: "https://bucket.invalid/loop",
  expiresAt: new Date(Date.now() + 300_000).toISOString(),
  peaks: Array.from({ length: 240 }, (_, i) => Math.abs(Math.sin(i / 9))),
  durationSec: 92,
  sampleRate: 44_100,
  channels: 2,
  tempoBpm: 96,
  loopStartSec: 8,
  loopEndSec: 100,
  crossfadeMs: 50,
  targetLufs: -14,
  hasMetadata: true,
};
const person = (sub: string, status: string, grants: object[] = []) => ({
  sub,
  username: sub,
  email: `${sub}@example.com`,
  createdAt: "2026-12-22T09:00:00Z",
  groups: [],
  status,
  grants: grants.map((grant) => ({ sub, email: `${sub}@example.com`, grantedAt: 0, ...grant })),
});
const USERS = [
  person("someone.with.quite.a.long.address", "pending"),
  person("friend", "member", [
    { action: "newsdesk:read", expiresAt: now + 14 * 86_400 },
    { action: "newsdesk:ask", limit: 20, used: 20, expiresAt: now + 14 * 86_400 },
    { action: "looper:process", limit: 5, used: 2, expiresAt: now - 86_400 },
  ]),
  person("owner", "owner"),
];
const RESUME = {
  headline: { name: "Sample Name", title: "Sample title", summary: "One or two lines." },
  work: [{ role: "Sample role", org: "Sample company", start: "2024", end: "Present", bullets: ["A line."] }],
  skills: [{ group: "Languages", items: ["TypeScript"] }],
};
const choose = (page: Page, name: string, mimeType: string) =>
  page.locator('input[type="file"]').setInputFiles({ name, mimeType, buffer: Buffer.from("sample") });

const PAGES: { name: string; path: string; ready: (page: Page) => Promise<void> }[] = [
  {
    name: "the list of tools",
    path: "/tools",
    ready: (page) => expect(page.getByRole("link", { name: /DNS/ })).toBeVisible(),
  },
  {
    name: "DNS",
    path: "/tools/dns",
    ready: (page) => expect(page.getByRole("figure", { name: /Queries and blocked/ })).toBeVisible(),
  },
  {
    name: "VPN",
    path: "/tools/vpn",
    ready: (page) => expect(page.getByText("Laptop", { exact: true }).first()).toBeVisible(),
  },
  {
    name: "a new device's dialog",
    path: "/tools/vpn",
    ready: async (page) => {
      await page.getByLabel("Name").fill("tablet");
      await page.getByRole("button", { name: "Add peer" }).click();
      await expect(page.getByRole("dialog", { name: "New device config" }).locator("canvas")).toBeVisible();
    },
  },
  {
    name: "News Desk with Ask MoSPI open",
    path: "/tools/news-desk",
    ready: async (page) => {
      await page.getByRole("button", { name: "Ask MoSPI" }).click();
      await page.getByRole("textbox", { name: "Question" }).fill("How has retail inflation moved?");
      await page.getByRole("button", { name: "Ask", exact: true }).click();
      await expect(page.getByRole("figure", { name: /Retail inflation/ })).toBeVisible();
    },
  },
  {
    name: "Money Planner",
    path: "/tools/money-planner",
    ready: async (page) => {
      await expect(page.getByRole("figure", { name: "Balance until then" })).toBeVisible();
      await page.getByText("How this adds up").click();
    },
  },
  {
    name: "BGM Looper",
    path: "/tools/bgm-looper",
    ready: (page) => expect(page.getByRole("heading", { name: "Drop a track here" })).toBeVisible(),
  },
  {
    name: "a finished loop",
    path: "/tools/bgm-looper",
    ready: async (page) => {
      await choose(page, "sample-track.wav", "audio/wav");
      await expect(page.getByRole("link", { name: "Download the loop" })).toBeVisible();
      await expect(page.getByText("96 BPM")).toBeVisible();
    },
  },
  {
    name: "Access",
    path: "/tools/access-admin",
    ready: (page) => expect(page.getByRole("button", { name: /^Approve/ })).toBeVisible(),
  },
  {
    name: "Resume admin",
    path: "/tools/resume-admin",
    ready: async (page) => {
      await choose(page, "sample-resume.pdf", "application/pdf");
      await expect(page.getByText("Read, check it")).toBeVisible();
      // Part of the picture: a field with something wrong in it.
      await page.getByRole("textbox", { name: "Extracted content" }).fill("{");
      await expect(page.getByText("Not valid JSON")).toBeVisible();
    },
  },
  {
    name: "Newsletter admin",
    path: "/tools/newsletter-admin",
    ready: (page) => expect(page.getByRole("heading", { level: 1, name: "Send an issue" })).toBeVisible(),
  },
];

for (const { name, path, ready } of PAGES) {
  test(`${name}: accessible by day and by night, and never scrolls sideways`, async ({ page, baseURL }) => {
    await signIn(page, baseURL!);
    await page.addInitScript((plan) => localStorage.setItem("money-planner", plan), JSON.stringify(PLAN));
    await page.route("**/api/vpn", (route) => route.fulfill({ json: VPN }));
    await page.route("**/api/vpn/peers", (route) =>
      route.fulfill({
        json: { ...VPN, peer: { ...peers[0], id: "p9", name: "tablet", address: "10.66.66.9" } },
      }),
    );
    await page.route("**/api/looper/upload-url", (route) =>
      route.fulfill({ json: { key: "uploads/sample.wav", uploadUrl: "/sample-upload" } }),
    );
    await page.route("**/api/looper/process", (route) => route.fulfill({ json: LOOP }));
    await page.route("**/api/access/users", (route) => route.fulfill({ json: { users: USERS } }));
    await page.route("**/api/resume/upload-url", (route) =>
      route.fulfill({ json: { draftId: "sample", uploadUrl: "/sample-upload" } }),
    );
    await page.route("**/api/resume/extract", (route) => route.fulfill({ json: { draftId: "sample", resume: RESUME } }));
    await page.route("**/sample-upload", (route) => route.fulfill({ status: 200 }));
    await page.route("**/api/news-desk/ask", (route) => route.fulfill({ body: `${JSON.stringify(ANSWER)}\n` }));

    for (const colorScheme of ["light", "dark"] as const) {
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.emulateMedia({ colorScheme });
      await page.goto(path);
      await expect(page.locator("html")).toHaveClass(colorScheme === "dark" ? /\bdark\b/ : /^(?!.*\bdark\b)/);
      await ready(page);
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map(({ id, nodes }) => [id, nodes.map(({ html }) => html)])).toEqual([]);
    }
    // The same widths as layout.spec.ts.
    for (const width of [320, 390, 600, 768, 899, 900, 1120, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      const over = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(over, `at ${width}px`).toBeLessThanOrEqual(0);
    }
  });
}
