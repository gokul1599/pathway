# P18 Full Regression & Performance Results

## Regression Test Counts

| Suite | P17 | P18 | Result |
| --- | ---: | ---: | --- |
| Root core/CLI/Action/GitHub (`npm test` / `test:coverage`) | 168 | **173** | 173 passed, 0 failed |
| Dashboard unit/API (`npm run test:dashboard`) | 19 | **19** | 19 passed, 0 failed |
| Playwright E2E (`npm run test:e2e:dashboard`, `SKIP_LIVE_E2E=true`) | 9 | **9** | 9 passed, 0 failed |
| **Total** | **196** | **201** | **201 passed, 0 failed** |

## Audits & Integrity
- `npm audit --audit-level=low`: `0 vulnerabilities`
- `npm --prefix apps/dashboard audit --audit-level=low`: `0 vulnerabilities`
- `npm run typecheck`: PASS
- `npm run typecheck:dashboard`: PASS
- `npm run build`: PASS
- Standalone `action-dist/index.js` SHA-256: `CCF628F94BB1E4C80B68A7951FCDF5443184A23826FB4C1E9D1CAF4B8B5C8490` (unchanged)

## Performance Comparison (Windows, Node.js `v24.19.0`)

| Target Files | P17 Duration (ms) | P18 Duration (ms) | P18 Report Bytes | Truncated |
| ---: | ---: | ---: | ---: | --- |
| 100 | 87 | 57 | 21,272 | `false` |
| 1,000 | 276 | 378 | 140,325 | `false` |
| 5,000 | 1,133 | 1,245 | 676,326 | `false` |
| 10,000 | 2,437 | 2,387 | 1,348,828 | `false` |

No meaningful performance regression from the Python `uv` / PEP 621 / `[[...]]` TOML parser improvements.
