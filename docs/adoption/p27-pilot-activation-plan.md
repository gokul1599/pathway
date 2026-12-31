# P27 Early-Adopter Pilot Activation Plan

**Baseline:** Pathway source `15bfbc1` | Action `v0.1.4` | External adoption: **`0`** (all owner scans excluded).

## 1. Policy-Grounded Acquisition Channels

| Channel | Current Policy Finding | Audience Fit | Format | Priority |
| --- | --- | --- | --- | --- |
| **GitHub Discussions** (`gokul1599/pathway` + GitHub Community Show & Tell) | Welcomes constructive tool sharing in Show & Tell; zero spam | Very High | Concise technical intro + workflow snippet | **1 (First)** |
| **DEV Community** (`dev.to`) | Content policy forbids pure promo / link drops; **full educational article must live on DEV** | High | Build-log: how Pathway parses TOML & detects onboarding signals read-only | **2** |
| **Reddit `r/opensource`** | Requires OSI-approved `LICENSE` (MIT ✓), **Promotional flair**, `<10%` self-promo history, **human-written** (no AI-generated text) | High | Technical story + honest feedback ask | **3** |
| **Hacker News (`Show HN`)** | Working interactive tools only; exact `Show HN:` prefix; no hype, no vote solicitation, no minor version announcements, human-written | Medium-High | Wait until after first 5 external feedback loops | **4 (Later)** |
| **Hashnode / Student OSS clubs** | Technical tutorials & hackathon onboarding | Medium-High | Workshop / repo walkthrough | **2 (Parallel)** |

## 2. Critical Review of P25 Outreach Drafts (`p25-outreach-pack.md`)

All 5 drafts are honest, concise, and free of hype — **none have been sent**.

- **Top 2 recommended for initial experiment:**
  1. **`pallets/flask`** — Concrete, verified technical finding (`uv`, `uv.lock`, `PEP 621`, 6/2 deps, `0` parse errors) directly tied to real Python contributor onboarding.
  2. **`BurntSushi/ripgrep`** — Strongest engineering credibility story (we discovered a real `Cargo.toml` bug in P22, fixed it with `smol-toml@1.9.1` in P23, and verified 10/3 deps with zero errors).
- **Hold back from cold outreach initially:** `vitejs/vite`, `tokio-rs/axum`, `fastapi/fastapi` — large high-traffic repos receive frequent unsolicited pitches; better suited for organic community threads or maintainers who opt in.

## 3. Measurable 7-Stage Acquisition Funnel (Zero Telemetry / Zero PII)

| Stage | Measurable Evidence | Excluded |
| --- | --- | --- |
| Discovery | Public post view / community mention (owner-observed only) | Owner refreshes |
| Interest | Voluntary reply, star, or Discussion comment | Automated bots |
| First visit | User links or references `pathway` / `pathway-action` | Owner traffic |
| Installation | Public workflow file using `gokul1599/pathway-action@v0.1.4` or user-confirmed CLI run | Owner repos & `pathway-action-consumer-smoke` |
| First successful scan | User shares completed run link or output summary | Owner benchmarks |
| Feedback | Submitted response to the 5 pilot questions (GitHub Issue or reply) | Self-reviews |
| Repeat usage | Second scan on another commit/repo or ongoing workflow kept active | Single one-off test |

## 4. Two-Week Execution Schedule (Starts Upon Owner Approval)
- **Days 1–2:** Enable Discussions, update repo topics/homepages, publish **1** DEV educational article.
- **Days 3–5:** Share GitHub Discussions / `r/opensource` (human-written, with Promotional flair) + invite 5 voluntary developers who fit the pilot.
- **Days 6–10:** Support first scans, send 1 light follow-up to interested testers, log real bugs/inaccuracies.
- **Days 11–14:** Collect 5-question feedback, synthesize top 2–3 real pain points, update `p25-adoption-scorecard.md`.

## 5. Proposed Targets (NOT Achieved Results)
`5` voluntary devs invited → `≥ 3` replies → `≥ 2` external installs → `≥ 2` feedback submissions → `≥ 1` repeat usage signal.

## 6. Risks & Mitigations
- **Flagged as spam / AI text:** Owner writes/edits all public posts personally, follows flair rules, and avoids cold-messaging high-traffic maintainers.
- **Low initial response:** Prioritize student/hackathon and small-OSS maintainers alongside large-repo observations.
