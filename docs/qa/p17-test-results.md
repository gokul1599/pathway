# P17 Test Results

**Date:** 2026-12-31
**Environment:** Windows (`win32`), Node.js `v24.19.0`, Chromium (Playwright)

## Automated Test Summary

| Suite | Files | Passed | Failed | Skipped | Notes |
| --- | ---: | ---: | ---: | ---: | --- |
| Root core/CLI/Action/GitHub (`npm test`) | 18 | **168** | 0 | 0 | 123 baseline + 45 new P17 tests (after correcting 1 test expectation on default cwd arg) |
| Dashboard unit/API (`npm run test:dashboard`) | 4 | **19** | 0 | 0 | 15 baseline + 4 new P17 adversarial API tests |
| Playwright E2E (`npm run test:e2e:dashboard`) | 2 | **9** | 0 | 0 | 6 baseline + 3 new P17 extended E2E tests (`SKIP_LIVE_E2E=true` for determinism) |
| **Total** | **24** | **196** | **0** | **0** | +52 net new tests over P15 baseline (144 → 196) |

### Test Expectation Adjustment During P17

- `tests/integration/p17-cli-edge.test.ts` initially assumed `pathway scan` with no argument would exit non-zero. Actual CLI behavior intentionally defaults the target to `.` (current working directory). Updated the test to assert that `pathway scan --json` scans `cwd` and that unknown subcommands exit non-zero. No production code changed.

## Typechecks, Builds & Dependency Audits

| Check | Result |
| --- | --- |
| `npm run build` | PASS |
| `npm run typecheck` | PASS |
| `npm run typecheck:dashboard` | PASS |
| `npm audit --audit-level=low` | `0 vulnerabilities` |
| `npm --prefix apps/dashboard audit --audit-level=low` | `0 vulnerabilities` |
| Standalone `pathway-action` working tree | Clean at `1ab2008` |
| Standalone `action-dist/index.js` SHA-256 | `CCF628F94BB1E4C80B68A7951FCDF5443184A23826FB4C1E9D1CAF4B8B5C8490` (unchanged) |

## Live Public Repository Smoke Tests (Zero Token, Read-Only)

| Repository | Status | Primary Language | Package Manager | Files Scanned | Findings | Score | Requests | Rate Remaining | Limitations |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| `sindresorhus/is` | OK | TypeScript | `npm (inferred)` | 17 | 7 | 76 | 5 | 54 | None |
| `colinhacks/zod` | OK | TypeScript | `pnpm` | 743 | 4 | 55 | 5 | 49 | None |
| `fastapi/fastapi` | OK | Python | `none` | 3,319 | 7 | 53 | 6 | 43 | None |
| `BurntSushi/ripgrep` | OK | Rust | `Cargo` | 230 | 6 | 76 | 5 | 38 | None |
| `gin-gonic/gin` | OK | Go | `Go modules` | 134 | 3 | 72 | 5 | 33 | None |
