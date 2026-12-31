# P17 Coverage Report

## Instrumentation Status

- **Vitest V8 coverage (`@vitest/coverage-v8`):** **Not installed / not configured** in root or dashboard `package.json`.
- Per P17 dependency discipline, no new coverage package was added without explicit justification.
- Therefore, exact statement/branch/function/line percentages are **not reported** here (marked honestly as unavailable).

## Qualitative Security & Critical-Branch Coverage

| Critical Area | Covered By | Status |
| --- | --- | --- |
| Path validation & traversal | `guard.test.ts`, `p17-fs-security.test.ts` | Covered (empty, whitespace, null byte, nonexistent, file-as-root, sibling prefix, nested `../`, unicode/spaces) |
| Symlink / junction escapes | `walker.test.ts`, `reader.test.ts`, `p17-fs-security.test.ts` | Covered (directory junctions on Windows; file symlinks require elevation/dev mode on Windows and are covered on Ubuntu CI) |
| Sensitive file filtering | `guard.test.ts`, `p17-fs-security.test.ts` | Covered (11 synthetic markers verified absent from JSON and terminal outputs) |
| README untrusted input | `onboarding.test.ts`, `p17-readme-adversarial.test.ts` | Covered (command non-execution canary, HTML/Markdown escaping, very long README) |
| GitHub URL, auth, redirect, retry, bounds | `github.test.ts`, `p17-github-adversarial.test.ts` | Covered (13 invalid URL classes, cross-host redirect block, 401/403 token isolation, 429, 502/503 retries, chunked size cap, `maxRequests`) |
| Action policy & output sanitization | `action.test.ts`, `p17-action-adversarial.test.ts` | Covered (`0/1/59/60/99/100` thresholds, all 4 policies, randomized heredoc delimiter, `escapeMarkdown`, `write-summary: false`) |
| Dashboard API hardening & error hygiene | `api.test.ts`, `hardening.test.ts`, `p17-api-adversarial.test.ts` | Covered (`4096+1` byte 413, `TRUST_PROXY`, Content-Type 415, concurrency limiter, per-client rate limit, no stack/path leaks) |
| Browser E2E & viewports | `dashboard.spec.ts`, `p17-extended.spec.ts` | Covered (`320x640` through `1920x1080`, corrupt/unavailable `localStorage`, keyboard focus, error wiring, cancel, expand/collapse) |

## Recommendation

If formal branch-coverage thresholds are desired for `v0.2.0`, add `@vitest/coverage-v8` as a `devDependency` matching the installed `vitest` version (`4.1.12`) and enforce coverage on `src/fs/`, `src/github/`, and `src/action/`.
