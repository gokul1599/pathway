# Next Product Priorities (`v0.2.0` Candidate Backlog)

> **Important:** No features in this document are implemented yet. Prioritization should be **re-ordered after collecting real feedback** from the first 5–10 external developers.

**Scale:** `Impact` (1–5, higher = more value), `User Frequency` (1–5, higher = affects more users), `Complexity` (1–5, higher = harder to build), `Evidence` (`None` / `Weak` / `Moderate` / `Strong`).

| Priority | Category | Proposed Improvement | Impact | User Frequency | Complexity | Evidence from Users | Rationale |
| --- | --- | --- | :---: | :---: | :---: | --- | --- |
| **1** | Testing / Accuracy | Add fixture tests for Vue, Angular, Django, Flask, `pnpm`, and `Bun` solo repos | 4 | 4 | 1 | Weak *(internal audit gap)* | Low effort, prevents silent regressions in already-claimed indicators. |
| **2** | GitHub Actions UX | Automated release sync workflow (`pathway` → `pathway-action`) on tag `v*` | 4 | 3 | 2 | Weak *(maintainer experience)* | Eliminates manual copy/tag drift between canonical source and Marketplace Action. |
| **3** | Documentation | Capture & embed a real GitHub Actions Step Summary screenshot in both READMEs | 4 | 5 | 1 | Weak *(internal P15 gap)* | Improves trust immediately for Marketplace visitors evaluating the Action. |
| **4** | Scanner Accuracy | Improve `pyproject.toml` / `Cargo.toml` parsing for complex multi-line sections | 3 | 3 | 3 | None | Wait for real Python/Rust user feedback confirming basic section parsing misses common cases. |
| **5** | Dashboard UX | URL-persisted report route (`/scan?repo=...`) so refreshes preserve the active report | 3 | 3 | 2 | None | Helpful for sharing or refreshing reports; wait for dashboard adoption feedback. |
| **6** | GitHub Actions UX | Optional PR comment mode (opt-in, requires explicit `pull-requests: write`) | 4 | 4 | 3 | None | High potential value for teams, but introduces write permissions — keep opt-in and validate demand first. |
| **7** | Dependency Detection | Java (`pom.xml` / Gradle), Ruby (`Gemfile`), PHP (`composer.json`) manifest parsers | 3 | 2 | 3 | None | Only expand once users from those ecosystems request it. |
| **8** | Packaging | Add `"files": ["dist", "README.md", "LICENSE"]` to root `package.json` for optional npm publishing | 3 | 2 | 1 | None | Easy win whenever CLI distribution via `npx` / npm is prioritized. |

## What We Will Intentionally NOT Build Yet

- User accounts, authentication, or cloud databases
- Telemetry or usage tracking scripts
- AI-powered speculative advice without deterministic repo evidence
- Automatic code edits or automated pull request creation
