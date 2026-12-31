# P24 Release Checklist (`v0.1.4`)

| Check | Status | Evidence |
| --- | --- | --- |
| 5-job consumer smoke on published `v0.1.3` (incl. Cargo & Python TOML) | PASS | Run `52918707017` (5/5 green) |
| Source-aware `primaryLanguage` (`vitejs/vite` → `TypeScript`) | PASS | Live scan + `p24-intelligence-accuracy.test.ts` |
| Cargo workspace context (`tokio-rs/axum` → 61 nested manifests) | PASS | Score unchanged (`30/100`), context note emitted |
| Report contract audit (`schemaVersion: 1.0.0`, `parseMode`) | PASS | `docs/qa/p24-report-contract.md` |
| Rust & Python live regressions (`ripgrep`, `axum`, `flask`, `fastapi`) | PASS | All `parseMode: "toml"`, `parseError: null` |
| Full regression suite (`230` tests) + coverage (`80.71%` branch) | PASS | `202` root + `19` dashboard + `9` E2E |
| Both `npm audit` checks | PASS | `0 vulnerabilities` each |
| Historical tags `v0.1.0`–`v0.1.3` preserved | PASS | Untouched |
