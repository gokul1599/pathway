# P25 Validation Checklist

| Check | Status | Evidence |
| --- | --- | --- |
| Release `v0.1.4` verified non-draft/non-prerelease | PASS | `gh release view v0.1.4` |
| `action.yml` declares `node24` & `action-dist/index.js` | PASS | Verified on `pathway-action` |
| Bundle SHA-256 matches P24 provenance | PASS | `0722D96A609DCBBE603F60D9BE1EED5D49DD35C4C81C8D38E808B1A27F443633` |
| Living adoption docs updated to `v0.1.4` | PASS | `outreach-kit`, `demo-script`, `feedback-experiment`, `early-access-testing` |
| 10-repo live benchmark refreshed (`0` parse errors) | PASS | `docs/adoption/p25-benchmark-refresh.md` |
| Historical P22 reports preserved untouched | PASS | No edits to `p22-*.md` |
| 11 new P25 deliverables created | PASS | Listed in P25 final report |
| Zero runtime, bundle, dependency, or tag edits | PASS | Docs-only commit |
| Zero external messages, issues, PRs, or posts sent | PASS | Manual owner action required |
| Relative Markdown links validated | PASS | Checked before commit |
