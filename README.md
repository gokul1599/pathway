# Pathway

**Mission:** Every repository has a path. Help developers find theirs.

Pathway is an open-source developer onboarding and repository intelligence platform designed to help developers understand unfamiliar repositories, inspect setup expectations safely, and explore how to contribute.

## Status

**Milestone 4 — GitHub Actions Integration** (complete).

> Note: Pathway has not yet been published as a tagged release or listed on the GitHub Marketplace. Example workflows below use `@v1` as a placeholder — substitute a real published release tag or verified commit SHA once available.

## Capabilities

| Capability | CLI | GitHub Action |
| --- | --- | --- |
| Safe read-only filesystem scanning | Yes | Yes |
| Structure, language, framework, dependency analysis | Yes | Yes |
| Documentation & README static verification | Yes | Yes |
| Setup intelligence & contribution guidance | Yes | Yes |
| Beginner roadmap & explainable readiness score | Yes | Yes |
| Terminal & JSON reports | Yes | Yes (JSON saved to `RUNNER_TEMP`) |
| GitHub Step Summary Markdown report | — | Yes |
| Configurable CI failure policies | — | Yes |

## Installation & Development

Requires **Node.js >= 20.0.0** (GitHub Action runtime uses `node24`).

```bash
npm install
npm run typecheck
npm run build
npm run build:action
npm test
```

## CLI Usage

Build the project first (`npm run build`), then run via `node dist/cli/index.js` (or `pathway` if linked/installed):

```bash
# Scan the current directory
node dist/cli/index.js scan .

# Machine-readable JSON output
node dist/cli/index.js scan . --json

# Override scan limits (clamped to system safety ceilings)
node dist/cli/index.js scan . --max-files 5000 --max-depth 10

# Print CLI version (derived from Pathway's package.json)
node dist/cli/index.js --version
```

## GitHub Actions Integration

### Example Consumer Workflow

Save as `.github/workflows/pathway.yml` in a consumer repository (replace `@v1` with a real published release tag or verified full-length commit SHA once released):

```yaml
name: Pathway Onboarding Check

on:
  push:
    branches: [main]
  pull_request:

permissions:
  contents: read

jobs:
  onboarding:
    runs-on: ubuntu-latest
    steps:
      - name: Check out repository
        uses: actions/checkout@v4

      - name: Run Pathway
        id: pathway
        uses: gokul1599/pathway@v1 # Replace with a real published release/SHA once available
        with:
          scan-path: '.'
          fail-on: 'never' # Or 'readiness-score' to enforce a minimum score
          min-readiness-score: '60'
          write-summary: 'true'

      - name: Display outputs
        run: |
          echo "Readiness score: ${{ steps.pathway.outputs.readiness-score }}"
          echo "Findings count: ${{ steps.pathway.outputs.findings-count }}"
          echo "JSON report path: ${{ steps.pathway.outputs.report-path }}"
```

### Action Inputs

| Input | Default | Allowed Values / Purpose |
| --- | --- | --- |
| `scan-path` | `.` | Repository directory or subdirectory to scan (must stay inside `GITHUB_WORKSPACE`) |
| `fail-on` | `never` | `never`, `warning`, `error`, or `readiness-score` |
| `min-readiness-score` | `60` | Integer `0–100` required when `fail-on` is `readiness-score` |
| `write-summary` | `true` | `true` or `false`; controls writing to `GITHUB_STEP_SUMMARY` |

### Action Outputs

| Output | Description |
| --- | --- |
| `readiness-score` | Onboarding readiness score (`0–100`) |
| `findings-count` | Total number of findings emitted by Pathway analyzers |
| `report-path` | Path to the generated JSON `ScanReport` saved in `RUNNER_TEMP` (never inside the scanned repo) |

### Failure Policies

- **`never`** (default): Non-blocking; scan completes and reports findings without failing the step.
- **`warning`**: Fails if any finding has severity `warning`.
- **`error`**: Fails if any finding has severity `error`.
- **`readiness-score`**: Fails if `readiness-score < min-readiness-score`.

Invalid inputs and internal scanner errors always fail loudly. Reports and Step Summaries are still generated whenever a scan completes, even if the selected policy triggers a failure.

## Default Resource Limits & Safety Ceilings

| Limit | Default | Hard Ceiling |
| --- | --- | --- |
| `maxFiles` | `10,000` | `100,000` |
| `maxDepth` | `12` | `32` |
| `maxFileSizeBytes` | `256 KB` | `2 MB` |
| `maxDurationMs` | `10,000 ms` | `60,000 ms` |

## Security Boundaries

- **Read-only static inspection**: Pathway never executes repository scripts, installs packages, runs README commands, performs network requests, or uses `child_process`, `eval()`, `new Function()`, or dynamic `import()` on target repository files.
- **GitHub Actions hardening**: Requires only `contents: read`, requires no secrets, never uses `pull_request_target`, never interpolates untrusted text into shell commands, escapes untrusted text in Step Summary Markdown, uses random heredoc delimiters for `GITHUB_OUTPUT`, and saves JSON reports in `RUNNER_TEMP` instead of modifying the scanned repository.
- **No symlink traversal & path containment**: Symbolic links are skipped/rejected, and `scan-path` is constrained to canonical `GITHUB_WORKSPACE` via `path.relative`.
- **Secret exclusion & allowlisted reads**: `.env`, private keys, and credentials are never read; only allowlisted metadata files and root `README*` files are read within byte limits.

## Release & Versioning Instructions

1. Update `version` in `package.json`.
2. Run `npm run typecheck && npm run build && npm run build:action && npm test && npm audit`.
3. Commit the updated `action-dist/index.js` bundle alongside source changes.
4. Create a release tag (e.g., `v0.1.0`) and optionally move a major version tag (`v1`) only when publishing a real release.

## Current Limitations

- **Static analysis only**: Readiness scores summarize static repository evidence and do not guarantee that setup commands execute successfully.
- **TOCTOU races**: Mitigated via `lstat`, `realpath`, `O_NOFOLLOW`, and `fstat`, but userspace scanning cannot eliminate all OS-level races.
- **Lightweight manifest parsers**: `pyproject.toml` and `Cargo.toml` use section-based parsing rather than a full TOML engine.

## Planned for Future Milestones

Not yet implemented:
- GitHub REST API and remote repository scanning
- Pull request comments / Marketplace publication
- Next.js web dashboard

## License

MIT
