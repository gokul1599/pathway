# First User Feedback Experiment

## Goal

Invite **5–10 external developers** to try Pathway (`gokul1599/pathway-action@v0.1.4`, CLI, or local dashboard) on a real repository and collect honest qualitative feedback.

> **Privacy & Ethics:** Participation is voluntary. Do not collect personal information, add telemetry, or require phone-home tracking.

## What We Measure (User-Reported Only)

| Signal | How Measured |
| --- | --- |
| Installation completion | Developer confirms workflow ran or CLI executed |
| Successful first scan | Completed report / Step Summary generated |
| Setup time & difficulty | Self-reported by developer |
| Accuracy of detected technology | Self-reported (languages, frameworks, package managers) |
| Usefulness of findings | Self-reported (actionable vs noisy) |
| Understanding of readiness scoring | Self-reported (were dimension reasons clear?) |
| Intention to reuse Pathway | Self-reported (`Yes` / `Maybe` / `No`) |

## Five Core Feedback Questions

1. Was installation straightforward?
2. Were the detected repository details accurate?
3. Were the findings useful?
4. Was the readiness score understandable?
5. What improvement would make you continue using Pathway?

## How Users Submit Feedback

- Open a feedback issue at [github.com/gokul1599/pathway/issues/new/choose](https://github.com/gokul1599/pathway/issues/new/choose) (using the **Feature request** or **Bug report** template).
- **Never** ask users to post tokens, private repo names, or `.env` contents.

## Success / Learning Criteria

- Learn whether the default non-blocking onboarding summary gives immediate value.
- Identify the top 2–3 false positives, missing ecosystems, or confusing UX elements to guide `v0.2.0`.
