# P19 Python Compatibility Report

## Local Regression Fixtures (`tests/fixtures/python-flask-style/` & `p18`/`p19` tests)

| Fixture | Package Manager | Metadata Standard | Lockfile | Deps / DevDeps | Parse Error |
| --- | --- | --- | --- | --- | --- |
| Flask-style (`python-flask-style`) | `uv` | `PEP 621` | `uv.lock` | `6` / `2` | None |
| Poetry + `[[tool.poetry.source]]` | `Poetry` | — | `poetry.lock` | `2` / `2` | None |
| PEP 508 VCS URL secret test | `pip` | `PEP 621` | — | `1` / `0` | None (secret skipped) |
| FastAPI-style `uv` (P18 test) | `uv` | `PEP 621` | `uv.lock` | `2` / `2` | None |
| Plain PEP 621 + `[[tool.mypy.overrides]]` | `pip` | `PEP 621` | — | `1` / `0` | None |
| Conflicting `uv` + `Poetry` | `Poetry`, `uv` | — | `poetry.lock`, `uv.lock` | — | Conflict warning emitted |
| Bare Python repo | `[]` | None | — | `0` / `0` | None |

## Live Repository Status
- **Not re-run in P19:** GitHub's unauthenticated API rate limit remained exhausted (`status: 403`, `x-ratelimit-remaining: 0`) from P18 verification. We did **not** repeatedly retry or claim a live P19 Flask re-scan passed.
- **Last live verified results (P18):** `fastapi/fastapi` (`uv`, `PEP 621`, `7`/`4`, `parseError: null`), `astral-sh/uv` (`Cargo`, `uv`, `PEP 621`), `python-poetry/poetry` (`Poetry`, `PEP 621`), `psf/requests` (`pip`, `PEP 621`).
