# CMS server files Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** everything the CMS server will run is in `infra/cms/server/` and tested in GitHub Actions before there is a server.

**Architecture:** two PRs. The first changes `cms/`: pictures go to S3, and Strapi trusts its proxy. The second adds the server's files: one Caddy in front, and per instance a Linux user, a rootless podman container and a few scripts. The tests use the real Caddy, the real Strapi image and Oracle Linux 9's own podman; only AWS, systemd and the registry are stand-ins.

**Tech Stack:** Caddy 2.11.9, podman 5.8 quadlets, systemd 252, cosign 3.1.7, skopeo, Python 3.12 with boto3, Strapi 5.68.0, GitHub Actions on `ubuntu-24.04-arm`.

**Spec:** `docs/superpowers/specs/2026-12-16-strapi-cms-design.md`, "The three instances", "TLS", "Backups", "Copying prod content to dev and stage", "On the VM". Issue #829, stage 3 of #671.

## What was settled first

Read in Strapi 5.68.0's and Caddy 2.11.9's source and podman's documentation on 2026-12-28:

- **cosign stays.** podman's signature policy matches a Fulcio certificate by `subjectEmail` only; a workflow's identity is a URI.
- **Export carries S3 files.** It downloads each file from its URL, and import uploads it through the target's provider and stores the target's URL. So there is no bucket-to-bucket copy. URLs written inside text are not rewritten; the copy script does that.
- **Import keeps `admin::*` records** (users, API tokens) when only `content,files` is imported. Nothing has to be recreated.
- **`import --force` accepts schema differences and drops what doesn't fit**, and without `--force` it waits for an answer. The copy script compares the schemas itself.
- **The admin's cookie is `Secure` only if Strapi trusts `X-Forwarded-Proto`**, so `server.proxy.koa` is on. Only Caddy can reach the container's port.
- **Oracle Linux 9 has podman 5.8 and skopeo, but Caddy 2.6.4 and no AWS CLI.** Caddy and cosign are pinned downloads; AWS calls use boto3 in a virtualenv, as the VPN agent does.

One change from the spec: **a token is a plain file that Caddy reads on each request** (`{file.…}`), not a Caddy snippet. A snippet is configuration, so a compromised dev instance could have written rules for production's host. A plain file can't, and needs no reload.

## Global Constraints

- `deploy.yml` and `.github/dependabot.yml` don't change.
- No secret in an image, in git, in a log or in a `STRAPI_ADMIN_*` variable.
- Nothing is built, installed or run on the owner's laptop.
- Instances: `dev`, `stage`, `prod`. Users `cms-<instance>`, UIDs 2001, 2002, 2003. Ports `127.0.0.1:13371`, `13372`, `13373`. Hosts `cms.dev.ashutosh-pandey.com`, `cms.stage.ashutosh-pandey.com`, `cms.ashutosh-pandey.com`.
- Image `ghcr.io/datacrusade1999/bgm-looper-cms`, tag `dev`, `stage` or `main` (prod). Signer `https://github.com/DataCrusade1999/supreme-enigma/.github/workflows/cms.yml@refs/heads/<branch>`, issuer `https://token.actions.githubusercontent.com`. dev needs dev's signature, stage needs stage's, prod needs stage's and main's.
- Parameters: `/cms/server/{APP_KEYS,API_TOKEN_SALT,ADMIN_JWT_SECRET,ENCRYPTION_KEY}`, `/cms/SITE_TOKEN`, `/cms/DRAFT_TOKEN`.
- Backups: `cms-backups/<UTC time>.db.gz` in `portfolio-data-223376380711`, always with `If-None-Match: *`.
- Every setup step can run twice.
- What first boot carries (gzip and base64) stays under 24,000 bytes, which leaves 8,000 of Oracle's 32,000 for the rest of cloud-init.

## Review Focus

- `status` written so that Caddy and Strapi read it differently (`status[]=draft`, `%73tatus=draft`, `status=published&status=draft`, `STATUS=draft`): refused with the site token. (Task 2)
- A token file that is missing, empty, or holds `*`: that host's API is refused, the other hosts work. (Task 2)
- A new image that migrates the database and then fails: the old image must get the old database back. (Task 4)
- The machine restarts in the middle of an update or a copy: the instance starts on one consistent image and database. (Tasks 4 and 5)
- A copy when dev's schema is ahead of prod's: refused before anything is deleted. (Task 5)

---

### Task 1: Pictures in S3 (the first PR)

**Files:** modify `cms/package.json`, `cms/package-lock.json`, `cms/config/{plugins,middlewares,server}.ts`, `cms/src/index.ts`, `cms/scripts/smoke.sh`, `CHANGELOG.md`; create `cms/src/aws-credentials.ts`, `cms/scripts/fake-s3.mjs`

**Interfaces:**
- Produces: an image that also needs `MEDIA_BUCKET` and `MEDIA_URL` (`https://<distribution>.cloudfront.net`), and reads AWS credentials from the file `AWS_CREDENTIALS_JSON` names. The file has the `credential_process` format: `{"Version":1,"AccessKeyId","SecretAccessKey","SessionToken","Expiration"}`.
- `fake-s3.mjs <port>`: accepts `PUT` and `DELETE`, serves back with `GET`, and lists what it got at `GET /_requests` as `[{method, bucket, path, token, acl}]`.

- [ ] In `smoke.sh`, add the failing checks: without `MEDIA_BUCKET` or `MEDIA_URL` the container stops; a signed-in upload puts a `PUT` in the fake S3 with the session token from the file and no ACL; the answer's `url` starts with `MEDIA_URL`; after the credentials file is replaced by one with another token and the first has expired, the next upload carries the new one; sign-in with `X-Forwarded-Proto: https` sets a `Secure` cookie; `/admin`'s `Content-Security-Policy` allows pictures from `MEDIA_URL`.
- [ ] Add `@strapi/provider-upload-aws-s3` 5.68.0. The lockfile is made in GitHub Actions, as stage 1's was.
- [ ] `plugins.ts`: provider `aws-s3`, `baseUrl` from `MEDIA_URL`, region `us-east-1`, `params: { Bucket, ACL: undefined }` (the provider sends `public-read` if the key is absent, and the bucket refuses ACLs), `credentials` from `aws-credentials.ts`: a function that reads the file and returns the keys with `expiration` as a `Date`, so the SDK calls it again before they expire.
- [ ] `server.ts`: `proxy: { koa: true }`. `middlewares.ts`: `MEDIA_URL` in `img-src` and `media-src`. `src/index.ts`: the three variables join the required list, and `MEDIA_URL` has to start with `https://`.
- [ ] Expected: `CMS image / Build` is green. `/code-review` at medium effort. Merge into `dev`, and check the `dev` tag moves to the new image.

### Task 2: Caddy's rules (second PR from here on)

**Files:** create `infra/cms/server/caddy/{Caddyfile,site.caddy,tls.caddy,caddy.service}`, `infra/cms/server/caddy/test.sh`, `.github/scripts/install-caddy.sh`, `.github/workflows/cms-server.yml` (job `caddy`)

**Interfaces:**
- Produces: `/run/cms-tokens/<instance>/{site,draft}`, the files Caddy reads: one token, 256 hex characters. The environment variable `VPN_PRIVATE_IP`.
- `site.caddy` has the snippet `(cms) <instance> <port>`; `tls.caddy` has `(cms_tls)`. The test replaces only `tls.caddy` (with `tls internal`), so the rules it tests are the ones that ship.

- [ ] `test.sh` runs the real Caddy against a stub upstream that records each request. The VPN's address is `127.0.0.2`, used with `curl --interface`. Assertions, all on `cms.dev`, from another address unless it says otherwise:

| Request | Answer |
|---|---|
| no token; `Bearer ` with nothing after it; a wrong token; stage's token | 401, nothing reaches Strapi |
| site token, no `status` or `status=published` | reaches Strapi |
| site token with `status=draft`, `status=`, `status`, `status=published&status=draft`, `status[]=draft`, `status[$eq]=draft`, `STATUS=draft`, `%73tatus=draft`, `status=Published` | 403 |
| draft token with `status=draft` | reaches Strapi |
| `POST`, `PUT`, `DELETE`, `HEAD`, `OPTIONS` with a good token | 405 |
| `GET /api/version` without a token | reaches Strapi as exactly `/api/version`, without its query |
| `/api/versionx`, `/api/version/x`, `/api/version/../upload/files` without a token | 401 |
| `/`, `/admin`, `/upload`, `/_health`, `/apix`, with or without a token | 404 |
| `/admin` with `X-Forwarded-For`, `X-Real-IP` or `Forwarded` naming the VPN's address | 404 |
| `/admin` and `POST /upload` from the VPN's address | reach Strapi, with `X-Forwarded-For` holding only that address |
| `/api/upload/files` from the VPN's address without a token | 401 |
| a host that isn't one of the three | no answer from any instance |

- [ ] And on token files: missing, empty, `*`, 255 characters and a file with two lines each refuse that instance's API while stage's still works; a replaced file counts from the next request, without a reload; the old token is refused.
- [ ] Write the rules. The token check needs two matchers together: `header Authorization "Bearer {file./run/cms-tokens/<instance>/site}"` and `header_regexp Authorization ^Bearer [0-9a-f]{256}$`. The second is what refuses an empty or wildcard file. The `status` rule is an expression over the raw query, split at `&`: a key containing an encoded letter or digit is refused, and so is a key containing `status` in any case unless the whole part is `status=published`.
- [ ] `tls.caddy`: Let's Encrypt with the HTTP challenge off and no redirect listener, so port 80 is never opened. `caddy.service`: its own user, `CAP_NET_BIND_SERVICE` only, `ProtectSystem=strict`.
- [ ] Expected: `caddy validate` accepts the shipped files as they are, and the job is green.

### Task 3: The containers and their start

**Files:** create `infra/cms/server/instance/{cms.container,cms-start.sh,cms-aws.py,requirements.in,requirements.txt,cms-credentials.service,cms-credentials.timer}`, `infra/cms/server/instance/test_cms_aws.py`, `infra/cms/server/instance/test-start.sh`; job `units` in `cms-server.yml`

**Interfaces:**
- `/etc/cms/<instance>.env`, written by stage 4: `INSTANCE`, `PORT`, `BRANCH`, `SIGNERS` (branches, space-separated), `MEDIA_BUCKET`, `MEDIA_URL`, `BACKUP_BUCKET` (prod only).
- `cms-aws.py parameters <path>` prints JSON `{name: value}`; `backup <file>` prints the key it wrote; `latest-backup <file>` downloads the newest one and prints its key.
- `/run/cms/<instance>/{env,aws/credentials.json}`: on tmpfs, mode 0600, owned by the instance.
- The image is set in `~/.config/containers/systemd/cms.container.d/image.conf`, one line: `Image=<image>@sha256:<digest>`.

- [ ] Tests for `cms-aws.py` with botocore's stubber: `parameters` reads every page; `backup` sends `IfNoneMatch='*'` and fails on 412; `latest-backup` picks the newest across pages and fails when there is none.
- [ ] Tests for `cms-start.sh`: all four secrets end up in `env` and nothing is printed; one missing secret stops the start and names it; a missing or malformed site or draft token empties that token's file, prints a warning without the value, and the start goes on; a failed read of Parameter Store empties both token files and stops the start.
- [ ] `cms.container`: `Pull=never`, `ReadOnly=true` with a tmpfs on `/tmp`, `DropCapability=all`, `NoNewPrivileges=true`, `UserNS=keep-id:uid=1000,gid=1000`, the data directory at `/data:Z`, the credentials directory read-only, `PublishPort=127.0.0.1:<port>:1337`. The signing helper runs on the host, so no private key is in the container.
- [ ] Limits: `MemoryMax` 1.2 GB for dev and stage and 2 GB for prod; `CPUWeight` 50, 50 and 200.
- [ ] `cms-credentials.timer` writes new credentials every 30 minutes (they last 60), to a temporary file that is then renamed.
- [ ] The `units` job runs in `oraclelinux:9`: podman's `quadlet -dryrun -user` accepts the container with its drop-in and the result has the digest; `systemd-analyze verify` accepts every unit.

### Task 4: Update, backup and restore

**Files:** create `infra/cms/server/instance/{cms-update.sh,cms-backup.sh,cms-restore.sh,cms-lib.sh}` and their `.service` and `.timer` files; `infra/cms/server/instance/test-lifecycle.sh`; job `lifecycle` in `cms-server.yml`

**Interfaces:**
- `cms-lib.sh`: `with_lock` (one operation per instance at a time), `snapshot <file>` (SQLite's online backup, then `PRAGMA integrity_check`), `replace_database <file>`, `healthy` (`/_health` answers 204 within 120 s), `run_image <digest>`.
- `~/state/{current,previous,refused}`: digests. `~/state/pending`: exists only during an update, and names the digest and snapshot to go back to.

- [ ] `test-lifecycle.sh` uses rootless podman, the real `dev` image, and stand-ins for `systemctl`, `skopeo`, `cosign` and S3. Assertions:
  - an unchanged tag does nothing;
  - cosign gets the digest, never the tag, with the exact identities: dev one call, stage one, prod two;
  - a refused signature leaves the running instance alone and exits 1;
  - prod uploads a backup before it stops anything, and an upload that fails stops the update;
  - an image that never gets healthy, after changing the database: the old digest is running, a row added before the update is there, the new table is not, the digest is in `refused`, and the next run doesn't try it again until the tag moves;
  - with `pending` left behind, the next start goes back to the old image and database first;
  - a backup taken while rows are being written passes `integrity_check`;
  - a restore into an empty instance gives back the admin user and the token, and keeps the database it replaced; a damaged backup is refused before anything is replaced.
- [ ] Write the scripts. The order in an update: resolve, compare, verify, pull, back up (prod), write `pending`, stop, snapshot, set the image, start, check, remove `pending`.
- [ ] Timers: update every 5 minutes with `RandomizedDelaySec=60`; backup at 02:30 UTC with `Persistent=true`, prod only.

### Task 5: The copy from prod

**Files:** create `infra/cms/server/cms-copy.sh`, `infra/cms/server/test-copy.sh`; step in the `lifecycle` job

**Interfaces:** `cms-copy.sh <dev|stage>`, run by root. Any other target, `prod` above all, is refused.

- [ ] Assertions, with two real containers and `fake-s3.mjs`: after a copy the target has prod's picture in its own bucket and under its own `MEDIA_URL`; prod's `MEDIA_URL` appears nowhere in the target's database, in text included; the target's admin still signs in and its token still works; prod's admin and token don't exist there; prod's row count and database are unchanged.
- [ ] And: a target whose schemas differ is refused with the list of differences, before anything is deleted; an import that fails halfway leaves the target as it was; the export is deleted from the disk either way.
- [ ] Write it: export in prod's running container (`--no-encrypt --format dir --only content,files`), hand over a copy the target's user owns, compare `schemas/` with an export of the target's own, replace prod's `MEDIA_URL` in `entities/`, then under the target's lock snapshot, stop, import in a one-off container of the target's image, and start.

### Task 6: Setup and size

**Files:** create `infra/cms/server/setup.sh`, `infra/cms/server/test-setup.sh`, `infra/cms/server/test-size.sh`; modify `.github/workflows/shell-tests.yml` (path `infra/cms/**`)

**Interfaces:** `setup.sh <source directory>`, run by root at first boot and again after a change to these files. It installs Caddy, cosign and the signing helper by checksum, makes the users and directories, installs the units, and turns on lingering.

- [ ] Assertions, in an `oraclelinux:9` container: two runs end with the same files, owners and modes; the second makes no new key; a wrong checksum stops it before the binary is executable; `/run/cms-tokens/<instance>` is writable by that instance and readable by Caddy only; no instance's user can read another's home, state or `/run/cms` directory.
- [ ] `test-size.sh`: the files `setup.sh` needs, each as gzip and base64, total less than 24,000 bytes, and the total is printed.

### Task 7: Documents, review and merge

- [ ] `.claude/rules/cms.md` (new, for `cms/**` and `infra/cms/**`), `CLAUDE.md` (structure and commands), `.claude/skills/merging-a-pr/SKILL.md` (a PR touching `infra/cms/` needs a green `CMS server` run), the spec (tokens as plain files, and what "What was settled first" says), `CHANGELOG.md`.
- [ ] `/code-review` at medium effort. No DevOps Agent review: no Terraform changes.
- [ ] Merge into `dev`. Tick stage 3 on #671, with a note of what only the server can prove: SELinux, Let's Encrypt, and signing in to AWS with a real certificate.

## Left for later

- `infra/cms/*.tf`, cloud-init, and the `ops.sh cms` commands that call these scripts: stage 4.
- Each instance setting its own webhook at start: with the route it calls, in stage 7. Until then no instance has one, and a copy can't bring one, because webhooks are in the `config` part of an export.
- That a real draft is refused with the site token: stage 6 has the first content type with drafts. Until then the tests prove only Caddy's rule.
