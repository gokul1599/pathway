# P18 Python `uv` & PEP 621 Detection Report

## Original P17 Warning
Live scan of `https://github.com/fastapi/fastapi` reported `primaryLanguage: "Python"` and `packageManager: "none"`.

## Root Cause (Verified Live)
1. `src/analyzers/dependencies.ts` did not include `uv.lock` in `LOCKFILE_TO_MANAGER` and did not check `[tool.uv]` or `[project]` / `[project.optional-dependencies]`.
2. More critically, `parsePyprojectToml()` only accepted single-bracket table headers (`/^\[([^\]]+)\]$/`) and threw `InvalidMetadataFileError("Malformed section header in pyproject.toml.")` on valid TOML array-of-tables headers (`[[tool.mypy.overrides]]` at lines 235, 240, 245 of FastAPI's `pyproject.toml`). Because it threw before registering any manager, `packageManagers` ended up empty (`[]`).

## Implementation Changes
- Added `{ file: 'uv.lock', manager: 'uv', ecosystem: 'python' }` to `LOCKFILE_TO_MANAGER`.
- Added optional, backward-compatible `metadataStandards?: readonly string[]` and `ambiguousPythonPackageManagers?: boolean` fields to `DependenciesSummary`.
- Updated `parsePyprojectToml()` to accept valid TOML array-of-tables (`[[...]]`) and trailing comments on section headers, while continuing to reject malformed headers and unclosed arrays.
- Separated PEP 621 (`[project]`, `[project.*]`) metadata-standard detection from package-manager detection — plain PEP 621 repos are **never** labeled as `uv`.
- Parsed `[project.optional-dependencies]` entries into `devDeps`.
- Emitted `deps-ambiguous-python-package-manager` warning when conflicting Python managers (e.g. `uv` and `Poetry`) are both present.

## Regression Fixtures Added
- `tests/integration/p18-python-detection.test.ts` (5 tests):
  1. `uv.lock` + PEP 621 `[project]` & `[project.optional-dependencies]`
  2. Explicit `[tool.uv]` without a lockfile
  3. Plain PEP 621 `[project]` with `[[tool.mypy.overrides]]` (not labeled `uv`)
  4. Conflicting `uv` + `Poetry` indicators
  5. Malformed unclosed array + bare Python repo with no manifest

## Live Public Repository Validation (Zero Token, Read-Only)

| Repository | Python Detection | Metadata Standard | Package Manager | Lockfile | Dependencies | Parse Error | Scan |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `fastapi/fastapi` | Python | `PEP 621` | `uv` | `uv.lock` | 7 deps, 4 dev | None | PASS |
| `pallets/flask` | Python | — | `uv` | `uv.lock` | 0 (parse error) | `Malformed section header in pyproject.toml.` | PASS (partial) |
| `astral-sh/uv` | Rust (primary) | `PEP 621` | `Cargo`, `uv` | `Cargo.lock`, `uv.lock` | 0 | None | PASS |
| `python-poetry/poetry` | Python | `PEP 621` | `Poetry` | `poetry.lock` | 3 deps, 0 dev | None | PASS |
| `psf/requests` | Python | `PEP 621` | `pip` | None | 4 deps, 2 dev | None | PASS |

### Remaining Limitation
`pallets/flask`'s `pyproject.toml` still triggered `Malformed section header in pyproject.toml.` — a line-level parser edge case outside `[project]` (likely a multiline array or inline bracket construct). Follow-up inspection was deferred after hitting GitHub's unauthenticated rate limit (`remaining: 0`).
