# Runbook — Terraform apply and teardown

## When to use this

Changing anything under `infra/prod/`, `infra/dev/`, `infra/stage/` or `infra/modules/`, verifying that real infrastructure
matches the config, or tearing the project down.

Per-resource detail and the reasoning behind each quirk is in
`.claude/rules/infra.md`. This is the command sequence.

## Prerequisites

- Shared prerequisites in [README.md](README.md#shared-prerequisites).
- Six AWS stacks in three accounts, each with its own state (the Oracle stack is in
  [vpn.md](vpn.md#plan-and-apply)). The secrets come from
  the account's Parameter Store ([Store the secrets](#store-the-secrets)); the
  `account` stacks take the rest from a gitignored `terraform.tfvars` (copy that
  directory's `terraform.tfvars.example`):
  - Production, 223376380711, profile `personal`: `infra/prod/account` (the
    one-of-each resources, applied from `main` only; `github_repo`,
    `google_client_id`) and `infra/prod/app` (main's bucket, Lambda, alarm and
    Vercel env vars; no variables to set).
  - Dev, 624586968135, profile `personal-dev`, and stage, 792682047320,
    profile `personal-stage`: `infra/<env>/account` (OIDC, CI roles,
    ECR, SNS, SES, Cognito and Verified Permissions; `google_client_id`) and
    `infra/<env>/app` (the bucket, Lambda, alarm, resume grant and
    preview Vercel vars; no variables to set). Each nonprod account keeps
    its state in its own `bgm-looper-tf-state-<account id>`.

  A fresh clone fails with `No value for required variable` until they are set.
- Export the stack's profile first: `AWS_PROFILE=personal` for `prod/account` and
  `prod/app`, `personal-dev` or `personal-stage` for a nonprod stack. No
  backend block names a profile and `var.aws_profile` defaults to null, so
  Terraform uses whatever the environment provides. Every provider sets
  `allowed_account_ids`, so the wrong profile fails with
  `AWS account ID not allowed` before changing anything.

## Store the secrets

Terraform reads four secrets from each account's Parameter Store, under
`/bgm-looper/terraform/`: `vercel_api_token`, `openrouter_api_key`,
`google_client_secret` and `alert_email`. They are stored by hand, never by
Terraform. A stack whose parameter is missing fails its plan, so store all four
before the first apply of a new account.

Cap the OpenRouter key's spend in the OpenRouter dashboard; Terraform can't set
that and the AWS budget doesn't cover it. `alert_email` gets the alarm emails and
is the Cognito owner user. After an account's first apply, confirm the SNS
subscription from its inbox, and on dev and stage the SES identity too.

To store or rotate one, in each account that uses it (Git Bash; the value is
not shown as you type, and the temporary file is deleted either way):

```bash
(
  name=openrouter_api_key; profile=personal-dev
  read -rsp "Value: " value; echo
  file=$(cygpath -m "$(mktemp)"); trap 'rm -f "$file"' EXIT
  jq -n --arg n "$name" --arg v "$value" \
    '{Name: ("/bgm-looper/terraform/" + $n), Value: $v, Type: "SecureString", Overwrite: true}' > "$file"
  aws ssm put-parameter --cli-input-json "file://$file" \
    --profile "$profile" --region us-east-1
)
```

If you change `alert_email`, set the repository secret to the same value too, with
`gh secret set TF_VAR_ALERT_EMAIL`. Terraform doesn't read it: the workflow uses it
to hide the owner's address in public logs and comments, and stops before planning
when the two differ. It hides only the new address, while the state still names the old
one, so apply each account stack (`infra/prod/account`, `infra/dev/account`,
`infra/stage/account`) from your machine before the next run of the workflow, or that
run prints the old address in its public log.

A new value reaches Vercel or Cognito on the stack's next apply. Dispatch it for
each affected stack: `gh workflow run terraform.yml --ref dev -f stack=dev/app`.

Only the Terraform roles and the administrator role can decrypt these
parameters. The `protect-parameter-secrets` SCP in the `aws-org` repo enforces
it, so an `-ro` profile gets `AccessDeniedException`.

## First-time setup

Needs Terraform 1.10 or newer, the three AWS accounts, a Vercel account and API
token, an OpenRouter key and a Google OAuth client.

1. Create each account's state bucket, once. Use the workspace `default` for
   production, `dev` with `-var aws_profile=personal-dev` for dev, and `stage` with
   `-var aws_profile=personal-stage` for stage. The bucket name is hardcoded in each
   stack's `backend.tf`:

   ```bash
   cd infra/bootstrap
   terraform init && terraform apply
   ```

2. [Store the secrets](#store-the-secrets) in each account and fill in each
   `account` stack's `terraform.tfvars`.
3. Follow [applying from scratch](#recovery-applying-from-scratch-afterwards). Skip
   the mail record imports: there is nothing to import yet.

## Plan before every merge

The `Terraform` workflow (`.github/workflows/terraform.yml`) lints and plans
every PR that touches `infra/`, and posts the plans of the base branch's stacks
as one PR comment (`.github/scripts/tf-stacks.sh plan`): `prod/account` and
`dev/*` on a PR into `dev` (and `prod/app` when its files changed), `stage/*` into `stage`,
`prod/account` and `prod/app` into `main`. Read it before merging: `No changes`
for a refactor, or exactly the intended diff, and no `⚠ destroys or replaces`
or `⚠ forgets` line you did not intend. `prod/account` applies from `main`, so
its plan on a PR into `dev` also shows everything on `dev` not yet on `main`;
the plan on the `stage → main` PR is the one that shows what will apply.

When the workflow cannot run, plan the stacks locally against real state, each
under its own account's profile:

```bash
for s in prod/account:personal prod/app:personal \
         dev/account:personal-dev dev/app:personal-dev \
         stage/account:personal-stage stage/app:personal-stage; do
  d=${s%%:*}; p=${s##*:}
  (cd infra/$d && AWS_PROFILE=$p terraform init -input=false && AWS_PROFILE=$p terraform plan)
done
```

Do this in a scratch worktree if you have uncommitted work elsewhere. Confirm
`No changes.` for a refactor, or exactly the intended diff otherwise. This is
how the `vercel` v5 `sensitive`-now-required break was caught before it
reached anyone.

Two things `plan` will never tell you:

- **Lambda `image_uri` drift.** All three Lambda resources (one per account) carry
  `lifecycle { ignore_changes = [image_uri] }` because CI updates the image
  out of band. Do not remove it. Staleness is checked by
  [stale-lambda-recovery.md](stale-lambda-recovery.md), not by Terraform.
- **Whether the budget alarm can reach anyone.** See below.

## Apply

Merging applies. A push to `dev` applies `dev/account`, then `dev/app`; a
push to `stage` applies `stage/account` then `stage/app`; a push to `main`
applies `prod/account`, `prod/app`, then `vpn`. `prod/account` is applied from `main`
only, so a `prod/account` change reaches production when it ships. A plan that
deletes, replaces or forgets anything stops before applying, along with the
stacks after it in that run; once you have read it, apply it from the branch
that owns the stack:

```bash
gh workflow run terraform.yml --ref dev -f stack=dev/app -f confirm=apply-destroys
```

When the `stage → main` PR's plan shows a `⚠ destroys or replaces` line on
`prod/account`, the `main` push stops there and does not apply `prod/app` or `vpn`.
Right after the merge, run:

```bash
gh workflow run terraform.yml --ref main -f stack=prod/account -f confirm=apply-destroys
gh workflow run terraform.yml --ref main -f stack=prod/app
gh workflow run terraform.yml --ref main -f stack=vpn   # after prod/app finishes
```

A nonprod stack applies as its own account's `bgm-looper-tf-apply`
(`AdministratorAccess`, scoped by the account boundary), `prod/account`,
`prod/app` and `vpn` as `bgm-looper-tf-apply-prod`. Any fix to a broken role or
workflow is a local apply.

### Local apply (break-glass)

From the directory of the stack that changed, under that stack's profile:

```bash
cd infra/dev/app   # or infra/prod/account, infra/prod/app, infra/<env>/account
AWS_PROFILE=personal-dev terraform apply
```

When a change touches both stacks of one account, apply the base first:
`infra/prod/account` before `infra/prod/app` (the app stack looks up the Vercel
role, ECR repo, SNS topic and Vercel project by name), and
`infra/<env>/account` before `infra/<env>/app` (which reads
the parameters the account stack publishes under `/bgm-looper/account/`).

Re-read the plan output in the confirmation prompt rather than typing `yes`
from memory; the only destructive resources here are the S3 buckets and the
Vercel project, and both are catastrophic to replace.

Afterwards, check the things Terraform does not manage and will not report
missing:

| Setting | Where | Effect if absent |
|---|---|---|
| `KEYSTATIC_GITHUB_CLIENT_ID`, `KEYSTATIC_GITHUB_CLIENT_SECRET`, `KEYSTATIC_SECRET` | Vercel dashboard, by hand | Every build fails at `Failed to collect configuration for /api/keystatic/[...params]` |
| `BUTTONDOWN_API_KEY` | Vercel dashboard, by hand | `/tools/newsletter-admin` shows `BUTTONDOWN_API_KEY is not set`; `POST /api/newsletter/send` 502s |
| Web Analytics + Speed Insights | Vercel dashboard toggles | No data, despite `<Analytics />` being mounted in `layout.tsx` |

## Verify the budget alarm can reach you

`terraform plan` reports `No changes` whether the SNS email subscription is
confirmed, pending, or deleted — the provider does not reconcile an `email`
subscription's real state, and confirmation happens when a human clicks a
link. It will never self-heal and never warn, so `No changes` is not evidence
the `$5` cap can notify anyone. Check the API:

```bash
aws sns get-topic-attributes \
  --topic-arn arn:aws:sns:us-east-1:223376380711:bgm-looper-budget-alerts \
  --profile personal --region us-east-1 \
  --query 'Attributes.{confirmed:SubscriptionsConfirmed,pending:SubscriptionsPending}'
```

Healthy (checked 2026-09-15):

```json
{ "confirmed": "1", "pending": "0" }
```

Dev and stage each have their own `bgm-looper-budget-alerts` topic, with an
email subscription and no budget. It carries their Lambda's invocation alarm.
All three topics also carry an email for every Parameter Store change (#669).
Check those topics the same way, with that account's ARN
(`arn:aws:sns:us-east-1:<account id>:bgm-looper-budget-alerts`) and
`--profile personal-dev` or `personal-stage`.

If `confirmed` is `"0"`, click **Resubscribe** in the deactivated notification
email — that revives the same subscription ARN and leaves Terraform state
truthful. Only if that is impossible, from `infra/prod/account`:
`terraform apply -replace=aws_sns_topic_subscription.budget_alerts_email`.
To prove delivery end to end rather than infer it, `aws sns publish` one
message; it costs nothing.

## Kill switch: full teardown

In each account, the app stack first, then its base stack. Production's
`prod/account` goes last, because it owns the Vercel project that the nonprod env
stacks' Vercel variables belong to:

```bash
for s in dev/app:personal-dev dev/account:personal-dev \
         stage/app:personal-stage stage/account:personal-stage \
         prod/app:personal prod/account:personal; do
  d=${s%%:*}; p=${s##*:}
  (cd infra/$d && AWS_PROFILE=$p terraform destroy)
done
```

Read all of this before running it.

### Keep the domain's mail records

Destroying `prod/account` deletes every `vercel_dns_record` in the stack, so
mail to the domain would bounce while Zoho keeps billing (#403). Before the
loop above, take the mail records out of state, from `infra/prod/account` with
`AWS_PROFILE=personal`:

1. Write down each record's ID: the `id` line of `terraform state show
   '<address>'` for `vercel_dns_record.zoho_verification`,
   `vercel_dns_record.zoho_mx["10"]`, `["20"]`, `["50"]`,
   `vercel_dns_record.zoho_dkim`, `vercel_dns_record.apex_spf` and
   `vercel_dns_record.dmarc`. If state is already gone, list them with
   `GET https://api.vercel.com/v4/domains/ashutosh-pandey.com/records?teamId=<team_id>`
   and the Vercel token. The team ID is `local.vercel_team_id` in
   `infra/prod/account/locals.tf`.
2. Remove them from state. The bare `zoho_mx` address removes all three
   instances:

   ```bash
   terraform state rm vercel_dns_record.zoho_verification vercel_dns_record.zoho_mx \
     vercel_dns_record.zoho_dkim vercel_dns_record.apex_spf vercel_dns_record.dmarc
   ```

`dmarc` is on the list because it is the domain's policy for Zoho's mail as
well as SES's. The SES DKIM CNAMEs and the `mail.` records go with SES.

### What goes

The Vercel project, all three Lambdas, the three ECR repos (one per account,
`force_delete = true`, so images go with them), all three S3 data buckets, the
three Cognito pools and Verified Permissions stores, and the IAM resources in
each account: both OIDC providers, `bgm-looper-ci-deploy`, the Terraform plan
and apply roles, `bgm-looper-vercel` in production and
`bgm-looper-vercel-preview` in dev and stage, and each environment's
`bgm-looper-lambda-exec-<env>` role. Re-applying recreates them under the same
names, so their ARNs are unchanged and neither CI nor the app needs anything
copied by hand. `deploy.yml` hardcodes each branch's CI role ARN, and those
ARNs survive a recreate.

**The public portfolio goes down too.** The Vercel project serves the public
site and the gated tools from one deployment; there is no way to destroy the
AWS half and keep the site up.

`infra/bootstrap` is untouched. Each account's Terraform state bucket survives
(production's from the `default` workspace, dev's and stage's from the `dev`
and `stage` workspaces), and so does each account's
`aws_s3_account_public_access_block.account`, which lives there deliberately
so an account-wide guardrail outlives the kill switch.

### It will fail on the buckets first

None of the `aws_s3_bucket` resources set `force_destroy`, so Terraform
refuses to delete a non-empty bucket and the destroy aborts with
`BucketNotEmpty`. The `dev` and `stage` buckets usually empty themselves
within a day via the lifecycle rules, but **main's bucket never does**: the
lifecycle configuration deliberately has no catch-all rule, so
`resume/current.*` persists indefinitely and `resume/archive/*` for a year.

So emptying main's bucket is a real data-destroying step, not a formality —
it deletes the published resume PDF and its archive. Save what you want
first:

```bash
aws s3 cp s3://portfolio-data-223376380711/resume/ ./resume-backup/ \
  --recursive --profile personal --region us-east-1

aws s3 rm s3://portfolio-data-223376380711 --recursive \
  --profile personal --region us-east-1
aws s3 rm s3://portfolio-data-dev-624586968135 --recursive \
  --profile personal-dev --region us-east-1
aws s3 rm s3://portfolio-data-stage-792682047320 --recursive \
  --profile personal-stage --region us-east-1
```

Each account also has a picture bucket for the CMS, `bgm-looper-cms-media-*`
(#803). It keeps old versions, so `aws s3 rm` alone leaves it non-empty: use
**Empty** in the S3 console, which deletes every version. Save the pictures
first; production's are not copied anywhere else.

Dev's and stage's buckets also hold their own `resume/current.*`, published
from those previews; back them up the same way if they matter.

*(The `BucketNotEmpty` failure is read from the absence of `force_destroy` in
`infra/modules/app/bucket.tf` and S3's documented behaviour; the destroy has
not been run to confirm it. The empty-first commands are standard but
likewise unexercised here.)*

### Recovery: applying from scratch afterwards

A bare `terraform apply` will not work. The order:
1. Production: `infra/prod/account` with `-target=aws_ecr_repository.looper`.
   Then import the mail records kept out of the destroy, one call per instance,
   with the IDs written down before it:

   ```bash
   terraform import 'vercel_dns_record.zoho_mx["10"]' <team_id>/<record_id>
   ```

   and the same for `zoho_mx["20"]`, `zoho_mx["50"]`, `zoho_verification`,
   `zoho_dkim`, `apex_spf` and `dmarc`. Import evaluates the configuration, so
   it needs the stored secrets and `terraform.tfvars` in place. An
   apply with these records out of state creates a second `v=spf1` TXT at the
   apex, a permerror that gets the domain's mail rejected, plus duplicate MX
   records and a second `_dmarc` TXT, which receivers treat as no DMARC policy.
   Then apply the rest of `infra/prod/account` in two passes, first
   `-var webauthn_enabled=false`, then a plain apply (the `RelyingPartyId`
   failure in `.claude/rules/infra.md`); it should show `No changes` for the
   imported records.
2. Dev and stage: `infra/<env>/account`, locally, in the same two passes.

   In any of the three, the first pass can stop at `SES identity … is not
   verified for sending yet` while DKIM verifies. Wait a few minutes and run
   the same pass again.
3. Push each branch, `dev`, then `stage`, then `main`, so CI copies the image into
   that account's ECR. A teardown doesn't touch GHCR's images and signatures;
   `dev` builds one only if this content has none. `main` needs the signature
   `stage` gives after updating its function: if this content never ran on
   `stage`, apply `infra/stage/app` (step 4) and rerun `stage`'s `deploy` first.
4. `infra/prod/app`, `infra/dev/app`, `infra/stage/app`.

The step that catches people is `bootstrap_image_tag` in `infra/prod/app/main.tf`
and `infra/<env>/app/main.tf`. It points at a tag from the stack's
first apply that may no longer exist, and because of `ignore_changes` it is
only read at creation time. Update each one to a tag CI has actually pushed
before the final apply:

```bash
aws ecr describe-images --repository-name bgm-looper-lambda \
  --query 'imageDetails[].imageTags' \
  --profile personal --region us-east-1   # personal-dev / personal-stage for theirs
```

Then re-add the hand-set Vercel variables and the analytics toggles from the
table above. Nothing to do for credentials — every role comes back with its
original ARN, and there are no access keys or GitHub secrets in the loop.

`infra/bootstrap` has no persisted state and is gitignored, so a bare
`terraform apply` there proposes recreating the existing state bucket and
fails with `BucketAlreadyOwnedByYou`. Use `-target` for individual resources.

## Rollback

Terraform has no undo. If an apply did something unintended:

- **Nothing destroyed** — revert the `.tf` change and apply again.
- **Something destroyed** — recreate it with an apply, and accept that
  anything data-bearing (bucket contents) is gone. A destroyed bucket name
  can be reused immediately, but its objects cannot be recovered.
- **State is wrong rather than infrastructure** — `terraform import` the real
  resource rather than applying over it. Applying over a resource Terraform
  has lost track of creates a duplicate or collides, which is what a plan
  against the live Vercel project showed for `BUTTONDOWN_API_KEY`.

## Escalation

See [README.md](README.md#escalation). For cost questions specifically, the
AWS DevOps Agent answers them directly against this account —
`docs/aws-devops-agent.md`, "What it's used for here".
