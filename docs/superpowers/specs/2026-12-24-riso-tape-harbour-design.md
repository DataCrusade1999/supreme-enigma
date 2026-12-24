# The site on riso-tape, with a harbour home page — design

Issue: #678. Epic: #672. Written 2026-12-24.

Decisions marked **(owner)** were made by the owner on 2026-12-24. Decisions marked **(call)** were made while writing this and stand unless the owner overrides them.

Pictures of the approved look, and the prototype's code, are in [`2026-12-24-riso-tape-harbour/`](2026-12-24-riso-tape-harbour/): `light-1440.webp`, `dark-1440.webp`, `light-390.webp`, `dark-390.webp` and `prototype/`. The prototype is there to read and port, not to run: its built script and textures are left out. Where this document and the pictures disagree on appearance, the pictures win, except where a change is listed under "Changes from the pictures".

## Intent

The site moves from its current look (teal, Instrument Serif, IBM Plex) to riso-tape, the owner's own design system. The home page stops being about BGM Looper. It shows four things the owner runs and how a change reaches production, and leaves the reader to draw the conclusion. The copy never states a role or an ambition (owner).

## Goals

- A home page drawn as a harbour, in 3D on desktop, with a light and a dark mode (owner).
- Every public page and tool page on riso-tape, with the old tokens and fonts gone (#672).
- BGM Looper is one of four projects (owner).
- Every riso-tape bug or gap found on the way becomes an issue in its repo, in that repo's format (owner). Nothing in riso-tape is fixed from here.

## Non-goals

- Copying riso-tape's own site, or using its cassette (owner).
- A CMS. #671 follows this work. Each page's copy stays together in one place so #671 can replace it.
- New tools, or changes to what any tool does.
- 3D anywhere but the home page.

## Anti-goals

These would make it a failure even if it works:

- A visitor on a phone, with reduced motion or without WebGL downloads the 3D code or misses any content.
- Text that is hard to read because of the paper texture.
- Production showing half of the old look and half of the new one.
- Copy that claims something that isn't true, or that goes out of date by itself.
- A public page that gives away the private network's hostnames, addresses or client names.

## Changes to #672

| #672 says | This design |
|---|---|
| Starts after riso-tape 1.0 | Starts on 0.9.0, pinned to the exact version (owner asked to start now) |
| Hero cassette | A harbour (owner) |
| Tools grid from `web/lib/route-gate.ts` | "Things I run": four projects from `web/content/projects.ts` (owner). The tools hub at `/tools` keeps its list from `route-gate.ts` |
| Bands for the home hero and newsletter sign-up | Not used on the home page. Overprint is still the base theme everywhere |
| Fonts through `next/font`: Bricolage Grotesque, Grenze Gotisch, Sixtyfour | riso-tape's own font files. Bricolage Grotesque for text and headings, Shrikhand for the name. Grenze Gotisch and Sixtyfour are not loaded on the home page, because riso-tape allows one display face a page |

## The home page

Top to bottom:

1. **Header.** Projects, Blog, Newsletter, Resume, About, Contact, and a button that switches mode. The button for BGM Looper is removed (call).
2. **Name and line.** "Ashutosh Pandey", then "I build small tools, check every change and keep them running." A sun sits behind the end of the name.
3. **The harbour.** A lighthouse, a factory, a radio mast and a ferris wheel on a quay, with three buoys and a cargo ship. Each building stands for one project. Pointing at or focusing a project moves the camera to its building.
4. **Things I run.** A yellow band with four links.
5. **The ship.** The same harbour from the water, with the ship passing the three buoys.
6. **How a change ships.** A green band: dev, stage, main.
7. **Writing**, and **New posts by email**.
8. **Footer.** Copyright, Source (the GitHub repository), Changelog (`CHANGELOG.md` on GitHub), Sign in (`/login`).

The command bar (Ctrl or Cmd + K) stays. On every other page the header starts with the name, linking home.

### Copy, where it links and what backs it

| Project | Text | Links to | Backed by |
|---|---|---|---|
| This website | Three copies in three accounts. A change has to pass on two before it reaches this one. | `/projects/this-website` | #397, `CLAUDE.md` "Branching & releases" |
| riso-tape | The design system behind this page. Every colour pair is checked and every release is signed. | `/projects/riso-tape` | riso-tape `DESIGN.md` 2.3; signed provenance on npm and GitHub releases |
| Private network | A VPN with its own encrypted DNS, and an alarm for when it stops answering. | `/projects/private-network` | #591, #655 |
| BGM Looper | Turns a music track into one that loops without a seam. | `/projects/bgm-looper` | the tool itself |

The private network is listed publicly (owner). Its page says what it does and how it is watched. It carries no hostname, address, region, client name or count.

| Step | Text | Backed by |
|---|---|---|
| dev | Scanned, linted and tested. | the `test` job on pull requests into `dev` |
| stage | Used by hand, then tested again on Windows and macOS. | the promotion flow; `e2e-cross-os` on pull requests into `main` |
| main | v1.18.0, out since 7 December 2026. | the latest GitHub release |

The version and date come from GitHub's public "latest release" API, cached for an hour (call). They can't be fixed at build time, because the release is tagged after the build. If the request fails, the line reads "What you are looking at."

**Writing (call).** Shows the two newest posts. The only post today is the Keystatic sample, so the sample is deleted and the section is hidden until there is a real post. The email sign-up then takes the full width.

## Colour and paper

Light mode is white paper and dark mode is blue paper (owner). The two project bands look the same in both.

| Name | Value | Used for |
|---|---|---|
| paper | `#ffffff` | light page; the Writing section in both modes |
| blue | `#1a0be0` | dark page; text on white in dark mode; trees and containers |
| ink | `#0a0a0f` | text on white and yellow |
| red | `#ff4326` | lighthouse, buoys, buttons, dark mode's sun |
| red text | `#d91e00`, `#c21a00` | the name and dates on white |
| yellow | `#ffc400` | Things I run, light mode's sun, dark mode's buildings |
| green | `#00695c` | How a change ships, the water |

Contrast on the flat colours: white on blue 9.7, ink on yellow 12.4, white on green 6.6, red text on white 5.1 and 6.1, ink on red 5.7. With the paper texture on top, the lowest point measured on the green band is 4.5, which is the minimum for body text, and 8.6 on yellow. The texture must not get stronger. White on red is 3.5 and is allowed only for the name.

These colours are the site's own, on top of riso-tape. They go in through riso-tape's "your own ground" feature (`--rt-ground-surface` with `data-rt-ground="custom-light"` or `"custom-dark"`), so its components keep working on them. `web/lib/portfolio-tokens.test.ts` checks every pair in the table.

**Exception to riso-tape's rules.** `DESIGN.md` 2.11 says "No green, even here". The owner chose the green band after seeing it, so this site breaks that rule on purpose. It is recorded here and is not a riso-tape bug.

**Paper.** One grain and one set of creases, drawn as black and white with transparency so they look equally strong on every colour (owner: the grain must be consistent). A light ink-wear layer sits on top. Text sits above the paper. The prototype's textures total about 690 KB, too much for a home page. The target is under 250 KB in all, loaded without holding up the first paint (call).

## Type

- The name uses Shrikhand through riso-tape's `Title` component with `size="name"`, `face="display"` and `look="layered"`, which prints two colours behind the letters.
- Section headings use `Title` with `size="heading"` and `look="layered"`.
- If `Title` can't take the site's colours for those two layers, use a site-level `text-shadow` and file the gap in riso-tape.

## Changes from the pictures

- **The name on phones is larger and takes two lines (call).** The prototype draws it at 39px on a 390px screen. riso-tape's minimum for Shrikhand is 40px, and `Title` starts at 52px.
- **Section headings start at 40px, not 38px (call)**, the smallest size that may carry a second colour.

## The 3D scene

riso-tape's rules apply (`DESIGN.md` 4.1, `canRender3D`):

- 3D runs only at 900px and wider with a mouse, and never with reduced motion, data saving or no WebGL2. Everyone else gets the flat SVG buildings, one above each project.
- The flat version is in the server's HTML. The 3D code loads after the main content has painted, and fades in after its first frame.
- The canvas is hidden from screen readers. All text and links are ordinary HTML.
- Nothing is drawn while the scene is off screen. The scene pauses after 20 seconds without mouse movement.

| Budget | Limit | Prototype |
|---|---|---|
| Code, compressed | 200 KB | about 150 KB |
| Draw calls, both views visible | 30 | about 50 |
| Frame time | 16.7 ms | 16.7 ms median, 17.3 ms at the 95th percentile, on the owner's laptop |

Draw calls are over budget. The buildings don't move apart from the wheel, the ship and the beam, so the fixed parts are merged into one mesh per colour. This is done before the scene ships.

The scene lives in `web/components/home/`, not in riso-tape.

## Light and dark

- The switch keeps today's mechanism: the `.dark` class and the `theme` key in `localStorage`. `data-theme` is set beside it, because riso-tape reads that.
- **The first visit follows the device's setting (call).** Today the site always starts dark. A saved choice still wins. This changes `lib/theme-script.ts`, whose hash `lib/csp.ts` computes from the text, and `e2e/theme.spec.ts`.
- Dark mode turns the lights on: yellow buildings, lit windows, and the lighthouse beam.

## Every other page

- **Header, footer, about, projects, contact, resume and newsletter pages:** the home page's header, footer, paper and colours, with riso-tape components and no 3D (call).
- **Blog posts and newsletter issues:** changed by the owner on 2026-12-24 (#701). The site's header, colours and a drawing at the top; the text on plain ground without texture, white by day and pale blue by night. Dark blue is only for the header at night and the footer.
- **`/resume.pdf`:** plain Overprint, in riso-tape's own light and dark, without creases or grain (call). Long reading needs a calm background. riso-tape's dark is navy. An earlier suggestion of black is dropped, because riso-tape bans a near-black page with one accent.
- **Tool pages:** see below.
- `/projects/[slug]` stops hard-coding BGM Looper's details. #677 is done as part of this.

## Tool pages

Approved by the owner on 2026-12-24 from a canvas. This replaces the earlier call that they would be plain.

- **Paper:** the public pages' colours and grain, with fewer and larger creases.
- **Banner:** every tool opens with a full-width banner in its own colour, with a line pattern of its own and its 3D object before a white half circle. DNS and VPN are green, News Desk and Money Planner yellow, BGM Looper red. The admin pages are yellow by day and white by night. DNS has no yellow anywhere. The content editor has no banner, because Keystatic draws that page.
- **Day:** white sections. Admin pages use no blue and no black. Money Planner's chart and table sit on white cards with black outlines.
- **Night:** the header is blue, the first section pale blue (`#dde1ff`) with ink text, the others white. No dark blue, and never a wholly blue screen.
- **Tools list:** the tools' 3D objects stand in a line above cards with flat icons.
- **Sign-in:** a red door with rays of light, in solid colours without print dots, fading into the page. Ajar before signing in, open once signed in, shut after a failed sign-in, on its chain while access is waiting, barred and padlocked when access is refused. The opening never delays entry.
- **Charts:** riso-tape's, wherever the numbers suit one.
- **3D:** the same rules as the home page. Without it, still pictures of the same objects.

## Approaches considered

### How to replace the old look

1. **Keep the old colour names for a while, pointing at the new values, and rebuild page by page.** Picked (call). 54 files use the old colour classes. Pages that haven't been rebuilt stay readable, and each pull request stays small enough to review.
2. **Replace everything in one pull request.** Rejected: too large to review, and Chromatic would flag every page at once.
3. **Run both styles side by side, with new pages under a separate layout.** Rejected: two sets of fonts and base styles on one site, and shared components would need two versions.

### How to draw the harbour

1. **three.js with riso-tape's `RisoMaterial`, and flat SVG for everyone else.** Picked (owner: use 3D). The prototype works this way.
2. **Flat SVG only.** Rejected: the owner wants 3D.
3. **A recorded video or images of the 3D scene.** Rejected: large files, a fixed size, and no camera movement towards a project.

## Pull requests

Each has its own issue under #672 and goes into `dev`.

1. **Foundation.** riso-tape installed, its styles and fonts loaded, old colour names pointing at new values, the theme switch, the contrast test.
2. **Header, footer and public pages**, including #677 and the four project entries.
3. **Home page.** Flat version first, then the 3D scene.
4. **Tool pages.** DNS, VPN, News Desk, Money Planner, BGM Looper and the hub, and the sign-in, access and admin pages.
5. **Blog and newsletter pages.** The old colour names and fonts are removed.

Nothing is promoted to `stage` between 1 and 3 (call), so production never shows a half-changed public site. Fixes that can't wait go out from a branch off `main`.

## How we know it works

- Lint, Vitest, `tsc` and Playwright pass. The accessibility tests cover the home page in both modes.
- New tests cover: the four projects and their links; the release line, with GitHub answering and failing; no 3D code requested on a phone, with a touch screen or with reduced motion; the first visit following the device's setting.
- Playwright checks that nothing scrolls sideways at 320, 390, 768, 1440 and 1920.
- Contrast is measured on a screenshot with the paper on, not only on the flat colours.
- Chromatic and Playwright screenshots use the flat version, because WebGL output differs between machines.
- A script counts draw calls and frame time before the home page merges.
- The owner looks at each stage on https://dev.ashutosh-pandey.com.

## Left to the builder

- How the scene code is split into files, and how the merged meshes are built.
- The file format and size of each texture, within the budget.
- Exact spacing between breakpoints, using riso-tape's spacing.
- Wording on the four project pages, within the limits above.

## Changes after seeing it built (2026-12-24)

- The page should look made for the visitor's screen, whatever its size. The
  first screen is as tall as the window allows and holds the whole harbour.
  Content is 1280px wide at most.
- The links stay at the top while the page scrolls. On a phone they are one row
  that scrolls sideways.
- "How a change ships" is ink instead of green, which was the sea's colour.
- The buoys have a hull, an open tower and a lamp; the first ones looked like
  traffic cones.
- The footer is blue in both modes; white on white, it ran into the sign-up.
- The 3D has a line along every hard edge, dots of 1px instead of riso-tape's 2,
  and up to 2 device pixels a CSS pixel. Without them it looked crude.
- A letter in a bottle stands beside the sign-up on the home page while there
  are no posts, and on the newsletter page.
