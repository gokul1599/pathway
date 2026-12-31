
# Pathway

**Every repository has a path. Help developers find theirs.**

[![GitHub Marketplace](https://img.shields.io/badge/GitHub%20Marketplace-Pathway%20Repository%20Intelligence-blue?logo=github)](https://github.com/marketplace/actions/pathway-repository-intelligence)
[![Action Release](https://img.shields.io/github/v/release/gokul1599/pathway-action?label=action%20release)](https://github.com/gokul1599/pathway-action/releases/latest)
[![Source Release](https://img.shields.io/github/v/release/gokul1599/pathway?label=source%20release)](https://github.com/gokul1599/pathway/releases/latest)
[![CI](https://github.com/gokul1599/pathway/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/gokul1599/pathway/actions/workflows/ci.yml?query=branch%3Amain)

**Pathway** is an open-source developer onboarding and repository intelligence platform. It statically inspects local directories and GitHub repositories to help developers understand an unfamiliar codebase: how it is organized, which technologies and dependencies it uses, whether its documentation matches repository evidence, how to get started, and what to explore first.

Pathway provides a TypeScript scanning core, a local and remote CLI, a standalone GitHub Action, and a Next.js web dashboard. Scans are read-only: Pathway does not run code from the repository being inspected.

[Overview](#what-pathway-does) · [Capabilities](#capabilities) · [Quick Start](#quick-start--github-action) · [CLI](#cli--development) · [Dashboard](#web-dashboard) · [Security](#security-model) · [Technology Support](#technology-support) · [Documentation](#documentation)

---

## What Pathway Does

Pathway turns repository evidence into a practical onboarding report:

- **Repository structure:** top-level folders and files, directory depth, file counts, and common project-layout patterns.
- **Language and framework intelligence:** language file counts, source-aware primary-language classification, and framework indicators from allowlisted metadata.
- **Dependency intelligence:** package managers, manifests, lockfiles, runtime dependencies, development dependencies, and package-manager ambiguity warnings.
- **Documentation health:** checks for common project documents, CI workflows, tests, environment templates, and README commands or local links that can be checked against repository evidence.
- **Setup guidance:** derives evidence-backed runtime, install, development, build, and test hints where supported.
- **Beginner onboarding:** produces a deterministic exploration roadmap and an explainable readiness score with six visible dimensions.
- **Multiple report surfaces:** terminal output, structured JSON, GitHub Step Summary Markdown, and a browser-based report.

Pathway is a static onboarding assistant, not a code-quality grader or a build system. Its findings explain the evidence it could inspect and the limits of that evidence.

## Repositories & Release Status

Pathway is maintained as two repositories with different distribution roles:

| Distribution | Repository | Current status |
| --- | --- | --- |
| Canonical source, scanner core, CLI, and dashboard | [gokul1599/pathway](https://github.com/gokul1599/pathway) | Current development is on `main` (P25 launch documentation; P24 scanner enhancements). Latest published source release: `v0.1.0`. |
| Standalone GitHub Action | [gokul1599/pathway-action](https://github.com/gokul1599/pathway-action) | Latest published Action release: `v0.1.4`. The release includes the P24 source-aware language and Cargo workspace enhancements. |
| GitHub Marketplace | [Pathway Repository Intelligence](https://github.com/marketplace/actions/pathway-repository-intelligence) | Install the published Action using `gokul1599/pathway-action@v0.1.4`. |

**Release compatibility matters:** the standalone Action's published `v0.1.4` release includes the P24 source-aware language and Cargo workspace enhancements. The canonical source repository uses a separate release line; its latest published source release remains `v0.1.0`, while ongoing development is on `main`. Do not confuse the Action version with the source repository version. P24 release preparation is documented in [the release checklist](docs/qa/p24-release-checklist.md), and P25 launch validation is documented in the [launch-readiness report](docs/qa/p25-launch-readiness.md).

The core project is **not yet published to npm**.

## Capabilities

| Capability | Local CLI | Remote GitHub scan | Action `main` | Published Action `v0.1.4` | Web dashboard |
| --- | --- | --- | --- | --- | --- |
| Read-only repository scanning | Yes | Yes, without cloning | Yes | Yes | Yes, remote repositories |
| Structure, language counts, framework indicators | Yes | Yes | Yes | Yes | Yes |
| Dependency, manifest, and lockfile analysis | Yes | Yes | Yes | Yes | Yes |
| Documentation and README evidence checks | Yes | Yes | Yes | Yes | Yes |
| Setup hints, beginner roadmap, readiness score | Yes | Yes | Yes | Yes | Yes |
| Source-aware primary-language result (P24) | Scan report | Scan report | Yes | Yes | Not shown in current UI |
| Cargo workspace context (P24) | Scan report | Scan report | Yes | Yes | Not shown in current UI |
| Terminal and JSON reports | Yes | Yes | JSON file output | JSON file output | Copy/download JSON |
| GitHub Step Summary Markdown | — | — | Yes | Yes | — |
| Configurable CI failure policies | — | — | Yes | Yes | — |
| Local browser scan history (maximum 10) | — | — | — | — | Yes |

The P24 fields are additive to the existing `ScanReport` contract: `schemaVersion` remains `1.0.0`. The current dashboard continues to display its existing language and readiness views; it does not yet render the new P24 primary-language or workspace-context fields.

## P24 Intelligence Improvements

### Source-aware primary-language classification

Raw language file counts and percentages remain unchanged for transparency. Pathway now calculates a separate primary-language result using source-directory files, excluding common non-source areas such as tests, fixtures, examples, playgrounds, documentation, generated output, build directories, vendors, and dependencies.

To avoid over-interpreting small repositories, source weighting is used only when at least three source files are found and they make up at least 10% of recognized files. Otherwise, Pathway falls back to all recognized files. The report includes the basis and an explanatory note.

For example, the live validation of `vitejs/vite` changed the primary-language result from JavaScript (the raw file-count leader, influenced by playground and test files) to TypeScript based on source-directory evidence. The raw counts were not changed.

See [P24 source-aware language classification](docs/qa/p24-language-classification.md).

### Cargo workspace awareness

When the root `Cargo.toml` declares a `[workspace]`, Pathway reports workspace metadata including whether the root also has a package, whether workspace package metadata exists, the declared member patterns, and the number of nested Cargo manifests discovered in the scanned tree.

The readiness report adds a workspace-context note explaining that the score reflects root-level onboarding evidence. It does not expand member glob patterns or claim to evaluate every member crate's documentation or code quality. The existing readiness rubric and scores remain unchanged.

See [P24 Cargo workspace awareness](docs/qa/p24-workspace-awareness.md).

### TOML manifest parsing

Both Python `pyproject.toml` and Rust `Cargo.toml` are parsed with `smol-toml@1.9.1`, a TOML 1.0-compatible parser. Cargo parsing supports array-of-table sections, target-specific dependencies, development dependencies, build dependencies, inline tables, and dependency aliases. Python parsing recognizes PEP 621 metadata independently of the package manager and supports Poetry and uv metadata.

Malformed TOML produces a controlled finding rather than exposing raw parser text, private URLs, or credentials. See the [P23 Cargo TOML report](docs/qa/p23-cargo-toml-parser.md) and [Rust/Python live compatibility report](docs/qa/p23-rust-compatibility.md).

## Dashboard Preview

The dashboard presents repository identity, structure, technology, dependencies, documentation, setup guidance, findings, scan metadata, and the readiness breakdown.

![Pathway web dashboard report view](docs/assets/dashboard-report.png)

![Pathway expanded onboarding readiness dimensions](docs/assets/dashboard-readiness-expanded.png)

![Pathway dashboard mobile layout](docs/assets/dashboard-mobile.png)

## Quick Start — GitHub Action

The latest **published** GitHub Action release is `v0.1.4`. Add `.github/workflows/pathway.yml` to a repository:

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
        uses: gokul1599/pathway-action@v0.1.4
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

After pushing, open the repository's **Actions** tab, select the **Pathway Onboarding Check** run, and open **Summary** to view the onboarding report.

### Action inputs

| Input | Default | Required | Description |
| --- | --- | --- | --- |
| `scan-path` | `.` | No | Repository directory or subdirectory to scan. Must remain inside `GITHUB_WORKSPACE`. |
| `fail-on` | `never` | No | Failure policy: `never`, `warning`, `error`, or `readiness-score`. |
| `min-readiness-score` | `60` | No | Integer threshold from 0–100 when `fail-on` is `readiness-score`. |
| `write-summary` | `true` | No | Whether to append the Markdown report to `GITHUB_STEP_SUMMARY`. |

### Action outputs

| Output | Description |
| --- | --- |
| `readiness-score` | Readiness score from 0–100. |
| `findings-count` | Total findings emitted by the analyzers. |
| `report-path` | JSON `ScanReport` path under `RUNNER_TEMP`; the report is not written into the target repository. |

Downstream steps can consume the JSON report:

```yaml
- name: Inspect Pathway JSON report
  env:
    REPORT_PATH: ${{ steps.pathway.outputs.report-path }}
  run: |
    node -e "const r = JSON.parse(require('node:fs').readFileSync(process.env.REPORT_PATH, 'utf8')); console.log(r.metadata.onboarding.readiness);"
```

### Failure policy examples

```yaml
# Never fail the workflow (default)
with:
  fail-on: 'never'

# Fail when a warning is found
with:
  fail-on: 'warning'

# Fail when an error is found
with:
  fail-on: 'error'

# Fail when the readiness score is below 70
with:
  fail-on: 'readiness-score'
  min-readiness-score: '70'
```

When a failure policy is triggered, Pathway still writes the JSON report, the Step Summary (when enabled), and the declared outputs.

## CLI & Development

### Requirements

- Node.js `>=20.0.0`.
- npm.
- Git (for cloning the source repository).

### Install and verify

```bash
git clone https://github.com/gokul1599/pathway.git
cd pathway

npm install
npm run typecheck
npm run build
npm run build:action
npm test
```

### Local and remote scanning

```bash
# Scan a local directory
node dist/cli/index.js scan .

# Scan a public GitHub repository (no clone and no token required)
node dist/cli/index.js scan https://github.com/owner/repository

# Scan a specific GitHub ref and print JSON
node dist/cli/index.js scan https://github.com/owner/repository --ref main --json
```

For private repositories or higher GitHub API rate limits, set `GITHUB_TOKEN` as an environment variable. Use a token with read-only **Metadata** and **Contents** permissions. Do not pass tokens as CLI flags or commit them to source control.

### Useful development commands

| Command | Purpose |
| --- | --- |
| `npm run typecheck` | Type-check the core project. |
| `npm run build` | Compile the core library and CLI into `dist/`. |
| `npm run build:action` | Build the standalone Action bundle in `action-dist/`. |
| `npm test` | Run the root Vitest suite. |
| `npm run test:coverage` | Run root tests with V8 coverage. |
| `npm run build:dashboard` | Build the core and Next.js dashboard. |
| `npm run typecheck:dashboard` | Type-check the dashboard. |
| `npm run test:dashboard` | Run dashboard unit and API tests. |
| `npm run test:e2e:dashboard` | Run dashboard Playwright end-to-end tests. |
| `npm run dev:dashboard` | Start the dashboard development server. |

## Web Dashboard

The dashboard is an isolated Next.js App Router application using React and Tailwind CSS v4. It reuses the compiled Pathway scanner through its server-side API and scans remote GitHub repositories.

From the repository root:

```bash
npm install
npm run build
npm --prefix apps/dashboard install
npm run dev:dashboard
```

Open [http://localhost:3000](http://localhost:3000).

### Dashboard environment

An optional server-side `GITHUB_TOKEN` can be configured in `apps/dashboard/.env.local` for private repositories or higher GitHub API rate limits. Start with [apps/dashboard/.env.example](apps/dashboard/.env.example).

Never use `NEXT_PUBLIC_GITHUB_TOKEN`. The token must remain server-side and is not sent to browser code.

### Dashboard history and privacy

The dashboard stores up to 10 recent scan summaries in the browser's `localStorage`. It does not use a database or cloud history service. Tokens and raw repository file contents are not stored in local history.

## Project Structure

| Path | Responsibility |
| --- | --- |
| `src/core/` | Shared report types, scanner orchestration, constants, and errors. |
| `src/fs/` | Bounded local filesystem traversal and safe metadata reading. |
| `src/analyzers/` | Structure, language, dependency, documentation, setup, contribution, README, and onboarding analysis. |
| `src/github/` | Read-only GitHub repository and tree scanning. |
| `src/cli/` | Local and remote command-line interface. |
| `src/action/` | GitHub Action inputs, policy evaluation, runner, and Step Summary generation. |
| `action-dist/` | Pre-bundled standalone GitHub Action runtime. |
| `apps/dashboard/` | Next.js dashboard, API routes, client UI, browser history, and E2E tests. |
| `tests/` | Core unit, integration, adversarial, and fixture tests. |
| `docs/qa/` | Milestone QA, compatibility, regression, and release evidence. |
| `docs/adoption/` | Early-adopter research, outreach, feedback, and product validation materials. |

## Security Model

Pathway is designed for read-only repository inspection.

- **No target-code execution:** Pathway does not run repository scripts, package installation, README commands, Makefiles, or workflows. It does not clone repositories or download full source archives as part of remote scanning.
- **Bounded metadata access:** Only explicitly allowlisted metadata files are read, with size, file-count, depth, and duration limits.
- **Sensitive-file exclusions:** Environment files, private keys, credentials, and other sensitive paths are excluded. Symlinks and Git submodules are skipped rather than followed.
- **Path containment:** Local paths are constrained to the selected scan root. Action scan paths must remain within `GITHUB_WORKSPACE`.
- **Remote request validation:** GitHub scans use the canonical `https://api.github.com` host, validate repository URLs, and reject cross-host redirects.
- **Safe metadata errors:** Malformed TOML is reported with controlled messages; private package index or VCS URLs and credentials are not echoed in dependency names or parser errors.
- **Action permissions:** The example workflow uses `contents: read`. Pathway does not require repository write access or `pull_request_target`.
- **Dashboard protections:** The API validates request content type and schema, enforces a 4,096-byte request-body cap, applies rate and concurrency limits, gates proxy-derived client IP handling behind `TRUST_PROXY`, and uses a production Content Security Policy.

For security reporting instructions, see [SECURITY.md](SECURITY.md).

## Technology Support

Technology support has different levels. Detecting a file extension does not mean Pathway can parse that ecosystem's manifests or derive setup commands.

| Ecosystem | Detection and metadata support | Current test evidence |
| --- | --- | --- |
| JavaScript / TypeScript | File extensions; `package.json`; npm, pnpm, Yarn, and Bun lockfiles; Node runtime hints; React, Next.js, Express, Vue, and Angular indicators. | Automated unit and integration coverage. |
| Python | `.py` files; `requirements.txt`; `pyproject.toml`; Poetry and uv lockfiles; PEP 621 metadata; pip, Poetry, and uv hints; FastAPI, Django, and Flask indicators. | Fixture-tested and live-verified against Flask, FastAPI, Poetry, and Requests repositories. |
| Rust | `.rs` files; `Cargo.toml` and `Cargo.lock`; target-specific, development, and build dependencies; Cargo workspace metadata. | Fixture-tested and live-verified against ripgrep and Axum repositories. |
| Go | `.go` files; `go.mod` and `go.sum`; Go module setup hints. | Automated unit and integration coverage. |
| Java | `.java` files; Maven and Gradle manifest presence is recognized, but manifests are not parsed. | Detection coverage only; not full manifest integration support. |
| C, C++, C#, PHP, Ruby, Swift, Kotlin, HTML, CSS, Shell | Primarily extension or file-presence detection; no full ecosystem manifest parser is currently provided for these entries. | Basic detection tests; not equivalent to end-to-end support. |

Elixir, Scala, Dart, Zig, Terraform, and Nix are not currently mapped as supported technologies.

Framework detection is based on static allowlisted metadata, not AST analysis or runtime execution. See the detailed [Technology Compatibility Review](docs/technology-compatibility.md) for the current compatibility matrix and testing boundaries.

## Validation & Quality

The latest recorded P24 full regression snapshot reports:

- **Root tests:** 202/202 passing across 22 test files.
- **Dashboard tests:** 19/19 passing across 4 test files.
- **Playwright E2E:** 9/9 passing.
- **Total:** **230/230 automated tests passing**.
- **V8 coverage:** 88.60% statements, 80.71% branches, 94.41% functions, and 88.57% lines.
- **Dependency audits:** zero reported vulnerabilities in the root and dashboard audit runs.

P25's live compatibility refresh scanned **10/10 public repositories** with **0 blocked scans, 0 truncated scans, and 0 parse errors**. This is owner-run benchmark evidence, not external adoption; the early-adopter pilot remains at a zero-invitation baseline until outreach is approved and sent. See the [P25 benchmark refresh](docs/adoption/p25-benchmark-refresh.md), [P25 launch-readiness report](docs/qa/p25-launch-readiness.md), and [P25 adoption scorecard](docs/adoption/p25-adoption-scorecard.md) for the distinction between technical validation and actual adoption.

See [P24 coverage and regression results](docs/qa/p24-coverage-results.md) and the [P24 release checklist](docs/qa/p24-release-checklist.md) for the full source-code regression baseline.

## Current Limitations

- **Static analysis only:** A detected command is an evidence-backed hint, not proof that dependencies install, tests pass, or the application builds or runs.
- **Readiness is not code quality:** The 100-point score measures onboarding evidence and documentation signals. It does not judge correctness, maintainability, performance, or security of application logic.
- **Workspace scope:** Cargo workspace member patterns are recorded as declared, not glob-expanded. The workspace readiness note explicitly describes the root-level scope of the score.
- **Framework indicators:** Framework names are inferred from allowlisted manifest dependencies; they do not prove that a framework is used at runtime.
- **Technology depth varies:** Full manifest parsing and setup guidance are concentrated on JavaScript/TypeScript, Python, Rust, and Go. Other languages may receive extension-level detection only.
- **P24 dashboard presentation:** The current dashboard UI does not yet display the new source-aware primary-language note or Cargo workspace context, although these fields are included in the scanner's additive report model.

## Documentation

### Engineering and release evidence

- [Technology Compatibility Review](docs/technology-compatibility.md) — language support levels and test boundaries.
- [P24 Coverage & Regression Results](docs/qa/p24-coverage-results.md) — root, dashboard, and E2E test results plus V8 coverage.
- [P24 Source-aware Language Classification](docs/qa/p24-language-classification.md) — weighting logic and Vite live validation.
- [P24 Cargo Workspace Awareness](docs/qa/p24-workspace-awareness.md) — workspace metadata and readiness-score context.
- [P24 Report Contract](docs/qa/p24-report-contract.md) — additive fields and `schemaVersion: 1.0.0` compatibility.
- [P24 Release Checklist](docs/qa/p24-release-checklist.md) — release verification checklist.
- [P23 Cargo TOML Parser Report](docs/qa/p23-cargo-toml-parser.md) — TOML parser migration and Cargo dependency handling.
- [P23 Rust & Python Compatibility Report](docs/qa/p23-rust-compatibility.md) — live scanner verification.
- [P23 Coverage Results](docs/qa/p23-coverage-results.md) — previous milestone coverage snapshot.
- [Early-Access Testing Guide](docs/early-access-testing.md) — how to test Pathway and submit useful feedback.

### Adoption and product validation

- [P25 Product One-Pager](docs/adoption/p25-product-one-pager.md) — concise positioning and product overview.
- [P25 Demo Guide](docs/adoption/p25-demo-guide.md) — walkthrough using real Flask and Axum scan outputs.
- [P25 Pilot Plan](docs/adoption/p25-pilot-plan.md) — two-week voluntary early-adopter validation experiment.
- [P25 Pilot Tracker](docs/adoption/p25-pilot-tracker.md) and [Adoption Scorecard](docs/adoption/p25-adoption-scorecard.md) — record actual outreach, installations, feedback, and repeat-use signals.
- [P25 Outreach Pack](docs/adoption/p25-outreach-pack.md) and [Owner Launch Checklist](docs/adoption/p25-owner-launch-checklist.md) — drafts and owner-controlled launch actions; drafts are not sent.
- [Demo Script](docs/adoption/demo-script.md) — walkthrough for showing Pathway to a first-time user.
- [Outreach Kit](docs/adoption/outreach-kit.md) — early-adopter outreach material.
- [Early-Adopter Tracker](docs/adoption/early-adopter-tracker.md) — pilot participant and feedback tracking template.
- [Adoption Scorecard](docs/adoption/adoption-scorecard.md) — product validation criteria.
- [Next Product Priorities](docs/adoption/next-product-priorities.md) — documented follow-up priorities.

### Community and repository policies

- [Contributing Guide](CONTRIBUTING.md) — development setup, architecture, scripts, and pull-request guidelines.
- [Code of Conduct](CODE_OF_CONDUCT.md) — Contributor Covenant v2.1.
- [Security Policy](SECURITY.md) — supported versions and responsible disclosure.
- [Dependency Security Review](SECURITY_DEPENDENCY_REVIEW.md) — dependency review record.
- [Source Release Notes v0.1.0](RELEASE_NOTES_v0.1.0.md) — notes for the currently published core source release.

For bugs and feature requests, [open an issue](https://github.com/gokul1599/pathway/issues/new/choose).

## License

MIT — see [LICENSE](LICENSE).
