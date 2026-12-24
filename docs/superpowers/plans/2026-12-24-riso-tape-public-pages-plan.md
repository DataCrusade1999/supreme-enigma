# Header, footer and public pages on riso-tape: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The shared header, footer and paper, and the about, projects, contact, resume and newsletter list pages, look like the approved design.

**Architecture:** The `(site)` layout wraps every public page in `.site-paper`, a CSS class that sets riso-tape's `--rt-ground-*` and the text roles to the site's colours for light and dark. riso-tape's components read those variables, so they need no per-page styling. The textures are one component drawn behind the text.

**Tech stack:** Next.js 16, Tailwind v4, `@datacrusade1999/riso-tape` 0.9.0 (`SiteHeader`, `Footer`, `SkipLink`, `Page`, `Section`, `Grid`, `Title`, `Link`, `Button`), Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-24-riso-tape-harbour-design.md`. Issue: #685 (includes #677).

## Global constraints

- Colours: paper `#ffffff`, blue `#1a0be0`, ink `#0a0a0f`, red `#ff4326`, red text `#d91e00` and `#c21a00`, yellow `#ffc400`.
- The four textures total under 250 KB and don't hold up the first paint. The texture must not get stronger than the prototype's.
- Second-colour headings are 40px or larger. No tracked capitals, middle dots, arrow glyphs on links, or 01/02/03 on lists without an order.
- The private network page has no hostname, address, region, client name or count.
- No copy states a role or an ambition. Copy makes only claims the repository backs.
- Bugs in riso-tape are filed in its repository, not fixed or worked around silently here.

## Review focus

- A visitor with a saved choice that differs from the device: the switch's icon and label match the page before hydration.
- A blog post or newsletter issue opened from a paper page: it has the plain background.
- A published resume with long role names or many skills at 320px: nothing scrolls sideways.
- No published PDF: the resume page has no download button.
- Textures fail to load: the page is still readable flat colour.

### Task 1: Projects data and project pages (#677)

**Files:** `web/content/projects.ts`, new `web/content/projects.test.ts`, `web/app/(site)/projects/page.tsx`, `web/app/(site)/projects/[slug]/page.tsx` and their tests.

**Produces:** `Project = { slug; name; summary; about: string[]; links: { label; href }[]; builtWith: string[]; facts?: { label; value }[]; steps?: { title; detail }[]; demoGif? }`, in the order this-website, riso-tape, private-network, bgm-looper. Phase 3's home page uses `slug`, `name` and `summary`; `summary` is the exact text in the spec's table.

- [x] Tests: the four slugs in order and their spec text; each page shows its own details and none of BGM Looper's; the riso-tape link has no `nofollow`; the private network entry matches no hostname, IP address, AWS or Oracle region, or client count. Run them and see them fail.
- [x] Move BGM Looper's steps, "Built with" and settings into its entry, write the other three, and read them from the page. Run the tests.
- [x] Commit.

### Task 2: Paper, header and footer

**Files:** `web/public/paper/`, new `web/components/site/Paper.tsx`, `web/components/site/SiteHeader.tsx`, `SiteFooter.tsx`, `ThemeToggle.tsx`, `web/app/(site)/layout.tsx`, `web/app/globals.css`, tests and stories. `GridBackdrop` stays for sign-in until its phase.

- [x] Tests: the header's six links and no BGM Looper link; the current page is marked; the footer's three links; textures under 250 KB together; the switch's two labels are chosen by CSS from `.dark`, so they are right before hydration; every ground pair in the contrast test. Run them and see them fail.
- [x] Build them. A page opts out of the paper with `data-plain-paper`, read by `:has()`; blog posts and newsletter issues set it.
- [x] Measure layout shift with a slow font. (Measured at most 0.03 against a limit of 0.1, so nothing is preloaded.)
- [x] Run the tests. Compare the paper by eye with the approved pictures. Commit.

### Task 3: The pages

**Files:** `web/app/(site)/about`, `projects`, `contact`, `resume`, `newsletter/page.tsx`, new `web/components/site/PageTitle.tsx`. `PageMasthead` stays for the tool pages, blog and sign-in until their phases. `LoopRing` stays for sign-in and leaves about.

- [x] Tests: no bracketed placeholder on about or contact; the GitHub link is the real profile; LinkedIn is absent until there is an address; the resume's download button follows `pdfPublished`. Run them and see them fail.
- [x] Rebuild the pages. Rows with no known content are left out rather than stubbed. Run the tests. Commit.

### Task 4: Whole-site checks

- [x] Add the four project pages to the layout, accessibility and page tests.
- [x] Measure contrast on screenshots with the paper on, in both modes. 99.9% of the pixels behind text must be at 4.5 or better; single flecks may be lower. (Measured: light 5.5 or better everywhere; dark had to be softened.)
- [x] Vitest, lint, `tsc`, the production build, Storybook and Playwright pass. Look at every page at 390, 820 and 1440 in both modes.
- [x] Changelog, `.claude/rules/web.md`, pull request, `/code-review` if the diff has grown beyond looks and copy.
