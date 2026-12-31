# Pathway Demo Script

## 30-Second Introduction

> "Have you ever opened a new open-source repo and spent 20 minutes just figuring out what framework it uses, which package manager is canonical, or where the tests live? **Pathway** solves that with read-only static analysis. Drop `gokul1599/pathway-action@v0.1.1` into GitHub Actions — zero secrets, `contents: read` only, no code execution — and it generates a structured Step Summary with stack detection, documentation checks, a beginner roadmap, and an explainable 100-point readiness score. You can also run it from the CLI or web dashboard."

---

## 3-Minute Walkthrough Script

### 0:00–0:25 — The Problem
- Show an unfamiliar repository's root directory.
- Explain: "New contributors regularly hit confusing folder structures, missing setup instructions, conflicting lockfiles, and buried contribution docs."

### 0:25–0:55 — Installing Pathway in GitHub Actions
- Open `.github/workflows/pathway.yml`.
- Point out three things:
  1. `permissions: contents: read` (no secrets, no write permissions).
  2. Pinned `actions/checkout` (`v7.0.1` SHA).
  3. `uses: gokul1599/pathway-action@v0.1.1` with `fail-on: 'never'` and `write-summary: 'true'`.

### 0:55–1:20 — Running the Scanner
- Trigger `workflow_dispatch` (or show the real completed run [52820770811](https://github.com/gokul1599/pathway/actions/runs/52820770811), which completed in `6s` on `ubuntu-latest`).
- Emphasize: "Pathway never runs `npm install`, repository scripts, or README commands. Everything is inspected statically as untrusted data."

### 1:20–2:00 — Reading the GitHub Step Summary & Readiness Score
- Open the **Summary** tab on the completed run.
- Walk through:
  - Repository overview & layout patterns
  - Detected languages & framework indicators
  - Package managers & manifests (noting ambiguity warnings if multiple JS lockfiles exist)
  - Documentation checklist (`README`, `LICENSE`, `CONTRIBUTING`, `SECURITY`, tests, CI, `.env.example`)
  - Beginner roadmap
  - Readiness score (`77/100` on `gokul1599/pathway` in run `52820770811`, `6` findings) and its 6 transparent dimensions.

### 2:00–2:35 — Inspecting the Companion Web Dashboard
- Open `apps/dashboard` locally (`npm run dev:dashboard`) or show genuine screenshots (`docs/assets/dashboard-report.png` and `docs/assets/dashboard-readiness-expanded.png`).
- Show entering a public GitHub URL (no clone, no token needed), expanding readiness dimensions to view exact point-by-point reasons, copying setup commands, and downloading the JSON report.

### 2:35–3:00 — Static-Analysis Limitations & Call for Feedback
- Close honestly: "Pathway performs static analysis only — a high readiness score summarizes documentation and repository evidence, not a guarantee that builds or tests pass at runtime."
- Share the Marketplace link (`https://github.com/marketplace/actions/pathway-repository-intelligence`) and invite early-adopter feedback via [docs/early-access-testing.md](../early-access-testing.md).
