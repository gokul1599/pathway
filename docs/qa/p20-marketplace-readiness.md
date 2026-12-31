# P20 Marketplace Release Readiness (`v0.1.2`)

## Standalone Action Synchronization
- **Repository:** `gokul1599/pathway-action`
- **Previous commit (`v0.1.1`):** `1ab2008dd04fc3953e1b9c79169865229591c2c1`
- **Candidate / release commit (`v0.1.2`):** `e8e505bc18cc99d08f9de305e843eaf9fa8aa099`
- **Annotated tag:** `v0.1.2` (`019028295dd2d5d72343c2f92fd417e930374edf`)
- **Release URL:** https://github.com/gokul1599/pathway-action/releases/tag/v0.1.2
- **Canonical source commit:** `1babbf4a1211849a0c79181aef77c790d76e55fc`
- **Dependency added:** `smol-toml@1.9.1` (`BSD-3-Clause`, zero transitive deps, bundled in `action-dist/index.js`)
- **Environment:** Node `v24.19.0`, npm `11.17.0`

## Bundle Comparison
| Version | Size (bytes) | SHA-256 |
| --- | ---: | --- |
| `v0.1.1` | 107,666 | `CCF628F94BB1E4C80B68A7951FCDF5443184A23826FB4C1E9D1CAF4B8B5C8490` |
| `v0.1.2` | 133,141 | `BE93E142D823B5237CADCFDF80720BEE4E193D0B8FFA516FDE6976A56826CD80` |

## Verification
- **Isolated standalone bundle test** (no `node_modules`, Flask-style fixture): exit `0`, zero warnings, `pm: ["uv"]`, `std: ["PEP 621"]`, `lock: ["uv.lock"]`, `deps: 6`, `devDeps: 2`, `parseError: null`.
- **Pre-release external consumer smoke test** (exact SHA `e8e505b`, run [`52914861855`](https://github.com/gokul1599/pathway-action-consumer-smoke/actions/runs/52914861855)): `3/3` jobs **SUCCESS**.
- **Post-release external consumer smoke test** (published tag `@v0.1.2`, run [`52914961339`](https://github.com/gokul1599/pathway-action-consumer-smoke/actions/runs/52914961339)): `3/3` jobs **SUCCESS**.
- **Historical tags preserved:** `v0.1.0` (`9b1e3e0`), `v0.1.1` (`f708304`).
- **Release decision:** **PUBLISHED (`v0.1.2`)**.
