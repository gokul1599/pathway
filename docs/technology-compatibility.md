# Technology Compatibility Review

Internal engineering review based on the current `v0.1.0` / `v0.1.1` source implementation (`src/analyzers/languages.ts`, `src/analyzers/dependencies.ts`, and `tests/`).

> **Important:** Recognizing a file extension is **not** equivalent to full ecosystem support (manifest parsing, lockfile detection, framework detection, setup command derivation, and integration testing).

## Summary Matrix

| Technology | Extension / Presence Detection | Manifest / Lockfile Parsing | Framework / Setup Support | Automated Test Status |
| --- | --- | --- | --- | --- |
| **JavaScript** | Yes (`.js`, `.mjs`, `.cjs`, `.jsx`) | `package.json`, `package-lock.json`, `pnpm-lock.yaml`, `yarn.lock`, `bun.lock`/`bun.lockb` | Express, React, Next.js, Vue, Angular; `npm`/`pnpm`/`yarn`/`bun` commands | **Detected & covered by automated tests** |
| **TypeScript** | Yes (`.ts`, `.mts`, `.cts`, `.tsx`) | Same as JS + `tsconfig.json` allowlisted | Same as JS + `engines.node` / `.nvmrc` / `.node-version` | **Detected & covered by automated tests** |
| **React / Next.js** | Via `package.json` deps | `package.json` | Static framework indicator + `app/`/`pages/` layout patterns | **Detected & covered by automated tests** |
| **Python** | Yes (`.py`, `.pyi`, `.pyw`) | `requirements.txt` (line parser), `pyproject.toml` (basic sections), `poetry.lock` | FastAPI, Django, Flask indicators; `pip`/`Poetry` install hints | **Detected & covered by automated tests** |
| **Rust** | Yes (`.rs`) | `Cargo.toml` (basic sections), `Cargo.lock` | `cargo build` / `cargo test` setup hints | **Detected & covered by automated tests** |
| **Go** | Yes (`.go`) | `go.mod` (line parser), `go.sum` | `go mod download` / `go build` / `go test` setup hints | **Detected & covered by automated tests** |
| **Vue / Angular / Django / Flask** | Via `package.json` / Python manifests | Same as JS / Python | Mapped in `languages.ts` indicator lists | **Detected, NOT adequately fixture-tested** |
| **Java** | Yes (`.java`) | `pom.xml`, `build.gradle`, `build.gradle.kts` listed as known manifests only (no parser) | None | **Detected, NOT adequately tested** |
| **C / C++ / C# / PHP / Ruby / Swift / Kotlin** | Extension detection only (`Gemfile`/`Rakefile` for Ruby) | `composer.json` / `Gemfile` existence only (no parser) | None | **Detected (extension unit test only), NOT integration-tested** |
| **HTML / CSS / Shell** | Extension detection only | N/A | None (`Makefile` tracked separately as build-system indicator) | **Extension test only** |
| **Elixir / Scala / Dart / Zig / Terraform / Nix** | Not mapped | Not supported | None | **Not currently supported** |

## Highest-Priority Testing & Support Gaps

1. **Dedicated fixture tests for Vue, Angular, Django, and Flask** indicator detection (currently only React, Next.js, Express, and FastAPI are integration-tested).
2. **Fixture tests for `pnpm` and `Bun` solo repos** (currently `npm`, `yarn`, and conflicting lockfile pairs are covered).
3. **Full TOML parsing vs basic section parsing** for complex `pyproject.toml` / `Cargo.toml` files (multi-line inline tables, workspace inheritance).
4. **Java (`pom.xml` / Gradle), Ruby (`Gemfile`), and PHP (`composer.json`)** manifest parsers if expanding beyond JS/TS, Python, Rust, and Go.
