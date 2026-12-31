# P22 Real-World Benchmark Results (10 Target Repositories)

**Scanner Source Commit:** `ef16551550e8cf01ae8c47a4f10bc96f8eee9f03` (same core runtime as `v0.1.2` Action)
**Date:** 2026-12-31 (`06:37:38Z–06:38:00Z`)
**Access:** Authenticated GitHub REST API via `gh` keyring (`4,973/5,000` remaining before run; zero tokens printed or stored).
**Summary:** `10/10` checked, **`10/10` scanned**, **`0` blocked**, **`0` truncated**, `4–6` API requests per repo.

> **Important:** Owner-run benchmark scans are **technical validation**, not external user adoption. Readiness scores reflect static documentation/onboarding signals, **not** repository or code quality.

## Scan Matrix

| Repository | Branch | Primary Language | Package Manager | Metadata | Lockfiles | Files | Findings | Score | Reqs | Parse Errors |
| --- | --- | --- | --- | --- | --- | ---: | ---: | ---: | ---: | --- |
| `firstcontributions/first-contributions` | `main` | None detected | None | — | — | 415 | 2 | 63 | 4 | None |
| `sindresorhus/is` | `main` | TypeScript | `npm (inferred)` | — | — | 17 | 7 | 76 | 5 | None |
| `colinhacks/zod` | `main` | TypeScript | `pnpm` | — | `pnpm-lock.yaml` | 743 | 4 | 55 | 5 | None |
| `vitejs/vite` | `main` | JavaScript | `pnpm` | — | `pnpm-lock.yaml` | 3,078 | 3 | 87 | 5 | None |
| `fastapi/fastapi` | `master` | Python | `uv` | `PEP 621` | `uv.lock` | 3,319 | 6 | 53 | 6 | None |
| `pallets/flask` | `main` | Python | `uv` | `PEP 621` | `uv.lock` | 235 | 5 | 48 | 5 | None |
| `BurntSushi/ripgrep` | `master` | Rust | `Cargo` | — | `Cargo.lock` | 230 | 6 | 76 | 5 | **`Cargo.toml`: Malformed section header** |
| `tokio-rs/axum` | `main` | Rust | `Cargo` | — | `Cargo.lock` | 499 | 4 | 30 | 4 | None |
| `gin-gonic/gin` | `master` | Go | `Go modules` | — | `go.sum` | 134 | 3 | 72 | 5 | None |
| `cli/cli` | `trunk` | Go | `Go modules` | — | `go.sum` | 1,722 | 4 | 87 | 5 | None |

## Manual Accuracy Review

| Repository | Detection Result | Verified Correct | Incorrect | Uncertain | Classification & Notes |
| --- | --- | --- | --- | --- | --- |
| `firstcontributions/first-contributions` | Docs repo, no primary language/PM | No PM invented | — | — | True negative (documentation-heavy multi-language repo) |
| `sindresorhus/is` | TS, `npm (inferred)` | Language, README/test signals | — | — | True positive (no lockfile → inferred npm noted honestly) |
| `colinhacks/zod` | TS, `pnpm`, `pnpm-lock.yaml` | Language, PM, lockfile | — | — | True positive |
| `vitejs/vite` | JS (primary), `pnpm`, `pnpm-lock.yaml` | PM, lockfile | Primary language skewed toward JS | — | Partial false negative: test/playground `.js` files outnumber TS sources |
| `fastapi/fastapi` | Python, `uv`, `PEP 621`, `uv.lock` | All Python metadata | — | — | True positive (`0` parse errors) |
| `pallets/flask` | Python, `uv`, `PEP 621`, `uv.lock` | All Python metadata | — | — | True positive (`0` parse errors) |
| `BurntSushi/ripgrep` | Rust, `Cargo`, `Cargo.lock` | Language, PM, lockfile | `Cargo.toml` parse error | — | **Confirmed defect (Medium):** `Cargo.toml` still uses custom regex parser instead of `smol-toml@1.9.1` |
| `tokio-rs/axum` | Rust, `Cargo`, `Cargo.lock` | Language, PM, lockfile | — | Low score (`30/100`) | True positive metadata; score reflects root workspace layout vs docs |
| `gin-gonic/gin` | Go, `Go modules`, `go.sum` | Language, PM, lockfile | — | — | True positive |
| `cli/cli` | Go, `Go modules`, `go.sum` | Language, PM, lockfile | — | — | True positive |

## Confirmed Defect Found During P22
- **`BurntSushi/ripgrep` `Cargo.toml` parse error (`Medium`, accuracy defect — no security impact):**
  - **Affected file:** `src/analyzers/dependencies.ts` (`parseCargoToml()`).
  - **Cause:** `Cargo.toml` was intentionally left on the legacy custom regex line parser during P19 while `pyproject.toml` migrated to `smol-toml@1.9.1`.
  - **Recommendation:** Migrate `parseCargoToml()` to `smol-toml@1.9.1` (already installed!) in the next engineering milestone (`v0.2.0` / `v0.1.3`).

## Product-Value Assessment (Measured vs. Interpreted)
- **3 strongest value propositions (measured):**
  1. Ultra-low friction, read-only, zero-secret GitHub Actions & remote API scanning (`4–6` requests per repo, even for 3,319-file repos).
  2. Accurate, multi-ecosystem package-manager & lockfile detection (`pnpm`, `uv`, `PEP 621`, `Poetry`, `Cargo`, `Go modules`) with explicit conflict/inference notes.
  3. Zero code execution, strict security guards, and explainable 6-dimension readiness breakdowns.
- **3 biggest weaknesses (observed):**
  1. `Cargo.toml` still fails on valid TOML array-of-tables headers (`BurntSushi/ripgrep`).
  2. File-count language weighting can skew monorepos with many `.js` fixtures (`vitejs/vite`).
  3. Mature workspace repos can look deceptively low-scoring (`tokio-rs/axum`: `30/100`) if users misread onboarding signals as overall repo quality.
