# P25 Personalized Outreach Pack (`v0.1.4` — NOT SENT)

> **Status:** Drafts prepared for manual owner review only. **Zero messages, emails, issues, PRs, or public posts have been sent.**

## 1. `vitejs/vite` (TypeScript / `pnpm` Monorepo)
Hi Vite maintainers, I'm building an early-stage read-only GitHub Action called **Pathway** (`gokul1599/pathway-action@v0.1.4`) that summarizes repo layout, dependencies, docs, and beginner onboarding steps without running code or requiring secrets. In our latest benchmark, Pathway correctly identified Vite's primary language as `TypeScript` from source directories (while keeping raw file counts transparent), `pnpm`, and `pnpm-lock.yaml` in 5 API calls. Optional feedback on whether the summary helps newcomers navigate large monorepos is welcome at https://github.com/gokul1599/pathway/issues.

## 2. `BurntSushi/ripgrep` (Rust / Cargo Workspace)
Hi ripgrep maintainers, I built **Pathway** (`gokul1599/pathway-action@v0.1.4`), an early-stage read-only onboarding Action (`contents: read`, zero secrets). After migrating `Cargo.toml` parsing to `smol-toml@1.9.1`, a read-only scan parsed ripgrep's manifest with zero errors (10 runtime deps incl. `tikv-jemallocator`, 3 dev deps, 10 nested workspace manifests). If anyone ever wants to share brief feedback on Rust workspace onboarding hints, there's zero obligation.

## 3. `tokio-rs/axum` (Rust / Multi-Crate Workspace)
Hi Axum maintainers, I'm building **Pathway** (`gokul1599/pathway-action@v0.1.4`), a read-only static onboarding Action. Our scan detected Axum as a Cargo workspace root (`hasRootPackage: false`, 61 nested manifests) and now displays an explicit context note explaining that scores reflect root-level onboarding evidence only — not code quality. Optional feedback on workspace-root summaries is very welcome.

## 4. `pallets/flask` (Python / `uv` / `PEP 621`)
Hi Flask maintainers, I built **Pathway** (`gokul1599/pathway-action@v0.1.4`), a read-only GitHub Action (`contents: read`, zero code execution). A scan cleanly detected `uv`, `uv.lock`, `PEP 621`, 6 runtime deps, and 2 optional deps with zero parse errors. Any optional feedback on whether our Python onboarding summary matches real contributor experience would help a lot.

## 5. `fastapi/fastapi` (Python / `uv` / `PEP 621`)
Hi FastAPI maintainers, I'm building **Pathway** (`gokul1599/pathway-action@v0.1.4`) to help first-time contributors orient inside unfamiliar repos without running code or requiring secrets. A read-only scan parsed FastAPI's `pyproject.toml` cleanly (`uv`, `PEP 621`, 7 runtime / 15 optional deps across 3,319 files in 6 API calls). Happy to hear blunt optional feedback if anyone ever tries it.

## Public Community Announcement Draft (NOT POSTED)
**Title:** Show & Tell: Pathway v0.1.4 — read-only repository onboarding summaries for GitHub Actions

I built **Pathway**, an open-source GitHub Action (`gokul1599/pathway-action@v0.1.4`) that runs read-only static analysis (`contents: read`, zero secrets, zero code execution) to post a structured Step Summary: source-aware primary language, package managers/lockfiles (`npm`/`pnpm`/`Yarn`/`Bun`, `pip`/`Poetry`/`uv` + `PEP 621`, `Cargo` workspaces, `Go modules`), doc checks, a beginner roadmap, and an explainable 100-point readiness score.

- Marketplace: https://github.com/marketplace/actions/pathway-repository-intelligence
- Source & CLI: https://github.com/gokul1599/pathway

Looking for 5–10 developers to try it on a repo or fork and share honest feedback. Zero telemetry, zero obligation.
