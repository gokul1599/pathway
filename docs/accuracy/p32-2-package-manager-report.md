# P30.1.2 Gold-Standard Benchmark Report (v2.0.0)

## Provenance

- **Scanner implementation revision:** `5d7d757fdaa62cc929d0b21df5040d748a009161`
- **Benchmark runner revision:** `d866ef35f6afbe6dadac8f3f8a5c40154534166c`
- **Repository HEAD revision:** `036f7bcf44447fc48ddb28bda859fd30c91e04e4`
- **Benchmark definition version:** `2.0.0`
- **Run timestamp:** `2027-01-01T14:17:06.456Z`

## Summary

- **Total accuracy repositories:** `25`
- **API scan success (did not throw):** `25/25`
- **Complete scans (included in metrics):** `25/25` (`100%` complete-scan coverage)
- **Incomplete scans (excluded from metrics):** `0`
- **Scan errors:** `0`
- **Detection mismatches (field-level / repos):** `0` / `0`
- **Evaluated fields:** `packageManagers`
- **Skipped fields (NOT evaluated or reported as passing):** `primaryLanguage, manifests, lockfiles, frameworks`
- **Gate status:** **PASS**

> Manually curated sample — not statistically representative of all GitHub repositories. Incomplete scans are excluded from accuracy metrics and always fail the quality gate.

## Metrics by Field (Complete Scans Only)

| Field | TP | FP | FN | Precision | Recall | F1 | Exact-Match | Support Note |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| `packageManagers` | 25 | 0 | 0 | 100% | 100% | 100% | 100% | 25 complete repos |

> Do not claim generalized framework accuracy beyond the positive-example support count listed above.

## Repository Results

| Repository | Pinned SHA | Entries | Status | Details |
| --- | --- | ---: | --- | --- |
| `pallets/flask` | `49943b5` | 286 | PASS | None |
| `fastapi/fastapi` | `0a3e1fb` | 3760 | PASS | None |
| `python-poetry/poetry` | `1f82b0c` | 1366 | PASS | None |
| `psf/requests` | `c184a0a` | 144 | PASS | None |
| `encode/httpx` | `e347fb5` | 140 | PASS | None |
| `sindresorhus/is` | `ebf76d9` | 21 | PASS | None |
| `colinhacks/zod` | `43ef188` | 826 | PASS | None |
| `vitejs/vite` | `744c1c3` | 4042 | PASS | None |
| `expressjs/express` | `2b40687` | 292 | PASS | None |
| `vuejs/pinia` | `2c2bb54` | 417 | PASS | None |
| `vercel/commerce` | `f7521d5` | 99 | PASS | None |
| `gin-gonic/gin` | `151065a` | 152 | PASS | None |
| `cli/cli` | `fea3a83` | 2225 | PASS | None |
| `spf13/cobra` | `7e34714` | 76 | PASS | None |
| `go-chi/chi` | `7a71d40` | 134 | PASS | None |
| `gorilla/mux` | `db9d1d0` | 29 | PASS | None |
| `BurntSushi/ripgrep` | `496a9db` | 289 | PASS | None |
| `tokio-rs/axum` | `1332785` | 689 | PASS | None |
| `serde-rs/serde` | `8efca92` | 393 | PASS | None |
| `clap-rs/clap` | `275db34` | 727 | PASS | None |
| `astral-sh/uv` | `26bb5c7` | 2416 | PASS | None |
| `google/gson` | `e44a74a` | 442 | PASS | None |
| `mockito/mockito` | `660f576` | 1581 | PASS | None |
| `apache/commons-lang` | `b27fdbf` | 831 | PASS | None |
| `spring-projects/spring-petclinic` | `3be767b` | 183 | PASS | None |

## Security Regression Cases (Excluded from Accuracy Counts)

| Repository | Pinned SHA | Expected | Execution Status | Deterministic Coverage | Observed Outcome |
| --- | --- | --- | --- | --- | --- |
| `vercel/next.js` | `bb76135` | `blocked` | `not-executed` | `unit-tested` | not-executed (Run with --run-regressions to execute live pinned-repository checks.) |
| `junit-team/junit5` | `2768a84` | `blocked` | `not-executed` | `unit-tested` | not-executed (Run with --run-regressions to execute live pinned-repository checks.) |

## Completeness Regression Cases (Excluded from Accuracy Counts)

| Repository | Pinned SHA | Expected | Execution Status | Deterministic Coverage | Observed Outcome |
| --- | --- | --- | --- | --- | --- |
| `sveltejs/svelte` | `5c1f917` | `incomplete` (`max_tree_entries`) | `not-executed` | `mocked-integration` | not-executed (Run with --run-regressions to execute live pinned-repository checks.) |
