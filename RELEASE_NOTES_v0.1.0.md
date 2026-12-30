# Pathway v0.1.0 Release Notes (Draft)

> **Status:** Draft prepared for the initial public release (`v0.1.0`). Pathway has **not** yet been tagged, published to npm, or listed on the GitHub Marketplace.

## Overview

**Pathway** is an open-source developer onboarding and repository intelligence platform.

*Every repository has a path. Help developers find theirs.*

This initial `v0.1.0` release brings together Pathway's secure local scanner, CLI, remote GitHub repository scanner, standalone GitHub Action, and Next.js web dashboard — all powered by one shared, read-only static analysis core.

## Major Capabilities Included

### 1. Secure Filesystem Foundation & Core Scanner
- Iterative, non-symlink-following directory traversal with conservative limits (`maxFiles`, `maxDepth`, `maxFileSizeBytes`, `maxDurationMs`).
- `path.relative`-based root containment checks (no naive string-prefix matching).
- Strict secret exclusion (`.env`, `.env.*`, `*.env`, `.npmrc`, `.netrc`, SSH keys, `*.pem`, `*.key`, `*.p12`, credentials).
- Explicit metadata allowlist with bounded UTF-8/JSON reads (`lstat`, `realpath`, `O_NOFOLLOW`, `fstat`).

### 2. Repository Intelligence & CLI (`pathway scan`)
- **Structure analysis:** Top-level folders/files, counts, depth, and layout patterns.
- **Language & framework detection:** 16+ programming languages plus static framework indicators (React, Next.js, Vue, Angular, Express, FastAPI, Django, Flask). `Makefile` is reported separately as a build-system indicator.
- **Dependency & package manager detection:** npm, pnpm, Yarn, Bun, pip, Poetry, Cargo, and Go modules; flags conflicting JavaScript lockfiles as ambiguous; consistent structured error findings across malformed manifests.
- **Documentation & README intelligence:** Existence checks for community docs/CI/tests/`.env.example`, plus static verification of README commands and local links (`verified`, `warning`, `unverified`, `missing`).
- **Setup intelligence, contribution guidance, beginner roadmap & explainable 100-point readiness rubric (`rubricVersion: 1.0.0`).**
- Readable terminal output and stable machine-readable `--json` output.

### 3. Remote GitHub Repository Intelligence
- Scan public GitHub repositories directly via URL without cloning (`pathway scan https://github.com/owner/repository`).
- Optional branch, tag, or commit ref selection via `--ref`.
- Optional private-repository authentication via `GITHUB_TOKEN` environment variable (read-only Metadata & Contents permissions; never accepted as a CLI flag).
- Fixed `https://api.github.com` host, cross-host redirect rejection, retries with `Retry-After`, bounded BFS fallback for truncated Git trees, cached allowlisted metadata reader, and partial-scan reporting.

### 4. Reusable GitHub Action (`gokul1599/pathway@v0.1.0`)
- Standalone `node24` JavaScript Action bundled at `action-dist/index.js` (zero extra runtime dependencies).
- Configurable inputs: `scan-path`, `fail-on` (`never`, `warning`, `error`, `readiness-score`), `min-readiness-score`, `write-summary`.
- Outputs: `readiness-score`, `findings-count`, `report-path` (saved to `RUNNER_TEMP`, never inside the scanned repo).
- Sanitized Markdown Step Summary with static-analysis disclaimer.

### 5. Web Dashboard (`apps/dashboard/`)
- Isolated Next.js `16.5.3` (App Router, Turbopack) + React `19.3.1` + Tailwind CSS `4.3.5` web dashboard reusing Pathway's compiled core via `POST /api/scan`.
- Full 8-section interactive report with accessible circular readiness gauge, expandable dimensions (`Expand all` / `Collapse all`), copyable commands with non-HTTPS fallback, copy/download JSON, and local browser recent scan history (max 10 compact summaries).
- Security hardened: `TRUST_PROXY`-gated IP extraction, `application/json` content-type check (`415`), streaming `4096`-byte body cap (`413`), rate limiting, concurrency cap, `AbortController` cancellation, and production CSP without `'unsafe-eval'`.

## Testing & Compatibility

- **Runtime requirement:** Node.js `>= 20.0.0` (GitHub Action runtime uses `node24`).
- **Automated tests:** `144/144` passing across root (`123/123`), dashboard unit/API (`15/15`), and Playwright Chromium E2E (`6/6`).
- **Dependency security:** `npm audit` reports `0 vulnerabilities` in both root and `apps/dashboard/`.

## Known Limitations (Available Today vs Planned)

**Current limitations:**
- Static analysis only — readiness scores and verified checks do not guarantee that commands succeed at runtime.
- `pyproject.toml` and `Cargo.toml` use lightweight section-based parsing rather than a full TOML spec engine.
- Production dashboard CSP retains `script-src 'unsafe-inline'` for Next.js App Router hydration bootstrap scripts on statically prerendered pages.
- Local browser history is stored only in `localStorage` (not cloud-synced).

**Planned for future releases (not included in `v0.1.0`):**
- GitHub Marketplace listing
- npm package publication (requires adding a `"files"` whitelist to root `package.json`)
- URL-persisted report routes in the dashboard
- Pull request comments / AI-assisted insights
