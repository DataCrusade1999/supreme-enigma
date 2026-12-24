# Ashutosh Pandey — portfolio & personal tools

[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/DataCrusade1999/supreme-enigma/badge)](https://scorecard.dev/viewer/?uri=github.com/DataCrusade1999/supreme-enigma)
[![OpenSSF Best Practices](https://www.bestpractices.dev/projects/16878/badge)](https://www.bestpractices.dev/projects/16878)

A personal portfolio site with a small workshop of private tools attached.
The portfolio half (home, about, projects, resume, blog, contact) is public
and needs no login. The tools half sits behind an owner-only sign-in —
these are things built for one user, not a product with accounts.

Live at **https://ashutosh-pandey.com**.

## What's on the site

**Public — no login**

| Path | What it is |
|---|---|
| `/` | Landing page |
| `/about` | About |
| `/projects` | Project index |
| `/resume` | Resume |
| `/blog`, `/blog/[slug]` | MDX blog posts, stored in `content/blog/` |
| `/contact` | Contact |

Press <kbd>⌘K</kbd> / <kbd>Ctrl-K</kbd> anywhere on the public site for a
terminal-style command bar (`cd about`, `open bgm-looper`, `theme`, …).

**Password-gated**

| Path | Tool | Status |
|---|---|---|
| `/tools/bgm-looper` | **BGM Looper** — upload a background-music track, get back a seamlessly looping version: silence trimmed, loudness-normalized, beat-aligned loop point, equal-power crossfaded seam. Output keeps the input's format. | Live |
| `/tools/vpn` | **VPN** — manage a personal WireGuard VPN with a San Jose exit: add, remove and re-issue peers, with keys made in the browser and shown once as a QR code or `.conf`, and see each peer's last handshake and traffic. The page ships to every environment against that environment's own table, but only production has a VM (Oracle Cloud Always Free), so dev and stage show that the server hasn't reported. Setup is in `docs/runbooks/vpn.md`. | Live in production once the VM is built |
| `/keystatic` | **Blog CMS** — [Keystatic](https://keystatic.com) in GitHub mode, editing `content/blog/*.mdx` by committing to this repo. | Live |
| — | **BGM Extractor** — Demucs voice/music separation. Design spec and build plan approved; no code or infra yet (IAM policies already widened for it). | Specced |
| — | **PDF Restorer** — see `docs/superpowers/specs/2026-08-13-pdf-restorer-design.md`. | Specced |

## Architecture

Two layers that barely touch each other: a mostly-static site, and per-tool
compute in AWS that only the gated routes reach.

```
Browser
  │
  ▼
Vercel — Next.js 16 / React 19 (root_directory = "web")
  │  proxy.ts gates /tools/bgm-looper, /api/looper/*, /keystatic, /api/keystatic/*
  │  public portfolio pages: no auth, no backend
  │
  ├─ POST /api/looper/upload-url → presigned S3 PUT URL
  ├─ browser PUTs the file straight to S3 (Vercel never sees audio bytes)
  ├─ POST /api/looper/process    → synchronous Lambda invoke, ~10–20s
  └─ presigned S3 GET URL back   → in-page loop preview + download
  │
  ▼
AWS — Lambda + S3, personal account, us-east-1, all Terraform-managed
```

**The site.** Next.js App Router. Public pages live in the `app/(site)/`
route group; the tools live outside it under `app/tools/`, so they don't
inherit the site header or command bar. Styling is Tailwind CSS v4,
configured CSS-first in `web/app/globals.css` (no `tailwind.config.js`) —
light or dark from the device's setting until the visitor picks one, with the
theme applied pre-hydration to avoid a flash.
Portfolio content is hand-written data (`web/content/projects.ts`,
`resume.ts`); blog posts are MDX in the repo-root `content/` directory,
git-backed and edited through Keystatic.

**The gate.** Owner-only sign-in through Cognito (Google, an email code or a
passkey), exchanged for an HMAC-signed HttpOnly cookie. No session store.
`web/lib/route-gate.ts`'s `isGatedPath()` is the single source of truth for
what's protected — adding a new tool means adding its prefix there and
nothing else.

**The tools' backend.** BGM Looper's DSP pipeline (silence trim → loudness
normalize to −14 LUFS → beat-aligned loop-point search → equal-power
crossfade → ffmpeg transcode) runs as a containerized Python 3.12 Lambda,
1024MB / 60s. Audio moves browser↔S3 directly via presigned URLs; the Vercel
API routes only orchestrate. S3 objects expire after 1 day.

**Infrastructure.** The whole stack (S3, ECR, Lambda, IAM, Cognito, the
Vercel project itself) is Terraform, with each branch in its own AWS account.
`terraform destroy` across `infra/{dev,stage}/{app,account}`, `infra/prod/app`
and then `infra/prod/account` is the kill switch: it removes everything that can
incur AWS cost.

Full rationale and trade-offs live in `docs/superpowers/specs/` — one design
spec and implementation plan per phase of this project.

## Environments

Three permanent branches, each with its own Vercel deployment and its own AWS
account (Lambda, S3 bucket, ECR repo, sign-in and authorization, all separate).
See "Branching & releases" in `CLAUDE.md` for how promotion works.

| Branch  | URL | AWS account | Purpose |
|---------|-----|-------------|---------|
| `main`  | https://ashutosh-pandey.com | 223376380711 | Production |
| `stage` | https://stage.ashutosh-pandey.com | 792682047320 | Pre-prod QA |
| `dev`   | https://dev.ashutosh-pandey.com | 624586968135 | Default branch, integration |

Promote by PR: `dev` → `stage` → `main`.

How the repo, Vercel, the external services and the three accounts connect is
drawn in [ARCHITECTURE.md](ARCHITECTURE.md#architecture-diagram)
(`docs/architecture.svg`).

## Repo layout

```
web/        Next.js app (TypeScript)
  app/(site)/     public portfolio pages
  app/tools/      password-gated tools
  app/api/        login, per-tool API routes, Keystatic
  components/     site chrome (header, footer, command bar, theme toggle)
  content/        hand-written projects + resume data
  lib/            auth, route gate, AWS helpers, blog reader
content/    Blog posts (MDX), managed by Keystatic in GitHub mode
lambda/     Python DSP pipeline + Lambda handler + Dockerfile
infra/
  bootstrap/  Terraform, applied once by hand — creates the TF state bucket
              only. Deliberately outside the kill switch.
  main/       Terraform, remote state — S3, ECR, Lambda, IAM, Vercel project.
              `terraform destroy` here removes the entire application.
docs/runbooks/            Operator checklists — release promotion, incident
                          triage, stale-Lambda recovery, Terraform apply/teardown
docs/superpowers/specs/   Design specs, one per phase
docs/superpowers/plans/   TDD implementation plans, checkbox-tracked
.github/workflows/        CI/CD — tests, Lambda image build and promotion,
                          and (main only) tag + GitHub Release
```

## Local development

```bash
# Next.js app
cd web
npm install
npm test                                              # vitest (unit/component)
npx playwright install chromium                       # once, per checkout
npm run test:e2e                                      # playwright (e2e + a11y)
npm run lint
COOKIE_SECRET=devsecret COGNITO_DOMAIN=https://auth.ashutosh-pandey.com COGNITO_CLIENT_ID=… COGNITO_USER_POOL_ID=… AUTHZ_MODE=local npm run dev   # real COGNITO_* values: see CLAUDE.md

# Lambda DSP pipeline (into a local venv, to leave the global interpreter alone)
cd lambda
python -m venv .venv
# Windows
.venv/Scripts/python -m pip install --require-hashes -r requirements-dev.txt
.venv/Scripts/python -m pytest -q
# macOS/Linux
# .venv/bin/python -m pip install --require-hashes -r requirements-dev.txt
# .venv/bin/python -m pytest -q
```

Re-run that `pip install` whenever a dependency bump to `lambda/requirements.txt`
lands — the venv doesn't refresh itself.

`npm run test:e2e` builds the app and serves it on port 3100 itself — see
`web/TESTING.md` for what belongs in each runner.

Needs Node 20+, Python 3.12, and ffmpeg on PATH for the Lambda pipeline.
The public site runs without any AWS credentials; only the BGM Looper tool
needs them.

## Infrastructure setup

Requires Terraform ≥1.10, three AWS accounts (production, dev, stage), a
Vercel account + API token, and a gitignored `terraform.tfvars` in each of
`infra/prod/account`, `infra/prod/app` and `infra/{dev,stage}/{account,app}`.
Copy each directory's `terraform.tfvars.example` across and fill it in —
`infra/prod/account` needs all six inputs (`vercel_api_token`, `github_repo`,
`alert_email`, `openrouter_api_key`, `google_client_id`,
`google_client_secret`), each nonprod `account` stack `vercel_api_token`,
`alert_email`, `google_client_id` and `google_client_secret`, `infra/prod/app`
only `vercel_api_token`, and each env stack `vercel_api_token` and
`openrouter_api_key`. `terraform plan` fails with `No value for required
variable` until each is set. Export the stack's profile first
(`AWS_PROFILE=personal` for production's stacks, `personal-dev` or
`personal-stage` for the nonprod ones); no backend block names a profile. The
Lambda container image is built by GitHub Actions on `dev`, never locally,
so bootstrap order matters. Below is production; dev and stage follow the same
order in their own accounts, with the steps in
[docs/runbooks/infra-apply-teardown.md](docs/runbooks/infra-apply-teardown.md#recovery-applying-from-scratch-afterwards).

1. **State bucket** (one-time per account, manual; workspace `default` for
   production, `dev` or `stage` with `-var aws_profile=personal-<env>` for the
   others):
   ```bash
   cd infra/bootstrap
   terraform init && terraform apply
   ```
   The bucket name is hardcoded into each stack's `backend.tf`.

2. **ECR repo only** — the Lambda resource can't be created before an image
   exists:
   ```bash
   cd infra/prod/account
   terraform init
   terraform apply -target=aws_ecr_repository.looper -var-file=terraform.tfvars
   ```

3. **The rest of `infra/prod/account`** — the Lambda execution role, the two OIDC
   providers and their roles, and the Vercel project:
   ```bash
   terraform apply -var-file=terraform.tfvars
   ```
   Nothing to copy anywhere. CI and the app both authenticate by assuming a
   role through OIDC, so there is no access key to distribute and no GitHub
   secret to set.

4. **Push to `main`** — CI tests, then copies the Lambda image from GHCR to
   production's ECR. `dev` must have built that image and `stage` deployed it
   first, so bring those accounts up before production, or rely on the images
   already in GHCR.

5. **Apply the environment stack** — main's Lambda function, bucket and env
   vars, now that the image exists:
   ```bash
   cd ../prod/app && terraform init && terraform apply -var-file=terraform.tfvars
   ```
   Vercel's git integration (created in step 3) deploys the app on every
   push from then on, independently of GitHub Actions.

Before a from-scratch recreate, update `bootstrap_image_tag` in
`infra/prod/app/main.tf` and `infra/<env>/app/main.tf` to a tag that
branch's CI has actually pushed — see `.claude/rules/infra.md`.

## Tearing everything down (kill switch)

In each account, the app stack and then its base stack, with production's
`prod/account` last (it owns the Vercel project):

```bash
for s in dev/app:personal-dev dev/account:personal-dev \
         stage/app:personal-stage stage/account:personal-stage \
         prod/app:personal prod/account:personal; do
  d=${s%%:*}; p=${s##*:}
  (cd infra/$d && AWS_PROFILE=$p terraform destroy -var-file=terraform.tfvars)
done
```

Removes the Vercel project, all three Lambdas, ECR repos, S3 buckets and
Cognito pools, and the IAM resources in each account — including the OIDC
providers and their roles. Re-applying recreates them with the same names and
ARNs, so CI and the app work again with nothing to copy by hand. Each
account's Terraform state bucket in `infra/bootstrap` is left alone: it holds
no app data and costs nothing meaningful.

The destroy will not run as written — no bucket sets `force_destroy`, and
main's bucket holds the published resume indefinitely. Back it up and empty
the buckets first: [docs/runbooks/infra-apply-teardown.md](docs/runbooks/infra-apply-teardown.md#kill-switch-full-teardown).
The domain's mail DNS records (Zoho's MX, SPF and DKIM, and `_dmarc`) have to
leave state before the destroy and come back by import before a re-apply:
[Keep the domain's mail records](docs/runbooks/infra-apply-teardown.md#keep-the-domains-mail-records).

## Cost

Roughly **$1–2 / month**, dominated by ECR image storage. Lambda and S3 sit
comfortably inside the free tier at single-user volume — no always-on
compute, no database, no queue. Measured numbers and the breakdown are in
[ARCHITECTURE.md](ARCHITECTURE.md).

## Project management

Work is tracked as GitHub issues on the
[BGM Looper Roadmap](https://github.com/users/DataCrusade1999/projects/4)
board, labeled by `area:` and `priority:`. See `CLAUDE.md` for conventions.

## Feedback and contributing

- **Bugs and suggestions:** send them through the [contact page](https://ashutosh-pandey.com/contact).
  GitHub issues and pull requests are limited to collaborators until 2027-04-02.
- **Security issues:** report them privately as described in [SECURITY.md](SECURITY.md).
- **Code:** get in touch first. Pull requests target `dev`, fill in the
  [PR template](.github/pull_request_template.md) (test plan, `CHANGELOG.md`
  entry), and need a green CI run. New behaviour comes with tests: Vitest or
  Playwright for `web/`, pytest for `lambda/`.

## Changelog & License

See [CHANGELOG.md](CHANGELOG.md) for release history and [LICENSE](LICENSE) (MIT).
