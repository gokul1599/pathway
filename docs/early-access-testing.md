# Early-Access Testing Guide

Welcome to **Pathway — Repository Intelligence & Developer Onboarding**.

This guide helps early adopters try Pathway on their own repositories, understand what the static report means, and share practical feedback to guide future releases.

## What Pathway Does

Pathway performs **read-only static analysis** on local directories or GitHub repositories (via CLI, GitHub Action, or web dashboard) to summarize structure, languages, dependencies, documentation health, setup hints, a beginner onboarding roadmap, and an explainable 100-point readiness score.

## Who Should Try It

- Open-source maintainers who want to check how welcoming their repository is to first-time contributors.
- Developers exploring unfamiliar repositories before opening a pull request.
- Teams looking for a lightweight, zero-secret GitHub Action that publishes onboarding summaries on PRs and pushes.

## Quick Start (GitHub Action)

Add `.github/workflows/pathway.yml` to a repository you own:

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

## How to Inspect the Report

1. Open your repository's **Actions** tab on GitHub.
2. Select the completed **Pathway Onboarding Check** run.
3. Click **Summary** to inspect the rendered Markdown report.
4. For the structured JSON report, read the file path exposed in `steps.pathway.outputs.report-path` (stored inside `RUNNER_TEMP`, never inside your repository).

## Interpreting Readiness Scores

The readiness score (`0–100`, rubric `v1.0.0`) aggregates six transparent static-evidence dimensions:

| Dimension | Max Points |
| --- | --- |
| README quality and completeness | `20` |
| Setup instruction clarity | `20` |
| Setup evidence consistency | `20` |
| Test discoverability | `15` |
| Contribution guidance | `15` |
| Development documentation | `10` |

A high score indicates strong documented onboarding signals. It does **not** guarantee that setup, build, or test commands will succeed at runtime.

## Static-Analysis Limitations

- Pathway never executes target repository scripts, commands, or workflows.
- Both `pyproject.toml` and `Cargo.toml` use **`smol-toml@1.9.1`** (TOML 1.0 compliant, safe error handling).
- Primary-language classification uses production source directories while preserving raw file counts.
- Cargo workspace roots include explicit context explaining that readiness scores reflect root-level onboarding evidence only.
- Framework detections are static metadata indicators, not runtime proof.

## Feedback Questions

When sharing feedback, answers to these five questions are especially helpful:

1. Was installation straightforward?
2. Were the detected repository details accurate?
3. Were the findings useful?
4. Was the readiness score understandable?
5. What improvement would make you continue using Pathway?

## Reporting Bugs & Suggesting Improvements

- **Bug reports & feature requests:** [github.com/gokul1599/pathway/issues](https://github.com/gokul1599/pathway/issues/new/choose)
- **Security vulnerabilities:** Follow [SECURITY.md](../SECURITY.md) — do not open public issues for security bugs.
