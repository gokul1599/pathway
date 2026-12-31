# P22 Early-Adopter Pilot Plan

## Objective
Validate whether Pathway (`gokul1599/pathway-action@v0.1.2`) genuinely helps **5–10 external developers** understand unfamiliar repositories faster — **not** to inflate star counts or vanity metrics.

## Participant Profiles
1. Open-source maintainers (check whether findings match real contributor friction)
2. First-time OSS contributors (test beginner roadmap clarity)
3. Students exploring unfamiliar repos (hackathons / coursework)
4. Multi-repo developers (evaluate Step Summary conciseness)
5. Technical educators (evaluate onboarding rubric explainability)

## Duration & Scope
- **Duration:** 2 weeks after owner approves outreach.
- **Ask:** Run `gokul1599/pathway-action@v0.1.2` (or CLI) on 1 public repo or fork and answer 5 short questions.
- **Privacy:** Zero telemetry, zero tracking scripts, zero PII, zero private repo access required.

## Five Feedback Questions
1. Was installation straightforward?
2. Were detected languages, frameworks, and package managers accurate?
3. Were findings actionable or noisy?
4. Was the readiness score understandable (and fair)?
5. What single improvement would make you keep using Pathway?

## Proposed Success Criteria (Targets — NOT Achieved Results)
- `5` developers invited (after owner approval)
- `≥ 3` actual replies received
- `≥ 2` successful external installations
- `≥ 2` useful feedback submissions
- `≥ 1` repeat usage signal

## Decision Rule
- Bugs/false positives confirmed by ≥ 1 user (like the P22 `Cargo.toml` bug) go straight into the next patch release.
- New ecosystems (Java, Ruby, PHP) wait until real users ask for them.
