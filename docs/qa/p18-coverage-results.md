# P18 Vitest V8 Coverage Results

**Provider:** `@vitest/coverage-v8@4.1.12` (matched exact installed `vitest: ^4.1.12`; `0` vulnerabilities)
**Command:** `npm run test:coverage`
**Test Result:** `19/19` test files, `173/173` tests passed (`7.18s`)
**Reporters:** `text`, `html`, `json-summary` (written to gitignored `coverage/`)

## Measured Coverage Summary

| Scope | % Stmts | % Branch | % Funcs | % Lines |
| --- | ---: | ---: | ---: | ---: |
| **All files (`src/**/*.ts`)** | **88.02** | **79.68** | **94.17** | **87.99** |
| `src/action/` | 96.66 | 83.09 | 100.00 | 96.55 |
| `src/analyzers/` | 94.60 | 88.12 | 97.56 | 94.50 |
| `src/analyzers/dependencies.ts` | 93.22 | 86.36 | 94.73 | 93.08 |
| `src/core/` | 93.75 | 73.68 | 88.88 | 93.75 |
| `src/github/` | 82.03 | 77.97 | 97.67 | 82.06 |
| `src/fs/` | 78.36 | 69.23 | 94.44 | 78.27 |
| `src/fs/guard.ts` | 85.50 | 78.87 | 100.00 | 85.50 |
| `src/fs/reader.ts` | 67.56 | 54.23 | 75.00 | 67.56 |
| `src/fs/walker.ts` | 81.37 | 73.07 | 100.00 | 81.18 |
| `src/cli/formatters/` | 77.24 | 58.49 | 66.66 | 78.72 |
| `src/cli/commands/scan.ts` | 0.00 | 0.00 | 0.00 | 0.00 |

## Analysis & Proposed Thresholds
- `src/cli/commands/scan.ts` reports `0%` because CLI integration tests spawn a child process (`node dist/cli/index.js`), which in-process V8 coverage does not instrument.
- `src/fs/reader.ts` (`67.56%` stmts, `54.23%` branch) contains POSIX-only error branches (`ELOOP`, `EACCES`/`EPERM`, concurrent file-growth TOCTOU) that are harder to trigger deterministically on Windows NTFS.
- **No hard global coverage gate added yet**, per P18 discipline (establish baseline first). Reasonable future per-folder floors once verified on Ubuntu CI: `src/action/` ≥ 90% stmts, `src/analyzers/` ≥ 90% stmts, `src/github/` ≥ 80% stmts.
