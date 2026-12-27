# The CMS's AWS side: implementation plan

**Goal:** each AWS account has what its Strapi instance needs: an identity, a private picture bucket behind CloudFront's Free plan, and a place for backups. No server yet.

**Architecture:** the identity goes in the account stacks, through a small shared module. The bucket, CloudFront and the backup rule go in `infra/modules/app`. Both sides use fixed names, so neither looks the other up. Dev applies first and proves the Free plan before anything is promoted.

**Spec:** `docs/superpowers/specs/2026-12-16-strapi-cms-design.md` ("Secrets and AWS access", "Media", "Backups"). Issue #803, stage 2 of #671.

## Constraints

- A few cents a month from AWS at most. The web ACL costs about a cent an hour until the plan attaches to it, so a distribution whose plan is refused is removed the same day.
- `deny-paid-cloudfront-plans` (`aws-org`) refuses `ApprovePaidSubscription` and `UpdateSubscription`. Leave out `approval_mode` and never plan a change to `plan_tier` or `usage_level`.
- The Free plan allows AWS's managed cache and header policies only, five web ACL rules, and no custom block responses or request logs. A subscribed distribution can't be deleted or change its web ACL.
- The role is called `bgm-looper-cms-instance` in every account: `protect-parameter-secrets` (`aws-org`) knows it by name.
- All three accounts trust the same CA, so the certificate's name is what keeps the instances apart.
- Strapi's secrets never enter Terraform, git or a conversation.
- `stage` and `main` change only through promotions the owner approves.

## Task 1: the certificate signer

Files: `infra/vpn/scripts/sign-vm-cert.sh`, its test, `docs/runbooks/vpn.md`.

- [x] A fifth argument names the certificate: `vpn-vm`, `cms-dev`, `cms-stage` or `cms-prod`. Any other name is refused, and so is a CSR whose subject is not exactly that name.
- [x] Tests: each CMS name is signed; a CSR for one name asked for as another is refused; a name off the list is refused even when the CSR carries it.
- [ ] Its own PR into `dev`, with `Shell tests` green.

## Task 2: the identity

Files: new `infra/modules/cms-identity/`; new `infra/prod/account/cms.tf` and `infra/modules/nonprod-account/cms.tf`; the topic policies in `infra/prod/account/budget.tf` and `infra/modules/nonprod-account/alerts.tf`.

- [ ] The module takes `project_name`, `certificate_name`, `trust_anchor_arn`, `media_bucket_name`, `backups_bucket_name` (null outside production) and `alerts_topic_arn`. It creates the role, its policy, the Roles Anywhere profile, the certificate expiry rule, and the parameters `/bgm-looper/account/cms_{trust_anchor,profile,role}_arn` that stage 4 copies.
- [ ] The role trusts Roles Anywhere only from that trust anchor and only for that certificate name.
- [ ] The role may read `/cms/*` parameters; read, write and delete pictures and list its bucket, but not delete old versions; and, in production, read and write `cms-backups/*` and list that prefix.
- [ ] Production reuses the VPN's trust anchor. Dev and stage get their own, from the same CA file.
- [ ] Both topic policies name the expiry rule. Without that the email is dropped silently.

## Task 3: pictures and backups

Files: new `infra/modules/app/cms-media.tf`; `infra/modules/app/bucket.tf` and `outputs.tf`; the app stacks' `outputs.tf`; `infra/prod/account/terraform-ci-roles.tf`.

- [ ] Bucket `bgm-looper-cms-media[-<env>]-<account>`: public access blocked, versioning on, old versions deleted after 30 days, readable only by its own distribution.
- [ ] A distribution on its `cloudfront.net` name, HTTPS only, `GET` and `HEAD` only, with the managed `CachingOptimized` and `SecurityHeadersPolicy`; a web ACL with AWS's IP reputation list; a `FREE` subscription covering both.
- [ ] `cms-backups/` in the data bucket expires after 30 days.
- [ ] Production's apply role gets CloudFront, WAF and pricing-plan actions (without `ApprovePaidSubscription` and `UpdateSubscription`) and the new bucket. The grant is in `prod/account`, which applies before `prod/app` in the same run.

## Task 4: review and apply on dev

- [ ] One PR into `dev` for tasks 2 and 3. Read every plan. Request the DevOps Agent review, since it adds IAM.
- [ ] After the merge, on dev:
  - `aws pricing-plan-manager list-subscriptions` shows one `FREE` subscription, `ACTIVE`. If AWS refused it, take the web ACL and distribution out the same day.
  - A test picture opens through CloudFront, is refused straight from S3, and plain HTTP redirects.
  - `aws iam simulate-principal-policy` allows the role its own parameters and bucket, and refuses the data bucket, other parameters and deleting old versions.
  - The apply role's calls in CloudTrail use no service that production's grant leaves out.
  - `dev/account` and `dev/app` plan `No changes`.

## Task 5: the owner stores Strapi's secrets

- [ ] The owner runs this once for each of `personal-dev`, `personal-stage` and `personal`. It makes the values on their machine and prints only names. An existing parameter is never overwritten.

```bash
export MSYS_NO_PATHCONV=1 # stops Git Bash turning /cms/... into a Windows path
p=personal-dev
key() { openssl rand -base64 32; }
put() { aws ssm put-parameter --name "/cms/server/$1" --type SecureString --value "$2" --profile "$p" --region us-east-1 >/dev/null && echo "$p: stored $1"; }
put APP_KEYS "$(key),$(key),$(key),$(key)"
for n in API_TOKEN_SALT ADMIN_JWT_SECRET ENCRYPTION_KEY; do put "$n" "$(key)"; done
```

- [ ] Each account sends four emails saying a parameter was created. That is expected.

## Task 6: promotion 1

- [ ] `dev → stage`: DevOps Agent review, then the owner's approval. Repeat task 4's checks on stage. `cms.yml` promotes the image for the first time: check stage's signature.
- [ ] `stage → main`: the owner's approval, then their click in `terraform-prod`. Repeat the checks on production, and check `main`'s signature.
- [ ] `prod/account` and `prod/app` plan `No changes`.
- [ ] Merge the changelog sync PR. The owner looks at the AWS bill after the first agent review.

## Left for later

- Signing real certificates (stage 4), so signing in with one is first proved there.
- The site and draft tokens and the webhook and preview secrets under `/cms/` (stage 5).
