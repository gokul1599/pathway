# P17 Security Findings

**Overall Status:** No Critical, High, or Medium confirmed vulnerabilities found.

| Severity | Count | Summary |
| --- | ---: | --- |
| Critical | 0 | None |
| High | 0 | None |
| Medium | 0 | None |
| Low | 1 | `uv` / modern PEP 621 Python repos without `poetry.lock` or `requirements.txt` report `packageManager: "none"` (accuracy gap, not a security defect) |
| Informational | 2 | (1) Default `pathway scan` without target scans `cwd`; (2) Symlink file creation requires elevated permissions/Developer Mode on Windows (junctions tested instead) |

## Finding Details

### [Low] Python `uv` / PEP 621 package manager gap
- **Affected file:** `src/analyzers/dependencies.ts`
- **Reproduction:** Live scan of `https://github.com/fastapi/fastapi` (`pyproject.toml` present without `poetry.lock` or `requirements.txt`).
- **Impact:** Functional accuracy gap — reports `packageManager: "none"` instead of detecting `uv` / PEP 621 tooling. No security impact.
- **Evidence:** Live smoke test returned `primaryLanguage: "Python"`, `packageManager: "none"`, `filesScanned: 3319`.
- **Recommended correction:** Evaluate `uv.lock` / PEP 621 detection in `v0.2.0` after collecting user feedback.
- **Regression test exists:** No (planned for `v0.2.0` feature work).

## Verified Security Controls

- **Path traversal & sibling prefix:** Blocked via `path.relative` in `src/fs/guard.ts` (covered by `p17-fs-security.test.ts`).
- **Symlink / junction escapes:** Blocked via `isSymbolicLink()` + `lstat` + `O_NOFOLLOW` + `realpath` re-check.
- **Secret non-leakage:** 11 synthetic secret markers (`.env`, `.env.local`, `.env.production`, `id_rsa`, `server.key`, `cert.pem`, `credentials.json`, `secrets.yaml`, `.npmrc`, `service-account.json`, `.env.example`) verified absent from JSON and terminal outputs.
- **README command non-execution:** Malicious bash & inline Node `writeFileSync` payloads verified not executed (`p17-readme-adversarial.test.ts`).
- **GitHub SSRF / redirects / token isolation:** Cross-host redirects refused, tokens never leaked in 401/403 errors, invalid URLs/ports/queries/fragments/encoding rejected (`p17-github-adversarial.test.ts`).
- **Action output & Markdown injection:** Randomized `ghadelimiter_<uuid>` heredoc and `escapeMarkdown()` neutralize newlines, headings, code fences, HTML, control chars, and `::` commands (`p17-action-adversarial.test.ts`).
- **Dashboard API bounds & error leakage:** `4096 + 1` byte requests return `413`; malformed schemas return structured JSON with zero stack traces or server paths (`p17-api-adversarial.test.ts`).
- **Dependency vulnerabilities:** `0` vulnerabilities in both root and `apps/dashboard`.
