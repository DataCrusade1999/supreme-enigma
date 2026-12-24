# Harbour home page: implementation plan

**Goal:** the home page of the design, drawn flat for everyone and in 3D on desktop.

**Spec:** [`2026-12-24-riso-tape-harbour-design.md`](../specs/2026-12-24-riso-tape-harbour-design.md). **Issue:** #688, phase 3 of #672.

**Architecture:** the page is server-rendered and complete without scripts. From 900px up it reserves two stages, one for the harbour and one for the ship, and draws them flat. One client component, `HarbourStage`, wraps the page; after load it asks `canRender3D` and only then imports the scene, which draws both stages with one renderer. The canvases fade in over the drawings, so nothing on the page moves, and any failure shows the drawings again.

**Tech stack:** Next.js 16, Tailwind v4, `@datacrusade1999/riso-tape` 0.9.0, `three` 0.188, Vitest, Playwright.

## Global constraints

- 3D only at 900px and up with a mouse, never with reduced motion, data saving or without WebGL2.
- Under 30 draw calls for both views together; at most 200 KB of compressed 3D code.
- Copy, colours and links exactly as in the spec. The private network page and card name no host, address, region or client.
- Nothing is drawn while a stage is off screen, and the scene pauses after 20 seconds without mouse movement.

## Decisions

- **Order of layers.** Band colours, drawings and canvases sit at `z-index: -2`, the paper at `-1` and text above it, all in the stacking context of `.site-page`. No band may open a stacking context of its own.
- **Colours on a band.** riso-tape's variables are worked out on `.site-page`, so a band repeats that block of declarations with its own `--site-ground` and `--site-text`.
- **Draw calls.** Everything is one mesh per ink, the moving parts included. Each vertex carries the number of the part it belongs to, and `HarbourMaterial` (a `RisoMaterial` with one line of its vertex shader changed) moves it by that part's matrix. `RisoMaterial` has no support for instances or batches; that is filed in riso-tape. A test fails if a new riso-tape version changes the line.
- **Tests.** Playwright runs with reduced motion, so every page test gets the drawings on any machine. One spec turns motion on to test the 3D.

## Review focus

- WebGL lost or failing mid-visit: the drawings come back.
- Switching mode while the 3D is loading: both end in the same mode.
- A window resized across 900px: no empty gap.
- An empty blog: `/blog` says so and the build passes, also when `content/blog/` doesn't exist.
- 200% zoom or larger text: the name and the bands wrap and nothing is cut off.
- GitHub slow, down or answering with something unexpected: the plain sentence, and the page still builds.

### Task 1: The sample post goes

**Files:** `content/blog/hello-world.mdx` (deleted), `web/app/(site)/blog/`, `web/lib/keystatic-reader.test.ts`, `web/components/blog/BlogList.tsx`, `web/e2e/`.

- [ ] Tests first: `BlogPage` with no posts shows "Nothing here yet." and no list.
- [ ] Delete the post. Check that the reader returns an empty list when the folder is missing.
- [ ] Point the reader, accessibility, page and warm-up tests at the newsletter sample or an empty blog.

### Task 2: The release line

**Files:** new `web/lib/site/latest-release.ts` and its test.

**Produces:** `releaseLine(): Promise<string>`.

- [ ] Tests first: a release gives "v1.18.0, out since 7 December 2026."; a 500, a timeout, a thrown error and a body without the fields each give "What you are looking at."
- [ ] `fetch` GitHub's latest release with `next: { revalidate: 3600 }` and a 3 second timeout. Dates in UTC. The page sets `revalidate = 3600`, so a failure is retried within the hour.

### Task 3: The flat page

**Files:** `web/app/(site)/page.tsx`, new `web/components/home/` (`Buildings.tsx`, `Ship.tsx`, `BandTitle.tsx`), `web/app/globals.css`, `web/components/newsletter/SubscribeForm.tsx`, `web/lib/portfolio-tokens.test.ts`, `web/app/layout.tsx` (description).

- [ ] Tests first: the name, four links in the spec's order, three steps, the release line, the sign-up, no Writing heading while there are no posts and the two newest once there are.
- [ ] Build it. Below 900px one drawing sits above each project; from 900px the four stand in the stage.
- [ ] Delete `FeaturedTool` and the waveform's animations if nothing else uses them.

### Task 4: The 3D scene

**Files:** new `web/components/home/HarbourStage.tsx` and `web/components/home/harbour/` (`material.ts`, `model.ts`, `scene.ts`), `web/e2e/harbour.spec.ts`, `web/playwright.config.ts`.

- [ ] Tests first: every ink is one mesh and both views together stay under 30; the shader line is still in riso-tape's material; the stage doesn't import the scene when `canRender3D` is false; a failed or lost scene shows the drawings; the mode is read after the import and followed afterwards.
- [ ] Port `prototype/harbour.js`.
- [ ] Browser tests: no 3D file requested on a phone, a touch screen or with reduced motion; the scene appears with motion on; the drawings return after a lost context and after a resize below 900px.

### Task 5: Whole-page checks

- [ ] Look at 320, 390, 768, 1440 and 1920 in both modes and compare with the approved pictures.
- [ ] Contrast behind text with the paper on, every band, both modes.
- [ ] Draw calls, frame time, size of the 3D code, layout shift.
- [ ] Vitest, lint, `tsc`, Storybook, Playwright.
- [ ] `CHANGELOG.md`, `.claude/rules/web.md`. `/code-review` at medium effort.
