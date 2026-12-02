# Vizshelf

Drag fields onto shelves and get a chart. Under the shelves, Vizshelf compiles each chart into SQL for **PostgreSQL**, **MariaDB** and **SQLite**: running totals, ranks, moving averages, percent of total and level-of-detail measures. The results have to be the same on all three databases.

"The same" is strict. We compare every answer with a plain TypeScript reference evaluator, over generated fact tables that grow to 100 million rows, across a suite of 20,000 generated chart specs. A rank that breaks a tie differently is a failure. So is a NULL in the wrong place, or an average that rounds differently in the sixth decimal. Charts also have to refresh within written time budgets.

This is an early starter. The data generator, the spec format, part of the reference evaluator, a SQLite-only compiler for plain grouped charts and the cross-check runner work today. Most of the system does not exist yet. See the table below and [docs/TASKS.md](docs/TASKS.md).

## Where things stand

| Area | Done | Pending |
|---|---|---|
| Data generator | Seeded star schema (1 fact, 4 dimensions), any shard reproducible on its own, CSV writer, dev/small/medium/full scales | Parallel writer, binary snapshot, extreme values past 2^53, drift, second fact table (M01) |
| Database loading | SQLite in memory for the dev-scale check | Bulk loaders for PostgreSQL, MariaDB and SQLite at 100M rows, checksums, appends (VS-111..VS-116) |
| Spec language | v1 types and a validator | JSON Schema, binning, calculated fields, top-N, measure filters (M02) |
| Reference evaluator | Filters with SQL NULL logic, LEFT JOIN semantics, six aggregates, exact dec6 rounding, total order, limit | Running total, rank, moving average, percent of total, difference, FIXED/INCLUDE/EXCLUDE, parallel and out-of-core evaluation (M03) |
| Compiler | Plain grouped queries for SQLite | Logical plan, window functions, LOD sub-plans, exact rounding in SQL (M04) |
| PostgreSQL | Driver connects | Whole emitter (M05) |
| MariaDB | Driver connects | Whole emitter, NULL ordering, binary collation, decimal semantics (M06) |
| SQLite | Plain grouped charts pass strictly | Exact AVG, calcs, LOD, overflow, performance at 100M (M07) |
| Cross-check | Runner with per-dialect and overall counts, strict comparison, JSON report | Parallel, resumable, shrinking, HTML diff, full-scale mode, fuzzing (M08) |
| Performance | Nothing | Rollups, result cache, filter-change reuse, cancellation (M09) |
| Server | Chart endpoint over the reference evaluator | Database-backed charts, dashboards, streaming answers (M10) |
| UI | Two shelves, drag and drop, bar chart, table, SQL panel | Full shelf set, every mark, canvas renderer, calc and LOD editors, dashboards (M11) |
| Browser tests | None | Playwright suite and render bench (M12) |

### The numbers today

| Check | Result |
|---|---|
| Hand-worked reference fixtures | 10 / 18 pass (8 need table calculations or LOD) |
| Cross-check, 20,000 specs at dev scale, all three databases | **0 / 20,000** |
| Cross-check, SQLite only | 3,739 / 20,000 (every plain spec; 16,261 need calcs or LOD in the reference) |
| Cross-check, PostgreSQL / MariaDB | 0 / 20,000 each (no emitter) |
| Time budgets met | 0 / 11 (B02 measured and missed, B04 only projected, 9 blocked) |
| Tasks | 165 open: 16 S, 87 M, 51 L, 11 XL |

## Stack

- **TypeScript on Node.js 22** for everything: generator, reference evaluator, compiler, runner, server. `tsc` is the only build step.
- **PostgreSQL** through `pg`, **MariaDB** through `mysql2`, **SQLite** through Node's built-in `node:sqlite` (Node 22.13 or newer).
- **Browser UI** in plain TypeScript and SVG, no framework. Canvas rendering for large charts is planned.
- **Tests** with `node:test`. Browser tests will use Playwright with Chrome.
- No network access is needed at runtime. Packages come from your npm mirror.

## Running it

```sh
npm install
npm test                  # unit tests; database tests skip unless configured
npm run fixtures          # hand-worked reference cases
npm run specs             # writes the 20,000-spec suite to out/specs.jsonl
npm run check:quick       # 2,000 specs over 20,000 rows
npm run check             # 20,000 specs over 20,000 rows (about a minute)
npm run bench             # budgets/budgets.json, B02 at 10M rows in memory
npm run gen -- --scale small --shards 4   # CSV files under data/
npm run serve             # http://127.0.0.1:8640
```

To include PostgreSQL or MariaDB, point the runner at a server:

```sh
export VIZSHELF_PG_URL=postgres://localhost/vizshelf
export VIZSHELF_MARIADB_URL=mysql://user@localhost/vizshelf
```

Without these the databases are reported as unavailable and counted as failures, not skipped.

## How it fits together

```
spec (JSON) ──► validate ──► reference evaluator ──────────────► expected rows
                    │
                    └──► compiler ──► SQL per dialect ──► database ──► actual rows
                                                                          │
                              strict comparison (docs/SPEC.md §7) ◄───────┘
```

- `src/data`: schema, seeded generator, CSV output
- `src/spec`: spec types and validation
- `src/ref`: reference evaluator, decimal policy, hand-worked fixtures
- `src/compile`: spec to SQL
- `src/db`: database adapters
- `src/check`: comparison and the cross-check runner
- `src/specgen`: the 20,000-spec generator
- `src/bench`: budget harness
- `src/server`, `web`: the chart builder

## The rules that matter

[docs/SPEC.md](docs/SPEC.md) pins down every place where databases tend to disagree:

- where NULLs sort
- how ties rank
- text collation
- how averages round
- what a level-of-detail measure is weighted by
- what an empty aggregate returns

If you find a case it doesn't cover, add a fixture to `tests/fixtures/ref/cases.json` with the arithmetic written out, then fix the code.

## License

MIT. See [LICENSE](LICENSE).
