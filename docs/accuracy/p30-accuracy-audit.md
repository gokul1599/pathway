# P30 Complete Accuracy Audit

**Branch:** `feat/accuracy-engine-p30` (branched from P29 `78b62c5`)
**Date:** 2026-12-31

## Confirmed Audit Findings

| Issue ID | Analyzer | Current Behavior | Expected Behavior | Severity | Recommended Correction |
| --- | --- | --- | --- | --- | --- |
| **P30-01** | `setup` / `ReportView` | `uv sync`, `poetry install`, `pip install -r`, `cargo build/test`, and `go mod/build/test` appear under heading **"Evidence-backed commands"** without per-command provenance badges | Clearly distinguish `DIRECT` (explicitly present in `package.json` scripts) vs `INFERRED` (derived from lockfile/manifest conventions) with source & explanation | Medium | Add `CommandEvidence[]` (`classification`, `confidence`, `source`, `explanation`) on `SetupSummary` and display badges in `ReportView.tsx` |
| **P30-02** | `onboarding` (`setup-consistency`) | `pallets/flask` receives **`0/20`** for `setup-consistency` because root `README.md` contains no verifiable shell/link checks — NOT because setup instructions are contradictory | Keep `rubricVersion: "1.0.0"` unchanged (no score inflation); explicitly clarify in the audit that `0/20` means "insufficient root README check evidence", not "broken setup" | Low (explainability) | Document root cause clearly; consider separately versioned `rubric v2.0.0` only after user feedback |
| **P30-03** | `dependencies` | Java (`pom.xml`, `build.gradle`) is recognized as a manifest filename only (no XML/Gradle parser) | Honestly report Java manifest existence without fabricating dependency counts | Low (documented limitation) | Track Java manifest accuracy explicitly in the 25-repo benchmark |
| **P30-04** | `languages` | `primaryLanguage` uses source-directory weighting with `all-files-fallback` when `< 3` or `< 10%` non-fixture files exist | Preserve raw counts and explain basis clearly | Info (working correctly) | Verify across 25 pinned repos in P30 benchmark |

## Field Provenance Classification Across Analyzers

| Report Field | Origin | Classification |
| --- | --- | --- |
| `stats.*`, `entries.*`, `structure.topLevel*` | Filesystem walker / GitHub tree | `DIRECT` |
| `languages.languages[]` | File extension counts | `DIRECT` |
| `languages.primaryLanguage` | Source-directory weighted ranking | `INFERRED` (or `HEURISTIC` fallback) |
| `languages.frameworks[]` (`pep621-classifier`) | `pyproject.toml` `project.classifiers` | `DIRECT` |
| `languages.frameworks[]` (`dependency`) | Manifest dependency match | `INFERRED` |
| `dependencies.parsedManifests[]` | `JSON.parse` / `smol-toml` / line parser | `DIRECT` |
| `dependencies.packageManagers[]` (`npm (inferred)`) | `package.json` with no lockfile | `INFERRED` |
| `setup.commands[]` (`package.json` scripts) | Explicit `scripts` field | `DIRECT` |
| `setup.commands[]` (`uv sync`, `cargo build`, etc.) | Ecosystem manifest/lockfile convention | `INFERRED` |
| `docs.*`, `contribution.*` | Exact allowlisted path existence | `DIRECT` |
| `onboarding.readiness.score` | Rubric `v1.0.0` deterministic rules | `HEURISTIC` (not code quality) |

## Flask Informational Findings Audit (P29 Report)
1. `docs/contributing.rst` detected (`DIRECT`).
2. `Flask` PEP 621 classifier detected (`DIRECT`).
3. `docs/Makefile` location recorded (`DIRECT`).
4. `Python >=3.11` from `pyproject.toml project.requires-python` (`DIRECT`).
5. `uv sync` derived from `uv.lock` / `[tool.uv]` (`INFERRED` — now explicitly badged!).

## Cross-Surface Consistency
- Core CLI JSON, GitHub Action `report-path` JSON, and Dashboard `POST /api/scan` all emit the exact same `ScanReport` fields (the dashboard strips raw `entries` for compactness).
