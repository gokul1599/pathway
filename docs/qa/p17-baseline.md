# P17 Baseline & Test Coverage Audit

**Date:** 2026-12-31
**Branch:** `main`
**Baseline Commit:** `1f06820` (`docs: add Pathway early-adopter launch toolkit`)

## Baseline Test Execution Results

| Suite | Command | Test Files | Tests | Result | Duration |
| --- | --- | ---: | ---: | --- | ---: |
| Root core/CLI/Action/GitHub | `npm test` | 12 | 123 | 123 passed, 0 failed | 3.93s |
| Dashboard unit/API | `npm run test:dashboard` | 3 | 15 | 15 passed, 0 failed | 1.47s |
| Playwright E2E | `npm run test:e2e:dashboard` | 1 | 6 | Last run in P7 (6 passed); re-running in Phase I | — |

## Existing Test Files

- `tests/unit/guard.test.ts` (19 tests) — path validation, root containment, sensitive/ignored filtering, symlink detection
- `tests/unit/walker.test.ts` (8 tests) — iterative walk, ignored dirs, symlink skipping, depth/file/duration limits
- `tests/unit/reader.test.ts` (9 tests) — allowlist, size limits, symlink rejection, UTF-8 decoding, JSON parsing
- `tests/unit/analyzers.test.ts` (12 tests) — structure, languages, frameworks, dependencies, docs, malformed manifests
- `tests/unit/onboarding.test.ts` (8 tests) — README parsing, setup, contribution, readiness scoring
- `tests/unit/github.test.ts` (10 tests) — URL parsing, API client mocks, auth/rate limits
- `tests/unit/action.test.ts` (16 tests) — inputs, failure policies, summary escaping, output delimiters
- `tests/integration/scanner.test.ts` (13 tests) — end-to-end local scanning
- `tests/integration/onboarding.test.ts` (5 tests) — full onboarding reports on synthetic repos
- `tests/integration/cli.test.ts` (9 tests) — built CLI terminal/JSON modes and error exits
- `tests/integration/github.test.ts` (9 tests) — end-to-end remote scanning with mocked fetch
- `tests/integration/action.test.ts` (5 tests) — action runner and bundled `action-dist/index.js`
- `apps/dashboard/tests/api.test.ts` (6 tests) — `/api/scan` validation, rate limit, error mapping
- `apps/dashboard/tests/hardening.test.ts` (7 tests) — `TRUST_PROXY`, streaming body limit, content-type enforcement
- `apps/dashboard/tests/history.test.ts` (2 tests) — localStorage persistence
- `apps/dashboard/e2e/dashboard.spec.ts` (6 tests) — core dashboard flows

## Coverage Matrix

| Module | Current coverage | Identified gap | New tests required | Priority |
| --- | --- | --- | --- | --- |
| `src/fs/guard.ts`, `walker.ts`, `reader.ts` | Good core path/symlink/allowlist tests | Whitespace paths, unicode/spaces, sibling prefix, broken/circular symlinks, synthetic secret-leak sweep across full JSON + terminal report, empty/single-file/binary/deep repos | Dedicated adversarial filesystem security test suite | High |
| `src/analyzers/languages.ts`, `dependencies.ts` | Covers TS/JS/Next.js/React/Express/Python/Rust/Go & malformed manifests | Solo fixtures for Vue, Angular, Django, Flask, `pnpm`, `Bun`, `pom.xml`, `build.gradle`, `build.gradle.kts`, and extension-only languages (`C`, `C++`, `C#`, `PHP`, `Ruby`, `Swift`, `Kotlin`, `HTML`, `CSS`, `Shell`) | Dedicated technology matrix test suite | High |
| `src/analyzers/readme.ts`, `docs.ts`, `onboarding.ts` | Basic valid/missing README checks | Malicious README command non-execution proof, HTML/Markdown injection, unicode, anchor links, missing local links, very long README | Dedicated adversarial README test suite | High |
| `src/github/url.ts`, `client.ts`, `tree.ts` | Good core URL & 401/403/404/429 tests | Encoded slashes/traversal, malformed `%`, unexpected ports, query/fragment, 502/503 retries, oversized chunked response, cross-host redirect token isolation, `Retry-After`, wrong content-type | Expanded remote GitHub adversarial suite | High |
| `src/cli/` | Basic terminal/JSON/error tests | Empty/missing arg, unicode path, path with spaces, JSON stdout contamination check, stderr-only error routing | Expanded CLI edge-case suite | Medium |
| `src/action/` | Policy & escaping unit tests | All threshold boundaries (`0,1,59,60,99,100`), missing `GITHUB_WORKSPACE`/`RUNNER_TEMP`/`GITHUB_OUTPUT`/`GITHUB_STEP_SUMMARY`, `write-summary: false`, output/delimiter injection with control chars & newlines | Expanded Action adversarial suite | High |
| `apps/dashboard/src/app/api/scan/route.ts` | P1–P4 hardening tests | Exact size limit (`4096`) vs `+1` (`4097`), chunked oversized body, extra schema fields, concurrent overload + cleanup, secret/stack non-leakage on errors | Expanded dashboard API adversarial tests | High |
| `apps/dashboard/e2e/` | 6 happy/error/mobile tests | 6 viewports (`320x640` through `1920x1080`), corrupt/unavailable `localStorage`, clipboard fallback, collapse/expand all, keyboard focus & a11y checks | Expanded Playwright E2E spec | Medium |
