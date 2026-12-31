# P24 Public Report Contract Compatibility

## `schemaVersion`: `1.0.0` (Retained)
All P24 changes (`primaryLanguage`, `primaryLanguageBasis`, `primaryLanguageNote`, `workspace`, `workspaceContext`) are **strictly optional and additive**. Existing consumers reading `ScanReport` continue to work without modification.

## `ManifestSummary.parseMode` Analysis
- In P19/P23, both `pyproject.toml` and `Cargo.toml` migrated from regex line parsing (`'basic-toml-sections'`) to **`smol-toml@1.9.1`** (`'toml'`).
- The TypeScript union retains `'basic-toml-sections'` so historical serialized reports remain type-compatible.
- The dashboard does **not** branch on `parseMode`; it treats it as informational metadata.
- **Decision:** Keep `schemaVersion: '1.0.0'`, document `'toml'` vs `'basic-toml-sections'` as informational parser provenance, and proceed with patch release **`v0.1.4`** rather than a breaking major version bump.
