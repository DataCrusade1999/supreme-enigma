---
paths:
  - "cms/**"
  - "infra/cms/**"
  - ".github/workflows/cms*.yml"
---

# The CMS (`cms/`, `infra/cms/`)

The epic is #671; the design is `docs/superpowers/specs/2026-12-16-strapi-cms-design.md`. How the image is built and promoted is in `.claude/rules/ci.md`; its AWS side is in `.claude/rules/infra.md`. This file is about the image's settings and the server's files.

- **The image won't start without all of** `APP_KEYS`, `API_TOKEN_SALT`, `ADMIN_JWT_SECRET`, `ENCRYPTION_KEY`, `MEDIA_BUCKET`, `MEDIA_URL` and `AWS_CREDENTIALS_JSON`. The last is a file in the `credential_process` format, which `cms/src/aws-credentials.ts` reads again whenever the credentials are about to expire. It isn't in `cms/config/`, because Strapi loads everything there as configuration.
- **`infra/cms/server/` is what the server runs** (#829). `setup.sh` installs it, at first boot and, through `ops.sh cms install`, after any change, and never touches a key, a database or state. A changed `cms.container` reaches the instances within five minutes, through `cms-update.sh`.
- **At each Strapi update** (a monthly Dependabot PR, `@strapi/*` together; #801), on that PR's branch:
  - Drop each of `cms/package.json`'s `overrides` that Strapi's own versions have caught up with. Dependabot doesn't touch them.
  - See whether Strapi accepts a fixed `react-router`; if so, remove its entry from `.trivyignore`.
  - See which `better-sqlite3` Strapi uses (`npm pack create-strapi-app@<version>`, the version is in `dist`). Dependabot ignores 13 until Strapi moves to it.
  - Check the dismissed alerts on `cms/package-lock.json` again: `react-router`, `zod` 3, `koa` 2 and `html-minifier-terser`. The same list is in `cms/osv-scanner.toml`, for Scorecard; take out what is fixed.
  - Never rely on `router.use()` for a check in our own code: `@koa/router` 12 can skip it (GHSA-cqcx-fqf2-6364).
- **Test it in Actions, not here:** `gh workflow run cms-server.yml --ref <branch>`, which also runs on a PR. `check-rules.sh` runs the real Caddy; `check-units.sh` asks Oracle Linux 9's podman and systemd; `check-server.sh` sets up a whole server on the runner, with the `dev` image, and stand-ins only for AWS and the signatures. They are called `check-*` because `shell-tests.yml` runs every `test-*.sh`, on a runner that hasn't what they need.
- **First boot carries these files** (`infra/cms/locals.tf`), in Oracle's 32,000 bytes. They are compressed once, as one document: file by file they would be 29,600. `infra/cms/tests/` fails at 24,000; they were 19,112 on 2027-01-01.
- **Caddy is the security boundary for drafts.** Strapi gives drafts to any token that asks, so `site.caddy` refuses any way of writing `status` but `status=published` with the site's token. A new way to ask Strapi for a draft has to be refused there too, with a line in `check-rules.sh`.
- **Tokens are plain files, and compared with `vars`.** Files, not Caddy configuration, because an instance writes them and could otherwise write rules for another's address. `vars`, because the `header` matcher takes a `*` in the file for a wildcard. Caddy's admin API is off for the same reason, so a change to the rules needs a restart.
- **Root never opens a file in an instance's home.** A link planted there would make root change something else. `setup.sh` works there as the instance's user, and `cms-copy.sh` only pipes one user's export into another's import.
- **An instance's `~/state`** has `current` (the digest that runs), `refused` (the last one that didn't get healthy; delete it to try that image again), `pending/` (an update on trial, which the next run finishes) and `previous/` (the last known good image's digest in `from`, and the database from before the update; it stays until the next update works). Each instance keeps two images at most, six on the server, at 2 GB each with podman's copy. The older one is deleted before the next is pulled; GHCR still has it. `replaced/` is the database from before the last restore, and `before-import.db` exists only while a copy runs.
- **`strapi import --force` drops what doesn't fit** without saying so. `cms-import.sh` compares the content types first; don't call the import any other way.
- The programs in `install-tools.sh` are pinned by hand. cosign's version is also in `.github/scripts/install-cosign.sh` and `deploy.yml`, the signing helper's in `infra/vpn/locals.tf`. The Python packages are the VPN agent's `requirements.txt`.
