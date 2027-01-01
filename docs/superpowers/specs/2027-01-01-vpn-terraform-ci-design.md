# The VPN stack's Terraform in GitHub Actions: design

Issue: #673. Approved by the owner on 2027-01-01, on the condition that it costs nothing.
The Oracle side is `aws-org`'s `oci-ci/` (DataCrusade1999/aws-org#76).

## Goal

`infra/vpn/` is planned on pull requests and applied from `main` like the other stacks, so it
no longer needs the owner's machine. No Oracle API key exists anywhere.

Not included: `infra/cms/`, which doesn't exist yet (#671). It will reuse the sign-in and needs
its own state key in `bgm-looper-tf-apply-prod`.

## How it works

- **Sign-in.** `tf-as.sh` takes the stack's AWS role, then runs `oci-login.sh` once per job, just
  before the first `vpn` command. That swaps the job's GitHub token for an Oracle session of
  about an hour. Oracle picks the user from the token: `looper-plan` for pull requests and
  `dev`, `looper-apply` for the `terraform-prod` environment, nobody for anything else.
- **Routing.** `vpn` is applied last, and the drift check goes on past a stack that fails, so an Oracle
  failure can't block AWS. A pull request
  into `dev` plans it only when its files or its sign-in changed.
- **Inputs.** All from production's Parameter Store. The stack reads them itself, except the Vercel token,
  which `tf-as.sh` passes in: Terraform can't mock the ephemeral read the other stacks use, and this
  stack has a mocked test.
- **Redaction.** Everything a `vpn` command prints goes through `tf-redact.sh`, which hides Oracle
  IDs and single addresses (`/32`).

## Approaches

| Decision | Picked | Not picked |
|---|---|---|
| Hiding the owner's home IP, which a plan prints when it replaces the Bastion | A filter on the output | `sensitive = true` on the variable: tested, and Terraform still printed it, because the value comes from the state |
| Where the inputs live | Parameter Store, read by Terraform | GitHub variables: Actions prints a step's environment in the public log. Defaults in the code: the repo is public |
| The Bastion's first allowlist | A placeholder nobody owns; `ops.sh` sets the real one before each session | The owner's IP as an input |

## Risks accepted

- Code in a pull request can use `looper-plan`'s session and read the `vpn` compartment,
  including the VM's start-up data, which holds no secret. Fork pull requests get no token.
- An Oracle outage fails the plan on pull requests into `main`, and turns the weekly drift check red,
  though the AWS stacks are still checked.
- The app's secret is shared with `aws-org`, so replacing it means updating both repos.
