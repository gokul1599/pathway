# P17 Test Plan

**Scope:** Advanced QA, adversarial security testing, browser E2E expansion, live smoke tests, and synthetic performance benchmarks for Pathway (`v0.1.0` source / `v0.1.1` Action).

## Planned Test Suites

1. **Phase B — Filesystem & Scanner Security** (`tests/integration/p17-fs-security.test.ts`): path validation, traversal/sibling-prefix blocking, unicode/space paths, symlink/junction escapes, synthetic secret marker sweep across JSON & terminal reports, empty/single-file/deep/binary/ignored repos.
2. **Phase C — Manifest & Technology Matrix** (`tests/integration/p17-tech-matrix.test.ts`): Vue + `pnpm`, Angular + `Bun`, Django, Flask, malformed `scripts`/empty `package.json`, Java (`pom.xml`, `build.gradle`, `build.gradle.kts`), Cargo workspace, malformed `go.mod`, and all 10 extension-only languages.
3. **Phase D — README Adversarial Testing** (`tests/unit/p17-readme-adversarial.test.ts`): malicious command non-execution canary proof, HTML/Markdown injection, empty/unicode/anchor/external/missing links, very long README.
4. **Phase E — Remote GitHub Adversarial Testing** (`tests/unit/p17-github-adversarial.test.ts`): 13 invalid URL classes, normalization, cross-host redirect rejection, token non-leakage on 401/403, wrong content-type, malformed JSON, chunked oversized response, 502/503 retries, `maxRequests` cap, 429 handling.
5. **Phase F — Built CLI Edge Cases** (`tests/integration/p17-cli-edge.test.ts`): unicode/space JSON purity, stderr error routing, non-zero exits, cwd default target, unknown subcommand rejection.
6. **Phase G — GitHub Action Adversarial Testing** (`tests/unit/p17-action-adversarial.test.ts`): readiness thresholds (`0, 1, 59, 60, 99, 100`), `never`/`warning`/`error`/`readiness-score` policies, invalid inputs, missing `GITHUB_WORKSPACE`, output delimiter & Markdown injection sanitization, `write-summary: false` + preserved outputs on policy failure.
7. **Phase H — Dashboard API Adversarial Testing** (`apps/dashboard/tests/p17-api-adversarial.test.ts`): `4096 + 1` byte boundary, malformed schema fields with zero stack/path leaks, concurrency limit acquire/release, per-client rate limiting.
8. **Phase I — Extended Playwright E2E** (`apps/dashboard/e2e/p17-extended.spec.ts`): corrupt `localStorage` recovery, `1024x768` & `1920x1080` overflow checks, keyboard focus navigation.
9. **Phase J — Live Public Repo Smoke Tests**: read-only, zero-token scans of `sindresorhus/is`, `colinhacks/zod`, `fastapi/fastapi`, `BurntSushi/ripgrep`, `gin-gonic/gin`.
10. **Phase L — Synthetic Performance Benchmarks**: `100`, `1,000`, `5,000`, and `10,000` files in isolated temp dirs.

## Explicitly Deferred / Blocked

- Cross-platform macOS/Linux matrix execution: local host is Windows (`win32`, Node `v24.19.0`). Existing GitHub CI covers `ubuntu-latest`.
- V8 line/branch coverage instrumentation: `@vitest/coverage-v8` is not installed; avoided adding new devDependencies during QA-only milestone.
