# P25 Product Demo Guide (`v0.1.4`)

## Install in 30 Seconds
Add `.github/workflows/pathway.yml` using **`gokul1599/pathway-action@v0.1.4`**:

```yaml
name: Pathway Onboarding Check
on: [push, pull_request, workflow_dispatch]
permissions:
  contents: read
jobs:
  onboarding:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
      - uses: gokul1599/pathway-action@v0.1.4
        with:
          scan-path: '.'
          fail-on: 'never'
          write-summary: 'true'
```

## Example A — Python (`pallets/flask`, Live P25 Output)
- **Primary language:** `Python` (`source-directories`, `83` Python / `20` HTML files)
- **Package manager & standard:** `uv` (`uv.lock`), `PEP 621` (parsed via `smol-toml@1.9.1`, `parseMode: "toml"`)
- **Dependencies:** `6` runtime / `2` dev, **`0` parse errors**
- **Readiness score:** `48/100` *(root-level onboarding signals, not code quality)*

## Example B — Rust Workspace (`tokio-rs/axum`, Live P25 Output)
- **Primary language:** `Rust` (`source-directories`, `310` Rust / `8` HTML files)
- **Package manager:** `Cargo` (`Cargo.lock`, `parseMode: "toml"`, `0` parse errors)
- **Workspace:** `isWorkspace: true`, `hasRootPackage: false`, `61` nested `Cargo.toml` manifests discovered
- **Workspace context:** Explains clearly that the `30/100` score reflects root-level onboarding evidence only and does **not** evaluate member-level documentation or code quality.

## What Pathway Does NOT Prove
Pathway is strictly read-only static analysis (`contents: read`, zero secrets, zero code execution). It never runs installs, builds, or tests.
