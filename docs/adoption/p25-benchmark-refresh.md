# P25 Benchmark Refresh (`v0.1.4`)

**Scanner Source Commit:** `562cb1b3a6825c5943972da1ddec0367b42f6f01` (matches published Action `v0.1.4`)
**Date:** 2026-12-31 (`07:14:22Z–07:14:42Z`)
**Summary:** **`10/10` scanned**, **`0` blocked**, **`0` truncated**, **`0` parse errors** (`4–6` API requests/repo).

> **Integrity note:** Owner-run benchmark scans are **technical validation**, not external adoption. Historical P22 results remain untouched in `docs/adoption/p22-benchmark-results.md`.

| Repository | Branch | Primary Language (Basis) | Raw Top 2 | PM / Metadata | Lockfiles | Workspace | Parse Mode (Deps/Dev) | Files | Score | Reqs | Errors |
| --- | --- | --- | --- | --- | --- | --- | --- | ---: | ---: | ---: | --- |
| `firstcontributions/first-contributions` | `main` | None | — | None | — | — | — | 415 | 63 | 4 | None |
| `sindresorhus/is` | `main` | TypeScript (`source-directories`) | TS 5 (100%) | `npm (inferred)` | — | — | `json` (0/13) | 17 | 76 | 5 | None |
| `colinhacks/zod` | `main` | TypeScript (`source-directories`) | TS 522, JS 8 | `pnpm` | `pnpm-lock.yaml` | — | `json` (0/34) | 743 | 55 | 5 | None |
| `vitejs/vite` | `main` | **TypeScript** (`source-directories`) | JS 1101, TS 660 | `pnpm` | `pnpm-lock.yaml` | — | `json` (0/26) | 3,078 | 87 | 5 | None |
| `fastapi/fastapi` | `master` | Python (`source-directories`) | Py 1257, HTML 5 | `uv`, `PEP 621` | `uv.lock` | — | `toml` (7/15) | 3,319 | 53 | 6 | None |
| `pallets/flask` | `main` | Python (`source-directories`) | Py 83, HTML 20 | `uv`, `PEP 621` | `uv.lock` | — | `toml` (6/2) | 235 | 48 | 5 | None |
| `BurntSushi/ripgrep` | `master` | Rust (`source-directories`) | Rs 105, Sh 4 | `Cargo` | `Cargo.lock` | Yes (`hasRoot: true`, 10 nested) | `toml` (10/3) | 230 | 76 | 5 | **None** |
| `tokio-rs/axum` | `main` | Rust (`source-directories`) | Rs 310, HTML 8 | `Cargo` | `Cargo.lock` | Yes (`hasRoot: false`, 61 nested) | `toml` (0/0) | 499 | 30 | 4 | None |
| `gin-gonic/gin` | `master` | Go (`source-directories`) | Go 105 (100%) | `Go modules` | `go.sum` | — | `line-parser` (32/0) | 134 | 72 | 5 | None |
| `cli/cli` | `trunk` | Go (`source-directories`) | Go 1136, TS 55 | `Go modules` | `go.sum` | — | `line-parser` (168/0) | 1,722 | 87 | 5 | None |

## Key Improvements vs. P22
- **`vitejs/vite`:** Now classifies as **`TypeScript`** (was `JavaScript`), with raw counts preserved transparently.
- **`BurntSushi/ripgrep`:** **`0` parse errors** (was `Malformed section header in Cargo.toml.`), `10` runtime / `3` dev deps, workspace detected (`10` nested manifests).
- **`tokio-rs/axum`:** Workspace root detected (`61` nested manifests, `hasRootPackage: false`), explicit `workspaceContext` emitted, score unchanged at `30/100`.
- **Zero regressions** across Python, TS/JS, Go, and docs-only repositories.
