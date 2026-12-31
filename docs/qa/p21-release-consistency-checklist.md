# P21 Release Consistency Checklist

| Check | Status | Evidence |
| --- | --- | --- |
| Standalone Action README reports `v0.1.2` & Quick Start uses `@v0.1.2` | PASS | `pathway-action/README.md` audited & updated |
| Canonical README reports `v0.1.2` for Action & Quick Start uses `@v0.1.2` | PASS | `pathway/README.md` audited & updated |
| Active docs contain zero stale `@v0.1.0` / `@v0.1.1` refs | PASS | `Select-String` returned 0 matches |
| `pyproject.toml` (`smol-toml@1.9.1`) vs `Cargo.toml` (section-based) accurate | PASS | Verified against `src/analyzers/dependencies.ts` |
| Adoption toolkit updated to `v0.1.2` (no outreach sent) | PASS | `docs/adoption/{outreach-kit,demo-script,feedback-experiment}.md` |
| Relative Markdown links valid | PASS | `brokenLinks=0` |
| Published `v0.1.2` release verified non-draft/non-prerelease | PASS | `gh release view v0.1.2` |
| Historical tags `v0.1.0`, `v0.1.1`, `v0.1.2` untouched | PASS | No tag operations performed |
| No runtime code, bundle, or dependency edits | PASS | SHA-256 unchanged: `BE93E142...6CD80` |
| Both repos committed & pushed (docs-only) | PASS | Pushed cleanly to `main` (see P21 final report) |
