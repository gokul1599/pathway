# P30.1 Ground-Truth Verification Methodology

> **Important:** The 25-repository benchmark (`benchmarks/p30-gold-benchmark.json`) is a **manually curated sample** across Python, TypeScript/JavaScript, Go, Rust, and Java. It is **not** statistically representative of all GitHub repositories.

## Rules for Adding or Updating Entries
1. **Immutable SHA required:** Every repository must be pinned to a full 40-hex commit SHA (`git rev-parse` or GitHub API commit resolution). Floating branch names (`main`, `master`) are rejected by `validateBenchmarkDefinition()`.
2. **Never weaken scanner security:** Repositories blocked by intentional guards (e.g., `vercel/next.js` > 5 MB response cap, `junit-team/junit5` HTTP 301 redirect) belong in `securityRegressionCases`, **not** removed or bypassed.
3. **Never tune ground truth to hide bugs:** Only correct an expected value after independently inspecting the pinned tree/manifest and recording the exact `evidence` entry (`field`, `path`, `type`, `note`).
4. **No duplicates:** Repository slugs are checked case-insensitively.
5. **Preserve history:** Keep `docs/accuracy/p30-benchmark-report.md` untouched as historical baseline evidence; write updated runs to `docs/accuracy/p30-1-benchmark-report.md` and `benchmarks/p30-1-results.json`.

## Running the Benchmark
```bash
npm run build
node scripts/run-accuracy-benchmark.mjs --json-out benchmarks/p30-1-results.json --md-out docs/accuracy/p30-1-benchmark-report.md
```
Optional `GITHUB_TOKEN` (env var only — never logged) avoids unauthenticated `60 req/hr` rate limits. The script exits **non-zero** if any repository fails to scan or has an unexpected mismatch.
