# P30.1 Gold-Standard Benchmark Report (v1.1.0)

- **Total accuracy repositories:** `25`
- **Scanned successfully:** `25/25` (`100%` coverage)
- **Scan failures:** `0`
- **Detection mismatches:** `0`
- **Gate status:** **PASS**

> Manually curated sample — not statistically representative of all GitHub repositories.

## Metrics by Field

| Field | TP | FP | FN | Precision | Recall | F1 | Exact-Match |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `primaryLanguage` | 25 | 0 | 0 | 100% | 100% | 100% | 100% |
| `packageManagers` | 22 | 0 | 0 | 100% | 100% | 100% | 100% |
| `manifests` | 28 | 0 | 0 | 100% | 100% | 100% | 100% |
| `lockfiles` | 14 | 0 | 0 | 100% | 100% | 100% | 100% |
| `frameworks` | 2 | 0 | 0 | 100% | 100% | 100% | 100% |

## Repository Results

| Repository | Pinned SHA | Status | Mismatches |
| --- | --- | --- | --- |
| `pallets/flask` | `49943b5` | PASS | None |
| `fastapi/fastapi` | `0a3e1fb` | PASS | None |
| `python-poetry/poetry` | `1f82b0c` | PASS | None |
| `psf/requests` | `c184a0a` | PASS | None |
| `encode/httpx` | `e347fb5` | PASS | None |
| `sindresorhus/is` | `ebf76d9` | PASS | None |
| `colinhacks/zod` | `43ef188` | PASS | None |
| `vitejs/vite` | `744c1c3` | PASS | None |
| `expressjs/express` | `2b40687` | PASS | None |
| `vuejs/core` | `1d11d9d` | PASS | None |
| `sveltejs/svelte` | `5c1f917` | PASS | None |
| `gin-gonic/gin` | `151065a` | PASS | None |
| `cli/cli` | `fea3a83` | PASS | None |
| `spf13/cobra` | `7e34714` | PASS | None |
| `go-chi/chi` | `7a71d40` | PASS | None |
| `gorilla/mux` | `db9d1d0` | PASS | None |
| `BurntSushi/ripgrep` | `496a9db` | PASS | None |
| `tokio-rs/axum` | `1332785` | PASS | None |
| `serde-rs/serde` | `8efca92` | PASS | None |
| `clap-rs/clap` | `275db34` | PASS | None |
| `astral-sh/uv` | `26bb5c7` | PASS | None |
| `google/gson` | `e44a74a` | PASS | None |
| `mockito/mockito` | `660f576` | PASS | None |
| `apache/commons-lang` | `b27fdbf` | PASS | None |
| `spring-projects/spring-petclinic` | `3be767b` | PASS | None |

## Security Regression Cases (Excluded from Accuracy Counts)

- `vercel/next.js` (`bb76135`) — expected `blocked` via maxResponseSizeBytes (5 MB bounded response guard)
- `junit-team/junit5` (`2768a84`) — expected `blocked` via strict HTTP redirect rejection (301)
