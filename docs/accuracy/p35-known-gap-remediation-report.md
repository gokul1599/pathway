# P33 — Independent Holdout Accuracy & Reliability Results (v1.0.0)

## Provenance

- **Scanner implementation revision:** `5d7d757fdaa62cc929d0b21df5040d748a009161`
- **Evaluator revision:** `e82bfdb289310ae621c6ac5de52aa16ea251316c`
- **Repository HEAD revision:** `1b068a9c2888c2c4bb54c3d4ef0b8ad67c9c91fd`
- **Corpus version:** `1.0.0`
- **Results schema version:** `1.0.0`
- **Run timestamp:** `2027-01-01T19:16:27.419Z`

## Summary

- **Total holdout repositories:** `35` (zero overlap with P30 and P32)
- **Complete scans:** `35/35`
- **Incomplete scans:** `0` | **Scan errors:** `0`
- **Evidence mismatches:** `0`
- **Total expected / detected / known gaps:** `16` / `16` / `0`
- **Evidence regression status:** **PASS**
- **Detection coverage status:** **IMPLEMENTED**

> Manually curated independent holdout sample — not statistically representative of all GitHub repositories. Never claim universal 100% accuracy from a finite benchmark.

## Per-Ecosystem Breakdown

| Ecosystem | Repos | Complete | PASS | KNOWN_GAP | MISMATCH | Detected / Expected | Known Gaps | Unexpected |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `js-ts` | 5 | 5 | 5 | 0 | 0 | 7/7 | 0 | 0 |
| `python` | 5 | 5 | 5 | 0 | 0 | 1/1 | 0 | 0 |
| `go` | 5 | 5 | 5 | 0 | 0 | 2/2 | 0 | 0 |
| `rust` | 5 | 5 | 5 | 0 | 0 | 1/1 | 0 | 0 |
| `java` | 5 | 5 | 5 | 0 | 0 | 1/1 | 0 | 0 |
| `php` | 5 | 5 | 5 | 0 | 0 | 3/3 | 0 | 0 |
| `ruby` | 5 | 5 | 5 | 0 | 0 | 1/1 | 0 | 0 |

## Category Metrics

| Category | Primary Repos | Supporting Repos | Expected (Impl / Total) | Detected | Known Gaps | False Positives | Coverage |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| `dependency-consumer` | 9 | 9 | 12 / 12 | 12 | 0 | 0 | `IMPLEMENTED` |
| `package-self-identity` | 3 | 4 | 4 / 4 | 4 | 0 | 0 | `IMPLEMENTED` |
| `framework-classifier` | 0 | 0 | 0 / 0 | 0 | 0 | 0 | `INSUFFICIENT_EVIDENCE` |
| `workspace-declaration` | 1 | 1 | 0 / 0 | 0 | 0 | 0 | `NOT_APPLICABLE` |
| `negative-control` | 22 | 22 | 0 / 0 | 0 | 0 | 0 | `IMPLEMENTED` |

## Role Counts (Observed Complete Scans)

- `runtime`: `3`
- `dev`: `4`
- `peer`: `3`
- `optional`: `0`
- `group`: `0`
- `unclassified`: `2`
- `package-identity`: `4`
- `pep621-classifier`: `0`
- `workspace-dependency`: `0`

## Repository Results

| Repository | Ecosystem | Pinned SHA | Entries | Status | Detected Frameworks |
| --- | --- | --- | ---: | --- | --- |
| `vercel/swr` | `js-ts` | `8148ef0` | 501 | PASS | React (dependency:dev), React (dependency:peer) |
| `pmndrs/zustand` | `js-ts` | `6fd8b39` | 123 | PASS | React (dependency:dev), React (dependency:peer) |
| `shadcn-ui/taxonomy` | `js-ts` | `298a885` | 249 | PASS | Next.js (dependency:runtime), React (dependency:runtime) |
| `sindresorhus/ky` | `js-ts` | `1feef4d` | 126 | PASS | Express (dependency:dev) |
| `chalk/chalk` | `js-ts` | `96a79b9` | 34 | PASS | None |
| `sanic-org/sanic` | `python` | `5ffc7b3` | 791 | PASS | Sanic (package-identity) |
| `pallets/werkzeug` | `python` | `8c997aa` | 352 | PASS | None |
| `pytest-dev/pytest` | `python` | `38878cd` | 812 | PASS | None |
| `celery/celery` | `python` | `a81ddb8` | 976 | PASS | None |
| `pallets/click` | `python` | `fb0a8e1` | 275 | PASS | None |
| `gin-contrib/cors` | `go` | `088e889` | 23 | PASS | Gin (dependency:unclassified) |
| `gin-contrib/zap` | `go` | `29c7fb2` | 28 | PASS | Gin (dependency:unclassified) |
| `stretchr/testify` | `go` | `87a7b9d` | 110 | PASS | None |
| `joho/godotenv` | `go` | `97a2850` | 19 | PASS | None |
| `sirupsen/logrus` | `go` | `c9f0e7d` | 77 | PASS | None |
| `rwf2/Rocket` | `rust` | `0ca096f` | 881 | PASS | Rocket (package-identity) |
| `actix/actix-extras` | `rust` | `22fa965` | 267 | PASS | None |
| `tower-rs/tower` | `rust` | `5246979` | 214 | PASS | None |
| `dtolnay/anyhow` | `rust` | `afa1435` | 62 | PASS | None |
| `tokio-rs/mini-redis` | `rust` | `3d93b42` | 42 | PASS | None |
| `spring-projects/spring-data-examples` | `java` | `7747029` | 8389 | PASS | Spring Boot (dependency:peer) |
| `FasterXML/jackson-core` | `java` | `55f7daf` | 583 | PASS | None |
| `qos-ch/slf4j` | `java` | `69d28be` | 642 | PASS | None |
| `google/error-prone` | `java` | `bce2dad` | 2824 | PASS | None |
| `junit-team/junit-framework` | `java` | `1f89cc3` | 3280 | PASS | None |
| `symfony/demo` | `php` | `2057831` | 298 | PASS | Symfony (dependency:runtime) |
| `slimphp/Slim` | `php` | `ac00f5b` | 169 | PASS | Slim (package-identity) |
| `livewire/livewire` | `php` | `2da0c8f` | 1386 | PASS | Laravel (dependency:dev) |
| `Seldaek/monolog` | `php` | `b68d165` | 294 | PASS | None |
| `briannesbitt/Carbon` | `php` | `e22a4b0` | 2101 | PASS | None |
| `hanami/hanami` | `ruby` | `e09d07d` | 382 | PASS | Hanami (package-identity) |
| `rack/rack` | `ruby` | `9ea4721` | 217 | PASS | None |
| `faker-ruby/faker` | `ruby` | `702f22d` | 1219 | PASS | None |
| `thoughtbot/factory_bot` | `ruby` | `6310dd3` | 327 | PASS | None |
| `puma/puma` | `ruby` | `64269db` | 533 | PASS | None |
