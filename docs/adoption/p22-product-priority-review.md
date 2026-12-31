# P22 Product Priority Review (Evidence-Backed)

Ranked by real benchmark evidence from the 10-repository P22 run, impact on newcomers, affected repo frequency, complexity, and regression risk.

## Top 3 Highest-Value Future Improvements

### 1. Migrate `parseCargoToml()` to `smol-toml@1.9.1` *(Patch candidate)*
- **Evidence:** Live scan of `BurntSushi/ripgrep` failed with `Malformed section header in Cargo.toml.` — the exact same bug class fixed for `pyproject.toml` in P19.
- **Impact:** High for Rust repos using `[[bin]]`, `[[example]]`, or workspace tables.
- **Complexity / Risk:** Very low — `smol-toml@1.9.1` is already installed and tested.

### 2. Improve Readiness Score Framing & Workspace Awareness
- **Evidence:** Mature, widely used repos (`tokio-rs/axum`: `30/100`, `pallets/flask`: `48/100`) scored lower than smaller packages (`sindresorhus/is`: `76/100`) because Pathway checks root-level onboarding files statically.
- **Impact:** High — prevents first-time users from dismissing Pathway as "unfair" or misreading onboarding signals as code quality.
- **Complexity / Risk:** Low — copy/UX clarity in Step Summary & dashboard plus monorepo/workspace hints.

### 3. Exclude Fixture/Test Directories (or Report Separately) for Primary Language Weighting
- **Evidence:** `vitejs/vite` reported `JavaScript` as primary language rather than `TypeScript` because playground/test `.js` files outnumber TypeScript source files.
- **Impact:** Medium-High for monorepos and bundler/framework projects.
- **Complexity / Risk:** Medium — requires careful fixture testing so legitimate JS repos are not skewed.

## Deferred Until Real User Demand
- Java (`pom.xml` / Gradle), Ruby (`Gemfile`), PHP (`composer.json`) parsers.
- PR comment mode (opt-in write permissions).
- URL-persisted dashboard report route (`/scan?repo=...`).
