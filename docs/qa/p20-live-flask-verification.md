# P20 Live Flask Verification & Python Compatibility

**Starting Canonical Commit:** `1babbf4a1211849a0c79181aef77c790d76e55fc` (P19)
**GitHub API Access:** Authenticated via `gh` keyring (`limit: 5000`, `remaining: 5000` before scans; token passed in-memory via `GITHUB_TOKEN`, never logged or displayed).

## Live Remote Scanner Results (`scanGitHubRepository`)

| Repository | Primary Language | Package Manager | Metadata Standard | Lockfile | Deps / DevDeps | Parse Error | Files Scanned | Requests |
| --- | --- | --- | --- | --- | --- | --- | ---: | ---: |
| `pallets/flask` | Python | `uv` | `PEP 621` | `uv.lock` | `6` / `2` | None | 235 | 5 |
| `fastapi/fastapi` | Python | `uv` | `PEP 621` | `uv.lock` | `7` / `15` | None | 3,319 | 6 |
| `python-poetry/poetry` | Python | `Poetry` | `PEP 621` | `poetry.lock` | `20` / `0` | None | 1,017 | 5 |
| `psf/requests` | Python | `pip` | `PEP 621` | None | `4` / `2` | None | 121 | 5 |

## Comparison: Live `pallets/flask` vs. Local Fixture
- **Live dependencies:** `["blinker", "click", "itsdangerous", "jinja2", "markupsafe", "werkzeug"]` (`6`)
- **Local fixture dependencies:** `["blinker", "click", "itsdangerous", "jinja2", "markupsafe", "werkzeug"]` (`6`)
- **Live dev/optional dependencies:** `["asgiref", "python-dotenv"]` (`2`)
- **Local fixture dev/optional dependencies:** `["asgiref", "python-dotenv"]` (`2`)
- **Result:** Exact 100% match — the P18 `Malformed section header in pyproject.toml.` failure is completely resolved.
- **Note on `python-poetry/poetry`:** Upgrading from the custom regex parser (3 deps in P18) to `smol-toml@1.9.1` accurately recovered all `20` runtime dependencies.
- **Note on `psf/requests`:** Correctly classified as `pip` with `PEP 621` — **not** falsely labeled `uv`.
