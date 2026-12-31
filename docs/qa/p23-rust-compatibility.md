# P23 Rust & Python Compatibility Report

## Live Remote Scanner Results (`scanGitHubRepository`)

| Repository | Ecosystem | Package Manager | Lockfile | `parseMode` | Deps / DevDeps | Parse Error | Files Scanned |
| --- | --- | --- | --- | --- | --- | --- | ---: |
| `BurntSushi/ripgrep` | Rust | `Cargo` | `Cargo.lock` | `toml` | `10` / `3` | None | 230 |
| `tokio-rs/axum` | Rust | `Cargo` | `Cargo.lock` | `toml` | `0` / `0` | None | 499 |
| `pallets/flask` | Python | `uv` | `uv.lock` | `toml` | `6` / `2` | None | 235 |
| `fastapi/fastapi` | Python | `uv` | `uv.lock` | `toml` | `7` / `15` | None | 3,319 |
| `python-poetry/poetry` | Python | `Poetry` | `poetry.lock` | `toml` | `20` / `0` | None | 1,017 |
| `psf/requests` | Python | `pip` | — | `toml` | `4` / `2` | None | 121 |

## Ripgrep Verification Details
- Runtime (`10`): `anyhow`, `bstr`, `grep`, `ignore`, `lexopt`, `log`, `serde_json`, `termcolor`, `textwrap`, `tikv-jemallocator` (target-specific).
- Dev (`3`): `serde`, `serde_derive`, `walkdir`.
- Exact match against local fixture `tests/fixtures/rust-ripgrep-style/`.
