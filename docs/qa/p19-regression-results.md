# P19 Full Regression, Performance & Integrity Results

## Automated Test Suites

| Suite | P18 | P19 | Result |
| --- | ---: | ---: | --- |
| Root core/CLI/Action/GitHub (`npm test` / `test:coverage`) | 173 | **185** | 185 passed, 0 failed |
| Dashboard unit/API (`npm run test:dashboard`) | 19 | **19** | 19 passed, 0 failed |
| Playwright E2E (`npm run test:e2e:dashboard`, `SKIP_LIVE_E2E=true`) | 9 | **9** | 9 passed, 0 failed |
| **Total** | **201** | **213** | **213 passed, 0 failed** |

## Builds & Audits
- `npm run typecheck`: PASS
- `npm run build`: PASS
- `npm run build:action` (canonical bundle with `smol-toml`): PASS
- `npm run typecheck:dashboard`: PASS
- `npm --prefix apps/dashboard run build` (Next.js 16.5.3): PASS
- `npm audit --audit-level=low`: `0 vulnerabilities`
- `npm --prefix apps/dashboard audit --audit-level=low`: `0 vulnerabilities`

## Performance Comparison (Windows, Node.js `v24.19.0`)

| Target Files | P18 Duration (ms) | P19 Duration (ms) | Report Bytes | Truncated |
| ---: | ---: | ---: | ---: | --- |
| 100 | 57 | 114 | 21,272 | `false` |
| 1,000 | 378 | 433 | 140,325 | `false` |
| 5,000 | 1,245 | 1,473 | 676,326 | `false` |
| 10,000 | 2,387 | 2,173 | 1,348,828 | `false` |

## Standalone Published Action Integrity
- `gokul1599/pathway-action`: clean, untouched (`v0.1.0` & `v0.1.1` preserved).
- Published `action-dist/index.js` SHA-256: `CCF628F94BB1E4C80B68A7951FCDF5443184A23826FB4C1E9D1CAF4B8B5C8490` (unchanged).
- Note: The canonical `main` branch now includes `smol-toml@1.9.1` and has **not** been released to `gokul1599/pathway-action` yet.
