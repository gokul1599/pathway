# P23 Coverage Results

**Provider:** `@vitest/coverage-v8@4.1.12`
**Command:** `npm run test:coverage` (`21/21` files, **`196/196` root tests**, `10.96s`)

| Scope | % Stmts | % Branch | % Funcs | % Lines |
| --- | ---: | ---: | ---: | ---: |
| **All files (`src/**/*.ts`)** | **88.32** | **79.82** | **94.27** | **88.30** |
| `src/analyzers/` | 95.33 | 88.69 | 97.64 | 95.25 |
| `src/analyzers/dependencies.ts` | 96.18 | 88.81 | 95.45 | 96.10 |
| `src/action/` | 96.66 | 83.09 | 100.00 | 96.55 |
| `src/github/` | 82.03 | 77.97 | 97.67 | 82.06 |
| `src/fs/` | 78.36 | 69.23 | 94.44 | 78.27 |

`src/cli/commands/scan.ts` remains `0%` in-process because CLI tests spawn a child process.
