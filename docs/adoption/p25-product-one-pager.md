# Pathway — Understand Any Repository Faster

**Every repository has a path. Help developers find theirs.**

Pathway is an open-source, read-only GitHub Action, CLI, and web dashboard that summarizes unfamiliar repositories in seconds — **without executing code or requiring secrets**.

## What You Get in One Step Summary
- **Repository layout & primary language** (weighted toward production source directories, raw counts preserved)
- **Package managers & lockfiles** (`npm`, `pnpm`, `Yarn`, `Bun`, `pip`, `Poetry`, `uv` + `PEP 621`, `Cargo` incl. workspaces, `Go modules`)
- **Documentation & setup checks** (`README`, `LICENSE`, `CONTRIBUTING`, `SECURITY`, tests, CI, `.env.example`)
- **Beginner onboarding roadmap** tailored to what actually exists in the repo
- **Explainable 100-point readiness score** with workspace-root context notes

## Who It Helps
- **Beginners & students:** Know what a repo uses and where to start before your first PR.
- **Open-source maintainers:** Spot missing or outdated onboarding signals automatically on PRs.
- **Engineering teams:** Lightweight, zero-secret visibility across repos (`contents: read` only).

## Try It
- **GitHub Marketplace:** https://github.com/marketplace/actions/pathway-repository-intelligence (`gokul1599/pathway-action@v0.1.4`)
- **Source & CLI:** https://github.com/gokul1599/pathway
