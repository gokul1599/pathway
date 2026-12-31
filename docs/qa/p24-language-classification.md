# P24 Source-Aware Primary Language Classification

## Problem (P22)
`vitejs/vite` reported `JavaScript` as primary language (`1,101` files, `49.8%`) over `TypeScript` (`660` files, `29.9%`) because JavaScript files in `playground/` and `test/` directories outnumbered production TypeScript sources.

## Design (`src/analyzers/languages.ts`)
- **Raw `languages` counts and percentages remain completely unchanged** for full transparency.
- Added strictly optional, additive fields to `LanguagesSummary`:
  - `primaryLanguage?: string`
  - `primaryLanguageBasis?: 'source-directories' | 'all-files-fallback'`
  - `primaryLanguageNote?: string`
- Non-production directory segments excluded from primary-language weighting (never repo-specific):
  `tests`, `test`, `__tests__`, `__fixtures__`, `fixtures`, `fixture`, `playground`, `playgrounds`, `examples`, `example`, `docs`, `doc`, `e2e`, `bench`, `benchmarks`, `generated`, `dist`, `build`, `vendor`, `node_modules`.
- **Safe fallback:** Uses source-directory counts only when `totalSourceFiles >= 3` and `totalSourceFiles / totalRecognizedFiles >= 0.1`; otherwise falls back to raw file counts (`basis: 'all-files-fallback'`).

## Live Validation (`vitejs/vite`)
- **Raw counts:** `JavaScript: 1,101 (49.8%)`, `TypeScript: 660 (29.9%)`
- **Before (P22):** `JavaScript` (implicit raw top)
- **After (P24):** **`TypeScript`** (`basis: "source-directories"`, `276` source files outside test/fixture/playground/docs directories)
- **Note emitted:** `Primary language "TypeScript" derived from 276 source file(s), excluding test/fixture/playground/docs directories (raw file count is led by "JavaScript").`
