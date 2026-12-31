# Pathway

**Every repository has a path. Help developers find theirs.**

[![GitHub Marketplace](https://img.shields.io/badge/GitHub%20Marketplace-Pathway%20Repository%20Intelligence-blue?logo=github)](https://github.com/marketplace/actions/pathway-repository-intelligence)
[![Action Release](https://img.shields.io/github/v/release/gokul1599/pathway-action?label=action%20release)](https://github.com/gokul1599/pathway-action/releases/latest)
[![Source Release](https://img.shields.io/github/v/release/gokul1599/pathway?label=source%20release)](https://github.com/gokul1599/pathway/releases/latest)
[![CI](https://github.com/gokul1599/pathway/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/gokul1599/pathway/actions/workflows/ci.yml?query=branch%3Amain)

**Pathway** is an open-source developer onboarding and repository intelligence platform. It performs read-only static analysis on local directories and GitHub repositories to summarize structure, languages, dependencies, documentation health, setup expectations, a deterministic beginner roadmap, and an explainable 100-point readiness score.

## Distribution & Repositories

- **Canonical source repository (this repo):** [gokul1599/pathway](https://github.com/gokul1599/pathway) — core scanner, CLI, remote GitHub scanner, and Next.js web dashboard (`v0.1.0`).
- **Standalone GitHub Action repository:** [gokul1599/pathway-action](https://github.com/gokul1599/pathway-action) — lightweight Action-only distribution (**`v0.1.2`**).
- **GitHub Marketplace:** [Pathway Repository Intelligence](https://github.com/marketplace/actions/pathway-repository-intelligence) — install using `gokul1599/pathway-action@v0.1.2`.

*(Pathway is not yet published to npm.)*

## Capabilities

| Capability | Local CLI | Remote GitHub CLI | GitHub Action | Web Dashboard |
| --- | --- | --- | --- | --- |
| Safe read-only repository scanning | Yes | Yes (no `git clone`) | Yes | Yes (via `POST /api/scan`) |
| Structure, language, framework, dependency analysis | Yes | Yes | Yes | Yes |
| Documentation & README static verification | Yes | Yes | Yes | Yes |
| Setup intelligence & contribution guidance | Yes | Yes | Yes | Yes |
| Beginner roadmap & explainable readiness score | Yes | Yes | Yes | Yes |
| Terminal & JSON reports | Yes | Yes | Yes (`RUNNER_TEMP`) | Copy & download JSON |
| GitHub Step Summary Markdown report | — | — | Yes | — |
| Configurable CI failure policies | — | — | Yes | — |
| Local browser scan history (max 10) | — | — | — | Yes (`localStorage`) |

## Dashboard Preview

![Pathway web dashboard report view](docs/assets/dashboard-report.png)

![Pathway expanded onboarding readiness dimensions](docs/assets/dashboard-readiness-expanded.png)

## Quick Start — GitHub Action

Add `.github/workflows/pathway.yml` to any repository using **`gokul1599/pathway-action@v0.1.2`**:

```yaml
name: Pathway Onboarding Check

on:
  push:
    branches: [main]
  pull_request:
  workflow_dispatch:

permissions:
  contents: read

jobs:
  onboarding:
    runs-on: ubuntu-latest

    steps:
      - name: Check out repository
        uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1

      - name: Run Pathway Repository Intelligence
        id: pathway
        uses: gokul1599/pathway-action@v0.1.2
        with:
          scan-path: '.'
          fail-on: 'never'
          write-summary: 'true'

      - name: Display results
        env:
          READINESS_SCORE: ${{ steps.pathway.outputs.readiness-score }}
          FINDINGS_COUNT: ${{ steps.pathway.outputs.findings-count }}
        run: |
          echo "Readiness Score: $READINESS_SCORE"
          echo "Findings: $FINDINGS_COUNT"
```

## Quick Start — CLI & Development

Requires **Node.js `>= 20.0.0`** (the GitHub Action runtime uses `node24`).

```bash
npm install
npm run typecheck
npm run build
npm run build:action
npm test
```

### Local & Remote CLI Usage

```bash
# Scan a local directory
node dist/cli/index.js scan .

# Scan a public GitHub repository (no clone, no token required)
node dist/cli/index.js scan https://github.com/owner/repository

# Scan a specific ref with JSON output
node dist/cli/index.js scan https://github.com/owner/repository --ref main --json
```

For private repositories or higher GitHub API rate limits, set `GITHUB_TOKEN` as an environment variable with read-only **Metadata** and **Contents** permissions (never pass tokens as CLI flags).

## Web Dashboard (`apps/dashboard/`)

An isolated Next.js App Router + Tailwind CSS v4 application reusing Pathway's compiled core via `POST /api/scan`:

```bash
npm install
npm run build
npm --prefix apps/dashboard install
npm run dev:dashboard
```

Open `http://localhost:3000`. Configure optional server-side `GITHUB_TOKEN` (never `NEXT_PUBLIC_GITHUB_TOKEN`) via `apps/dashboard/.env.local` (see [apps/dashboard/.env.example](apps/dashboard/.env.example)).

## Security Guarantees

- **Read-only static inspection:** Never clones target repositories, executes scripts, runs README commands, downloads full archives, or uses `child_process`, `eval()`, `new Function()`, or dynamic `import()` on target repository files.
- **Pinned API host:** Remote requests go exclusively to `https://api.github.com`; cross-host redirects are rejected.
- **Strict URL & path validation:** Enforces canonical `https://github.com/<owner>/<repository>` URLs and `path.relative` root containment.
- **Allowlisted bounded reads & secret exclusion:** `.env`, private keys, credentials, symlinks, and submodules are never read or traversed.
- **Hardened dashboard API:** `TRUST_PROXY`-gated IP extraction, `application/json` content-type enforcement (`415`), streaming `4096`-byte body cap (`413`), rate/concurrency limits, and production CSP without `'unsafe-eval'`.

## Current Limitations

- **Static analysis only:** Neither local nor remote scanning proves a repository will install, build, or run successfully.
- **Manifest parsers:** `pyproject.toml` uses **`smol-toml@1.9.1`** (TOML 1.0 compliant, safe error handling without leaking private URLs/credentials) with independent `PEP 621`, `uv`, `Poetry`, and `pip` detection. `Cargo.toml` still uses lightweight section-based parsing rather than a full TOML engine.
- **CSP `'unsafe-inline'`:** Retained in `script-src` for Next.js App Router hydration scripts on statically prerendered pages.
- **See [docs/technology-compatibility.md](docs/technology-compatibility.md)** for exact language/framework test coverage status.

## Community, Feedback & Documentation

- [docs/early-access-testing.md](docs/early-access-testing.md) — Early-adopter guide and feedback questions.
- [docs/technology-compatibility.md](docs/technology-compatibility.md) — Evidence-based language & framework coverage report.
- [CONTRIBUTING.md](CONTRIBUTING.md) — Setup, scripts, architecture map, and PR guidelines.
- [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) — Contributor Covenant v2.1.
- [SECURITY.md](SECURITY.md) — Supported versions and responsible disclosure instructions.
- [SECURITY_DEPENDENCY_REVIEW.md](SECURITY_DEPENDENCY_REVIEW.md) — Milestone 1 dependency security audit record.
- [RELEASE_NOTES_v0.1.0.md](RELEASE_NOTES_v0.1.0.md) — Release notes for canonical source `v0.1.0`.

## License

MIT
