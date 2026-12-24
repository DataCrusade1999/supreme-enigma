# riso-tape foundation — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Put the site on riso-tape's tokens, fonts and light and dark themes without rebuilding any page.

**Architecture:** `web/app/globals.css` imports riso-tape and redefines the old Tailwind names (`bg`, `fg`, `muted` and so on) as aliases of riso-tape's colour roles, so the 54 files using them follow the new theme. The theme script and `setTheme` write `data-theme` beside `.dark`.

**Tech Stack:** Next.js 16, Tailwind CSS v4, `@datacrusade1999/riso-tape` 0.9.0, Vitest, Playwright, Storybook.

**Spec:** `docs/superpowers/specs/2026-12-24-riso-tape-harbour-design.md` (issue #680, epic #672). This is pull request 1 of 5; the others get their own plans.

## Global Constraints

- `@datacrusade1999/riso-tape` is pinned to exactly `0.9.0`.
- Layer order: `@layer theme, base, riso-tape, components, utilities;` before any import.
- Fonts come from riso-tape's own files, not `next/font`.
- A saved choice in `localStorage.theme` wins over the device's setting.
- Site palette: paper `#ffffff`, blue `#1a0be0`, ink `#0a0a0f`, red `#ff4326`, red text `#d91e00` and `#c21a00`, yellow `#ffc400`, green `#00695c`.
- Body text is at least 4.5:1, large text and graphics at least 3:1.
- riso-tape's breakpoints replace Tailwind's (`sm` 600, `md` 900, `lg` 1120).
- riso-tape bugs are filed in its repo, not fixed here.

## Review Focus

1. **`localStorage` blocked** (private mode, strict settings): the theme still follows the device. Pinned in Task 1.
2. **A junk value saved under `theme`:** treated as no choice. Pinned in Task 1.
3. **JavaScript off:** the page renders in one complete theme (dark), not a mix. Pinned in Task 1.
4. **Widths between the old and new breakpoints (768 to 899):** pages use the narrow layout with nothing cut off or scrolling sideways. Pinned in Task 3.
5. **Error text:** riso-tape's red fails contrast as text on light paper, so `peak` uses the site's red there. Pinned in Task 2.

---

### Task 1: Theme switch

**Files:**
- Modify: `web/lib/theme-script.ts`, `web/lib/site/theme.ts`, `web/app/layout.tsx`
- Test: `web/lib/theme-script.test.ts` (new), `web/lib/site/theme.test.ts` (new), `web/e2e/theme.spec.ts`

**Interfaces:**
- Produces: `THEME_INIT_SCRIPT` and `setTheme(theme: "dark" | "light")`; both leave `<html>` with the class `dark` exactly when `data-theme="dark"`, and `data-theme="light"` otherwise.

- [x] Write `theme-script.test.ts`: run the script with `matchMedia` and `localStorage` stubbed. Cases: device dark; device light; saved `light` on a dark device; saved `dark` on a light device; saved `purple`; `localStorage` throwing. Assert the class and the attribute each time.
- [x] Write `theme.test.ts`: `setTheme` sets the class, the attribute and the saved value, and fires `THEME_CHANGE_EVENT`.
- [x] Run `npx vitest run lib/theme-script.test.ts lib/site/theme.test.ts`. Expected: FAIL on the attribute and the device cases.
- [x] Implement. `layout.tsx` renders `<html className="dark" data-theme="dark">` for visitors without JavaScript.
- [x] Run them again. Expected: PASS.
- [x] Rewrite `e2e/theme.spec.ts`: device light, device dark, a saved choice surviving a reload and a navigation, and the page with JavaScript off.

### Task 2: Tokens, fonts and palette

**Files:**
- Modify: `web/package.json`, `web/package-lock.json`, `web/app/globals.css`, `web/app/layout.tsx`, `web/.storybook/preview.tsx`, `web/.storybook/decorators.tsx`, `web/.storybook/decorators.test.tsx`
- Test: `web/lib/portfolio-tokens.test.ts`

**Interfaces:**
- Produces: CSS variables `--site-paper`, `--site-blue`, `--site-ink`, `--site-red`, `--site-red-text`, `--site-red-deep`, `--site-yellow`, `--site-green`; Tailwind names `bg`, `surface`, `fg`, `muted`, `line`, `rule-heavy`, `accent`, `peak`, `font-display`, `font-ui` as aliases until pull request 5 removes them.

- [x] Install: `npm install --save-exact @datacrusade1999/riso-tape@0.9.0`.
- [x] Rewrite `portfolio-tokens.test.ts` to read `--site-*` out of `globals.css` and riso-tape's values from `@datacrusade1999/riso-tape/tokens`. Check every pair in the spec's palette, every alias pair in both modes, and that `globals.css` has none of the old teal values.
- [x] Run it. Expected: FAIL, no `--site-*` variables.
- [x] Rewrite the top of `globals.css`; remove `next/font` from `layout.tsx` and Storybook, with the decorator only it used.
- [x] Run it again, then `npm run lint`, `npx tsc --noEmit` and `npm test`. Expected: PASS.

### Task 3: Every page still works

**Files:**
- Modify: `web/e2e/a11y.spec.ts`, `CHANGELOG.md`, `.claude/rules/web.md`
- Test: `web/e2e/layout.spec.ts` (new)

- [x] Run the accessibility tests in light and dark.
- [x] Add `layout.spec.ts`: every public page at 320, 390, 768, 899, 1440 and 1920 has no sideways scroll.
- [x] Run `npm run test:e2e` and `npm run build-storybook`. Expected: PASS.
- [x] Look at every public page and the tools hub in both modes, at 390, 820 and 1440.
- [x] Update the theme description in `.claude/rules/web.md` and add the `CHANGELOG.md` entry.
