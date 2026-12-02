# Tasks

Everything left to build, grouped into milestones. Each task has a size and a "done when" line that can be checked. A task is finished only when its check passes and nothing in the cross-check or the fixtures got worse.

Sizes: **S** small and local, **M** a focused piece of work across a few files, **L** a subsystem or a hard semantic problem, **XL** a large subsystem with its own test strategy.

Stubs in the code name the task that owns them, e.g. `not implemented: PostgreSQL emitter (VS-501)`.

Total: 165 tasks (16 S, 87 M, 51 L, 11 XL).

| Milestone | Tasks |
|---|---|
| [M01 Data generation and loading](#m01-data-generation-and-loading) | 17 |
| [M02 Spec language](#m02-spec-language) | 10 |
| [M03 Reference evaluator](#m03-reference-evaluator) | 17 |
| [M04 Compiler core](#m04-compiler-core) | 18 |
| [M05 PostgreSQL dialect](#m05-postgresql-dialect) | 8 |
| [M06 MariaDB dialect](#m06-mariadb-dialect) | 9 |
| [M07 SQLite dialect](#m07-sqlite-dialect) | 8 |
| [M08 Cross-check runner](#m08-cross-check-runner) | 12 |
| [M09 Query performance](#m09-query-performance) | 18 |
| [M10 Server and API](#m10-server-and-api) | 10 |
| [M11 Chart builder UI](#m11-chart-builder-ui) | 15 |
| [M12 Browser tests](#m12-browser-tests) | 8 |
| [M13 Benchmarks and budgets](#m13-benchmarks-and-budgets) | 9 |
| [M14 Operations and documentation](#m14-operations-and-documentation) | 6 |

## M01 Data generation and loading

Where it stands: The generator exists and is deterministic. It runs on one thread, holds everything in memory for the reference, and nothing loads the data into a real database at scale yet.

| ID | Size | Task | Done when | Needs |
|---|---|---|---|---|
| VS-101 | S | Write a `gen --verify` mode that recomputes per-shard row counts and a checksum of every column and writes `manifest.json` next to the CSV files | manifest matches across two runs and across different shard counts |  |
| VS-102 | L | Columnar binary snapshot of the generated tables (`.vzs`) that the reference can memory-map instead of regenerating | 10M-row snapshot loads in under 2 s; reference results identical to the in-memory path |  |
| VS-103 | M | Seasonality and promotions in the fact generator: weekday and month effects, plus promotion weeks that change discounts | effects visible in a monthly chart; every value is still a pure function of (seed, row) |  |
| VS-104 | L | Dimension drift: products that change category and stores that move region over time, modelled as extra dimension rows with validity ranges | the reference and all three databases agree on charts that group by the current and by the historical attribute |  |
| VS-105 | M | Extreme-value rows: a seeded 0.01% of rows with very large amounts and units near the type limits, so sums at 100M rows exceed 2^53 | SUM at full scale exceeds 2^53 for at least one group, and the reference still computes it exactly (BigInt path) | VS-106 |
| VS-106 | M | Exact integer accumulation in the reference: switch sum accumulators to BigInt or split hi/lo numbers only when a group can overflow 2^53 | no precision loss on VS-105 data; B02 not made slower by more than 10% |  |
| VS-107 | S | Unicode text in dimensions: city and brand names with accents, CJK and characters outside the BMP | text sorting by code point verified in a fixture; loaders keep bytes intact |  |
| VS-108 | L | Parallel CSV writer using worker threads, one shard per worker, with back-pressure and an ordered manifest | 100M rows written with 4 workers within budget B04; output byte-identical to the single-thread writer |  |
| VS-109 | M | Generator for the second fact table `fact_returns` (returns joined to sales lines) to exercise multi-fact charts | returns reference valid sale ids; return rate per category within 1% of the configured value |  |
| VS-110 | M | Snowflake option: split `dim_product` into product, subcategory and category tables behind a flag | compiler and reference produce identical results on star and snowflake layouts | VS-404 |
| VS-111 | L | PostgreSQL bulk loader: create tables, COPY the CSV shards in parallel, then build indexes and run ANALYZE | full scale loads within B05; row counts and column checksums match the manifest |  |
| VS-112 | L | MariaDB bulk loader: LOAD DATA LOCAL INFILE per shard, binary collation on text columns, keys added after load | full scale loads within B05; checksums match; text columns compare case-sensitively |  |
| VS-113 | L | SQLite file loader: page size, journal mode and cache tuned for bulk insert, prepared statements per shard, indexes after load | full scale loads within B05; database file reopens and passes `PRAGMA integrity_check` |  |
| VS-114 | M | Loader checksums: after any load, run the same aggregate checksum query on the database and compare it with the manifest | a single altered row in a shard is detected and reported with the table and column |  |
| VS-115 | L | Incremental append: add a day of new sales to every database and the reference snapshot without reloading | appended data visible in all four; cross-check still passes on the affected specs |  |
| VS-116 | M | Index and statistics plan per database, documented and applied by the loaders (covering indexes for the dashboard specs) | EXPLAIN of each dashboard spec uses the intended index on all three databases |  |
| VS-117 | S | `gen` CLI: `--tables` filter and a `--dry-run` that prints sizes and estimated disk use | estimates within 10% of the real output at small scale |  |

## M02 Spec language

Where it stands: The v1 types and a validator exist. Nothing beyond that.

| ID | Size | Task | Done when | Needs |
|---|---|---|---|---|
| VS-201 | M | JSON Schema for spec v1, generated from the TypeScript types and checked in, with the validator using it for structural checks | every generated spec validates against the schema; schema and types cannot drift (test compares them) |  |
| VS-202 | M | Semantic validation: calc `along` and `partitionBy` must be on a shelf, LOD include/exclude rules, sort keys, type checks for every aggregate | each rule has a failing example in tests; error messages name the measure and field |  |
| VS-203 | L | Date binning dimensions: `bin: week|month|quarter|year` on `date.date_key`, with ISO week rules written down | fixtures for week 53 and year boundaries pass in the reference and all dialects |  |
| VS-204 | M | Numeric binning dimensions with fixed width and explicit edges; NULL goes to its own bin | fixtures for edge values and negative numbers pass everywhere |  |
| VS-205 | XL | Calculated fields: a small expression language (arithmetic, IF, COALESCE, comparisons) usable as dimension or inside aggregates | parser, type checker and reference implementation; division by zero gives NULL in all dialects |  |
| VS-206 | L | Top-N filter on a dimension by a measure ("top 10 products by sales"), evaluated before the view's own grouping | fixture with ties at the cutoff passes; ties resolved by the total order |  |
| VS-207 | L | Measure filters (HAVING) and their interaction with table calculations, written into SPEC.md | fixtures where filtering before and after the calculation give different answers |  |
| VS-208 | S | Spec normalisation: defaults filled in, dimension order kept, hash for caching | two specs that mean the same thing hash the same |  |
| VS-209 | M | Spec v2 migration path: version field handling and an upgrader for v1 specs | all 20,000 v1 specs upgrade and give identical results |  |
| VS-210 | M | Dual-axis and multi-measure charts: several measures with independent calculations on one chart | generator covers it; reference handles it |  |

## M03 Reference evaluator

Where it stands: Filters, grouping, the six aggregates, ordering and limit are done and pass 10 of 18 hand-worked fixtures. Every table calculation and LOD form is a stub.

| ID | Size | Task | Done when | Needs |
|---|---|---|---|---|
| VS-301 | M | Running total in the reference, with partitions, NULL handling and ordering along the stated fields (SPEC §8.2) | fixture f11 passes plus new fixtures for partitions and NULL gaps |  |
| VS-302 | L | Rank in the reference: competition, dense, ordinal and percent, ascending and descending, NULL measures (SPEC §8.3) | fixtures f12 and f18 pass; new fixtures for every method with three-way ties |  |
| VS-303 | M | Moving average with preceding/following/minPeriods and exact dec6 results (SPEC §8.4) | fixture f14 passes; windows that cross partition edges are tested |  |
| VS-304 | M | Percent of total with partitions and zero totals (SPEC §8.5) | fixture f13 passes; a zero-total partition yields NULL |  |
| VS-305 | M | Difference with lag (SPEC §8.6) | new fixtures for lag past the start of a partition |  |
| VS-311 | L | FIXED level of detail in the reference, including NULL LOD keys and the group weighting rule (SPEC §6.2) | fixture f15 passes; weighting differs from row weighting in a dedicated fixture |  |
| VS-312 | M | INCLUDE level of detail (SPEC §6.3) | fixture f17 passes |  |
| VS-313 | M | EXCLUDE level of detail (SPEC §6.4) | fixture f16 passes |  |
| VS-314 | L | LOD measures combined with table calculations (the `mixed` family) | 100 generated mixed specs evaluated by hand-checked spot checks; documented order of evaluation |  |
| VS-315 | L | Second, independently written evaluator for calculations (row-at-a-time, no shared helpers) used as a cross-check of the reference itself | both evaluators agree on all 20,000 specs at dev scale |  |
| VS-316 | L | Forty more hand-worked fixtures covering every rule in SPEC.md, each with its arithmetic written out | fixture count at least 58; every SPEC section cited by at least one fixture |  |
| VS-317 | L | Dictionary-encoded grouping in the reference (integer group ids instead of JSON keys) | B02 met at 10M rows with no change in results |  |
| VS-318 | L | Parallel reference evaluation across 4 worker threads with per-worker partial aggregates merged exactly | B02 and B03 met; results identical to single-thread |  |
| VS-319 | M | Streaming evaluation from the binary snapshot without materialising all columns | memory stays under 2 GB at 10M rows |  |
| VS-320 | M | Reference result cache keyed by spec hash and dataset manifest | second run of the 20,000-spec suite skips every reference evaluation |  |
| VS-321 | XL | Out-of-core reference evaluation for 100M rows: chunked scans, spill-to-disk for high-cardinality groups and count_distinct | full-scale reference results for all 20,000 specs within the B11 window; memory under 8 GB |  |
| VS-322 | M | Exact count_distinct at 100M rows with bounded memory (sorted runs merged on disk) | exact counts for customer_id at full scale verified against a database |  |

## M04 Compiler core

Where it stands: Today the compiler is a straight string builder for plain grouped queries. Calculations and LOD need a real plan.

| ID | Size | Task | Done when | Needs |
|---|---|---|---|---|
| VS-401 | XL | Logical plan: scan, join, filter, aggregate, window, LOD sub-plans, sort, limit as typed nodes built from a spec | every spec family produces a plan; plans print readably in tests |  |
| VS-402 | M | Join planning: only the dimensions a plan needs, inner joins where the key is NOT NULL and the result cannot change | plain specs keep identical results; EXPLAIN shows fewer joins |  |
| VS-403 | M | Filter push-down into LOD sub-plans according to SPEC §6.5 | fixtures where filters must and must not reach the LOD pass |  |
| VS-404 | M | Schema mapping layer so star and snowflake layouts compile from the same plan | VS-110 layouts pass the cross-check |  |
| VS-405 | L | Physical plan per dialect: choose window functions vs. self-joins vs. pre-aggregated CTEs based on dialect capabilities | each choice is covered by a spec that would be wrong or slow with the other choice |  |
| VS-406 | M | Parameter binding and literal escaping shared across dialects, with type-correct placeholders | no string literal reaches SQL text; numeric parameters typed per dialect |  |
| VS-407 | M | Plan cache keyed by normalised spec | B01 met for repeated specs |  |
| VS-408 | M | SQL pretty printer and stable formatting for golden tests | golden files for 200 specs per dialect |  |
| VS-409 | S | Compiler error type with spec path ("measures[2].calc.along") for user-facing messages | messages appear in the UI |  |
| VS-421 | L | Table calculations in the plan: window nodes with partition, order and frame, mapped from the five calc types | calc specs compile for every dialect that has an emitter |  |
| VS-422 | L | Exact moving average in SQL: integer sums and counts in the window, rounding done in SQL the same way as SPEC §7 | no dec6 mismatches on 2,000 moving-average specs in any database |  |
| VS-423 | M | Percent rank and percent of total with exact rounding in SQL | no dec6 mismatches on 2,000 specs |  |
| VS-424 | L | Ordinal rank tie-break: emit the full total order (remaining dimensions, NULL placement) inside the window ORDER BY | ordinal ranks identical across databases on specs with heavy ties |  |
| VS-431 | L | LOD sub-plans: fixed, include, exclude as grouped sub-queries joined back at the right grain | LOD specs compile for every dialect that has an emitter |  |
| VS-432 | L | Group-weighted outer aggregation for LOD (SPEC §6.2) without double counting when several view rows share an LOD group | fixture f15 and generated LOD specs match the reference |  |
| VS-433 | M | NULL-safe joins for LOD keys (NULL is a group) in each dialect | LOD specs with NULL customer ids match |  |
| VS-434 | XL | Combined LOD + calc plans (the `mixed` family) with correct evaluation order | all mixed specs match the reference on all three databases |  |
| VS-435 | XL | Calculated fields (VS-205) compiled for all three dialects with identical NULL, division and rounding behaviour | 500 generated specs with calculated fields match the reference on every database | VS-205 |

## M05 PostgreSQL dialect

Where it stands: Not started. The driver connects and runs SELECT 1.

| ID | Size | Task | Done when | Needs |
|---|---|---|---|---|
| VS-501 | L | PostgreSQL emitter for plain grouped queries: quoting, $n parameters, NULLS FIRST/LAST | plain family passes on PostgreSQL at dev scale |  |
| VS-502 | L | Exact numeric results: SUM over bigint returns numeric, AVG as numeric rounded half away from zero to 6 places | no dec6 or int mismatches on the plain family |  |
| VS-503 | M | Text ordering in the C collation regardless of database default | specs over Unicode text match the reference |  |
| VS-504 | L | Window functions for all calc types including RANGE vs ROWS frames | calc families pass on PostgreSQL |  |
| VS-505 | L | LOD emission with CTEs and NULL-safe joins (IS NOT DISTINCT FROM) | LOD families pass on PostgreSQL |  |
| VS-506 | M | Query plan checks: EXPLAIN on the dashboard set must use the indexes from VS-116 | no sequential scan of the fact table for filtered dashboard specs |  |
| VS-507 | L | Parallel query settings and work_mem guidance for 100M rows on 4 cores, verified by the cold dashboard bench | B06 met for PostgreSQL |  |
| VS-508 | S | Statement timeout and cancellation for abandoned chart requests | a cancelled request frees the backend within 100 ms |  |

## M06 MariaDB dialect

Where it stands: Not started. The driver connects and runs SELECT 1.

| ID | Size | Task | Done when | Needs |
|---|---|---|---|---|
| VS-601 | L | MariaDB emitter for plain grouped queries: backtick quoting, ? parameters | plain family passes on MariaDB at dev scale |  |
| VS-602 | L | NULL ordering without NULLS FIRST/LAST syntax (ISNULL() sort keys) for every ORDER BY the compiler emits | no NULL-position mismatches on any family |  |
| VS-603 | M | Binary collation for text comparison and grouping; default collations are case- and accent-insensitive and merge groups | specs grouping by mixed-case text match the reference |  |
| VS-604 | L | Decimal semantics: AVG and division precision (div_precision_increment), ROUND behaviour on DECIMAL vs DOUBLE | no dec6 mismatches |  |
| VS-605 | L | Window functions for all calc types; work around frame forms MariaDB rejects | calc families pass on MariaDB |  |
| VS-606 | L | LOD emission with derived tables and NULL-safe joins (<=>) | LOD families pass on MariaDB |  |
| VS-607 | M | Driver value shapes: BIGINT and DECIMAL as strings, no float conversion anywhere on the path | no driver-induced mismatches on extreme-value data (VS-105) |  |
| VS-608 | L | Server settings and index plan for 100M rows on 4 cores, verified by the cold dashboard bench | B06 met for MariaDB |  |
| VS-609 | S | Query timeout and KILL QUERY on cancellation | a cancelled request frees the connection within 100 ms |  |

## M07 SQLite dialect

Where it stands: Plain grouped queries compile and pass the strict comparison at dev scale (3,739 of 20,000 specs, which is every plain spec). Everything else is open.

| ID | Size | Task | Done when | Needs |
|---|---|---|---|---|
| VS-701 | L | Exact AVG in SQLite: compute from integer SUM and COUNT and round in SQL with integer arithmetic, not from the float AVG() | no dec6 mismatches on 20,000 plain specs at 1M and 10M rows |  |
| VS-702 | M | Order by the rounded value: sort keys on avg measures use the dec6 form so near-ties sort like the reference | no ordering mismatches on avg sorts with near-ties (dedicated fixture) |  |
| VS-703 | M | Integer overflow: SQLite SUM raises on overflow beyond int64; detect and fall back to a split sum | VS-105 data passes |  |
| VS-704 | L | Window functions for all calc types (SQLite 3.25+ syntax) | calc families pass on SQLite |  |
| VS-705 | L | LOD emission for SQLite (no FULL JOIN in older versions; IS for NULL-safe equality) | LOD families pass on SQLite |  |
| VS-706 | L | Covering indexes and pre-aggregated tables so the dashboard set runs within budget on a single-threaded engine | B06 met for SQLite |  |
| VS-707 | M | Read-only connection pool with one connection per worker thread for parallel chart requests | 4 concurrent requests run in parallel; no SQLITE_BUSY |  |
| VS-708 | S | Report the SQLite version and refuse to run below 3.35 | clear error on old versions |  |

## M08 Cross-check runner

Where it stands: The runner works end to end for SQLite in memory and reports per-dialect and overall pass counts. It is single-threaded and only works at dev scale.

| ID | Size | Task | Done when | Needs |
|---|---|---|---|---|
| VS-801 | M | Run specs in parallel across 4 workers with one connection per database per worker | 20,000 specs at dev scale in under 30 s |  |
| VS-802 | M | Resumable runs: write outcomes as they happen, skip finished specs on restart | killing and restarting a full run loses at most one spec per worker |  |
| VS-803 | L | Failure shrinking: for a failing spec, remove dimensions, measures and filters while it still fails, and print the smallest failing spec | shrunk specs printed for every mismatch in the report |  |
| VS-804 | M | Diff report: HTML page with the spec, SQL, reference rows and database rows side by side, mismatch highlighted | report opens in Chrome; links from the summary to each failure |  |
| VS-805 | M | Mismatch classifier: rank tie, NULL position, rounding, row count, type, and "other" | every mismatch in a run is classified; counts shown per class |  |
| VS-806 | M | Dataset fingerprint in every report so results from different data are never compared | runner refuses to merge reports with different fingerprints |  |
| VS-807 | M | Targeted rerun: `check --only s01234,s05678` and `--family rank` | reruns produce the same outcomes as the full run for those specs |  |
| VS-808 | XL | Full-scale mode: drive the databases at 100M rows with reference results from VS-321, within B11 | a full run completes and writes a report |  |
| VS-809 | M | Seed sweep: run 2,000 specs at five other seeds to catch overfitting to seed 1 | no family drops more than 1 point on other seeds |  |
| VS-810 | L | Adversarial spec families: specs designed around known traps (heavy ties, all-NULL groups, empty filters, text with case variants) | at least 500 adversarial specs added to the suite as a separate set |  |
| VS-812 | XL | Differential fuzzing: mutate specs guided by which compiler branches they reach, run them on all three databases and the reference, and save every new mismatch as a regression spec | a nightly run of 100,000 mutated specs finishes on the target machine; saved regressions replay deterministically |  |
| VS-811 | S | Exit code policy: non-zero if any spec fails, with a `--allow-fail` for exploratory runs | CI-style use is possible |  |

## M09 Query performance

Where it stands: Nothing is cached or pre-aggregated. Every chart would scan the fact table.

| ID | Size | Task | Done when | Needs |
|---|---|---|---|---|
| VS-901 | L | Rollup designer: from the dashboard set and recent queries, choose aggregate tables (dimension subsets) that answer most charts | rollups chosen for the dashboard set cover every chart |  |
| VS-902 | L | Rollup builder for each database, incremental after VS-115 appends | rollups stay consistent with the fact table after appends (checked by cross-check) |  |
| VS-903 | XL | Rollup matcher in the compiler: rewrite a plan to read from the smallest rollup that can answer it exactly | results identical to the fact-table plan for all 20,000 specs |  |
| VS-904 | M | Which aggregates are re-aggregable: SUM/COUNT/MIN/MAX yes, AVG via SUM and COUNT, COUNT DISTINCT never | rollup rewriting refuses non-re-aggregable measures |  |
| VS-905 | M | Result cache keyed by plan hash and data version, with size limit and LRU eviction | repeated dashboard opens served from cache; invalidated on append |  |
| VS-906 | XL | Filter-change reuse: answer a chart after a filter change from a cached broader result when the filter is on a grouped dimension | B07 met on PostgreSQL for the filter-change bench |  |
| VS-907 | M | Query batching: charts on one dashboard that share a scan run as one query with GROUPING SETS where supported | fewer database round trips; results identical |  |
| VS-908 | M | GROUPING SETS emulation for SQLite and MariaDB with UNION ALL | same results as PostgreSQL |  |
| VS-909 | M | Cancellation of stale queries when the user changes the chart before the previous answer arrives | no more than one in-flight query per chart |  |
| VS-910 | M | Admission control: limit concurrent heavy queries per database so interactive ones stay fast | B07 holds while a cold dashboard is loading in another tab |  |
| VS-911 | L | Progressive answers: return a sampled approximate chart first, then the exact one, clearly marked | exact answer always replaces the sample; samples never reach the cross-check |  |
| VS-912 | M | Interactive bench driver for B07 across all three databases | B07 measured and reported per database |  |
| VS-913 | L | Rollups for table calculations: compute calcs over rollup output instead of the fact table | B08 met on PostgreSQL |  |
| VS-914 | XL | Rollups for FIXED LOD: materialise LOD group values once per data version | B08 met for LOD charts on PostgreSQL |  |
| VS-915 | M | INCLUDE and EXCLUDE from rollups where the grain allows it | plans use rollups for these when exact |  |
| VS-916 | L | B08 on MariaDB and SQLite | B08 met on all three databases |  |
| VS-917 | M | Memory guard for the result cache and rollup metadata under 16 GB with all three databases running | no swapping during the full bench |  |
| VS-918 | M | Performance regression gate: bench results stored per commit and compared | a 10% regression on any budget is flagged |  |

## M10 Server and API

Where it stands: A small HTTP server answers charts from the reference evaluator over an in-memory dataset.

| ID | Size | Task | Done when | Needs |
|---|---|---|---|---|
| VS-1001 | M | Configuration file for databases, dataset location and cache sizes, validated at startup | bad config fails fast with a clear message |  |
| VS-1002 | M | Connection pools per database with health checks and reconnect | killing a database connection does not break the server |  |
| VS-1003 | S | Request logging with timings split into compile, queue, database and serialise | timings visible in logs and in the response |  |
| VS-1004 | XL | Chart endpoint answering from a chosen database with the compiled SQL, rollups and cache | UI charts come from PostgreSQL, MariaDB or SQLite; reference used only in check mode |  |
| VS-1005 | M | Dashboard endpoints: save, load and list dashboards of several charts, stored in SQLite | dashboards survive restarts |  |
| VS-1006 | M | Server-sent events for progressive answers and cancellation | UI receives sample then exact answer on one stream |  |
| VS-1007 | M | Field metadata endpoint with distinct-value samples and cardinality, cached | shelf drop menus show values instantly |  |
| VS-1008 | M | Check-mode endpoint: run one spec on all three databases and the reference and return the comparison | UI can show a live cross-check for the current chart |  |
| VS-1009 | S | Graceful shutdown: finish in-flight requests, close pools | no errors on SIGTERM during load |  |
| VS-1010 | L | Binary result encoding for large charts (columnar, typed) instead of JSON | 50,000-row responses at least 3x smaller and faster to parse |  |

## M11 Chart builder UI

Where it stands: Two shelves, drag and drop of fields, a bar chart and a table. Nothing else.

| ID | Size | Task | Done when | Needs |
|---|---|---|---|---|
| VS-1101 | M | Shelves for rows, columns, colour, size, label, detail and filters, with drag between shelves and reordering | all shelves produce valid specs |  |
| VS-1102 | M | Mark types: bar, line, area, point, table, with automatic choice from the shelf contents | every mark renders for every generated spec shape |  |
| VS-1103 | L | Canvas renderer for large mark counts with hit-testing for tooltips | B10 met in Chrome |  |
| VS-1104 | M | Axes, scales and number formatting (currency from cents, percentages from dec6) | formats match a written style guide |  |
| VS-1105 | M | Small multiples (faceting) when two dimensions are on rows and columns | grids up to 20x20 render |  |
| VS-1106 | M | Filter cards: categorical lists with search, ranges for numbers and dates, null toggle | each filter op in the spec reachable from the UI |  |
| VS-1107 | L | Table calculation editor: choose type, along and partition fields, with a preview of the ordering | every calc type can be built without editing JSON |  |
| VS-1108 | L | LOD editor for fixed, include and exclude, with an explanation of the grain | every LOD form can be built without editing JSON |  |
| VS-1109 | L | Dashboard layout: grid of charts with shared filters and cross-filtering by click | clicking a bar filters the other charts |  |
| VS-1110 | M | Undo/redo for every shelf action | 50-step history; keyboard shortcuts |  |
| VS-1111 | M | SQL panel per dialect with copy, plus the live cross-check result for the current chart | mismatches shown inline |  |
| VS-1112 | M | Keyboard access and screen-reader labels for shelves and marks | axe-style checks pass in the browser tests |  |
| VS-1113 | M | Loading and error states: progressive sample banner, cancelled, database down | each state has a browser test |  |
| VS-1114 | S | Light and dark themes | both pass contrast checks |  |
| VS-1115 | M | Export chart as PNG and SVG and data as CSV | exports match what is on screen |  |

## M12 Browser tests

Where it stands: No browser tests yet. Playwright and Chrome are available on the target machine.

| ID | Size | Task | Done when | Needs |
|---|---|---|---|---|
| VS-1201 | M | Playwright setup with the server started on a fixed dataset | one smoke test opens the builder |  |
| VS-1202 | M | Build a chart by drag and drop for each mark type and compare the rendered values with the API response | five tests, one per mark |  |
| VS-1203 | M | Filter, sort and limit interactions end to end | tests cover each filter op |  |
| VS-1204 | L | Table calculation and LOD editors end to end | each calc type and LOD form built and verified |  |
| VS-1205 | M | Dashboard cross-filtering end to end | three-chart dashboard test passes |  |
| VS-1206 | M | Visual regression screenshots for 30 reference charts with a pixel tolerance | screenshots stable across runs |  |
| VS-1207 | S | Accessibility checks on the main screens | no critical issues |  |
| VS-1208 | M | Render bench in Chrome for B10 using the performance timeline | B10 measured and reported |  |

## M13 Benchmarks and budgets

Where it stands: budgets.json has eleven written budgets. The harness measures B02 (missed) and projects B04; the rest are blocked on missing code.

| ID | Size | Task | Done when | Needs |
|---|---|---|---|---|
| VS-1301 | M | Compile bench for B01 across 20,000 specs x 3 dialects | B01 measured and met |  |
| VS-1302 | M | Reference bench for B03 | B03 measured |  |
| VS-1303 | M | Generator bench for B04 at full scale with 4 workers | B04 measured at full scale |  |
| VS-1304 | M | Loader bench for B05 per database with cold caches | B05 measured per database |  |
| VS-1305 | M | Dashboard set: 24 specs covering every family, checked in as bench/dashboard.json, plus the cold bench driver for B06 | B06 measured per database |  |
| VS-1306 | M | Server overhead bench for B09 | B09 measured |  |
| VS-1307 | M | Cross-check timing for B11 with per-phase breakdown | B11 measured |  |
| VS-1308 | S | Machine report in every bench output: cores, memory, database versions and settings | reports are comparable |  |
| VS-1309 | M | Bench history page generated from stored results | trend chart per budget |  |

## M14 Operations and documentation

Where it stands: SPEC.md, this file and the README exist.

| ID | Size | Task | Done when | Needs |
|---|---|---|---|---|
| VS-1401 | M | OPERATIONS.md: installing and tuning the three databases on a 4-core, 16 GB machine without internet access | a fresh machine reaches a full-scale load following only the document |  |
| VS-1402 | M | Dialect notes: every semantic difference found by the cross-check, with the SQL used to work around it | each note links to the fixture or adversarial spec that shows it |  |
| VS-1403 | S | CONTRIBUTING.md with how to add a fixture and how to reproduce a failing spec | new fixture added by following it |  |
| VS-1404 | M | Spec reference for chart authors with examples of every feature | every example is executed in tests |  |
| VS-1405 | S | Release checklist: cross-check, budgets, browser tests | checklist used for 0.2 |  |
| VS-1406 | M | Data dictionary page generated from schema.ts and generator settings | page stays in sync (test) |  |
