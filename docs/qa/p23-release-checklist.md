# P23 Release Checklist (`v0.1.3`)

| Check | Status | Evidence |
| --- | --- | --- |
| `parseCargoToml()` migrated to `smol-toml@1.9.1` | PASS | `src/analyzers/dependencies.ts` (zero new deps) |
| Cargo fixtures & 11 regression tests | PASS | `tests/integration/p23-cargo-toml.test.ts` |
| Live `BurntSushi/ripgrep` scan | PASS | `10`/`3` deps, `parseMode: "toml"`, `parseError: null` |
| Live `tokio-rs/axum` regression scan | PASS | `parseMode: "toml"`, `parseError: null` |
| Live Python regressions (`flask`, `fastapi`, `poetry`, `requests`) | PASS | 4/4 `parseError: null` |
| Full regression suite (`224` tests) | PASS | `196` root + `19` dashboard + `9` Playwright E2E |
| Both `npm audit` checks | PASS | `0 vulnerabilities` each |
| 3-OS CI (`ubuntu`, `windows`, `macos`, `verify`, `dashboard`) | PASS | Run `52917905952` (5/5 green) |
| Isolated standalone bundle test (no `node_modules`) | PASS | SHA-256 `6BBB739E...8696C` (`133,073` bytes) |
| External consumer candidate (exact SHA `329d1f2`) | PASS | Run `52918011831` (3/3 green) |
| Publish immutable `v0.1.3` release | PASS | `gokul1599/pathway-action` tag `v0.1.3` (`8413523`) |
| Historical tags `v0.1.0`, `v0.1.1`, `v0.1.2` preserved | PASS | Untouched |
