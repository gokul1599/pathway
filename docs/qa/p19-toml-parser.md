# P19 TOML Parser Reliability Report

## Original Defect (P18)
`pallets/flask`'s `pyproject.toml` failed in the custom line-based `parsePyprojectToml()` parser with:
`Malformed section header in pyproject.toml.`

Root cause: the custom parser treated any line starting with `[` (outside its tracked `[project]` arrays) as a TOML section header, which breaks on valid nested arrays (e.g., tox `commands = [["pytest", ...]]`), multiline values, and array-of-tables constructs.

## Architectural Decision: `smol-toml@1.9.1`
Instead of expanding fragile regular expressions, we adopted **`smol-toml@1.9.1`** (pinned exact):
- **TOML 1.0 compliant** parser.
- **Zero transitive dependencies** (`140 KB` unpacked).
- **BSD-3-Clause** license, Node `>=18`, native TypeScript types, ESM-compatible.
- Bundles cleanly into `action-dist/index.js` via `esbuild`.
- `npm audit`: **`0 vulnerabilities`**.

## Security Hygiene
- Parser syntax errors are caught and rethrown as a safe generic `InvalidMetadataFileError('Invalid TOML syntax in pyproject.toml.')` — raw source lines, private index URLs, and credentials are never echoed.
- PEP 508 URL/VCS references containing `://` or `@` are skipped so embedded credentials cannot leak into `dependencies` or `devDependencies`.

## Valid Constructs Verified (`tests/integration/p19-toml-parser.test.ts`)
- Standard tables (`[project]`), array-of-tables (`[[tool.mypy.overrides]]`, `[[tool.poetry.source]]`)
- Nested multiline arrays (tox `commands = [[...]]`), inline tables, empty arrays
- Single-quoted & triple-quoted multiline strings containing `[` and `]`
- Comments on section headers and inside multiline arrays
- Escaped characters & Unicode values
- PEP 621 `[project.optional-dependencies]`, Poetry groups, `[tool.uv]`

## Malformed TOML Rejection Verified (9 Cases)
Unclosed array, unclosed inline table, invalid section header, duplicate keys, invalid string termination, invalid escape sequence, malformed array-of-tables, invalid Unicode escape, and invalid table redefinition — all produce `Invalid TOML syntax in pyproject.toml.`, `dependencyCount: 0`, and leak zero synthetic secret markers.
