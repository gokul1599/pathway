# P33 — Independent Holdout Methodology

## Purpose

The P33 holdout benchmark measures whether Pathway's repository intelligence accuracy generalizes to **35 real-world repositories never used to design or tune P30 or P32**.

## Repository Selection & Zero-Overlap Guarantee

- **Size:** 35 complete repositories (`5` per ecosystem across `js-ts`, `python`, `go`, `rust`, `java`, `php`, and `ruby`).
- **Zero overlap:** Programmatically verified against all 39 unique repositories in `benchmarks/p30-gold-benchmark.json` and `benchmarks/p32-detection-coverage-corpus.json`.
- **Immutable SHAs:** Every selected repository is pinned to an exact 40-character Git commit SHA. Floating `main`/`master` refs are forbidden.
- **Candidate funnel:** `52` initial candidates probed → `45` complete scans (`5` blocked by HTTP `301` redirect guard, `1` blocked by `5 MB` response cap, `1` incomplete at `10,000` entries) → `35` selected (`5` per ecosystem).

## Independent Evidence Curation

- Positive expectations and negative controls were verified against pinned manifests (`package.json`, `pyproject.toml`, `go.mod`, `Cargo.toml`, `pom.xml`, `composer.json`, `Gemfile`, `*.gemspec`) via read-only GitHub API access.
- Supported gaps discovered on holdout repositories (`sanic-org/sanic` using `setup.py`, `rwf2/Rocket` storing its crate in `core/lib/Cargo.toml`) are recorded explicitly in `benchmarks/p33-holdout-known-gaps.json` rather than hidden or used to tune detector mappings.

## Limitations

- Manually curated sample — **not statistically representative** of all GitHub repositories.
- Do not infer universal 100% accuracy from a finite holdout set.
- Repositories exceeding default safety caps (`10,000` tree entries, `5 MB` API payload) or returning HTTP `301` redirects remain intentionally excluded.
