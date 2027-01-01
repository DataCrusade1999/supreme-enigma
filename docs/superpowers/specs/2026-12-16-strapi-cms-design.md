# Self-hosted Strapi CMS on Oracle Cloud Always Free — design

Issue: #671 (epic). Written 2026-12-16, corrected 2026-12-27 when the work started (#798). #672, the site rebuilt on riso-tape, has landed.

Decisions marked **(owner)** were made by the owner in the conversation on 2026-12-16. Decisions marked **(call)** were made while writing this and stand unless the owner overrides them.

## Intent

Text on ashutosh-pandey.com is written into the code today: page copy sits in page components and `web/content/projects.ts`, and the blog and newsletter live in Keystatic (git-backed). The owner wants the split larger sites use: editorial content in a CMS, and interface text (buttons, labels, error messages) in one file in the code. Editing copy or writing a post should not need a code change.

The owner wants Strapi itself (owner), self-hosted, for a few cents a month from AWS at most and nothing from anyone else (owner, 2026-12-27), with security as the first priority (owner). The local machine is slow, so builds run on GitHub Actions (owner).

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
- A new monthly cost of more than a few cents, or any at all outside AWS. The DevOps Agent reviews are the one exception (owner, 2026-12-27).
- Any trust or resource policy between the AWS accounts (#397).

## Constraints

- Oracle Always Free and the `aws-org` quota guard: A1 up to 2 OCPUs and 12 GB per availability domain, 200 GB of block storage, no Object Storage, Logging, Notifications, Vault or backups. The quota guard is tenancy-wide. The VPN VM uses 1 OCPU / 6 GB and a 50 GB boot volume, which leaves exactly one more VM of 1 OCPU / 6 GB in the same availability domain.
- The `personal-oci` user can manage only compartment `vpn` (`aws-org`, `oci/identity.tf`).
- **Done for `infra/vpn/` on 2027-01-01 (#673):** CI signs in to Oracle as described here, and plans and applies `infra/cms/` too (#873). What follows is how it stood on 2026-12-16. CI has no Oracle credential today. Oracle sign-in is a browser session token, so `infra/vpn/` is planned and applied locally only. The owner is open to moving the Oracle stacks into GitHub Actions as long as security holds (2026-12-16). Oracle supports that without an Oracle API key: an Identity Propagation Trust in the identity domain exchanges GitHub's OIDC token for a short-lived OCI token, mapped by GitHub subject to a plan identity (pull requests and `dev`, read-only) and an apply identity (`main` only, scoped to the compartment). The documented exchange also sends an OAuth client secret, which is useless without a GitHub token matching the trust's rules. That covers `infra/vpn/` too and needs `aws-org` changes, so it is a separate change (#673, with the identity side in DataCrusade1999/aws-org#55). Until it lands, `infra/cms/` applies locally like `infra/vpn/`. Everything on the AWS and Vercel side goes into the CI-applied stacks either way.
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

1. **A new S3 bucket per AWS account, private, behind CloudFront.** Picked (owner). Fits the account split, and CloudFront's Free plan covers the storage (Media).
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

- **Compartment** (call): the CMS VM goes in compartment `vpn`, which `personal-oci` already manages and the Oracle budget alert already covers, so the Oracle side of `aws-org` needs no change. Its AWS side did (Secrets and AWS access; Media). A separate compartment would add little while one operator manages both VMs, and would need a new compartment, policy and budget in `aws-org`.
- **VM**: A1, 1 OCPU / 6 GB, Oracle Linux 9 (SELinux enforcing), 50 GB boot volume, in the quota's availability domain. `prevent_destroy`, with user data and image ignored after first boot, as the VPN VM does.
- **Subnet** (call): a new subnet in the VPN's VCN, with its own security list:
  - Ingress 443 from `0.0.0.0/0` (the public API).
  - Ingress 22 only from the existing Bastion's private endpoint address (`/32`), not the whole VPN subnet. The CMS reuses the existing Bastion.
  - Ingress 443 from the VPN VM's private address, for admin traffic from WireGuard clients (below).
  - Egress to the internet (GHCR, AWS, Let's Encrypt). No egress to the VPN subnet; return traffic is allowed because security lists are stateful. Oracle's rules can only allow, so this is eight ranges that leave out `10.0.0.0/8` (#873).
- **Terraform**: a new stack, `infra/cms/`, with state in the prod account's state bucket, as `infra/vpn/` does; planned and applied by CI like it. It needs the VCN, the Bastion's address and the VPN VM's address from `infra/vpn/`, and finds them by name through OCI data sources, not through the VPN stack's state file.
- **AWS identifiers on the VM**: each instance needs its account's trust anchor, profile and role ARNs before it can call AWS at all, and the dev and stage ARNs live in other accounts' state. `infra/cms/` reads production's three from the `/bgm-looper/account/cms_*_arn` parameters and has dev's and stage's six written in `locals.tf`, copied from theirs, because its role can't read those accounts (#873). None is a secret. It passes them to the VM in its first-boot data. It reads no other stack's state.

### Admin access over WireGuard

- Pi-hole answers `cms.ashutosh-pandey.com`, `cms.dev.` and `cms.stage.` with the CMS VM's private address. Off the VPN, the same names resolve publicly to the CMS VM's public address, where only `GET /api/*` is served. One hostname per instance means one certificate, and the admin origin is same-site with the site, which preview needs.
- The VPN VM forwards WireGuard client traffic to the CMS VM's private address on 443 only. This changes the VPN VM's firewalld setup, in `infra/vpn/pihole/setup.sh`, which runs at first boot and from `ops.sh pihole install` (#880): the `wg-out` policy (ingress zone `wg`, egress zone `public`) rejects `10.0.0.0/16` today, and gets one rich rule accepting TCP 443 to the CMS VM's private address `/32`, with a priority that puts it before the reject. The `public` zone already masquerades, so the traffic reaches the CMS VM from the VPN VM's private address, which is what Caddy checks. The change is applied to the running VM through `scripts/ops.sh`, and `docs/runbooks/vpn.md` is updated. These `infra/vpn/` changes land in stage 5.
- Clients on a full tunnel already route the address. A split-tunnel client needs the CMS VM's private address `/32` in its allowed IPs, which the VPN dashboard's split list can carry. The client must use Pi-hole for DNS (the VPN dashboard's client DNS setting), or the names resolve to the public address, where the admin is refused.
- On the CMS VM, Caddy serves the admin panel and every non-`/api/` route only to requests from the VPN VM's private address. Everything else from that address is still TLS on 443.
- Strapi's admin has no single sign-on in the free edition. The admin is protected by the network path plus a long password; admin password reset is through the CLI over the Bastion, so no email provider is configured.

### TLS

Caddy gets certificates from Let's Encrypt with the TLS-ALPN-01 challenge on 443 (call). Port 80 stays closed and no DNS credential is needed on the VM. The A records for the three names point at the CMS VM's public address and are managed in `infra/cms/` through the Vercel provider, as `infra/vpn/dns.tf` manages the DNS names.

### The three instances

- One Linux user, one rootless podman container (a systemd quadlet), one data directory and one set of secrets per instance. SELinux gives each container its own MCS label, and each data directory is mounted with a private relabel (`:Z`).
- The image is Debian-based (glibc) Node, not Alpine, so `better-sqlite3`'s prebuilt binaries work (call).
- Caddy also guards the public API (call): `GET /api/*` is passed to Strapi only with that instance's exact API or draft token in the `Authorization` header; anything else is rejected at Caddy, before Strapi does any work. `/api/version` is the one exception. Stock Caddy can do this, so no custom build is needed. There is no rate limit: a flood can still load the shared VM, which slows editing but not the sites, since they serve from cache.
  - Caddy has no AWS access. Each instance's start script, running as that instance's user with its own role, reads its tokens from its own Parameter Store and writes them to two plain files, which only it and Caddy can read. Caddy reads them on every request, so nothing is reloaded. They are not Caddy configuration, because then a compromised dev instance could write rules for production's address. While a file is missing or holds anything but a token (before the tokens are created, or after a failed read), Caddy rejects every API request for that host: it fails closed. Rotating a token is a parameter update plus an instance restart.
  - Strapi lets any token with read access ask for drafts (`status=draft`), so the separate draft token is a boundary only because Caddy enforces it: with the site token, a request may carry no `status` or `status=published` and nothing else; any other `status` value needs the draft token.
- systemd CPU and memory limits per instance, with prod given the larger share. Caddy runs once, in front of all three.
- SQLite per instance, on the boot volume.
- Strapi telemetry is off. The Users & Permissions plugin is not installed: the site has its own sign-in, and without the plugin there is no Public role, no sign-up route and no `JWT_SECRET`. Remote data transfer is off too, because the content copy works through files.
- A public version route, `GET /api/version`, returns the running image's build key (below) and nothing else, so the pipeline can confirm a rollout.

### Secrets and AWS access

- Each instance authenticates to its own AWS account with IAM Roles Anywhere: a trust anchor in each account (dev and stage have none today), a role and a profile, using a certificate signed by the owner's offline CA, the VPN's: its public certificate is `infra/prod/account/vpn-ca.pem`. Its signer, `infra/vpn/scripts/sign-vm-cert.sh`, refuses any CSR whose subject is not exactly `CN=vpn-vm`, so stage 2 extends it: the caller names the expected subject, which must be one of a fixed list (`vpn-vm`, `cms-dev`, `cms-stage`, `cms-prod`), and the CSR must match it exactly, as today. Each instance's CSR uses its own subject. AWS Private CA is not used. Certificates are valid for 365 days, as the VPN's are, so renewal is a yearly manual step. Each role's trust is pinned to its certificate's subject, so the VPN's certificate cannot assume a CMS role and no instance can assume another's.
- Certificate expiry is reported through Roles Anywhere's own expiry notifications, routed by EventBridge to the account's alerts topic, not a CloudWatch alarm (the free 10 are nearly used).
- Where the AWS pieces live (call): trust anchor, profile and role in each account stack (`infra/prod/account`, and `infra/modules/nonprod-account` for dev and stage), next to the VPN's; the media bucket, CloudFront, the `cms-backups/` lifecycle rule and the Vercel variables in each app stack (`infra/modules/app`), next to the data bucket. The stacks find each other's resources by fixed names, as `prod/account` and `prod/app` already do. Names start with `bgm-looper-cms-`. Production's apply role is scoped to named services and resources, so its grants for CloudFront and the new names ship in `infra/prod/account/terraform-ci-roles.tf` and apply before the resources that need them. Dev's and stage's apply roles already have administrator access within their account.
- Each role can read its account's `/cms/*` parameters; read, write, delete and list pictures in its account's media bucket, but not delete old versions (Strapi's upload provider deletes, and the content copy reads and lists); and (prod only) write and read `cms-backups/` in the prod data bucket: `s3:GetObject` on `cms-backups/*`, `s3:PutObject` there only with `If-None-Match`, so an instance can add a backup but not overwrite one, and `s3:ListBucket` limited to that prefix by `s3:prefix`. The restore after a rebuild needs both reads: the list to find the latest backup, the get to download it. Nothing else.
- Strapi's secrets (`APP_KEYS`, `API_TOKEN_SALT`, `ADMIN_JWT_SECRET`, `ENCRYPTION_KEY`) are generated once by the owner and stored by hand with the AWS CLI as standard-tier `SecureString` parameters under `/cms/server/` in each account, using the AWS-managed `aws/ssm` key. They never enter Terraform state. The instance reads them at start.
- An `aws-org` policy, `protect-parameter-secrets`, decides who can decrypt them, on top of each role's own permissions (live since 2026-12-27). `/cms/*`: the instance's role, Terraform's roles and the administrator role. `/cms/server/*`: only the instance's role and the administrator role. The policy knows the instance's role by name, so it must be called `bgm-looper-cms-instance` in every account.
- The site's API token, the draft token, the webhook secret and the preview secret are created after first boot (tokens are made in the Strapi admin), stored the same way but under `/cms/`, outside `/cms/server/`, and passed to Vercel as sensitive variables: through `git_branch`-scoped variables for dev and stage, as `S3_BUCKET_NAME` is, with feature-branch previews getting dev's values, and through `infra/prod/app` for production. The app stacks read them from Parameter Store, so they apply in a second pass, after the instances are up and the tokens exist. Those values do pass through Terraform state, as the OpenRouter key does today.
- #669 (an email on every Parameter Store change) covers these once it lands.

### Media

- A new bucket per account (`bgm-looper-cms-media[-<env>]-<account>`), with all public access blocked, versioning on, served through a CloudFront distribution with origin access control. The instance's role manages the pictures; visitors reach them only through CloudFront.
- Each distribution is on CloudFront's Free flat-rate plan: $0 a month, no overage charges, and a credit for 5 GB of S3 Standard storage. An account can hold three such plans. The plan needs a WAF web ACL, which bills about a cent an hour until the plan attaches to it, and again if the plan is cancelled and the ACL is left behind.
- An `aws-org` policy, `deny-paid-cloudfront-plans`, stops any member account from approving a paid plan or changing a plan (live since 2026-12-27).
- S3 has no size limit of its own, so a lifecycle rule deletes old versions of media files and keeps the bucket far below 5 GB.
- Strapi's S3 upload provider writes to it, and the stored media URLs use the CloudFront domain.
- The data bucket's lifecycle rules don't cover `cms-backups/`; add an expiry rule for it (call: 30 days).

### Backups

- Prod's database is snapshotted nightly and before every update to `cms-backups/` in the prod data bucket. The snapshot is taken with SQLite's online backup (not a file copy of a live database).
- Dev and stage are not backed up; their content is a copy of prod's.

### Copying prod content to dev and stage

- Runs on the VM, started by the owner through `scripts/ops.sh` over the Bastion. GitHub does not start it, because no GitHub role can reach two accounts.
- Uses `strapi export` from prod and `strapi import` into the target, so prod's admin users and API tokens are never copied. It copies content and files only, never the `config` stage, so prod's project settings stay in prod. Import wipes the target and needs identical schemas: when dev is ahead of prod, the copy refuses until the schemas match. The script compares them itself, because an unattended `strapi import --force` drops what doesn't fit without a word.
- Each instance's webhook is not left to the database: at start, the instance makes sure exactly one webhook exists, pointing at its own environment's site with its own secret from Parameter Store. A copy therefore can't leave one environment calling another's site.
- After a copy, the target still has its own admin user and API tokens: Strapi's import leaves every `admin::` record alone when it is given `content` and `files` only (checked in 5.68.0).
- The export carries the pictures, which it reads through prod's CloudFront, and the import puts them in the target's own bucket with the target's own role and address. Prod's address inside text is replaced by the copy script, so a dev page never loads prod's media. Import deletes remote files whose records it removes, which is safe only because each environment has its own bucket.

### Build and deploy

The Strapi project lives in `cms/`. Content types are changed in code; the visual Content-Type Builder works only in development mode, which the owner can run in a GitHub Codespace. A field is retired (unused) in one change and removed in a later one, because Strapi drops the column at startup.

This is a new workflow (call), separate from `deploy.yml`, triggered by changes under `cms/` and to the workflow itself. It never gates `deploy.yml`'s `release` job, and it runs on the free `ubuntu-24.04-arm` and standard runners.

**On a pull request touching `cms/`**: build and scan the image, then start it with throwaway secrets and check that `/api/version` returns the build key and that any other API request without a token is refused. Nothing is pushed.

**On a push to `dev` touching `cms/`** (the only build). Building and publishing are separate jobs, so no package's install script ever runs in a job that can write to the registry or sign:

1. Build the image on `ubuntu-24.04-arm`. The admin panel is built here, never on the VM.
2. Trivy scans it (vulnerabilities and secrets); a fixable high or critical finding fails the run. The same checks as on a pull request follow, and the image goes to the publishing job as an artifact of the run.
3. Push to GHCR under a temporary tag, `unsigned-<build key>`. The build key is a hash of everything that shapes the image: the `cms/` tree hash (`git rev-parse HEAD:cms`) and the workflow file's blob hash. Both are identical on every branch when their contents are, so the key survives `--merge` promotions, and a workflow-only change still produces a new key. A rerun whose key already has an image publishes nothing, so a key never points at two digests.
4. Sign the digest with cosign keyless (GitHub OIDC). cosign stores the signature in GHCR next to the image, so this needs `packages: write`. Then give the same digest its real tag, the build key. That tag comes last, as the Lambda image's does, so an image under it is always a finished one.
5. Move the `dev` tag, as described under "Moving a branch tag".

**On a push to `stage` or `main`**:

1. Compute the build key.
2. Wait, retrying for up to 30 minutes, until the image tagged with the key exists and its digest passes verification for the signature this branch requires: the `dev` build signature for stage, the `stage` promotion signature for main. The wait covers both, because the `dev` build may still be running, and a `main` push can arrive before the stage promotion finishes. If the time runs out, fail.
3. Sign the same digest as promoted for this branch, unless it already carries that signature.
4. Move the branch tag, as described next.

Stage and main never build.

**Moving a branch tag** is a job of its own, the last one on every branch. Two pushes to one branch can be in progress together and finish out of order, and an older run must not put the tag back on an older image (#676).

- The job has a `concurrency` group per branch with `cancel-in-progress: false`, so two moves never overlap and none is stopped halfway. Only this job is in the group. Building, waiting and signing stay outside it, because GitHub keeps one waiting job per group and cancels the others, and a later promotion may be waiting for the image or the signature of a cancelled run.
- It does not move the tag to its own run's image. It reads the branch's head from GitHub, computes that commit's build key, and moves the tag to that key's digest if the digest carries this branch's signature. If the digest isn't there or isn't signed yet, it leaves the tag alone, since the run that is building or signing it moves the tag when it gets there. Whichever run comes last, the tag ends on the head's image.
- It compares build keys, not commits: a later push that doesn't touch `cms/` moves the head but starts no run, and a run that stopped because it was no longer the head would leave its image undeployed.
- If the tag already points at that digest, there is nothing to do. The comparison is by digest, so nothing that differs is skipped.

**Token permissions**: the workflow sets `permissions: {}` at the top, and each job lists exactly what it needs, since a job-level block sets everything it leaves out to `none`.
- The `dev` publishing job and the `stage` and `main` signing jobs: `contents: read`, `packages: write` (pushing an image or a signature is a registry write; public visibility allows anonymous pulls, not writes) and `id-token: write` (cosign's keyless signing gets its identity from GitHub's OIDC token). Each runs only on a push to its own branch.
- The job that moves a branch tag: `contents: read` and `packages: write`. It signs nothing, so it has no `id-token`.
- The build job, on a pull request and on `dev`: `contents: read` only.
- The rollout check: `contents: read` only; it reads a public URL.

**On the VM**, a systemd timer per instance (not `podman auto-update`, which cannot verify by workflow identity or back up first):

1. Resolve the instance's branch tag to a digest. Stop if unchanged.
2. Verify with a pinned cosign binary (checksum pinned like the VPN's signing helper): dev requires the dev build signature; stage requires the stage promotion signature; prod requires both the stage and main promotion signatures (two verify calls). Refuse anything else.
3. Prod only: back up the database.
4. Point the instance at the new digest and restart it. If Strapi's health check fails, return to the previous digest.

**Rollout check**: the timers run every 5 minutes. The workflow polls the instance's public `/api/version` until it reports the build key of the branch's head, read again on each poll so that a newer push doesn't fail an older run, and fails after 15 minutes, so a rollout that never happened turns the run red. It is a signal, not a gate: nothing waits on it.

### The site

These describe behaviour, not files, because #672 rebuilds `web/` first.

- **Reading content**: a server-side client reads the environment's instance with its read-only token, with cache tags per content type and entry. `CMS_URL` and the token come from branch-scoped Vercel variables; feature-branch previews use dev's instance, as they use dev's other backends.
- **Without Strapi**: when `CMS_URL` is unset (GitHub CI, Playwright, local builds), the client reads committed fixtures instead. The fixtures are checked against the types generated from `cms/`'s schema, so they can't drift. A Vercel build with `CMS_URL` set and Strapi unreachable fails, and the live deployment stays up.
- **Revalidation**: Strapi webhooks on publish, unpublish and delete call a `/api/revalidate` route on the same environment's branch domain (`dev.`, `stage.` or the apex), with that environment's webhook secret compared in constant time. The route is not behind sign-in (Strapi calls it) and only revalidates tags. Feature-branch preview deployments are not revalidated; they show content as of their build. Vercel deployment protection is off for previews (`vercel_authentication` is `none`), so the webhook reaches the dev and stage domains.
- **Draft preview**: Strapi's Preview (included in the free edition) links to `/api/preview` on the same environment's site. That route is gated (owner sign-in through Cognito and Verified Permissions, a new Cedar action in `route-gate.ts`'s scheme), checks the preview secret, turns on Next.js draft mode and redirects to the page. In draft mode, pages read `status=draft` with the separate draft token and are not cached. Draft responses, and only those, allow framing by the environment's CMS origin: they send `frame-ancestors https://cms[.<env>].ashutosh-pandey.com` and leave out `X-Frame-Options` (whose `DENY` would otherwise still block the iframe). Every other response keeps `frame-ancestors 'none'` and `X-Frame-Options: DENY`. Cognito sign-in can't complete inside the iframe, so the owner signs in to the site in a normal tab first.
- **Interface text**: one typed file in `web/`, no translation library (one language).
- **Newsletter**: the newsletter admin tool and the send route read issues from Strapi instead of Keystatic. Sending through Buttondown is unchanged.
- **Keystatic removal**: the `/keystatic` and `/api/keystatic` routes, `keystatic.config.ts` and the reader, the package, the three `KEYSTATIC_*` variables, the route-gate entry and its Cedar action, the GitHub App, and `content/`. `content/` holds no posts today; any written in Keystatic before then are moved into Strapi first.

### Content model

Fixed pages (owner).

The fields below were written before #672 redesigned the pages, and Home, About and Project no longer match them. Stage 6 defines them again from the pages as they are, with the outline of the fuller project pages (#791), which the owner approves first.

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

1. The `Terraform` workflow's `cms` stack, from `main` (`docs/runbooks/cms.md`).
2. The VM generates a key per instance; the owner signs the three certificates with the offline CA and places them through the Bastion. This step is manual, as it is for the VPN.
3. The instances pull their verified images and read their secrets from Parameter Store.
4. Prod restores the latest backup from `cms-backups/`; media is already in S3.
5. The owner copies prod's content to dev and stage.

The sites keep serving cached pages throughout. Prod's API tokens and admin user survive, because they are in prod's database and its secrets (including the token salt) are in Parameter Store. Dev and stage are not backed up and export leaves tokens out, so after a rebuild they get a new admin user and new tokens, stored again in Parameter Store and Vercel.

### Cost

| Item | Cost |
|---|---|
| A1 VM, 1 OCPU / 6 GB, 50 GB boot volume | $0 (Always Free) |
| CloudFront and its WAF web ACL, three distributions | $0 (Free flat-rate plan); up to about a cent once per account until the plan attaches |
| Parameter Store standard parameters, `aws/ssm` key | $0 |
| IAM Roles Anywhere | $0 |
| GHCR public images, GitHub Actions on a public repo | $0 |
| S3 media | $0 up to 5 GB per account (the Free plan's credit) |
| S3 backups | about $0.023 per GB-month, kept 30 days; well under a cent a month |
| S3 requests | about $0.005 per 1,000 uploads |

## Stages

The three phases first planned here became ten stages on 2026-12-27, so the owner can take breaks between them. Each stage gets its own issue and plan when it starts, and ends with a note on #671. The work can stop after any stage, but not partway through 4 or 5.

0. `aws-org` policies: who can decrypt `/cms/*`, and no paid CloudFront plans. Done 2026-12-27.
1. The image pipeline: a bare Strapi project in `cms/`, built, scanned, signed and promoted. The rollout check waits for stage 4.
2. The AWS side: Roles Anywhere, media buckets, CloudFront, the backup expiry rule and the certificate signer.
3. The server's files (Caddy, containers, update, backup, restore and copy scripts), tested in CI.
4. The VM and three instances, and the rollout check.
5. Admin over the VPN, tokens, a test restore and a test copy.
6. Content types and the site's reader, with today's text loaded.
7. The pages read from Strapi, and the text of #791 written there.
8. Blog, newsletter and draft preview.
9. Keystatic removed.

## Calls to check

Made while writing; the owner can override any of them:

- The newsletter moves to Strapi and Keystatic goes entirely.
- The CMS VM goes in compartment `vpn`, so the Oracle side of `aws-org` needs no change.
- A new subnet in the VPN's VCN, reusing the existing Bastion.
- Admin access through Pi-hole split DNS and a single forwarding hole on the VPN VM.
- TLS-ALPN-01 certificates, so no DNS credential sits on the VM.
- The VPN's offline CA signs the CMS certificates, with each role pinned to its certificate's subject.
- `cms-backups/` expires after 30 days.
- The content copy runs on the VM, started over the Bastion.
- A public `/api/version` route that returns only the build key.
- Caddy rejects API requests without the instance's exact token, with no rate limit, so a flood can slow editing but not the sites. Caddy also enforces that only the draft token can read drafts.
- The content copy leaves out project configuration, and each instance sets its own webhook at start.
- `infra/cms/` has dev's and stage's AWS ARNs written in it rather than reading other stacks' state.
- The CMS's AWS roles in the account stacks, its bucket, CloudFront and Vercel variables in the app stacks, all named `bgm-looper-cms-*`.
- A new workflow for `cms/`, separate from `deploy.yml`, whose rollout check never gates a release.
- Branch tags are moved one at a time per branch, always to the image of the branch's head.
- A Debian-based image.

## Left to the builder

- Strapi and Node versions, and the Strapi plugins and providers' exact configuration.
- The Caddyfile, the quadlets, the timer scripts and the resource limits' values.
- ~~Whether podman's own signature policy can match a GitHub workflow identity.~~ It can't: it matches an email address only (#829). cosign stays.
- ~~Whether `strapi export` carries S3-stored files.~~ It does (#829).
- ~~Whether `strapi import` keeps the target's admin users and API tokens.~~ It does (#829).
- Bucket names, and parameter names below `/cms/`.
- Next.js caching and draft-mode APIs for the version in use.
- The exact shape of Roles Anywhere's expiry notifications and the EventBridge rule that forwards them.
