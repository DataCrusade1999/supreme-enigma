<a href="https://ashutosh-pandey.com">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/hero-night.webp">
    <img src="docs/readme/hero-day.webp" width="100%" alt="The home page of ashutosh-pandey.com: a printed harbour with a lighthouse, a factory, a radio mast, a Ferris wheel and a cargo ship, under the line: I build small tools, check every change and keep them running.">
  </picture>
</a>

<p align="center">
  <a href="https://ashutosh-pandey.com"><b>Visit the site</b></a> &nbsp;·&nbsp;
  <a href="https://ashutosh-pandey.com/projects">Projects</a> &nbsp;·&nbsp;
  <a href="https://ashutosh-pandey.com/resume">Resume</a> &nbsp;·&nbsp;
  <a href="https://ashutosh-pandey.com/contact">Contact</a> &nbsp;·&nbsp;
  <a href="ARCHITECTURE.md">Architecture</a> &nbsp;·&nbsp;
  <a href="CHANGELOG.md">Changelog</a>
</p>

<p align="center">
  <a href="https://github.com/DataCrusade1999/supreme-enigma/releases/latest"><img src="https://img.shields.io/github/v/release/DataCrusade1999/supreme-enigma?style=flat-square&label=release&labelColor=0a0a0f&color=ff4326" alt="Latest release"></a>
  <a href="https://github.com/DataCrusade1999/supreme-enigma/actions/workflows/deploy.yml"><img src="https://img.shields.io/github/actions/workflow/status/DataCrusade1999/supreme-enigma/deploy.yml?branch=main&style=flat-square&label=main&labelColor=0a0a0f" alt="CI status of main"></a>
  <a href="https://scorecard.dev/viewer/?uri=github.com/DataCrusade1999/supreme-enigma"><img src="https://img.shields.io/ossf-scorecard/github.com/DataCrusade1999/supreme-enigma?style=flat-square&label=openssf%20scorecard&labelColor=0a0a0f" alt="OpenSSF Scorecard"></a>
  <a href="https://www.bestpractices.dev/projects/16878"><img src="https://www.bestpractices.dev/projects/16878/badge" alt="OpenSSF Best Practices"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/licence-MIT-1a0be0?style=flat-square&labelColor=0a0a0f" alt="MIT licence"></a>
</p>

This repo holds my portfolio site, the private tools behind its sign-in, and the
infrastructure that runs both.

## Things I run

<table>
  <tr>
    <td valign="top" width="50%">
      <h3><a href="https://ashutosh-pandey.com/projects/this-website">This website</a></h3>
      Three copies in three AWS accounts. A change has to pass on two before it reaches the live one.
    </td>
    <td valign="top" width="50%">
      <h3><a href="https://ashutosh-pandey.com/projects/riso-tape">riso-tape</a></h3>
      The design system the site is printed with. Every colour pair is checked and every release is signed. It has <a href="https://github.com/DataCrusade1999/riso-tape">its own repo</a>.
    </td>
  </tr>
  <tr>
    <td valign="top" width="50%">
      <h3><a href="https://ashutosh-pandey.com/projects/private-network">Private network</a></h3>
      A VPN with its own encrypted DNS, and an alarm for when it stops answering.
    </td>
    <td valign="top" width="50%">
      <h3><a href="https://ashutosh-pandey.com/projects/bgm-looper">BGM Looper</a></h3>
      Turns a music track into one that loops without a seam: trimmed, levelled, cut on the beat and crossfaded.
    </td>
  </tr>
</table>

## The tools

Nine tools sit behind the sign-in. Most are for running the site, and a few can be
opened to people who ask.

<table>
  <tr>
    <td align="center" valign="top" width="33%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="web/public/art/bgm-looper-night.webp">
        <img src="web/public/art/bgm-looper-day.webp" width="150" alt="">
      </picture>
      <br><b>BGM Looper</b><br>
      Finds the loop point in a track and hides the seam.
    </td>
    <td align="center" valign="top" width="33%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="web/public/art/news-desk-night.webp">
        <img src="web/public/art/news-desk-day.webp" width="150" alt="">
      </picture>
      <br><b>News Desk</b><br>
      Headlines on the Indian economy, reforms and legislation from 13 free sources.
    </td>
    <td align="center" valign="top" width="33%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="web/public/art/money-planner-night.webp">
        <img src="web/public/art/money-planner-day.webp" width="150" alt="">
      </picture>
      <br><b>Money Planner</b><br>
      Works out the date a purchase becomes affordable.
    </td>
  </tr>
  <tr>
    <td align="center" valign="top" width="33%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="web/public/art/vpn-night.webp">
        <img src="web/public/art/vpn-day.webp" width="150" alt="">
      </picture>
      <br><b>VPN</b><br>
      Adds and removes WireGuard devices, and shows when each last connected.
    </td>
    <td align="center" valign="top" width="33%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="web/public/art/dns-night.webp">
        <img src="web/public/art/dns-day.webp" width="150" alt="">
      </picture>
      <br><b>DNS</b><br>
      Shows what the resolver blocked, and whether it is up.
    </td>
    <td align="center" valign="top" width="33%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="web/public/art/access-admin-night.webp">
        <img src="web/public/art/access-admin-day.webp" width="150" alt="">
      </picture>
      <br><b>Access</b><br>
      Approves people who ask for access, and grants the actions that cost money.
    </td>
  </tr>
  <tr>
    <td align="center" valign="top" width="33%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="web/public/art/resume-admin-night.webp">
        <img src="web/public/art/resume-admin-day.webp" width="150" alt="">
      </picture>
      <br><b>Resume admin</b><br>
      Reads a resume PDF, then publishes it to the public page.
    </td>
    <td align="center" valign="top" width="33%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="web/public/art/newsletter-admin-night.webp">
        <img src="web/public/art/newsletter-admin-day.webp" width="150" alt="">
      </picture>
      <br><b>Newsletter admin</b><br>
      Reviews an issue and sends it to subscribers.
    </td>
    <td align="center" valign="top" width="33%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="web/public/art/keystatic-night.webp">
        <img src="web/public/art/keystatic-day.webp" width="150" alt="">
      </picture>
      <br><b>Content editor</b><br>
      Writes posts and issues, and commits them to this repo.
    </td>
  </tr>
</table>

## How a change ships

```mermaid
flowchart LR
    pr(["Pull request"]) --> dev
    dev["<b>dev</b><br/>scanned, linted, tested"] --> stage
    stage["<b>stage</b><br/>used by hand, then tested<br/>on Windows and macOS"] --> main
    main["<b>main</b><br/>live, tagged and released"]

    classDef sun fill:#ffc400,stroke:#0a0a0f,stroke-width:2px,color:#0a0a0f
    classDef buoy fill:#ff4326,stroke:#0a0a0f,stroke-width:2px,color:#0a0a0f
    classDef sea fill:#00695c,stroke:#0a0a0f,stroke-width:2px,color:#ffffff
    class pr sun
    class dev,stage buoy
    class main sea
```

| Branch | Where it runs | What it is for |
|---|---|---|
| `dev` | [dev.ashutosh-pandey.com](https://dev.ashutosh-pandey.com) | The default branch, where every change lands first |
| `stage` | [stage.ashutosh-pandey.com](https://stage.ashutosh-pandey.com) | The last check before a release |
| `main` | [ashutosh-pandey.com](https://ashutosh-pandey.com) | Production |

- **Each branch has its own AWS account**, with its own storage, sign-in and
  permissions. None can reach into another.
- **Terraform builds all three.** An infrastructure pull request shows its plan, and
  a production apply waits for approval.
- **The Lambda image is built once.** `dev` builds and signs it; `stage` and `main`
  check the signature and run the same image.
- **There are no AWS access keys.** GitHub and Vercel sign in with short-lived
  credentials.

## How it fits together

```mermaid
flowchart LR
    you(["Browser"]) --> site["<b>Next.js on Vercel</b><br/>public pages and tools"]
    site -->|"signs people in"| cognito["<b>Cognito</b>"]
    site -->|"checks permission"| avp["<b>Verified Permissions</b>"]
    site -->|"starts a job"| lambda["<b>Lambda</b><br/>audio pipeline"]
    site <--> ddb["<b>DynamoDB</b><br/>access grants, VPN state"]
    you <-->|"audio, by signed link"| s3["<b>S3</b>"]
    lambda <--> s3
    vm["<b>VPN and DNS server</b>"] <--> ddb

    classDef sun fill:#ffc400,stroke:#0a0a0f,stroke-width:2px,color:#0a0a0f
    classDef web fill:#1a0be0,stroke:#0a0a0f,stroke-width:2px,color:#ffffff
    classDef aws fill:#ff4326,stroke:#0a0a0f,stroke-width:2px,color:#0a0a0f
    classDef sea fill:#00695c,stroke:#0a0a0f,stroke-width:2px,color:#ffffff
    class you sun
    class site web
    class cognito,avp,lambda,s3,ddb aws
    class vm sea
```

The public pages need no sign-in. For everything else, one file,
[`route-gate.ts`](web/lib/route-gate.ts), lists what is private and which permission
it needs, and Verified Permissions decides each request.

[ARCHITECTURE.md](ARCHITECTURE.md) has the full diagram and the cost breakdown, about
$1–2 a month.

## Built with

| | |
|---|---|
| **Site** | Next.js, React, TypeScript, Tailwind CSS, [riso-tape](https://github.com/DataCrusade1999/riso-tape), three.js, Keystatic |
| **Audio** | Python, librosa, ffmpeg |
| **Cloud** | AWS (Lambda, S3, Cognito, Verified Permissions, DynamoDB, SES), Vercel, Oracle Cloud |
| **Network** | WireGuard, Pi-hole, Unbound, dnsdist |
| **Delivery** | Terraform, GitHub Actions, Trivy, CodeQL |
| **Tests** | Vitest, Playwright, axe, Storybook with Chromatic, pytest |

## Run it locally

The public pages need Node 22 and no AWS account:

```bash
cd web
npm install
COOKIE_SECRET=devsecret npm run dev     # http://localhost:3000
```

<details>
<summary><b>Sign in to the tools</b></summary>

<br>

Signing in needs the dev environment's Cognito values:

```bash
COOKIE_SECRET=devsecret AUTHZ_MODE=local \
COGNITO_DOMAIN=https://auth.dev.ashutosh-pandey.com \
COGNITO_CLIENT_ID=… COGNITO_USER_POOL_ID=… npm run dev
```

`AUTHZ_MODE=local` decides permissions on your machine, from the same policy files
production uses.

</details>

<details>
<summary><b>Run the site's tests</b></summary>

<br>

```bash
cd web
npm run lint
npm test                           # unit and component tests
npx playwright install chromium    # once
npm run test:e2e                   # browser and accessibility tests
```

[web/TESTING.md](web/TESTING.md) says which kind of test belongs where.

</details>

<details>
<summary><b>Work on the audio pipeline</b></summary>

<br>

Needs Python 3.12 or newer, and ffmpeg on the `PATH`. On Windows, use
`.venv/Scripts/python` in place of `.venv/bin/python`.

```bash
cd lambda
python -m venv .venv
.venv/bin/python -m pip install --require-hashes -r requirements-dev.txt
.venv/bin/python -m pytest -q
```

Run the `pip install` again whenever `requirements.txt` changes.

</details>

## Find your way around

```text
web/        the site and the tools (Next.js)
lambda/     the audio pipeline (Python, packaged as a container)
infra/      Terraform: one folder per environment, shared modules, the VPN server
docs/       runbooks, design specs and plans
scripts/    everyday operator commands
```

| To find | Read |
|---|---|
| What runs where, and what it costs | [ARCHITECTURE.md](ARCHITECTURE.md) |
| How to set up, release, fix or tear down | [Runbooks](docs/runbooks/README.md) |
| Why something was built the way it was | [Design specs](docs/superpowers/specs) |
| What changed, and when | [CHANGELOG.md](CHANGELOG.md) |
| What is planned | [Open issues](https://github.com/DataCrusade1999/supreme-enigma/issues) |

## Say hello

- **Bugs and ideas:** use the [contact page](https://ashutosh-pandey.com/contact).
  Issues and pull requests here are limited to collaborators.
- **Security problems:** report them privately, as [SECURITY.md](SECURITY.md) describes.
- **Code:** get in touch first. Pull requests go to `dev`, with tests and a changelog
  entry.

Released under the [MIT licence](LICENSE).
