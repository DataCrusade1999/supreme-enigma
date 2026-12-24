# Tool pages, first half: implementation plan

**Goal:** the tools list, the sign-in door, DNS, VPN, News Desk and Money Planner in the approved design.

**Spec:** [`2026-12-24-riso-tape-harbour-design.md`](../specs/2026-12-24-riso-tape-harbour-design.md), "Tool pages". **Issue:** #690, phase 4a of #672.

**Architecture:** every page sits in one `ToolFrame` (paper, header, main, command bar) and opens with a `ToolBanner`, which a client dashboard can render because its contents are live. Pictures are stills in `public/art/`, in the server's HTML or its stylesheet. On a desktop that can run it, one client component, `ToolScene`, lays a moving 3D view over them.

**Tech stack:** Next.js 16, Tailwind v4, `@datacrusade1999/riso-tape` 0.9.0, `three` 0.188, Vitest, Playwright.

## Global constraints

- Looks only. No tool changes what it does, and no auth route or proxy rule changes.
- The app's wording stays unless a riso-tape rule bans a character in it (middle dots, arrows) or the control is a different kind.
- 3D only at 900px and up with a mouse, never with reduced motion, data saving or without WebGL2. Under 30 draw calls a view.
- Nothing between `.site-page` and a band opens a stacking context. `mask` and `transform` go on pictures only.
- Real network details appear in no story, test or picture.

## Decisions

- **The open door.** There is no page between signing in and the tool, and adding one would delay entry. Clicking "Sign in" leaves a note in `sessionStorage`; the first tool page to load afterwards finds it, removes it and plays the door opening once over the page, which is already loaded and usable. No note, an old note or reduced motion: nothing plays.
- **Banner pictures** are the 3D objects' own stills, so the page looks the same before and without the 3D.
- **The tools list's row of objects** is one still for each tool the account can open.
- **Draw calls.** As in the harbour: one mesh for each ink and one for the lines, with a matrix for each moving part.
- **Control changes** that tests and screen readers notice: the DNS period and News Desk regions become radio buttons; charts are figures named by their title, not images; a busy button is `aria-disabled`.
- **The charts' tables** stay in the page, so a test looks for a number inside its section.

## Review focus

- Closing the new device dialog by Escape or by clicking outside drops the private key, as Close does.
- Submitting a form with a disabled button by pressing Enter does nothing.
- A topic chip can't be switched off by pressing it again.
- A balance that goes below zero shows no chart instead of a wrong one.
- WebGL lost or refused: the stills come back.
- An account with one tool, no tools or grants.

### Task 1: Frame, banner and colours

**Files:** new `web/components/tools/{ToolFrame,ToolHeader,ToolBanner,Band,patterns}.tsx`, `web/components/tools/tools.css`, `web/public/art/`; `web/app/globals.css`, `web/lib/portfolio-tokens.test.ts`.

**Produces:** `ToolFrame({ bare?, children })`, `ToolBanner({ tool, title, lead?, children? })`, `Band({ kind, children })`, `ToolCard`-style `Card({ children })`.

- [x] Tests first: the frame has the name link, the Tools link, the switch and `main#content`; `bare` has no Tools link; the banner has the `h1` and hides its picture from screen readers; contrast for every new pair.
- [x] Build it. Fewer, larger creases than the public pages.

### Task 2: Tools list

**Files:** `web/app/tools/page.tsx`, new `web/components/tools/ToolArt.tsx`.

- [x] The existing tests stay as they are. Add: one still for each visible tool.

### Task 3: The door

**Files:** `web/app/{login,access-denied,access-requested}/page.tsx`, `web/app/tools/layout.tsx`, new `web/components/tools/{Door,DoorOpening,SignInLink}.tsx`.

**Produces:** `Door({ state })` with `"ajar" | "open" | "shut" | "chain" | "locked"`.

- [x] Tests first: each page's door state; the note is written on click, read once, and ignored after ten minutes and with reduced motion.
- [x] Delete `GridBackdrop` and `LoopRing`, which only the old sign-in page uses.

### Task 4: DNS

**Files:** `web/components/dns/DnsDashboard.tsx`, `web/app/tools/dns/page.tsx`, `web/e2e/dns.spec.ts`; delete `QueryChart.tsx`.

- [x] Tests first: the changed roles, the three answer shares, the traffic chart, "No query history yet."

### Task 5: VPN

**Files:** `web/components/vpn/{VpnDashboard,NewPeerConfig}.tsx`, `web/app/tools/vpn/page.tsx`, `web/e2e/vpn.spec.ts`.

- [x] Tests first: Enter with an empty name sends nothing; Escape removes the key from the page.

### Task 6: News Desk

**Files:** `web/components/news-desk/`, `web/app/tools/news-desk/page.tsx`, `web/e2e/news-desk.spec.ts`; delete `LineChart.tsx`.

- [x] Tests first: regions as radio buttons, a pressed topic stays pressed, a series with values below zero keeps its numbers in a table.

### Task 7: Money Planner

**Files:** `web/components/money-planner/`, `web/app/tools/money-planner/page.tsx`.

- [x] Tests first: the balance chart, and none when the balance dips below zero.

### Task 8: 3D

**Files:** new `web/components/tools/{ToolScene.tsx,scene/}`, `web/components/site/keep-scene.ts`, `web/components/home/HarbourStage.tsx`, `web/components/home/harbour/shapes.ts`.

- [x] Tests first: under 30 draw calls for the row of nine and for every door state.
- [x] Build it. A lost context, a failed import or a narrow window shows the stills.

### Task 9: Checks and docs

- [x] Playwright: accessibility in both modes and no sideways scroll for the five signed-in pages, the open dialog and the Ask panel; `/tools/dns` in the script policy test.
- [x] `CHANGELOG.md`, `.claude/rules/web.md`, stories.
- [ ] Pull request, `/code-review` at medium, GitHub checks, Chrome by day and night, then the owner looks.
