# Architecture and cost

The architecture sections were checked against the code and the accounts on
2026-12-25. The cost sections carry their own dates; re-measure rather than
trusting an old number.

## What's live today

- The public site: home, about, projects, resume, contact, newsletter, and the
  blog once it has a post.
- Nine tools behind the sign-in: BGM Looper, News Desk, Money Planner, VPN, DNS,
  Access, Resume admin, Newsletter admin and the content editor.
- A WireGuard VPN with Pi-hole and encrypted DNS on an Oracle Cloud VM.

BGM Extractor (voice and music separation with Demucs, #30) has a design spec and
a plan (`docs/superpowers/specs/2026-08-05-bgm-extractor-design.md`,
`docs/superpowers/plans/2026-08-05-bgm-extractor-plan.md`). None of it is built.

## Architecture diagram

Everything the site runs on, drawn on 2026-12-25 with the AWS and Oracle Cloud
icons: Vercel, GitHub and the other services, the three AWS accounts, and the VPN
and DNS server on Oracle Cloud. The arrows are drawn for production.
The source is `docs/architecture.drawio`; open it in draw.io
(app.diagrams.net or the desktop app) to edit, then re-export the picture:
`draw.io -x -f svg -b 20 --theme auto --embed-svg-fonts false -o docs/architecture.svg docs/architecture.drawio`.

![Where ashutosh-pandey.com runs: Vercel, three AWS accounts and an Oracle Cloud server](docs/architecture.svg)

## High-level flow

BGM Looper, the tool with the most moving parts:

```
Browser
  │ (Cognito sign-in → two encrypted HttpOnly cookies)
  ▼
Vercel (Next.js 16 + React 19, root_directory="web")
  │  proxy.ts gates /tools, the tools' /api/* routes and /keystatic
  │  (the list is in web/lib/route-gate.ts; the public pages have no auth)
  │
  ├─ POST /api/looper/upload-url  → presigned S3 PUT URL
  ├─ Browser PUTs file directly to S3 (Vercel never touches audio bytes)
  ├─ POST /api/looper/process      → sync-invokes Lambda, waits ~10-20s
  └─ returns presigned S3 GET URL  → <audio loop> preview + download
  │
  ▼
AWS (one account per branch, us-east-1, Terraform-managed)
```

## AWS resources, per branch (`main`/`dev`/`stage` — 3 accounts)

Each branch runs in its own account of the personal AWS organization, with no
trust or resource policy between them:

| Resource | main | dev | stage |
|---|---|---|---|
| AWS account (profile) | 223376380711 (`personal`) | 624586968135 (`personal-dev`) | 792682047320 (`personal-stage`) |
| Lambda function | `bgm-looper-processor` | `bgm-looper-processor-dev` | `bgm-looper-processor-stage` |
| S3 bucket | `portfolio-data-223376380711` | `portfolio-data-dev-624586968135` | `portfolio-data-stage-792682047320` |
| Sign-in | `auth.ashutosh-pandey.com` | `auth.dev.ashutosh-pandey.com` | `auth.stage.ashutosh-pandey.com` |
| Vercel deploy | `ashutosh-pandey.com` | `dev.ashutosh-pandey.com` | `stage.ashutosh-pandey.com` |

Each Lambda: container image (`librosa`, `numpy`, `soundfile`,
`pyloudnorm`, `ffmpeg` from `imageio-ffmpeg`), 2048MB, 120s timeout (#567). Each S3 bucket: public
access blocked, CORS (PUT/GET, that environment's own origins), 1-day object
lifecycle on uploads and outputs. Each bucket also holds that environment's
own resume.

**In each account:**
- An ECR repo `bgm-looper-lambda` holding that branch's images
  (`main-<build key>`, `dev-…` or `stage-…`), copied from the one image `dev`
  built and signed in GHCR (#670), tag mutability `IMMUTABLE`
  (no `:latest`, dropped 2026-08-06), lifecycle **keep-1**
- An exec role for the function (`bgm-looper-lambda-exec-<env>`), scoped to
  its own bucket
- A Cognito user pool, a Verified Permissions policy store and the
  `site-access-grants` DynamoDB table
- The `bgm-looper-access-admin` Lambda (Python, 256 MB), which makes every change to
  the pool's users and to grants for the Access page, and only for a caller whose ID token
  Verified Permissions allows `access:manage` (#493). It runs only when that page is used,
  well inside Lambda's always-free requests
- Two OIDC identity providers (`token.actions.githubusercontent.com` and
  `oidc.vercel.com/<team slug>`) and federated roles. **No IAM users
  and no long-lived access keys anywhere** — both replaced permanent key
  pairs in #155, 2026-09-16.
  - The app's runtime role: `bgm-looper-vercel` in production (trusts the
    `production` Vercel environment), `bgm-looper-vercel-preview` in dev and
    stage (trusts `preview`). Each is scoped to its own account's bucket,
    Lambda and policy store.
  - `bgm-looper-ci-deploy`, assumed by `deploy.yml` (ECR push + Lambda
    update-function-code). Each account's role trusts only its own branch's
    ref, pinned with `StringEquals` on GitHub's immutable ID-qualified
    subject, so a fork PR cannot assume it.
  - The Terraform plan and apply roles used by `terraform.yml`.

**Shared:** one Vercel project in production's `infra/prod/account`, with each
environment's env vars scoped by target and `git_branch`.

## Auth

Sign-in through Cognito managed login (`/api/auth/login` → Cognito at
`auth.ashutosh-pandey.com`, or the environment's own `auth.<env>.` domain →
`/api/auth/callback`, authorization code with
PKCE), then the user's ID and refresh tokens in two HttpOnly cookies,
AES-256-GCM-encrypted with a key derived from `COOKIE_SECRET`.
`web/lib/route-gate.ts`'s `isGatedPath()` is the single source of truth
for what's protected.

Authorization: Amazon Verified Permissions, one policy store per environment
(all three from the same Cedar files), each with its own Cognito pool as
identity source. The proxy calls
`IsAuthorizedWithToken` for every gated request ($0.000005 each). Groups
`owner` and `friends`; see
`docs/superpowers/specs/2026-09-29-access-control-design.md`.

Approval opens only the hub. Every tool needs a grant (time-only for Money
Planner and News Desk reading, metered for News Desk ask and refresh and BGM
Looper processing), which the proxy passes to Verified Permissions as
`context.access`; the design is in
`docs/superpowers/specs/2026-11-13-grants-for-every-tool-design.md`.

Access emails: the Access page emails the person a welcome on their first
grant, an update when grants change and an ended notice when access is revoked
or removed, from `access@ashutosh-pandey.com` through
SESv2 `SendEmail`, about $0.10 per 1,000 messages. Dev and stage are in the SES sandbox and
reach only addresses verified by hand. Mail to
`access@` is received by Zoho (#403).

## VPN

A personal WireGuard VPN with a US exit (epic #591). The dashboard at
`/tools/vpn` writes the desired peer list to a DynamoDB table; the VM polls
the table, applies changes and writes status back. Two ports are open to the internet:
WireGuard's UDP 51820, and TCP 853 for DNS over TLS, which answers only a secret
hostname. Pi-hole blocks ads for both, and a probe Lambda raises the
`bgm-looper-dns-unhealthy` alarm when DNS stops answering. Design:
`docs/superpowers/specs/2026-11-28-oci-wireguard-vpn-design.md`; operations:
`docs/runbooks/vpn.md`.

```
 browser (/tools/vpn)                     Vercel (Next.js)                AWS 223376380711
 - generates peer keypair --pubkey-->  /api/vpn/*  --(Vercel OIDC role)--> DynamoDB bgm-looper-vpn
 - shows QR / .conf once                                                     ^   |
                                                                             |   | poll 30 s
                                       Oracle us-sanjose-1, compartment vpn  |   v
                                       A1 VM: wg0 + vpn-agent --(Roles Anywhere cert)--+
 phone / laptop == WireGuard UDP 51820 ==> A1 VM == NAT ==> internet (San Jose)
```

- Only production has a VM, a Roles Anywhere trust anchor and the
  `bgm-looper-vpn` table (`infra/modules/app`). The VPN and DNS pages on dev and
  stage show sample data (`web/lib/vpn/sample.ts`).
- The VM authenticates with an IAM Roles Anywhere client certificate signed by
  a CA the owner keeps offline (`infra/prod/account/vpn-ca.pem` is the public
  half).
- `infra/vpn/` holds the Oracle stack (VM, VCN, Bastion), the cloud-init
  template, `vpn-agent` (Python, tests in the CI `python` job) and the signing
  and deploy scripts. `terraform.yml` plans it on pull requests and applies
  it from `main`. CI holds no Oracle API key: each job swaps its GitHub token for a
  session of about an hour. `oracle-terraform.yml` also tests it without credentials.

## CMS server

A second Oracle VM in the same network runs three Strapi instances, for dev, stage and
production, behind one Caddy (#671). The site doesn't read from it yet. Design:
`docs/superpowers/specs/2026-12-16-strapi-cms-design.md`; operations: `docs/runbooks/cms.md`.

- Each instance has its own Linux user, rootless container, SQLite database and AWS
  account. It signs in to AWS with IAM Roles Anywhere, as the VPN server does, and keeps
  pictures in that account's S3 bucket, shown through CloudFront.
- The internet reaches only `GET /api/*`, with a token. The admin panel answers only to
  the VPN server's address, and this server can't open connections to the VPN server.
- `infra/cms/` is planned and applied like `infra/vpn/`. Each instance pulls its branch's
  image itself, after checking its signatures; GitHub never signs in to the server.

## CI/CD

`.github/workflows/deploy.yml`: `changes` job on push (whether `lambda/`
changed) → `web` (Trivy, lint, Vitest), `python` (pytest) and `e2e` (Linux Playwright)
at the same time → `test`, the gate that needs all three (all four are
skipped on a `dev` push that does not touch `lambda/`, and on docs-only PRs)
→ `deploy` job (on `dev`, build and sign the image in GHCR; on every branch,
verify its signature, copy it to that account's ECR, `update-function-code`)
→ `release` job (main-only: auto-version from Conventional Commits, updates
`CHANGELOG.md`, creates GitHub Release, opens changelog-sync PR to `dev`). Windows and macOS
Playwright run only on PRs into `main`; `promotion-guard.yml` checks every
promotion PR.
Vercel's own git integration deploys the app independently of GitHub
Actions.

## Infra-as-code

`infra/bootstrap` (one-time per account, just the TF state S3 bucket, never
destroyed), then six stacks with one state each:
- production: `infra/prod/account` (ECR, IAM, Cognito, the Vercel project and the
  other one-of-each resources, applied from `main` only) and `infra/prod/app`
  (main's bucket, Lambda, alarm and Vercel env vars, through
  `infra/modules/app`)
- dev and stage: `infra/<env>/account` (through
  `infra/modules/nonprod-account` and `infra/modules/auth`) and
  `infra/<env>/app` (through `infra/modules/nonprod-app`, which wraps
  `infra/modules/app`)

Destroying each account's app stack, then its base stack, with production's
`prod/account` last, is the kill switch. Credentials come from the environment
(`AWS_PROFILE=personal`, `personal-dev` or `personal-stage` locally); no
backend or provider block names a profile, and each provider's
`allowed_account_ids` refuses the wrong account.

---

## Cost

### Measured in December 2026

The production account had spent $0.49 (₹45) by 2026-12-25, with $0.62 (₹58)
forecast for the month, from the `bgm-looper-monthly-cap` budget at 92.95 INR/USD.
The account also holds resources of other personal projects. Each account's ECR repo
holds one 545MB image. The VPN adds nothing: its VM, disk and DynamoDB table are
inside always-free allowances (#643 checks the first full month's Oracle bill).

### Estimate from 2026-08-05

Made before the accounts were split and the image was rebuilt. Kept for its method
and for the BGM Extractor row.

#### What changed from an earlier back-of-envelope guess

- **FX rate was off**: an earlier estimate used ~83 INR/USD from memory;
  the actual live rate on 2026-08-05 is **~95.1 INR/USD**
  ([xe.com](https://www.xe.com/en-us/currencyconverter/convert/?Amount=1&From=USD&To=INR),
  [investing.com](https://www.investing.com/currencies/usd-inr)) — a ~15%
  understatement.
- **Looper's image is 3x bigger than documented**: CLAUDE.md and the
  design spec assumed ~200MB for BGM Looper's image; the actual images in
  ECR measure **644MB each**.

#### Real data pulled from the account (Cost Explorer + Free Tier API, 2026-08-05)

- July 2026 actual total spend: **~$0.15** (mostly Cost Explorer API
  calls from prior sessions + ECR storage — not recurring app cost)
- Lambda: 314.928 GB-seconds used in July, **$0 cost** — free tier
  (400,000 GB-sec/mo) barely touched
- ECR pricing confirmed empirically at exactly **$0.10/GB-month** — no
  free-tier discount is being applied to this account
- Post-cleanup (2026-08-05), `bgm-looper-lambda` holds exactly 3 images
  (1.80GB total)

#### Combined monthly estimate

| Component | Basis | Monthly (USD) | Monthly (INR) |
|---|---|---|---|
| BGM Looper — ECR (measured) | 3 × 644MB, keep-1 | $0.18 | ₹17 |
| BGM Looper — Lambda/S3 | real usage, well under free tier | ~$0 | ~₹0 |
| BGM Extractor — ECR (**estimated**, image not built yet) | 3–5GB × 3 branches, keep-1 | $0.90–$1.50 | ₹86–₹143 |
| BGM Extractor — Lambda | ~1,110 free runs/mo headroom before any charge | ~$0 | ~₹0 |
| Misc (S3, CloudWatch, etc.) | real, negligible | ~$0.01 | ~₹1 |
| VPN — Oracle A1, 1 OCPU / 6 GB (**expected**, Always Free) | Always Free tier | $0 | ₹0 |
| VPN — 50 GB boot volume (**expected**) | inside the 200 GB Always Free block storage | $0 | ₹0 |
| VPN — VCN, internet gateway, security list, ephemeral IP, Bastion (**expected**) | no charge | $0 | ₹0 |
| VPN — DynamoDB `bgm-looper-vpn` (**expected**) | provisioned 2 RCU / 2 WCU, production only, inside the 25/25 always-free allowance (per payer account, shared across the organization) | $0 | ₹0 |
| VPN — IAM Roles Anywhere (**expected**) | no charge | $0 | ₹0 |
| CMS — Oracle A1, 1 OCPU / 6 GB, 50 GB boot volume (**expected**, Always Free) | with the VPN's, all of the free Arm machines and 100 of 200 GB | $0 | ₹0 |
| **Total** | | **$1.09–$1.69** | **₹104–₹161** |

The VPN rows were added in November 2026 from the design spec.

Still under the 200 INR/month target, with the range's width driven
entirely by the Demucs image size, which won't be known precisely until
it's actually built (Task 3/9 of the implementation plan) — re-measure
the same way `bgm-looper-lambda` was just measured once it exists.

### Worst case, if something runs away (2026-09-16)

The numbers above are steady-state. The ceiling is set by each account's
Lambda concurrency quota (`L-B99A9384`), which is **10** in all three, not the
default 1,000. Ten concurrent
executions at 2048MB is ~$1.20/hour (₹112), ~$29/day (₹2,700), if every one of them ran
flat out continuously. That is the hard bound on a runaway invoke loop.

There is deliberately no `reserved_concurrent_executions` in the Terraform
lowering it further, because AWS will not allow one: reserving concurrency
is capped at "unreserved account concurrency minus 100", and with a quota
of 10 any non-zero reservation is rejected. Verified against the live
account — `put-function-concurrency 0` succeeds, `2` fails with
`InvalidParameterValueException ... below its minimum value of [10]`.

Two signals sit under that ceiling, at different speeds:

- `aws_cloudwatch_metric_alarm.lambda_invocation_rate` — >50 invocations
  in five minutes, one alarm per account, straight to that account's
  `bgm-looper-budget-alerts` SNS topic. Minutes.
- `aws_budgets_budget.project` — $5/month at 80% and 100%. Hours, because
  AWS budget evaluation lags actual usage.

The alarm is what makes the budget survivable; on its own the budget
reports after the money is gone.
