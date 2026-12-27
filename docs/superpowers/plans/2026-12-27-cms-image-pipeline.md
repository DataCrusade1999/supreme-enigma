# CMS image pipeline Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a bare Strapi project in `cms/` whose image is built once on `dev`, scanned, signed, and promoted by digest to `stage` and `main`.

**Architecture:** one new workflow, `.github/workflows/cms.yml`. A build job with a read-only token builds the arm64 image, scans it and runs it. On `dev` a second job pushes and signs that image; on `stage` and `main` a job checks the earlier branch's signature and adds its own. A last job moves the branch's tag to the image of the branch's head.

**Tech Stack:** Strapi 5.67.0, Node 24 (Debian trixie slim), SQLite, GitHub Actions on `ubuntu-24.04-arm`, Trivy, cosign, skopeo, GHCR.

**Spec:** `docs/superpowers/specs/2026-12-16-strapi-cms-design.md`, "Build and deploy". Issue #798, epic #671.

## Global Constraints

- `deploy.yml` and `.github/dependabot.yml` don't change: an edit to the first redeploys the Lambda on every branch, and one to the second reruns every update (#797).
- Nothing is installed, built or scanned on the owner's laptop; GitHub Actions does it. The lockfile is made there too.
- Every action is pinned to a commit SHA and comes from an allowed owner, so cosign and skopeo are run as commands.
- Every version of Strapi's own packages is exact, and at least 7 days old when chosen.
- No secret has a default value in `cms/config/`, and none is in the image or in git.
- The image runs as `node`, not root.
- The workflow's name is part of the signing identity the server checks in stage 3: `https://github.com/DataCrusade1999/supreme-enigma/.github/workflows/cms.yml@refs/heads/<branch>`.
- The build key is `sha256(tree hash of cms/, blob hash of cms.yml)`.

## Review Focus

- The container starts without one of its secrets: it must stop with an error, not run with an empty key. (Task 2)
- An API request without a token, or for a user route such as `/api/auth/local/register`: refused. (Task 2)
- A run is repeated for a key that already has an image: no second digest under the key. (Task 3)
- An older run finishes after a newer one: the branch's tag stays on the head's image. (Task 3)
- A promotion arrives before the earlier branch has signed: it waits, and fails after 30 minutes. (Task 3)

---

### Task 1: The build key

**Files:** create `.github/scripts/cms-build-key.sh`, `.github/scripts/cms-build-key.test.mjs`

**Interfaces:** produces `cms-build-key.sh <commit>`, which prints 64 hex characters, or prints nothing and fails for an unknown commit.

- [ ] Write the tests, as `lambda-build-key.test.mjs` does: one sha256; a promotion's merge commit has the key of what it merged; a change under `cms/` or to `cms.yml` makes a new key and any other change doesn't; a revert brings the old key back; an unknown commit fails and prints nothing.
- [ ] Run `node --test .github/scripts/cms-build-key.test.mjs`. Expected: fails, no such script.
- [ ] Write the script. Run again. Expected: 5 passed.
- [ ] Commit.

### Task 2: The Strapi project and its image

**Files:** create `cms/` (`package.json`, `package-lock.json`, `tsconfig.json`, `config/*.ts`, `src/index.ts`, `src/api/version/{routes,controllers}/version.ts`, `Dockerfile`, `.dockerignore`, `.gitignore`, `scripts/smoke.sh`) and the `build` job of `.github/workflows/cms.yml`

**Interfaces:**
- Consumes: `cms-build-key.sh`.
- Produces: an image that listens on 1337, takes `APP_KEYS`, `API_TOKEN_SALT`, `ADMIN_JWT_SECRET`, `ENCRYPTION_KEY` and `DATABASE_FILENAME` from its environment, and answers `GET /api/version` with `{"build":"<build key>"}`. `smoke.sh <image> <build key>`, which exits 0 only if every check passes.

- [ ] Start from Strapi's blank TypeScript template. Leave out the Users & Permissions and Cloud plugins, the example content and the MySQL and Postgres settings. Turn off telemetry and remote transfer.
- [ ] Write `smoke.sh` first. It asserts: without each secret in turn the container exits with an error; with them `/_health` answers 204 within 120 s; `/api/version` returns exactly the key it was given; `/api/upload/files` and `/api/auth/local/register` are not served without a token; the process is not root.
- [ ] Open a draft PR with the `build` job: build with `--build-arg BUILD_KEY`, scan with Trivy (`vuln,secret`, fixable `HIGH,CRITICAL` fails), run `smoke.sh`. Permissions: `contents: read`.
- [ ] Read what Trivy finds in the image and in the repo-wide scan of `Tests`. Fix with a version or an npm override; a `.trivyignore` entry needs its reason next to it.
- [ ] Expected: `Build` and `Tests` are green.

### Task 3: Publish, promote and move the tag

**Files:** modify `.github/workflows/cms.yml`

**Interfaces:**
- Consumes: the image of Task 2, as an artifact of the same run.
- Produces: `ghcr.io/datacrusade1999/bgm-looper-cms`, with the tags `<build key>`, `dev`, `stage`, `main`, and one signature per branch passed.

- [ ] `publish` (push to `dev`; `contents: read`, `packages: write`, `id-token: write`): stop if the key has an image; push as `unsigned-<key>`; sign the digest; copy it to `<key>`.
- [ ] `promote` (push to `stage` or `main`; the same permissions): retry for 30 minutes until `<key>` exists, carries the earlier branch's signature (`dev` for `stage`, `stage` for `main`) and has the key as its label; sign the digest unless this branch's signature is there.
- [ ] `tag` (every push; `contents: read`, `packages: write`; one at a time per branch, never cancelled): fetch the branch's head, compute its key, and move the branch's tag to that key's digest if this branch signed it. Otherwise leave the tag alone.
- [ ] Update `CLAUDE.md` (structure), `.claude/rules/ci.md` and `CHANGELOG.md`. Commit.

### Task 4: Merge and check

- [ ] Review the diff with `/code-review` at medium effort, and merge into `dev` as the `merging-a-pr` skill says.
- [ ] Watch the run on `dev`. Expected: `Build`, `Publish` and `Move the branch tag` are green.
- [ ] Without signing in to GHCR, read the `dev` tag's digest and verify its signature with cosign. If the package is private, the owner makes it public once, in its settings.
- [ ] Rerun the workflow. Expected: no second digest under the key, and the tag doesn't move.
- [ ] Post the closing note on #671. File an issue for the Dependabot entries for `cms/`.

`promote` first runs at promotion 1 (stage 2), and is checked then.
