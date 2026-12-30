# Contributing to Pathway

Thank you for your interest in contributing to **Pathway**! Pathway is an open-source developer onboarding and repository intelligence platform built to help developers understand unfamiliar repositories safely.

## Code of Conduct

Please review and follow our [Code of Conduct](CODE_OF_CONDUCT.md) in all project interactions.

## Prerequisites

- **Node.js `>= 20.0.0`** (CI and the GitHub Action runtime use Node.js `24`)
- **npm** (bundled with Node.js)
- **Git**

## Local Setup

1. Fork [gokul1599/pathway](https://github.com/gokul1599/pathway) on GitHub and clone your fork:

```bash
git clone https://github.com/<your-username>/pathway.git
cd pathway
```

2. Install root dependencies:

```bash
npm install
```

3. Build the core library and CLI:

```bash
npm run build
```

4. (Optional) Install dashboard dependencies if working on the web dashboard:

```bash
npm --prefix apps/dashboard install
```

## Project Architecture

```text
src/
  core/        # Shared types, limits/constants, typed errors, local scanner orchestrator
  fs/          # Security guard, iterative non-symlink walker, bounded metadata reader
  analyzers/   # Structure, languages, dependencies, docs, README, setup, contribution, onboarding
  github/      # Strict URL parser, read-only GitHub API client, tree discovery, remote reader
  cli/         # Commander.js CLI (`pathway scan`) and terminal/JSON formatters
  action/      # Standalone GitHub Action entrypoint, input validation, policy, summary escaping
scripts/
  build-action.mjs  # esbuild bundler producing action-dist/index.js
apps/dashboard/     # Isolated Next.js App Router web dashboard reusing compiled dist/ modules
tests/              # Root unit, integration, and synthetic fixture tests
```

## Development Commands

All commands below exist in the root [package.json](package.json):

| Task | Command |
| --- | --- |
| Typecheck core/CLI/Action | `npm run typecheck` |
| Build core/CLI (`dist/`) | `npm run build` |
| Build GitHub Action bundle (`action-dist/index.js`) | `npm run build:action` |
| Run root unit & integration tests | `npm test` |
| Watch root tests | `npm run test:watch` |
| Run dashboard dev server (`http://localhost:3000`) | `npm run dev:dashboard` |
| Typecheck dashboard | `npm run typecheck:dashboard` |
| Run dashboard unit & API tests | `npm run test:dashboard` |
| Build core + dashboard production bundle | `npm run build:dashboard` |
| Run dashboard Playwright E2E tests | `npm run test:e2e:dashboard` |

### Running the CLI Locally

```bash
npm run build
node dist/cli/index.js scan .
node dist/cli/index.js scan https://github.com/owner/repository --json
```

### Running Playwright E2E Tests

Install Chromium once if not already installed:

```bash
npm --prefix apps/dashboard exec playwright install chromium
npm run build:dashboard
npm run test:e2e:dashboard
```

To skip the optional live GitHub API smoke test during offline runs:

```bash
SKIP_LIVE_E2E=true npm run test:e2e:dashboard
```

## Engineering & Security Standards

- **Read-only static analysis:** Never execute target repository scripts, commands, or workflows.
- **No secrets or credential leakage:** Never commit tokens, `.env` files, or private keys.
- **Strict TypeScript:** Keep strict mode enabled and avoid `any` unless documented and justified.
- **Minimal dependencies:** Prefer built-in Node.js APIs; justify any new dependency carefully.
- **GitHub Action bundle:** If you change `src/action/`, `src/core/`, `src/fs/`, or `src/analyzers/`, rebuild `action-dist/index.js` with `npm run build:action`.

## Reporting Bugs & Proposing Features

- Open an issue at [github.com/gokul1599/pathway/issues](https://github.com/gokul1599/pathway/issues).
- Include your OS, Node.js version, command run, expected behavior, actual behavior, and reproduction steps.
- Never paste secrets, tokens, or private repository contents into public issues.
- For security vulnerabilities, please follow [SECURITY.md](SECURITY.md) instead of opening a public issue.

## Pull Request Guidelines

1. Create a focused branch for a single logical change.
2. Add or update unit/integration tests for behavior changes.
3. Run the relevant checks before opening a PR:
   - `npm run typecheck`
   - `npm run build`
   - `npm run build:action` (if Action/core code changed)
   - `npm test`
   - `npm run typecheck:dashboard && npm run test:dashboard && npm run build:dashboard` (if dashboard code changed)
4. Keep documentation (`README.md`, etc.) aligned with your changes.

## Commit Conventions

Pathway uses conventional commits with clear imperative subjects:

- `feat:` New feature
- `fix:` Bug fix
- `docs:` Documentation only
- `test:` Tests
- `ci:` GitHub Actions / CI workflow updates
- `chore:` Maintenance tasks
