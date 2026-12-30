# Pathway

**Mission:** Every repository has a path. Help developers find theirs.

Pathway is an open-source developer onboarding and repository intelligence platform designed to help developers understand unfamiliar repositories, inspect setup expectations safely, and explore how to contribute.

## Status

**Milestone P7 — Preparing initial public release (`v0.1.0`).** Pathway has not yet been tagged, published to npm, or listed on the GitHub Marketplace. See [RELEASE_NOTES_v0.1.0.md](RELEASE_NOTES_v0.1.0.md) for draft release notes.

## Capabilities

| Capability | Local CLI | Remote GitHub CLI | GitHub Action | Web Dashboard |
| --- | --- | --- | --- | --- |
| Safe read-only repository scanning | Yes | Yes (no `git clone`) | Yes | Yes (via `POST /api/scan`) |
| Structure, language, framework, dependency analysis | Yes | Yes | Yes | Yes |
| Documentation & README static verification | Yes | Yes | Yes | Yes |
| Setup intelligence & contribution guidance | Yes | Yes | Yes | Yes |
| Beginner roadmap & explainable readiness score | Yes | Yes | Yes | Yes |
| Terminal & JSON reports | Yes | Yes | Yes (saved to `RUNNER_TEMP`) | Copy & download JSON |
| GitHub Step Summary Markdown report | — | — | Yes | — |
| Configurable CI failure policies | — | — | Yes | — |
| Local browser scan history (max 10) | — | — | — | Yes (`localStorage`) |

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

### Local Repository Scanning

```bash
# Scan the current directory
node dist/cli/index.js scan .

# Machine-readable JSON output
node dist/cli/index.js scan . --json

# Override scan limits (clamped to system safety ceilings)
node dist/cli/index.js scan . --max-files 5000 --max-depth 10
```

### Remote GitHub Repository Scanning (No Clone Required)

```bash
# Scan a public GitHub repository (no token required)
node dist/cli/index.js scan https://github.com/owner/repository

# Scan a specific branch, tag, or commit SHA
node dist/cli/index.js scan https://github.com/owner/repository --ref main

# JSON output
node dist/cli/index.js scan https://github.com/owner/repository --json
```

### Private Repositories & Rate Limits

Public repositories work anonymously. For private repositories or higher API rate limits, set the **`GITHUB_TOKEN`** environment variable (Pathway never accepts a `--token` CLI flag):

```powershell
$env:GITHUB_TOKEN = "github_pat_..."
node dist/cli/index.js scan https://github.com/owner/private-repo
```

**Recommended fine-grained token permissions (read-only):**
- Repository **Metadata**: Read-only
- Repository **Contents**: Read-only

No write permissions, PR permissions, or admin permissions are required.

### Partial / Truncated Scans

If GitHub truncates a recursive Git tree, Pathway falls back to bounded non-recursive subtree traversal. When any remote or local limit is reached, `source.complete` is set to `false` and structured `source.limitations` explain why.

## Remote Resource Limits

| Limit | Default |
| --- | --- |
| `maxTreeEntries` | `10,000` |
| `maxDirectoriesVisited` (fallback) | `100` |
| `maxMetadataFiles` | `20` |
| `maxFileSizeBytes` | `256 KB` |
| `maxTotalMetadataBytes` | `1 MB` |
| `maxRequests` | `120` |
| `requestTimeoutMs` | `15,000 ms` |
| `maxDurationMs` | `30,000 ms` |
| `maxResponseSizeBytes` | `5 MB` |
| `maxRetries` | `2` |

## GitHub Actions Integration

Save as `.github/workflows/pathway.yml` in a consumer repository (uses `v0.1.0` as the planned initial release target — substitute a real published tag or verified full-length commit SHA once released; never use `v1` for a `0.1.0` release):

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
        uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1

      - name: Run Pathway
        id: pathway
        uses: gokul1599/pathway@v0.1.0 # Planned initial release tag (not yet published)
        with:
          scan-path: '.'
          fail-on: 'never'
          min-readiness-score: '60'
          write-summary: 'true'

      - name: Display outputs
        run: |
          echo "Readiness score: ${{ steps.pathway.outputs.readiness-score }}"
          echo "Findings count: ${{ steps.pathway.outputs.findings-count }}"
          echo "JSON report path: ${{ steps.pathway.outputs.report-path }}"
```

## Security Guarantees

- **Read-only static inspection**: Pathway never clones target repositories, executes scripts, runs README commands, downloads full archives, or uses `child_process`, `eval()`, `new Function()`, or dynamic `import()` on target repository files.
- **Pinned API host**: Remote requests go exclusively to `https://api.github.com`. Cross-host redirects are rejected.
- **Strict URL validation**: Accepts only canonical `https://github.com/<owner>/<repository>` URLs (rejects HTTP, non-GitHub hosts, embedded credentials, unexpected ports, queries, fragments, extra path segments, malformed encoding, and traversal).
- **Allowlisted bounded reads**: Only allowlisted metadata files (`package.json`, `requirements.txt`, `pyproject.toml`, `Cargo.toml`, `go.mod`, `.nvmrc`, `.node-version`, `.python-version`, and root `README*`) are fetched or read. `.env`, private keys, credentials, symlinks, and submodules are never read or traversed.
- **Token safety**: Tokens are read only from `GITHUB_TOKEN`, never logged, never placed in URLs, and never included in errors.
- **GitHub Actions hardening**: Maintained workflow actions (`actions/checkout` v7.0.1, `actions/setup-node` v7.2.0) are pinned by full commit SHA and run on `node24`.

## Current Limitations

- **Static analysis only**: Neither local nor remote scanning proves a repository will install, build, or run successfully.
- **GitHub API rate limits**: Unauthenticated requests are subject to GitHub's lower anonymous rate limit.
- **TOCTOU races (local)**: Mitigated with `lstat`, `realpath`, `O_NOFOLLOW`, and `fstat`.
- **Lightweight manifest parsers**: `pyproject.toml` and `Cargo.toml` use section-based parsing rather than a full TOML engine.

## Web Dashboard (`apps/dashboard/`)

An isolated Next.js App Router + Tailwind CSS v4 web dashboard that calls Pathway's existing `scanGitHubRepository()` engine server-side via `POST /api/scan` — zero duplicated analyzers or scoring logic.

```bash
npm install
npm run build
npm --prefix apps/dashboard install
npm run dev:dashboard
```

Open `http://localhost:3000`. Configure optional server-side `GITHUB_TOKEN` (never `NEXT_PUBLIC_GITHUB_TOKEN`) via `apps/dashboard/.env.local` (see [apps/dashboard/.env.example](apps/dashboard/.env.example)) for private repositories or higher API rate limits.

## Planned for Future Milestones

Not yet implemented:
- Pull request comments / Marketplace publication
- AI-assisted insights
- User accounts or cloud scan storage

## Community & Governance

- [CONTRIBUTING.md](CONTRIBUTING.md) — Local setup, commands, architecture map, and PR guidelines.
- [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) — Contributor Covenant v2.1.
- [SECURITY.md](SECURITY.md) — Supported versions and responsible disclosure instructions.
- [SECURITY_DEPENDENCY_REVIEW.md](SECURITY_DEPENDENCY_REVIEW.md) — Milestone 1 dependency security audit record.
- [RELEASE_NOTES_v0.1.0.md](RELEASE_NOTES_v0.1.0.md) — Draft release notes for the planned `v0.1.0` release.

## License

MIT
