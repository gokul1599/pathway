# P32.0.1 — Pathway Real-World Detection Coverage Audit

## 1. Executive Summary

- **Base revision audited:** `ccaf8e952e6f00e8122224acbab271f75f52f8ae` (`origin/main`)
- **Audit branch:** `feat/p32-detection-coverage-audit` (corpus `v1.1.0`)
- **Audit mode:** Read-only code inventory + pinned-commit manifest/gemspec/workspace reinspection. Zero scanner or dashboard code modified.
- **Key P32.0.1 correction:** Evidence categories are now strictly separated so **package self-identity** (`gofiber/fiber`, `labstack/echo`, `rails/rails`, `sinatra/sinatra`, `nestjs/nest`, `fastify/fastify`, `litestar-org/litestar`), **workspace declarations** (`tokio-rs/axum`, `actix/actix-web`, `codecentric/spring-boot-admin`), **PEP 621 classifiers** (`pallets/flask`, `fastapi/fastapi`), and **downstream dependency consumers** (`gin-gonic/examples`, `spring-projects/spring-petclinic`, `laravel/laravel`, `slimphp/Slim-Skeleton`, `vercel/commerce`, plus `starlette` in `fastapi/fastapi`) are **never combined into one misleading score**.

---

## 2. Reconciled Candidate Funnel

| Stage | Count | Details |
| --- | ---: | --- |
| Initial probed candidates | **27** | `25` complete, `1` incomplete (`withastro/astro`), `1` blocked (`encode/starlette`) |
| Replacements added after manifest inspection | **2** | `rubocop/rubocop` (for `sidekiq/sidekiq`), `gofiber/fiber` (for `gofiber/template`) |
| **Total unique candidates evaluated** | **29** | `24 + 3 + 1 + 1 = 29` (reconciled programmatically) |
| Selected complete corpus | **24** | `7` ecosystems (`go`: 4, `rust`: 3, `java`: 3, `php`: 3, `ruby`: 3, `js-ts`: 4, `python`: 4) |
| Rejected complete candidates | **3** | `sidekiq/sidekiq`, `gofiber/template`, `nuxt/starter` |
| Incomplete scans (excluded) | **1** | `withastro/astro` (`ee58ec5` — `max_tree_entries` at 10,000 cap) |
| Blocked scans (excluded) | **1** | `encode/starlette` (HTTP 301 redirect rejected by strict redirect guard) |

### Rejected Complete Candidates

- **`sidekiq/sidekiq` (`db3a06ee152973b885abeac2c5d8045e3d12c58c`):** `Gemfile` declares Rails-related gems (`L16: actionmailer`, `L17: actionpack`, `L18: activejob`, `L19: activerecord`, `L20: railties`, `L22: activerecord-jdbcsqlite3-adapter`), making it unsuitable as a clean Ruby negative control. Replaced by `rubocop/rubocop`.
- **`gofiber/template` (`f0b52beb98466f582f0ffdd26827cc2fab5abe65`):** Root `go.mod` did not declare `github.com/gofiber/fiber` as a direct dependency. Replaced by `gofiber/fiber`.
- **`nuxt/starter` (`b43860bcd9af781658501b2a57d27c2e2fd9e5a6`):** Complete scan reported `manifests=[]`, so it did not provide root `package.json` dependency evidence for Nuxt.

---

## 3. Evidence Categories

| Category | Definition |
| --- | --- |
| `dependency-consumer` | Downstream application/library declares a framework in its dependency manifest. |
| `package-self-identity` | Repository identifies itself as the framework package/module (`package.json` `name`, `pyproject.toml` `name`, `go.mod` `module`, `.gemspec` `s.name`, or member `Cargo.toml` `name`). |
| `framework-classifier` | Framework evidence from package metadata classifiers (e.g., PEP 621 `Framework :: *`). |
| `workspace-declaration` | Framework evidence declared in workspace-level metadata (`[workspace] members`, `[workspace.dependencies]`, Maven multi-module properties). |
| `negative-control` | Complete scan confirming absence of target frameworks in supported manifest scope. |

---

## 4. Separate Evaluation Metrics (Complete Scans Only)

Do **not** combine these categories into a single headline framework accuracy number:

1. **Downstream `dependency-consumer` framework instances:** **2 detected / 5 missed** (7 distinct instances across 6 repos: `vercel/commerce` `Next.js` ✓ & `React` ✓; missed: `gin-gonic/examples` `Gin`, `spring-projects/spring-petclinic` `Spring Boot`, `laravel/laravel` `Laravel`, `slimphp/Slim-Skeleton` `Slim`, and `fastapi/fastapi` `Starlette` runtime dep L45).
2. **`package-self-identity` repositories:** **0 detected / 9 missed** (`gofiber/fiber`, `labstack/echo`, `tokio-rs/axum`, `actix/actix-web`, `rails/rails`, `sinatra/sinatra`, `nestjs/nest`, `fastify/fastify`, `litestar-org/litestar`).
3. **`framework-classifier` repositories:** **2 detected / 0 missed** (`pallets/flask`, `fastapi/fastapi`).
4. **`workspace-declaration` repositories:** **0 detected / 3 missed** (`tokio-rs/axum`, `actix/actix-web`, `codecentric/spring-boot-admin`).
5. **Negative controls:** **7/7 true negatives**, **0 confirmed false positives** in the selected corpus.

> **Important distinction:** Zero confirmed false positives in these 7 negative controls does **not** eliminate the code-level false-positive risks confirmed in `src/analyzers/languages.ts` (`devDependencies` / `peerDependencies` / `optionalDependencies` and `tool.poetry.group.*.dependencies` conflation), which were **not** exercised by these negative controls.

---

## 5. Exact Disputed-Repository Reinspection Results

| Repository | Verified Source Evidence | Primary Category | Multiple Root Causes |
| --- | --- | --- | --- |
| `rails/rails` | `Gemfile` L4 `gemspec` → `rails.gemspec` L7 `s.name = "rails"` | `package-self-identity` | `unsupported_manifest_format`, `package_self_identity_not_mapped`, `unsupported_framework_mapping` |
| `sinatra/sinatra` | `Gemfile` L4 `gemspec` → `sinatra.gemspec` L5 `Gem::Specification.new 'sinatra'` | `package-self-identity` | `unsupported_manifest_format`, `package_self_identity_not_mapped`, `unsupported_framework_mapping` |
| `tokio-rs/axum` | Root `Cargo.toml` `[workspace] members = ["axum", ...]` + `axum/Cargo.toml` `name = "axum"` | `workspace-declaration` (+ `package-self-identity`) | `workspace_discovery_limitation`, `unsupported_framework_mapping` |
| `actix/actix-web` | Root `Cargo.toml` `[workspace.dependencies] actix-web` + `actix-web/Cargo.toml` `name = "actix-web"` | `workspace-declaration` (+ `package-self-identity`) | `workspace_dependency_extraction_limitation`, `unsupported_framework_mapping` |
| `nestjs/nest` | `package.json` L2 `"name": "@nestjs/core"`, L68 `"express": "5.3.0"` (`dependencies`), `@nestjs/*` only in `devDependencies` | `package-self-identity` (+ `dependency-consumer` for `Express`) | `package_self_identity_not_mapped`, `unsupported_framework_mapping` |
| `fastify/fastify` | `package.json` L2 `"name": "fastify"` (not in any dependency map) | `package-self-identity` | `package_self_identity_not_mapped`, `unsupported_framework_mapping` |
| `litestar-org/litestar` | `pyproject.toml` L8 `name = "litestar"` (no `Framework ::` classifier) | `package-self-identity` | `package_self_identity_not_mapped`, `unsupported_framework_mapping` |
| `gofiber/fiber` | `go.mod` L1 `module github.com/gofiber/fiber/v3` | `package-self-identity` | `package_self_identity_not_mapped`, `unsupported_framework_mapping` |
| `labstack/echo` | `go.mod` L1 `module github.com/labstack/echo/v5` | `package-self-identity` | `package_self_identity_not_mapped`, `unsupported_framework_mapping` |
| `codecentric/spring-boot-admin` | `pom.xml` L50 `<spring-boot.version>4.2.1</spring-boot.version>`; L97 server module; L99 UI module | `workspace-declaration` | `unsupported_manifest_format`, `unsupported_framework_mapping`, `mixed_language_repository_composition` (NOT labeled a primary-language bug without independent language-count ground truth) |

---

## 6. Exact Current Implementation Inventory (Unchanged)

- **`src/analyzers/languages.ts`:** `JS_FRAMEWORK_DEPS` (`next`, `react`, `vue`, `@angular/core`, `express`) merges `dependencies`, `devDependencies`, `peerDependencies`, and `optionalDependencies` without role distinction. `PYTHON_FRAMEWORK_DEPS` / `PYTHON_FRAMEWORK_CLASSIFIERS` (`fastapi`, `django`, `flask`) merge `project.dependencies`, `tool.poetry.dependencies`, and all `tool.poetry.group.*.dependencies`.
- **`src/analyzers/dependencies.ts`:** Root-only (`e.depth === 1`); parses `package.json`, `pyproject.toml`, `requirements.txt`, `Cargo.toml` (excl. `[workspace.dependencies]`), `go.mod`; existence-only for `composer.json`, `Gemfile`, `pom.xml`, `build.gradle*`, `deno.json*`.

---

## 7. Recommended P32.1 Scope (Zero New Dependencies)

1. Preserve `dependencyRole` (`runtime` / `dev` / `peer` / `optional` / `group`) on `FrameworkIndicator`.
2. Add **Go** framework mappings (`Gin`, `Fiber`, `Echo`) from already-parsed `go.mod` (`require` dependencies separate from `module` self-identity).
3. Add **PHP** `composer.json` JSON parsing (`require` / `require-dev`), `composer.lock` recognition, and `Laravel` / `Symfony` / `Slim` indicator mappings.
4. Extend **Python** (`Starlette`, `Sanic`, `Litestar`) and **JS/TS** (`NestJS`, `Fastify`) indicator lists with explicit consumer vs self-identity semantics.

---

## 8. Remaining Evidence Limitations

- Go (`Fiber`, `Echo`), Rust (`Axum`, `Actix Web`), and Ruby (`Rails`, `Sinatra`) lack downstream consumer-app positives in this corpus (they are currently represented by `package-self-identity` / `workspace-declaration` repos).
- `codecentric/spring-boot-admin` observed `primaryLanguage: TypeScript` is a mixed-language composition observation — independent file-count ground truth was **not** established.
- `encode/starlette` could not be inspected at a pinned SHA because GitHub returned HTTP `301`, rejected by Pathway's strict redirect guard.
- No scanner detection rules, dashboard files, or P30 historical artifacts were modified.
