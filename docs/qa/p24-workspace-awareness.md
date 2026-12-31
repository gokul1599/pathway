# P24 Cargo Workspace Awareness & Readiness Score Context

## Problem (P22)
`tokio-rs/axum` (a mature multi-crate Rust workspace) scored `30/100` with no workspace context note, risking users mistaking root-level static onboarding signals for code quality.

## Implementation
- **`src/analyzers/dependencies.ts`:** When root `Cargo.toml` contains `[workspace]`, emits additive `workspace` metadata:
  - `isWorkspace: true`
  - `hasRootPackage`, `hasWorkspacePackage`
  - `memberPatterns` (verbatim, not glob-expanded)
  - `discoveredMemberManifestCount` (nested `Cargo.toml` files discovered in the scanned tree)
- **`src/analyzers/onboarding.ts`:** Preserves rubric `v1.0.0` weights and scores **100% unchanged** (zero inflation!). When `workspace.isWorkspace === true`, attaches `readiness.workspaceContext`.
- **`src/action/summary.ts`:** Renders `> **Workspace context:** ...` in the GitHub Step Summary.

## Live Validation
| Repository | `isWorkspace` | `hasRootPackage` | `discoveredMemberManifestCount` | Score (Unchanged) |
| --- | :---: | :---: | ---: | ---: |
| `tokio-rs/axum` | `true` | `false` | `61` | `30` |
| `BurntSushi/ripgrep` | `true` | `true` | `10` | `76` |
| `pallets/flask` | — | — | — | `48` |
| `fastapi/fastapi` | — | — | — | `53` |
