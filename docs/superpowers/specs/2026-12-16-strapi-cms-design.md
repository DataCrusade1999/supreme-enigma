# Self-hosted Strapi CMS on Oracle Cloud Always Free — design

Issue: #671 (epic). Written 2026-12-16. Parked until #672 (the site rebuilt on riso-tape) lands.

Decisions marked **(owner)** were made by the owner in the conversation on 2026-12-16. Decisions marked **(call)** were made while writing this and stand unless the owner overrides them.

## Intent

Text on ashutosh-pandey.com is written into the code today: page copy sits in page components and `web/content/projects.ts`, and the blog and newsletter live in Keystatic (git-backed). The owner wants the split larger sites use: editorial content in a CMS, and interface text (buttons, labels, error messages) in one file in the code. Editing copy or writing a post should not need a code change.

The owner wants Strapi itself (owner), self-hosted, at no new cost beyond a few cents of S3, with security as the first priority (owner). The local machine is slow, so builds run on GitHub Actions (owner).

## Goals

- Strapi 5 on a second Oracle Always Free A1 VM, with three instances (dev, stage, prod) at `cms.dev.ashutosh-pandey.com`, `cms.stage.ashutosh-pandey.com` and `cms.ashutosh-pandey.com` (owner).
- Page copy, projects, the blog and the newsletter come from Strapi; interface text comes from one file in `web/` (owner).
- Each environment's site reads its own instance, keeps serving cached content when Strapi is down, and updates within seconds of a publish (owner).
- The signed-in owner can preview a draft on the site before publishing it (owner).
- The image is built once on `dev` and promoted by digest to `stage` and `main` (owner).
- Keystatic is removed (call: the newsletter moves too, so nothing is left in it).

## Non-goals

- High availability. If the VM is down, editing is down; the sites keep serving cached pages.
- A page builder. Pages have fixed, typed fields (owner).
- Moving the resume. It keeps its own pipeline and admin page.
- Moving navigation labels, the BGM Looper pipeline numbers or interface text into Strapi (see Content model).
- More than one editor. Only the owner has an admin account.
- Live Preview (a paid Strapi feature). Preview opens the page; it does not update as you type.
- Keeping the VM busy so Oracle doesn't reclaim it. A reclaimed VM is rebuilt (see Rebuild).

## Anti-goals

These would make it a failure even if it works:

- Any public route on the VM other than `GET /api/*` and TLS.
- The Strapi admin, or any admin API, reachable from the internet.
- A secret in an image, in git or in an environment variable prefixed `STRAPI_ADMIN_` (those are compiled into the admin panel).
- An instance able to read or write another instance's data, secrets or bucket.
- Prod running an image that did not pass through dev and stage, or one whose signatures were not checked.
- A public site that fails or goes blank because Strapi is down.
- Draft content served to anyone but the signed-in owner, or cached.
- A new monthly cost beyond S3 storage for media and backups.
- Any trust or resource policy between the AWS accounts (#397).

## Constraints

- Oracle Always Free and the `aws-org` quota guard: A1 up to 2 OCPUs and 12 GB per availability domain, 200 GB of block storage, no Object Storage, Logging, Notifications, Vault or backups. The quota guard is tenancy-wide. The VPN VM uses 1 OCPU / 6 GB and a 50 GB boot volume, which leaves exactly one more VM of 1 OCPU / 6 GB in the same availability domain.
- The `personal-oci` user can manage only compartment `vpn` (`aws-org`, `oci/identity.tf`).
- CI has no Oracle credential. Oracle sign-in is a browser session token, so the Oracle Terraform stack is planned and applied locally only, as `infra/vpn/` is. Everything on the AWS and Vercel side goes into the CI-applied stacks.
- Each AWS account is separate, with no cross-account grant (#397). Each GitHub OIDC role trusts only its own branch.
- The site sends `frame-ancestors 'none'` and `X-Frame-Options: DENY` on every response today.
- GitHub Actions is free and unlimited on standard runners for public repositories, including the `ubuntu-24.04-arm` runners. `CLAUDE.md`'s "CI minutes" section dates from when minutes were scarce; this design doesn't depend on it changing.
- `strapi import` wipes the target and requires identical schemas on both sides. Export leaves out admin users and API tokens.

## Approaches considered

### Where Strapi runs

1. **A second A1 VM, three instances on it.** Picked (owner). Fits the free allowance exactly. The owner accepted that dev, stage and prod share a machine.
2. **Three VMs, one per environment.** Rejected: exceeds the free allowance.
3. **One shared Strapi for all environments.** Rejected: a schema change merged to `dev` would reach the instance production reads before the code is promoted.
4. **Co-host on the VPN VM.** Rejected: opens 443 on the VPN and DNS host, and that VM is rebuilt rather than repaired.

### How the site reads content

1. **Cached fetch with on-demand revalidation.** Picked (call, accepted by the owner). Pages fetch from Strapi with cache tags; a Strapi webhook tells the environment's site to revalidate on publish. When Strapi is down, the last cached page keeps serving.
2. **Rebuild on publish (Vercel deploy hook).** Rejected: minutes per change, a full build per publish.
3. **Commit a content snapshot to git.** Rejected: every text edit would have to go through the `dev → stage → main` PRs.

### Media

1. **A new S3 bucket per AWS account, private, behind CloudFront.** Picked (owner). Fits the account split; costs cents.
2. **The existing `portfolio-data-*` buckets.** Rejected: they hold private data with all public access blocked.
3. **Oracle Object Storage.** Rejected: free, but the quota guard blocks it and per-environment separation would need Oracle users and keys outside the existing AWS tooling.
4. **The VM's disk.** Rejected in favour of object storage, so media survives a VM rebuild.

### Image registry and build model

1. **GHCR, build once on `dev`, promote by digest.** Picked (owner). GHCR is free for public images, needs no credential to pull, and no account reads another's registry.
2. **ECR per account.** Rejected: storage costs after the free allowance, and promotion would need cross-account access.
3. **Rebuild per branch** (how the Lambda deploys today). Rejected: prod would run an image stage never tested. #670 moves the Lambda to the same promote model.

### Pages

1. **Fixed pages with typed fields.** Picked (owner). Layout stays with riso-tape and the code.
2. **A page builder (dynamic zones).** Rejected: layout decisions would move into the CMS.

## Design

### Oracle and the network

- **Compartment** (call): the CMS VM goes in compartment `vpn`, which `personal-oci` already manages and the Oracle budget alert already covers. `aws-org` needs no change. A separate compartment would add little while one operator manages both VMs, and would need a new compartment, policy and budget in `aws-org`.
- **VM**: A1, 1 OCPU / 6 GB, Oracle Linux 9 (SELinux enforcing), 50 GB boot volume, in the quota's availability domain. `prevent_destroy`, with user data and image ignored after first boot, as the VPN VM does.
- **Subnet** (call): a new subnet in the VPN's VCN, with its own security list:
  - Ingress 443 from `0.0.0.0/0` (the public API).
  - Ingress 22 only from the existing Bastion's private endpoint address (`/32`), not the whole VPN subnet. The CMS reuses the existing Bastion.
  - Ingress 443 from the VPN VM's private address, for admin traffic from WireGuard clients (below).
  - Egress to the internet (GHCR, AWS, Let's Encrypt). No egress to the VPN subnet; return traffic is allowed because security lists are stateful.
- **Terraform**: a new stack, `infra/cms/`, applied locally, with state in the prod account's state bucket, as `infra/vpn/` does. It needs the VCN's ID and the Bastion's address from `infra/vpn/`; it reads them by name through OCI data sources or, once #668 lands, through published parameters, not through the VPN stack's state file.

### Admin access over WireGuard

- Pi-hole answers `cms.ashutosh-pandey.com`, `cms.dev.` and `cms.stage.` with the CMS VM's private address. Off the VPN, the same names resolve publicly to the CMS VM's public address, where only `GET /api/*` is served. One hostname per instance means one certificate, and the admin origin is same-site with the site, which preview needs.
- The VPN VM forwards WireGuard client traffic to the CMS VM's private address on 443 only, and NATs it, so it arrives from the VPN VM's private address. This changes the VPN VM: its `wg-out` policy rejects `10.0.0.0/16` today, and gets one narrower accept above that reject. The change goes into the VPN's cloud-init and is applied to the running VM through `scripts/ops.sh`, and the VPN runbook is updated.
- On the CMS VM, Caddy serves the admin panel and every non-`/api/` route only to requests from the VPN VM's private address. Everything else from that address is still TLS on 443.
- Strapi's admin has no single sign-on in the free edition. The admin is protected by the network path plus a long password; admin password reset is through the CLI over the Bastion, so no email provider is configured.

### TLS

Caddy gets certificates from Let's Encrypt with the TLS-ALPN-01 challenge on 443 (call). Port 80 stays closed and no DNS credential is needed on the VM. The A records for the three names point at the CMS VM's public address and are managed in `infra/cms/` through the Vercel provider, as `infra/vpn/dns.tf` manages the DNS names.

### The three instances

- One Linux user, one rootless podman container (a systemd quadlet), one data directory and one set of secrets per instance. SELinux labels each container separately.
- systemd CPU and memory limits per instance, with prod given the larger share. Caddy runs once, in front of all three.
- SQLite per instance, on the boot volume.
- Strapi telemetry is off. The Public role has no permissions.
- A public version route, `GET /api/version`, returns the running image's `cms/` tree hash and nothing else, so the pipeline can confirm a rollout.

### Secrets and AWS access

- Each instance authenticates to its own AWS account with IAM Roles Anywhere: a trust anchor in each account (dev and stage have none today), a role and a profile, using a certificate signed by the owner's offline CA (the one the VPN uses; AWS Private CA is not used). Each role's trust is pinned to its certificate's subject, so the VPN's certificate cannot assume a CMS role and no instance can assume another's.
- Each role can read its account's `/cms/*` parameters, write to its account's media bucket, and (prod only) write `cms-backups/` in the prod data bucket. Nothing else.
- Strapi's secrets (`APP_KEYS`, `API_TOKEN_SALT`, `ADMIN_JWT_SECRET`, `TRANSFER_TOKEN_SALT`, `JWT_SECRET`, `ENCRYPTION_KEY`) are generated once by the owner and stored by hand with the AWS CLI as standard-tier `SecureString` parameters under `/cms/` in each account, using the AWS-managed `aws/ssm` key. They never enter Terraform state. The instance reads them at start.
- The site's API token, the draft token, the webhook secret and the preview secret are created after first boot (tokens are made in the Strapi admin), stored the same way, and passed to Vercel through each app stack's branch-scoped environment variables (sensitive). Those values do pass through Terraform state, as the OpenRouter key does today.
- #669 (an email on every Parameter Store change) covers these once it lands.

### Media

- A new bucket per account (`cms-media-<env>-<account>` or similar), with all public access blocked, versioning on, served through a CloudFront distribution with origin access control. The instance's role writes; only CloudFront reads.
- Strapi's S3 upload provider writes to it, and the stored media URLs use the CloudFront domain.
- The data bucket's lifecycle rules don't cover `cms-backups/`; add an expiry rule for it (call: 30 days).

### Backups

- Prod's database is snapshotted nightly and before every update to `cms-backups/` in the prod data bucket. The snapshot is taken with SQLite's online backup (not a file copy of a live database).
- Dev and stage are not backed up; their content is a copy of prod's.

### Copying prod content to dev and stage

- Runs on the VM, started by the owner through `scripts/ops.sh` over the Bastion. GitHub does not start it, because no GitHub role can reach two accounts.
- Uses `strapi export` from prod and `strapi import` into the target, so prod's admin users and API tokens are never copied. Import wipes the target and needs identical schemas: when dev is ahead of prod, the copy fails and waits until the schemas match.
- Media is copied into the target's own bucket using each instance's own role, and media URLs are rewritten to the target's CloudFront domain, so a dev page never loads prod's media. Import deletes remote files whose records it removes, which is safe only because each environment has its own bucket.

### Build and deploy

The Strapi project lives in `cms/`. Content types are changed in code; the visual Content-Type Builder works only in development mode, which the owner can run in a GitHub Codespace. A field is retired (unused) in one change and removed in a later one, because Strapi drops the column at startup.

**On a pull request touching `cms/`**: build and scan the image, run the `cms/` tests. Nothing is pushed.

**On a push to `dev` touching `cms/`** (the only build):

1. Build the image on `ubuntu-24.04-arm`. The admin panel is built here, never on the VM.
2. Trivy scans it (vulnerabilities and secrets); a fixable high or critical finding fails the run.
3. Push to GHCR, tagged with the `cms/` tree hash (`git rev-parse HEAD:cms`) and with a moving `dev` tag.
4. Sign the digest with cosign keyless (GitHub OIDC). Only this job has `packages: write`.

**On a push to `stage` or `main`**: compute the `cms/` tree hash, find the image with that tag, verify its signature (the `dev` build for stage; the `stage` promotion for main), sign the same digest as promoted for this branch, and move the branch tag. If no image matches the tree hash, fail. Stage and main never build.

**On the VM**, a systemd timer per instance (not `podman auto-update`, which cannot verify by workflow identity or back up first):

1. Resolve the instance's branch tag to a digest. Stop if unchanged.
2. Verify with a pinned cosign binary (checksum pinned like the VPN's signing helper): dev requires the dev build signature; stage requires the stage promotion signature; prod requires both the stage and main promotion signatures (two verify calls). Refuse anything else.
3. Prod only: back up the database.
4. Point the instance at the new digest and restart it. If Strapi's health check fails, return to the previous digest.

**Rollout check**: the workflow polls the instance's public `/api/version` until it reports the new tree hash, and fails after a timeout, so a rollout that never happened turns the run red.

### The site

These describe behaviour, not files, because #672 rebuilds `web/` first.

- **Reading content**: a server-side client reads the environment's instance with its read-only token, with cache tags per content type and entry. `CMS_URL` and the token come from branch-scoped Vercel variables; feature-branch previews use dev's instance, as they use dev's other backends.
- **Without Strapi**: when `CMS_URL` is unset (GitHub CI, Playwright, local builds), the client reads committed fixtures instead. The fixtures are checked against the types generated from `cms/`'s schema, so they can't drift. A Vercel build with `CMS_URL` set and Strapi unreachable fails, and the live deployment stays up.
- **Revalidation**: Strapi webhooks on publish, unpublish and delete call a `/api/revalidate` route on the same environment's site, with that environment's webhook secret compared in constant time. The route is not behind sign-in (Strapi calls it) and only revalidates tags.
- **Draft preview**: Strapi's Preview (included in the free edition) links to `/api/preview` on the same environment's site. That route is gated (owner sign-in through Cognito and Verified Permissions, a new Cedar action in `route-gate.ts`'s scheme), checks the preview secret, turns on Next.js draft mode and redirects to the page. In draft mode, pages read `status=draft` with the separate draft token and are not cached. Draft responses, and only those, allow framing by the environment's CMS origin (`frame-ancestors https://cms[.<env>].ashutosh-pandey.com`); every other response keeps `'none'`. Cognito sign-in can't complete inside the iframe, so the owner signs in to the site in a normal tab first.
- **Interface text**: one typed file in `web/`, no translation library (one language).
- **Newsletter**: the newsletter admin tool and the send route read issues from Strapi instead of Keystatic. Sending through Buttondown is unchanged.
- **Keystatic removal**: the `/keystatic` and `/api/keystatic` routes, `keystatic.config.ts` and the reader, the package, the three `KEYSTATIC_*` variables, the route-gate entry and its Cedar action, the GitHub App, and `content/`. Existing posts (one blog post, one newsletter issue, no custom components) are moved into Strapi first.

### Content model

Fixed pages (owner).

Collection types:
- **Project**: slug, name, summary, description, tool link, demo media, highlights (title + detail), order.
- **Blog post**: title, slug, date, summary, tags, cover image, body (Rich text, Blocks), SEO.
- **Newsletter issue**: title, slug, date, summary, body (Rich text, Markdown, because Buttondown renders plain Markdown only), SEO.
- **Tag**: name, slug.

Single types:
- **Site settings**: site title, meta description, social and contact links (label, URL, hint), used by the footer and the contact page.
- **Home**: eyebrow, intro, featured project (relation to Project).
- **About**: masthead, body, facts (label + value).
- **Contact, Projects, Blog, Newsletter, Resume**: masthead (eyebrow, title, short intro).

Components: masthead, link, fact, SEO.

Stays in code:
- Navigation labels, because each points at a route that exists in code.
- The BGM Looper pipeline numbers (−14.0 LUFS, 50 ms, top_db 40), which quote `lambda/` and would drift as a CMS copy.
- The resume, which has its own pipeline.
- Interface text.

### Rebuild

Oracle may reclaim the VM when it is idle. A rebuild:

1. `terraform apply` in `infra/cms/` (local).
2. The VM generates a key per instance; the owner signs the three certificates with the offline CA and places them through the Bastion. This step is manual, as it is for the VPN.
3. The instances pull their verified images and read their secrets from Parameter Store.
4. Prod restores the latest backup from `cms-backups/`; media is already in S3.
5. The owner copies prod's content to dev and stage.

The sites keep serving cached pages throughout. Prod's API tokens and admin user survive, because they are in prod's database and its secrets (including the token salt) are in Parameter Store. Dev and stage are not backed up and export leaves tokens out, so after a rebuild they get a new admin user and new tokens, stored again in Parameter Store and Vercel.

### Cost

| Item | Cost |
|---|---|
| A1 VM, 1 OCPU / 6 GB, 50 GB boot volume | $0 (Always Free) |
| CloudFront, three distributions | $0 (always-free 1 TB and 10M requests a month) |
| Parameter Store standard parameters, `aws/ssm` key | $0 |
| IAM Roles Anywhere | $0 |
| GHCR public images, GitHub Actions on a public repo | $0 |
| S3 media and backups | about $0.023 per GB-month |

## Phases

Each phase gets its own issue and plan when it starts.

1. **Strapi on Oracle**: the VM and subnet, the three instances, Caddy and TLS, Pi-hole records and the VPN forwarding change, Roles Anywhere and Parameter Store in all three accounts, media buckets and CloudFront, backups, the content copy, and the build-and-promote pipeline. Touches nothing in `web/`.
2. **Content into Strapi**, after #672: the content types, the client with fixtures, revalidation, draft preview, the blog and newsletter moved, the newsletter admin tool, and interface text into one file.
3. **Remove Keystatic.**

## Calls to check

Made while writing; the owner can override any of them:

- The newsletter moves to Strapi and Keystatic goes entirely.
- The CMS VM goes in compartment `vpn`, so `aws-org` needs no change.
- A new subnet in the VPN's VCN, reusing the existing Bastion.
- Admin access through Pi-hole split DNS and a single forwarding hole on the VPN VM.
- TLS-ALPN-01 certificates, so no DNS credential sits on the VM.
- The VPN's offline CA signs the CMS certificates, with each role pinned to its certificate's subject.
- `cms-backups/` expires after 30 days.
- The content copy runs on the VM, started over the Bastion.
- A public `/api/version` route that returns only the tree hash.

## Left to the builder

- Strapi and Node versions, and the Strapi plugins and providers' exact configuration.
- The Caddyfile, the quadlets, the timer scripts and the resource limits' values.
- Whether podman's own signature policy can match a GitHub workflow identity; if it can, it may replace the cosign binary.
- Whether `strapi export` carries S3-stored files; if not, the copy moves them bucket to bucket.
- Bucket and parameter names.
- Next.js caching and draft-mode APIs for the version in use.
- Whether Vercel deployment protection on dev and stage blocks the webhook call, and how to let it through.
