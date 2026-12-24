# Runbook — stale Lambda recovery

## When to use this

The DSP pipeline is suspected to be running an older image than the branch's
code. The usual trigger: a `deploy` job failed (this has happened for real,
from a transient `johnvansickle.com` network timeout during the ffmpeg
download), nobody reran it, and later pushes that do not touch `lambda/`
legitimately skip `deploy` — so the function stays on the last image that
deployed, indefinitely and silently.

Only `dev` builds the image, in GHCR (#670). `stage` and `main` check that the
branch before them signed it, copy it into their own account's ECR and deploy
it by digest. So `stage` stops if `dev` never built the image, and `main` stops
if `stage` never deployed it.

Also use it after any `deploy` job failure, before assuming the next push
will fix it. It will not.

## Prerequisites

- Shared prerequisites in [README.md](README.md#shared-prerequisites).
- `gh` with permission to rerun workflow runs.

## Detect

Images are tagged with a build key, a hash of `lambda/` and `deploy.yml`, not
with a commit. A healthy function runs the image of its branch head's key. Run
this from the repo root:

```bash
FN=bgm-looper-processor        # -dev / -stage for the other environments
BRANCH=main                    # dev / stage
PROFILE=personal-ro            # personal-dev-ro / personal-stage-ro: dev and stage run in their own accounts

git fetch origin --quiet
KEY=$(bash .github/scripts/lambda-build-key.sh "origin/$BRANCH")
aws lambda get-function --function-name "$FN" \
  --query 'Code.ResolvedImageUri' --output text --profile "$PROFILE" --region us-east-1
aws ecr describe-images --repository-name bgm-looper-lambda \
  --image-ids imageTag="$BRANCH-$KEY" \
  --query 'imageDetails[0].imageDigest' --output text --profile "$PROFILE" --region us-east-1
```

| Signal | Meaning |
|---|---|
| The function's `@sha256:…` is the digest of the second command | Healthy. |
| The digests differ | **Stale.** The image was copied but not deployed. |
| `ImageNotFoundException` | **Stale.** The branch's image never reached this account. |

A function last deployed before #670 has a `<branch>-<sha>` image, so it shows
as stale until the branch gets its first deploy of the new kind.

What ECR holds:

```bash
aws ecr describe-images --repository-name bgm-looper-lambda \
  --query 'sort_by(imageDetails,&imagePushedAt)[].{tag:imageTags[0],digest:imageDigest,pushed:imagePushedAt}' \
  --output table --profile "$PROFILE" --region us-east-1
```

Each account has its own `bgm-looper-lambda` repo holding only its branch's
tags (`main-*` in production, `dev-*` in dev, `stage-*` in stage), and each
lifecycle policy keeps the last one pushed. An empty repo means that branch has
never had a successful `deploy`.

Find the failed run, if there is one:

```bash
gh run list --workflow deploy.yml --branch "$BRANCH" --limit 10 \
  --json databaseId,conclusion,headSha,createdAt,displayTitle
```

## Fix

### Preferred — rerun the failed jobs on the most recent failed run

```bash
gh run rerun <databaseId> --failed
```

On `dev` this builds the image if its key has none in GHCR, and otherwise picks
up where the failed run stopped. On `stage` and `main` it promotes again; it
never builds. Every step can be repeated.

What the job says when a rerun of it alone isn't enough:

- `No image for build key …`: `dev`'s `deploy` for this content failed or hasn't
  finished. Get it green first.
- `… has no signature from <branch>'s deploy`: the same, for the branch named.
- `Not deployed: … has moved on to build key …`: the run is of an older image
  than the branch now has. Rerun the newest run that touched `lambda/` or
  `deploy.yml` instead.

If the rerun fails for the same transient reason, rerun again before
escalating; that was the resolution the one time this occurred.

One caveat on `main`: if the branch has moved since that run, the rerun's
`release` half can fail on a non-fast-forward changelog push or a tag that
already exists. That is cosmetic here — `deploy` is the job you wanted and it
still lands. Confirm with the detect block rather than by the run's overall
red/green.

### The image is in ECR but is not the newest

A change to `lambda/` that is reverted within a day brings back an image that
ECR still holds. ECR's lifecycle rule keeps the image pushed last, which is the
reverted one, and would delete the other while the function runs it. The job
stops instead of deploying.

Compare the function's digest from Detect with the one tagged `$BRANCH-$KEY`.
Usually they differ, and the function runs the newest image, so the old one can
go:

```bash
aws ecr batch-delete-image --repository-name bgm-looper-lambda \
  --image-ids imageTag="$BRANCH-$KEY" --profile personal --region us-east-1   # personal-dev / personal-stage
```

`$BRANCH` and `$KEY` are the ones from Detect. Rerun the job: it copies the
image from GHCR again, now as the newest.

If they are the same, the newer image was copied but the function never moved to
it. Delete the newer image's tag instead and rerun the job.

### Fallback — `workflow_dispatch`

```bash
gh workflow run deploy.yml --ref "$BRANCH"
```

`workflow_dispatch` bypasses the `changes` gate and deploys the branch head's
image. It builds only on `dev`, and only if the key has no image: to get a fresh
build of unchanged code, change something under `lambda/`.
On `dev` and `stage` this is clean — `release` is `main`-only.

> **On `main`, a dispatch also cuts a release.** `release`'s condition treats
> `workflow_dispatch` as satisfying its changes-gate, and `Determine next
> version` defaults `BUMP=patch` when it finds no qualifying commits since the
> last tag. So a dispatch on `main` renames `[Unreleased]` in `CHANGELOG.md`,
> pushes that to `main`, opens a `chore/changelog-sync-*` PR, and then tags a
> new patch version and creates a GitHub Release — for a run that shipped no
> new code. This is read from the workflow's `if:` conditions, not observed;
> it has not been triggered deliberately. Prefer the rerun path on `main`, and
> if you do dispatch, expect the release and merge the sync PR so the branches
> stay consistent.

### Verify

Re-run the detect block. The two digests must match.

Then exercise the pipeline end to end through `/tools/bgm-looper` on that
environment, and read the invocation:

```bash
MSYS_NO_PATHCONV=1 aws logs tail "/aws/lambda/$FN" --since 10m \
  --profile personal --region us-east-1
```

`MSYS_NO_PATHCONV=1` is required in Git Bash — see
[README.md](README.md#shared-prerequisites).

## Rollback

ECR holds no previous image, but GHCR holds every one. Revert the change on
`dev` and promote it. If `deploy.yml` is back to what it was too, the build key
is the old one again and nothing is rebuilt; otherwise `dev` builds an image of
the reverted code. Budget for the full promotion cycle, and within a day of the
bad deploy expect [the stop above](#the-image-is-in-ecr-but-is-not-the-newest)
in each account.

## Escalation

See [README.md](README.md#escalation). If the image is current and invocations
still fail, this is not a staleness problem — go to
[incident-tool-down.md](incident-tool-down.md).
