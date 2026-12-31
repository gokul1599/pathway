# P27 Pilot Runbook & Copy-Ready Launch Materials

> **Approval boundary:** Nothing below has been published or sent. Edit into your own voice before posting manually (especially for Reddit and Hacker News, which forbid AI-generated submissions).

## Part 1 — Participant Onboarding Runbook
1. **Install (`contents: read`, zero secrets):** Add `.github/workflows/pathway.yml` referencing `gokul1599/pathway-action@v0.1.4` (see [early-access-testing.md](../early-access-testing.md)).
2. **Verify first scan:** Open **Actions → Pathway Onboarding Check → Summary** and confirm the report renders.
3. **Collect feedback (5 questions, no account or PII required if replying directly):**
   1. Was installation straightforward?
   2. Were language and dependency detections accurate?
   3. Was the GitHub Step Summary useful?
   4. Was the onboarding roadmap helpful?
   5. What was confusing, noisy, incorrect, or missing?
4. **Escalation:** Log confirmed parser/accuracy bugs as labeled issues in `gokul1599/pathway`; fix confirmed regressions before adding new ecosystems.
5. **Follow-up:** 1 polite check-in 5–7 days after install; stop if no reply.
6. **Completion criteria:** 2 weeks elapsed or 5 participants completed.

---

## Part 2 — Copy-Ready Drafts (Owner Review Required — NOT SENT)

### 1. GitHub Discussions Announcement
**Title:** Early-access feedback: Pathway v0.1.4 (read-only onboarding summaries for GitHub Actions)

I built **Pathway**, an open-source GitHub Action (`gokul1599/pathway-action@v0.1.4`) that runs read-only static analysis (`contents: read`, no secrets, no code execution) and posts a repository onboarding report in the GitHub Step Summary — covering layout, source-aware primary language, package managers/lockfiles (`npm`/`pnpm`/`Yarn`/`Bun`, `pip`/`Poetry`/`uv` + `PEP 621`, `Cargo` incl. workspaces, `Go modules`), docs checks, a beginner roadmap, and an explainable 100-point readiness score.

Marketplace: https://github.com/marketplace/actions/pathway-repository-intelligence
Source & CLI: https://github.com/gokul1599/pathway

It's early-stage with zero telemetry. I'm looking for 5–10 developers to try it on a repo or fork and reply with honest feedback (what was accurate, confusing, or missing).

### 2. DEV Community Build-Log Post Outline *(Write in your own voice before posting)*
- **Title:** Building a Read-Only GitHub Action to Help Developers Understand Unfamiliar Repos
- **Key educational sections:**
  1. Why onboarding friction hits first-time contributors (confusing layouts, lockfiles, workspace roots).
  2. Security design: `contents: read`, symlink/path guards, zero code execution, zero secrets, random `GITHUB_OUTPUT` delimiters.
  3. Real-world parser lessons: migrating both `pyproject.toml` and `Cargo.toml` to `smol-toml@1.9.1` after testing live on `flask` and `ripgrep`.
  4. Source-aware language weighting (`vitejs/vite` raw counts vs source dirs) and workspace-root score framing (`tokio-rs/axum`).
  5. Try it (`gokul1599/pathway-action@v0.1.4`) + 5-question feedback invite.

### 3. Short Reddit Feedback Draft (`r/opensource` — use `Promotional` flair, rewrite in your own words)
I open-sourced **Pathway** (MIT), a read-only GitHub Action (`contents: read`, no secrets, no code execution) that creates an onboarding summary in the Actions Step Summary — stack, package managers/lockfiles, docs health, beginner roadmap, and an explainable readiness score. We already caught and fixed real `pyproject.toml` and `Cargo.toml` parsing edge cases by testing against public repos. If anyone wants to try `gokul1599/pathway-action@v0.1.4` on a repo/fork and share blunt feedback on what's noisy or missing, I'd really appreciate it: https://github.com/gokul1599/pathway

### 4. Direct Invitation (For a Developer Who Voluntarily Expressed Interest)
Thanks for offering to test Pathway! Here's the 1-minute setup guide using `gokul1599/pathway-action@v0.1.4` (`contents: read` only, no secrets, no code execution): https://github.com/gokul1599/pathway/blob/main/docs/early-access-testing.md. Whenever you have 2 minutes after a scan, a quick reply to the 5 questions there helps a ton — totally fine if anything looks off, blunt feedback is best!

### 5. Follow-Up Message (After Installation)
Hey — saw you gave Pathway a try, thank you! Did the Step Summary run cleanly on your repo? If anything in the detected languages, package manager, or readiness score felt wrong or noisy, feel free to share a quick note here or in https://github.com/gokul1599/pathway/issues.

### 6. Feedback Request (After Completed Scan)
Thanks for running a Pathway scan! If you have 2 minutes, I'd love your honest answers to these 5 questions: (1) Was setup straightforward? (2) Were language/dependency detections accurate? (3) Was the Step Summary useful? (4) Was the beginner roadmap helpful? (5) What was confusing, noisy, or missing?
