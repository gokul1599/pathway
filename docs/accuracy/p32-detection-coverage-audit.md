# P32.0 — Pathway Real-World Detection Coverage Audit

## 1. Executive Summary

- **Base revision audited:** `ccaf8e952e6f00e8122224acbab271f75f52f8ae` (`origin/main`)
- **Audit branch:** `feat/p32-detection-coverage-audit`
- **Audit mode:** Read-only code inventory + live pinned-commit corpus (`24` complete scans, `1` incomplete scan, `1` blocked redirect — `26` total evaluated, `24` in complete-scan corpus).
- **Headline finding:** Pathway's **language recognition** and **P30 benchmarked parsers** (`package.json`, `pyproject.toml`, `requirements.txt`, `Cargo.toml`, `go.mod`) are accurate within their implemented scope, **but framework detection covers only 8 frameworks across 2 ecosystems (JS/TS and Python)** and **all manifest/lockfile inspection is root-only (`depth === 1`)**.
- **Top P32.1 opportunities** (reusing existing safe parsers with zero new dependencies):
  1. Add **Go** framework indicator mappings (`gin`, `fiber`, `echo`) using already-parsed `go.mod`.
  2. Add **PHP** `composer.json` JSON parsing (already in `ALLOWED_METADATA_FILES`) + framework indicators (`laravel/framework`, `symfony/framework-bundle`, `slim/slim`).
  3. Add **Python** `starlette`, `sanic`, `litestar` and **JS/TS** `fastify`, `@nestjs/core` mappings.
  4. Separate `devDependencies` / `peerDependencies` / `optionalDependencies` / Poetry non-runtime groups from runtime framework evidence in `languages.ts`.

---

## 2. Exact Current Implementation Inventory

Verified directly from source on `ccaf8e952e6f00e8122224acbab271f75f52f8ae`:

- **`src/analyzers/languages.ts`:**
  - Maps file extensions across 15+ languages (`JS`, `TS`, `Python`, `Java`, `C`, `C++`, `C#`, `Go`, `Rust`, `PHP`, `Ruby`, `Swift`, `Kotlin`, `HTML`, `CSS`, `Shell`) plus special names (`Gemfile`, `Rakefile` → `Ruby`).
  - `primaryLanguage` uses non-test source-directory file counts when `>= 3` source files and `>= 10%` of recognized files; otherwise falls back to all recognized files.
  - `JS_FRAMEWORK_DEPS` (`root package.json` only): `next`, `react`, `vue`, `@angular/core`, `express`. Merges `dependencies`, `devDependencies`, `peerDependencies`, and `optionalDependencies` into a single `Set` without distinguishing dependency role.
  - `PYTHON_FRAMEWORK_DEPS` / `PYTHON_FRAMEWORK_CLASSIFIERS` (`root pyproject.toml` & `root requirements.txt` only): `fastapi`, `django`, `flask`. Merges `project.dependencies`, `tool.poetry.dependencies`, and **all** `tool.poetry.group.*.dependencies` (including dev/test groups). PEP 621 `project.optional-dependencies` and PEP 735 `dependency-groups` are **not** inspected for frameworks.
- **`src/analyzers/dependencies.ts`:**
  - Strictly filters to **root-level files only** (`e.depth === 1`).
  - Full parsers: `package.json` (`json`), `pyproject.toml` (`toml` via `smol-toml`), `requirements.txt` (`line-parser`), `Cargo.toml` (`toml` via `smol-toml`, with `[workspace]` member count discovery), `go.mod` (`line-parser`).
  - Existence-only manifests: `composer.json`, `Gemfile`, `pom.xml`, `build.gradle`, `build.gradle.kts`, `deno.json`, `deno.jsonc`.
  - Unrecognized manifests: `.csproj`, `.fsproj`, `.sln`, `Package.swift`.
  - Lockfiles (`depth === 1`): `package-lock.json`, `npm-shrinkwrap.json`, `pnpm-lock.yaml`, `yarn.lock`, `bun.lock`, `bun.lockb`, `poetry.lock`, `uv.lock`, `Cargo.lock`, `go.sum`.
  - Missing lockfiles: `composer.lock`, `Gemfile.lock`, `Pipfile.lock`, `gradle.lockfile`, `packages.lock.json`, `Package.resolved`, `deno.lock`.
- **`src/core/constants.ts`:**
  - `ALLOWED_METADATA_FILES` already includes `composer.json`, `gemfile`, `pom.xml`, `build.gradle`, `build.gradle.kts`, `settings.gradle`, `settings.gradle.kts`, `deno.json`, `deno.jsonc`, `bunfig.toml`.

---

## 3. Ecosystem Support Matrix

| Ecosystem | Lang Recognition | Manifest Recognition | Manifest Parsing | Dep Extraction | Framework Detection | Package Mgr Detection | Lockfile Recognition |
| --- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| JS/TS | Yes | Yes (`package.json`) | Yes (JSON) | Yes | Partial (5 deps) | Yes (npm/pnpm/Yarn/Bun) | Yes (6 files) |
| Python | Yes | Yes (`pyproject.toml`, `requirements.txt`) | Yes (TOML + lines) | Yes | Partial (3 deps + classifiers) | Yes (uv/Poetry/pip) | Yes (`uv.lock`, `poetry.lock`) |
| Go | Yes | Yes (`go.mod`) | Yes (line-parser) | Yes | **No** | Yes (`Go modules`) | Yes (`go.sum`) |
| Rust | Yes | Yes (`Cargo.toml`) | Yes (TOML) | Yes (excl. `[workspace.dependencies]`) | **No** | Yes (`Cargo`) | Yes (`Cargo.lock`) |
| Java | Yes | Yes (`pom.xml`, `build.gradle*`) | **No** (existence-only) | **No** | **No** | **No** | **No** |
| PHP | Yes | Yes (`composer.json`) | **No** (existence-only) | **No** | **No** | **No** | **No** (`composer.lock` missing) |
| Ruby | Yes | Yes (`Gemfile`) | **No** (existence-only) | **No** | **No** | **No** | **No** (`Gemfile.lock` missing) |
| .NET | Yes (`.cs`) | **No** | **No** | **No** | **No** | **No** | **No** |
| Swift | Yes (`.swift`) | **No** | **No** | **No** | **No** | **No** | **No** |
| Kotlin | Yes (`.kt`, `.kts`) | Partial (`build.gradle.kts`) | **No** (existence-only) | **No** | **No** | **No** | **No** |

---

## 4. Framework Coverage Matrix

- **Implemented (8):** `Next.js`, `React`, `Vue`, `Angular`, `Express` (JS/TS); `Flask`, `Django`, `FastAPI` (Python).
- **Verified unsupported gaps:**
  - Go: `Gin`, `Fiber`, `Echo`
  - Rust: `Axum`, `Actix Web`, `Rocket`
  - Java: `Spring Boot`, `Quarkus`, `Micronaut`
  - PHP: `Laravel`, `Symfony`, `Slim`
  - Ruby: `Rails`, `Sinatra`, `Hanami`
  - JS/TS: `NestJS` (`@nestjs/core`), `Fastify`, `Svelte`, `Nuxt`, `Astro`
  - Python: `Starlette`, `Sanic`, `Litestar`

---

## 5. Monorepo Coverage Assessment

- **Implemented:** `Cargo.toml` `[workspace]` member pattern capture and nested `Cargo.toml` file count (`discoveredMemberManifestCount`); `pnpm-workspace.yaml` presence triggers `pnpm` detection.
- **Not implemented:**
  - npm/pnpm/yarn workspace package discovery or parsing of nested `package.json` files.
  - Nested Python (`pyproject.toml` / `requirements.txt`), Go (`go.mod`), or Maven/Gradle multi-module parsing.
  - Per-application or conflicting-framework reporting across workspace packages.
  - **Real-world evidence:** In `codecentric/spring-boot-admin`, the nested UI module skews `primaryLanguage` to `TypeScript` while root `pom.xml` is existence-only.

---

## 6. False-Positive Risk Assessment

Confirmed code-level risks:
1. **`devDependencies` / `peerDependencies` / `optionalDependencies` conflation (`languages.ts`):** All four `package.json` maps are merged identically into one `Set`, so a framework installed only for tests or peer compatibility produces the same framework indicator as a runtime dependency.
2. **Poetry non-runtime group conflation (`languages.ts`):** All `tool.poetry.group.*.dependencies` tables (e.g., `dev`, `docs`, `test`) are merged into the framework detection `Set`.
3. **Documentation mentions:** README / docs text is **not** used for framework detection (no false-positive risk there).
4. **Malformed manifests:** Safely caught and logged as warnings by `dependenciesAnalyzer`; `languagesAnalyzer` swallows parse errors silently.
5. **Static indicator disclaimer:** Pathway already emits a static disclaimer that framework detections are indicators, not proof of runtime usage.

---

## 7. Pinned Repository Corpus Summary (`benchmarks/p32-detection-coverage-corpus.json`)

- **Complete scans:** **24** (7 ecosystems, at least 2 positives + 1 negative control each).
- **Excluded incomplete/blocked scans (2):**
  - `withastro/astro` (`ee58ec5`) — `INCOMPLETE_SCAN` (`max_tree_entries` at 10,000 cap).
  - `encode/starlette` — `BLOCKED` (HTTP 301 redirect rejected by strict redirect guard).
- **Negative control note:** `sidekiq/sidekiq` was initially probed as a Ruby negative control but rejected after its `Gemfile` was found to declare `actionmailer`/`actionpack`/`activejob`/`activerecord`/`railties`; replaced with `rubocop/rubocop`.

---

## 8. Confirmed Findings (False Negatives & Observations)

- **True Positives (2):** `vercel/commerce` (`Next.js`, `React`), `pallets/flask` (`Flask`).
- **Partial True Positive / False Negative (1):** `fastapi/fastapi` (`FastAPI` detected via classifier, `Starlette` runtime dep L45 missed).
- **Unsupported Framework Mapping (7 FNs):** `gin-gonic/examples` (`Gin`), `gofiber/fiber` (`Fiber`), `labstack/echo` (`Echo`), `actix/actix-web` (`Actix Web`), `nestjs/nest` (`NestJS`, though `Express` detected from runtime dep `express@5.3.0`), `fastify/fastify` (`Fastify`), `litestar-org/litestar` (`Litestar`).
- **Unsupported Manifest Format (6 FNs):** `spring-projects/spring-petclinic` (`pom.xml`), `codecentric/spring-boot-admin` (`pom.xml` + `primaryLanguage: TypeScript` skew), `laravel/laravel` (`composer.json`), `slimphp/Slim-Skeleton` (`composer.json`), `rails/rails` (`Gemfile`), `sinatra/sinatra` (`Gemfile`).
- **Workspace Discovery Limitation (1 FN):** `tokio-rs/axum` (`Cargo.toml` `[workspace]` root).
- **True Negatives (7):** `spf13/cobra`, `BurntSushi/ripgrep`, `google/gson`, `guzzle/guzzle`, `rubocop/rubocop`, `sindresorhus/is`, `psf/requests`.
- **False Positives:** `0` confirmed in the 24 complete-scan corpus repositories (note: `nestjs/nest` emits `Express` from an actual runtime dependency `express@5.3.0`).

---

## 9. Ranked Implementation Backlog

| Priority | Ecosystem | Framework(s) | Current Capability | Evidence | Severity | FP Risk | Complexity | Proposed Fix | Regression Tests |
| ---: | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | JS/TS & Python | Role classification | Merges dev/peer/optional/groups | Confirmed in `languages.ts` | High | Medium-High | Low | Preserve `dependencyRole` (`runtime`/`dev`/`peer`/`optional`) on `FrameworkIndicator` | Dev-only & peer-only fixtures |
| 2 | Go | Gin, Fiber, Echo | `go.mod` already parsed | `gin-gonic/examples`, `gofiber/fiber`, `labstack/echo` | High | Low | Low | Map module prefixes in `languages.ts` from parsed `go.mod` | Go consumer & `cobra` negative |
| 3 | PHP | Laravel, Symfony, Slim | `composer.json` allowlisted (existence-only) | `laravel/laravel`, `slimphp/Slim-Skeleton` | High | Low | Low | Parse `composer.json` JSON (`require`/`require-dev`) + map packages + `composer.lock` | Laravel, Slim, Guzzle fixtures |
| 4 | Python | Starlette, Sanic, Litestar | `pyproject.toml` already parsed | `fastapi/fastapi` (`starlette`), `litestar-org/litestar` | Medium | Low | Low | Extend `PYTHON_FRAMEWORK_DEPS` & classifiers | FastAPI+Starlette, Requests negative |
| 5 | JS/TS | NestJS, Fastify | `package.json` already parsed | `nestjs/nest`, `fastify/fastify` | Medium | Low | Low | Extend `JS_FRAMEWORK_DEPS` (`@nestjs/core`, `fastify`) | NestJS, Fastify, `is` negative |
| 6 | Rust | Axum, Actix Web, Rocket | `Cargo.toml` parsed (excl. workspace deps) | `actix/actix-web`, `tokio-rs/axum` | Medium | Low | Medium | Read `[workspace.dependencies]` + map crates | Actix, Axum, Ripgrep fixtures |
| 7 | Java | Spring Boot, Quarkus, Micronaut | `pom.xml` existence-only | `spring-petclinic`, `spring-boot-admin` | High | Medium | High | Safe bounded XML element check for `<artifactId>` / `<parent>` without heavy XML dep | Petclinic, Gson fixtures |
| 8 | Ruby | Rails, Sinatra, Hanami | `Gemfile` existence-only | `rails/rails`, `sinatra/sinatra` | Medium | Medium | High | Bounded `gem "..."` line scanner + `Gemfile.lock` recognition | Rails, Sinatra, RuboCop fixtures |

---

## 10. Recommended P32.1 Scope

Keep P32.1 tightly focused on **zero-new-dependency, high-confidence wins reusing existing safe parsers**:
1. Add `dependencyRole` provenance to JS/TS & Python `FrameworkIndicator` so `devDependencies` / `peerDependencies` / Poetry non-runtime groups are explicitly tagged.
2. Add **Go** framework mappings (`Gin`, `Fiber`, `Echo`) from already-parsed `go.mod`.
3. Add **PHP** `composer.json` JSON parsing (`require` / `require-dev`), `composer.lock` recognition, and `Laravel` / `Symfony` / `Slim` indicator mappings.
4. Extend **Python** (`Starlette`, `Sanic`, `Litestar`) and **JS/TS** (`NestJS`, `Fastify`) indicator lists.

Defer Java XML parsing, Ruby `Gemfile` parsing, and full monorepo nested-manifest discovery to subsequent milestones.

---

## 11. Methodology & Limitations

- Audit corpus is separate from `benchmarks/p30-gold-benchmark.json` (zero P30 artifacts modified).
- Ground truth was verified from pinned manifest files via GitHub Contents API, not README prose.
- Several candidates (`tokio-rs/axum`, `actix/actix-web`, `rails/rails`, `sinatra/sinatra`, `nestjs/nest`, `fastify/fastify`, `pallets/flask`, `fastapi/fastapi`, `litestar-org/litestar`) are **framework repositories themselves** (`positive-self`), not downstream consumer apps — noted explicitly in `sampleRole`.
- No scanner detection rules or security limits were modified during P32.0.
