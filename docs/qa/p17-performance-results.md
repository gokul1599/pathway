# P17 Performance & Resource Results

**Date:** 2026-12-31
**Environment:** Windows (`win32`), Node.js `v24.19.0`, synthetic TypeScript files generated inside isolated `os.tmpdir()` directories (`20` subdirectories each, cleaned up in `finally`).

## Synthetic Repository Benchmarks

| Target Files | Files Scanned | Dirs | Truncated | Duration (ms) | Heap Delta (MB) | Report Size (bytes) |
| ---: | ---: | ---: | --- | ---: | ---: | ---: |
| 100 | 100 | 20 | `false` | 87 | 0.71 | 21,268 |
| 1,000 | 1,000 | 20 | `false` | 276 | 0.78 | 140,321 |
| 5,000 | 5,000 | 20 | `false` | 1,133 | 2.74 | 676,322 |
| 10,000 | 10,000 | 20 | `false` | 2,437 | 1.33 | 1,348,824 |

## Observations

- Throughput scales approximately linearly (~4,100 files/sec at 10,000 files on Windows NTFS).
- Heap delta stays under `3 MB` across all measured sizes (note: GC fluctuations explain `10,000` reporting lower delta than `5,000`).
- Default safety limit `maxFiles: 10_000` and `maxDurationMs: 10_000` provide generous headroom (10,000 files finished in `2.4s`, well under `10s`).
- JSON report payload at 10,000 files is ~`1.35 MB` because `entries` is included in CLI/core reports; the dashboard API intentionally strips `entries` from responses.
