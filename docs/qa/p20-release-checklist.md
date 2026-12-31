# P20 Release Checklist (`v0.1.2`)

| Check | Status | Evidence |
| --- | --- | --- |
| P19 source verification (`smol-toml@1.9.1` exact pin) | PASS | `1babbf4a1211849a0c79181aef77c790d76e55fc`, `package.json` |
| Live `pallets/flask` remote scan | PASS | `uv`, `PEP 621`, `uv.lock`, `6`/`2` deps, `parseError: null` |
| Live `fastapi/fastapi` remote scan | PASS | `uv`, `PEP 621`, `uv.lock`, `7`/`15` deps, `parseError: null` |
| Live `python-poetry/poetry` remote scan | PASS | `Poetry`, `PEP 621`, `poetry.lock`, `20`/`0` deps, `parseError: null` |
| Live `psf/requests` remote scan (no false `uv`) | PASS | `pip`, `PEP 621`, `4`/`2` deps, `parseError: null` |
| Canonical regression suite (213 tests) | PASS | P19 run (`185` root + `19` dashboard + `9` E2E) |
| Root & dashboard `npm audit` | PASS | `0 vulnerabilities` each |
| Ubuntu / Windows / macOS CI (`52912553392`) | PASS | All 5 jobs green on Node 24 |
| Isolated standalone bundle execution (no `node_modules`) | PASS | Exit `0`, SHA-256 `BE93E142...6CD80` |
| Pre-release consumer smoke (exact SHA `e8e505b`) | PASS | Run `52914861855` (3/3 jobs green) |
| Tag & publish immutable `v0.1.2` release | PASS | `gokul1599/pathway-action` tag `v0.1.2` (`0190282`) |
| Post-release consumer smoke (`@v0.1.2`) | PASS | Run `52914961339` (3/3 jobs green) |
| Historical tags `v0.1.0` & `v0.1.1` preserved | PASS | `9b1e3e0`, `f708304` untouched |
