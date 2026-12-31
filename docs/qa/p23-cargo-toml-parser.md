# P23 Cargo.toml Parser Report

## Root Cause (Discovered in P22)
Live scan of `BurntSushi/ripgrep` failed with:
`Malformed section header in Cargo.toml.`

The legacy line-based `parseCargoToml()` regex parser only matched single-bracket section headers (`/^\[([^\]]+)\]$/`) and threw on valid TOML array-of-tables (`[[bin]]`, `[[test]]`) and nested metadata arrays.

## Fix Implemented (`src/analyzers/dependencies.ts`)
- Replaced the custom regex parser with the already-installed **`smol-toml@1.9.1`** (zero new dependencies).
- Extracts `[dependencies]` and `[target.<spec>.dependencies]` into `dependencies`.
- Extracts `[dev-dependencies]`, `[build-dependencies]`, `[target.<spec>.dev-dependencies]`, and `[target.<spec>.build-dependencies]` into `devDependencies`.
- Supports version strings, inline tables, git/path/registry tables, and renamed dependency aliases without echoing URLs or credentials.
- Updated `ManifestSummary.parseMode` to `'toml'` for both `pyproject.toml` and `Cargo.toml` (keeping `'basic-toml-sections'` in the union for backward compatibility).
- Wraps TOML syntax errors in a safe generic `InvalidMetadataFileError('Invalid TOML syntax in Cargo.toml.')` with `dependencyCount = 0` and `devDependencyCount = 0`.
