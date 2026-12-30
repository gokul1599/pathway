# Pathway — Dependency Security Review (Milestone 1)

**Date:** 2026-12-30  
**Scope:** Milestone 1 dev dependency tree (`package.json`, `package-lock.json`)  
**Runtime dependencies in Milestone 1:** None (0 third-party runtime dependencies)

---

## 1. Original Vulnerability Findings

Running `npm audit` and `npm audit --json` on the initial Milestone 1 install reported **3 vulnerabilities (1 moderate, 2 critical)**, all within `devDependencies` rooted at `vitest@3.2.7`.

| Package | Installed Version | Relationship | Severity | Advisory / CWE | Description | Vulnerable Range | Patched / Resolution |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `@vitest/mocker` | `3.2.7` | Transitive (`vitest` → `@vitest/mocker`) | Moderate | [GHSA-82fw-gwwq-j7x9](https://github.com/advisories/GHSA-82fw-gwwq-j7x9) (CWE-22, CVSS 5.9) | Path Traversal / Arbitrary File Read via `@vitest/mocker` Redirect Mock | `>=2.1.0 <4.1.11` | `>=4.1.11` |
| `@vitest/mocker` | `3.2.7` | Transitive (`vitest` → `@vitest/mocker`) | Moderate | [GHSA-qxg6-89mg-rqv8](https://github.com/advisories/GHSA-qxg6-89mg-rqv8) (CWE-94, CWE-116, CWE-306, CVSS 4.7) | Code injection via unauthenticated manual mock registration | `>=2.1.0-beta.7 <4.1.12` | `>=4.1.12` |
| `tinypool` | `1.1.1` | Transitive (`vitest` → `tinypool`) | Critical | [GHSA-5gmw-xhrv-c9v3](https://github.com/advisories/GHSA-5gmw-xhrv-c9v3) (CWE-1321) | Prototype Pollution gadget in worker options leads to Remote Code Execution | `<=2.1.0` | `>=2.1.2` (or removed) |
| `tinypool` | `1.1.1` | Transitive (`vitest` → `tinypool`) | Critical | [GHSA-85c8-ppgw-ccpr](https://github.com/advisories/GHSA-85c8-ppgw-ccpr) (CWE-94, CWE-1321) | Prototype Pollution Gadget to RCE in `run()` options | `<2.1.2` | `>=2.1.2` (or removed) |
| `vitest` | `3.2.7` | Direct (`devDependencies`) | Critical (rolled up) | [GHSA-82fw-gwwq-j7x9](https://github.com/advisories/GHSA-82fw-gwwq-j7x9) + transitive `@vitest/mocker`, `tinypool` | Affected directly and via transitive dependencies | `0.0.95 - 4.1.10` | `>=4.1.12` |

### Dependency Paths

- `pathway` → `vitest@3.2.7` (direct devDependency)
- `pathway` → `vitest@3.2.7` → `@vitest/mocker@3.2.7`
- `pathway` → `vitest@3.2.7` → `tinypool@1.1.1`

---

## 2. Remediation Decision & Changes Made

- **Why a `3.x` update was not possible:** `vitest@3.2.7` is the final `3.x` release on npm. No non-major `3.x` patch exists for these advisories.
- **Why `npm audit fix --force` was not used:** `npm audit fix --force` would have jumped two major versions to `vitest@5.1.2`, which requires `node: ^22.12.0 || ^24.0.0 || >=26.0.0` and drops Node.js `20.x` support declared in Pathway's `package.json` (`>=20.0.0`).
- **Why `overrides` were not added:** Forcing `tinypool` or `@vitest/mocker` overrides under `vitest@3.2.7` would risk runtime incompatibility with Vitest internals.
- **Chosen fix:** Upgraded `vitest` explicitly to `^4.1.12` in `package.json`:
  - Preserves Node.js engine compatibility (`^20.0.0 || ^22.0.0 || >=24.0.0`).
  - Upgrades `@vitest/mocker` to `4.1.12`, resolving both moderate advisories.
  - Removes `tinypool` from the dependency tree, eliminating both critical advisories.
  - Requires no changes to `tsconfig.json`, `vitest.config.ts`, scanner source code, or tests.

### Updated Package Versions

| Package | Before | After |
| --- | --- | --- |
| `vitest` | `3.2.7` (`^3.1.0`) | `4.1.12` (`^4.1.12`) |
| `@vitest/mocker` | `3.2.7` | `4.1.12` |
| `tinypool` | `1.1.1` | Removed |
| `vite` | `7.3.8` | `8.4.6` |
| `typescript` | `5.9.3` | `5.9.3` (unchanged) |
| `@types/node` | `22.20.8` | `22.20.8` (unchanged) |

---

## 3. Regression Verification

All checks passed with exit code `0`:

- `npm run typecheck` — Passed (`tsc -p tsconfig.json --noEmit`)
- `npm run build` — Passed (`tsc -p tsconfig.json`)
- `npm test` — Passed (`3` test files, `36/36` tests passed in `1.24s`)
- `npm audit` — `found 0 vulnerabilities`

---

## 4. Remaining Risks & Notes

- **No unresolved `npm audit` advisories** remain at the time of this review (`found 0 vulnerabilities`, 49 packages audited).
- **Major-version bump acknowledged:** Upgrading `vitest` from `3.x` to `4.x` is a major-version bump of a dev-only test runner. It was chosen specifically because `3.2.7` had no patched `3.x` release and `4.1.12` preserves Node `20.x` support while passing all existing tests and configs without modification.
- **Ongoing hygiene:** Re-run `npm audit` whenever new dependencies (e.g., Commander.js, GitHub API client, Next.js) are introduced in future milestones.
