# P22 Live Demo — Scanning a Real Repository (`pallets/flask`)

## 1. The Problem
New contributors opening an unfamiliar Python repository often wonder: *Is it managed by `pip`, `Poetry`, or `uv`? Is there a lockfile? What are its core dependencies? What should I read first?*

## 2. Installing Pathway in GitHub Actions
Add `.github/workflows/pathway.yml` using the latest published Action **`gokul1599/pathway-action@v0.1.2`**:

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
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
      - id: pathway
        uses: gokul1599/pathway-action@v0.1.2
        with:
          scan-path: '.'
          fail-on: 'never'
          write-summary: 'true'
```

## 3. Real Sanitized Output (`https://github.com/pallets/flask`)
Captured on `2026-12-31T06:37:51.294Z` via Pathway's remote scanner (no clone, no code executed, `5` GitHub API requests):

```json
{
  "url": "https://github.com/pallets/flask",
  "defaultBranch": "main",
  "primaryLanguage": "Python",
  "packageManagers": ["uv"],
  "metadataStandards": ["PEP 621"],
  "lockfiles": ["uv.lock"],
  "manifests": ["pyproject.toml"],
  "dependencies": ["blinker", "click", "itsdangerous", "jinja2", "markupsafe", "werkzeug"],
  "devDependencies": ["asgiref", "python-dotenv"],
  "parseError": null,
  "filesScanned": 235,
  "findingsCount": 5,
  "readinessScore": 48,
  "truncated": false
}
```

## 4. What Each Signal Means
- **`packageManagers: ["uv"]` + `lockfiles: ["uv.lock"]`:** Reliable `uv` evidence — not guessed from `[project]`.
- **`metadataStandards: ["PEP 621"]`:** Recognized independently of the package manager using `smol-toml@1.9.1`.
- **`dependencies` / `devDependencies`:** All `6` runtime and `2` optional dependency groups extracted with zero parse errors.
- **`readinessScore: 48`:** Summarizes *static root-level onboarding evidence*, **not** code quality — Flask is an exceptionally well-engineered library.

## 5. What Pathway Does NOT Prove
Pathway never executes `uv sync`, `pytest`, or repository scripts. It cannot prove builds or tests pass at runtime.

## 6. Share Feedback
Open an optional feedback issue at [github.com/gokul1599/pathway/issues/new/choose](https://github.com/gokul1599/pathway/issues/new/choose).
