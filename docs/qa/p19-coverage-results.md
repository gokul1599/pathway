# P19 V8 Coverage Results

**Provider:** `@vitest/coverage-v8@4.1.12`
**Command:** `npm run test:coverage` (`20/20` files, `185/185` tests passed, `8.84s`)

## Comparison vs. P18 Baseline

| Scope | P18 Stmts | P19 Stmts | P18 Branch | P19 Branch | P18 Funcs | P19 Funcs | P18 Lines | P19 Lines |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **All files** | 88.02% | **88.37%** | 79.68% | **79.98%** | 94.17% | **94.24%** | 87.99% | **88.34%** |
| `src/analyzers/` | 94.60% | **95.43%** | 88.12% | **88.94%** | 97.56% | **97.61%** | 94.50% | **95.35%** |
| `src/analyzers/dependencies.ts` | 93.22% | **96.59%** | 86.36% | **90.00%** | 94.73% | **95.23%** | 93.08% | **96.52%** |
| `src/action/` | 96.66% | 96.66% | 83.09% | 83.09% | 100.00% | 100.00% | 96.55% | 96.55% |
| `src/github/` | 82.03% | 82.03% | 77.97% | 77.97% | 97.67% | 97.67% | 82.06% | 82.06% |
| `src/fs/` | 78.36% | 78.36% | 69.23% | 69.23% | 94.44% | 94.44% | 78.27% | 78.27% |

`src/cli/commands/scan.ts` remains `0%` in-process because CLI tests spawn a child process.
