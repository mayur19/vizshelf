# Vizshelf specification

This document is the contract. The reference evaluator (`src/ref`) is its executable form, and every database answer is judged against the reference. Where this document and the reference disagree, that is a bug in one of them and the fix starts with a fixture.

## 1. What is being checked

A chart spec goes in. The compiler produces SQL for PostgreSQL, MariaDB and SQLite. Each database runs its SQL over the same generated data, and each answer must be **identical** to the reference evaluator's answer under the rules below. There is no tolerance.

The official suite:

- data: the generated star schema, seed 1, at `full` scale (100,000,000 fact rows)
- specs: 20,000 generated specs, seed 1 (`npm run specs`)
- a spec passes only when all three databases match the reference

Smaller scales (`dev` 20k, `small` 1M, `medium` 10M) exist for development. Numbers reported at smaller scales are labelled as such and never count towards the bar.

## 2. Data

### 2.1 Schema

| Table | Alias | Rows at full scale | Columns |
|---|---|---|---|
| `fact_sales` | `sales` | 100,000,000 | sale_id, date_key, store_id, product_id, customer_id (NULL 3%), channel (NULL 1%), units, amount_cents, discount_cents (NULL 60%) |
| `dim_store` | `store` | 2,000 | store_id, region, country, city (NULL 2%) |
| `dim_product` | `product` | 50,000 | product_id, category, subcategory, brand (NULL 1%), list_price_cents |
| `dim_customer` | `customer` | 5,000,000 | customer_id, segment (NULL 0.5%), signup_year |
| `dim_date` | `date` | 2,557 | date_key (yyyymmdd), year, quarter, month, month_key (yyyymm), weekday (Monday = 1) |

Money is stored as integer cents. Store and product picks are skewed (a few stores and products carry much of the volume); customers are skewed less.

### 2.2 Determinism

Every value is a pure function of `(seed, row, field)` (`src/data/rng.ts`). Any shard can be produced alone and the result is the same as a single run. Generated text never contains commas, quotes, newlines or the empty string, so CSV needs no quoting and an empty field always means NULL.

### 2.3 Joins

Dimensions are joined with LEFT JOIN semantics. A NULL foreign key (only `customer_id` can be NULL) gives NULL for every field of that dimension.

## 3. Chart spec

See `src/spec/types.ts`. A spec has dimensions (fields on the shelves), measures (an aggregate of a field, optionally with a level of detail and/or a table calculation), filters, sort keys and a limit. Output columns are the dimensions in order, then the measures in order. Column names are the dimension's `as` (or its field reference) and the measure's `name`.

## 4. Filters

Filters are combined with AND and applied to fact rows before any grouping. They follow SQL three-valued logic: a comparison involving NULL is unknown and the row is dropped. In particular `neq` and `not_in` drop rows where the field is NULL. Only `is_null` keeps NULL rows. `between` is inclusive on both ends.

## 5. Grouping and order

### 5.1 NULL position

NULL compares greater than every value. Ascending order puts NULLs last; descending puts them first. NULL dimension values form a single group.

### 5.2 Total order

Rows are ordered by the spec's sort keys, then by every dimension ascending in shelf order. Because grouping makes the dimension tuple unique, this is a total order: there is exactly one correct row order for every result.

Sort keys on a measure compare the **output** value, i.e. the canonical decimal of §7. Two averages that print the same are a tie, even if their unrounded values differ.

### 5.3 Text comparison

Text compares by Unicode code point (binary collation), case- and accent-sensitive. Database defaults that ignore case or accents (MariaDB's default collations do) must not change grouping, ordering, filtering or min/max.

### 5.4 Limit

`limit` keeps the first N rows of the total order, after table calculations have been computed over all rows (§8.1).

## 6. Aggregates and level of detail

### 6.1 Aggregates

| Aggregate | Over no rows / only NULLs | Output kind |
|---|---|---|
| `count` without field | 0 | int |
| `count` of a field | 0 (counts non-NULL values) | int |
| `count_distinct` | 0 (NULL is not a value) | int |
| `sum` | NULL | int |
| `avg` | NULL | dec6 |
| `min`, `max` | NULL | kind of the field |

A spec with no dimensions always returns exactly one row, even when filters remove every fact row.

### 6.2 FIXED

`{ kind: "fixed", dims: D, inner: agg(f) }`: compute `agg(f)` for each group of D over the filtered fact rows, ignoring the chart's dimensions. NULL in a D field is a group of its own.

The measure's own `agg` then combines those values up to each chart row. **Weighting rule:** the outer aggregate runs over the distinct LOD groups that appear in the chart row's fact rows, one value per LOD group, not one value per fact row. (Fixture f15: a customer with three sales in a region counts once in that region's average.)

### 6.3 INCLUDE

As FIXED with D = chart dimensions ∪ include dims.

### 6.4 EXCLUDE

As FIXED with D = chart dimensions minus exclude dims. Every chart row in the same coarser group shows the same value.

### 6.5 Filters and LOD

All spec filters apply before LOD evaluation (they are context filters). Measure filters (HAVING, VS-207) apply after.

## 7. Numbers

### 7.1 Kinds

| Kind | Canonical form | Example |
|---|---|---|
| int | whole number, no decimal point, `-` for negatives, no leading zeros | `5033` |
| dec6 | exactly six decimals | `838.833333` |
| text | the string itself | `North` |

### 7.2 Exact arithmetic and rounding

Every dec6 value is the exact rational result rounded **half away from zero** to six decimals. `avg` is `sum / count` computed exactly, not in floating point. Calculations that produce dec6 (moving average, percent of total, percent rank) are computed exactly from int or dec6 inputs and rounded once at the end. Division by zero gives NULL.

### 7.3 Database values

Driver values are converted to canonical form before comparison (`src/ref/decimal.ts`):

- strings (PostgreSQL numeric, MariaDB DECIMAL, BIGINT as string) are parsed as decimals
- floats are converted through their shortest round-trip decimal form, then rounded half away from zero
- a value with a non-zero fraction in an int column cannot be represented and is a mismatch

So a database that computes an average in floating point and lands on the wrong side of a half in the seventh decimal fails. The compiler is expected to produce exact results in SQL (VS-502, VS-604, VS-701).

## 8. Table calculations

### 8.1 Where they run

Table calculations run on the aggregated chart rows, after grouping and before sort and limit. A **partition** is the set of chart rows that share values for `partitionBy` (all rows if omitted). Within a partition, rows are ordered by the `along` fields ascending (NULLs last), then by the remaining dimensions ascending. The calculation's input is the measure's aggregated value in canonical form.

### 8.2 running_total

Cumulative sum of the input over the partition order. NULL inputs add nothing; the running total stays NULL until the first non-NULL input. Kind: int, or dec6 when the input is dec6.

### 8.3 rank

Order rows within the partition by the input (`asc` or `desc`, NULLs excluded). Rows with a NULL input get a NULL rank and do not count towards n.

- `competition`: 1, 1, 3
- `dense`: 1, 1, 2
- `ordinal`: 1, 2, 3, ties broken by the partition order of §8.1
- `percent`: (competition rank − 1) / (n − 1) as dec6; 0 when n = 1

### 8.4 moving_avg

For each row, the window is the `preceding` rows before it and the `following` rows after it within the partition order. The value is the exact average of the non-NULL inputs in the window, as dec6, or NULL when fewer than `minPeriods` (default 1) non-NULL inputs are present.

### 8.5 percent_of_total

Input divided by the sum of non-NULL inputs in the partition, as dec6. NULL when the input is NULL or the total is zero.

### 8.6 difference

Input minus the input `lag` rows earlier in the partition order. NULL when there is no such row or either value is NULL. Same kind as the input.

## 9. Cross-check outcomes

For each spec and database the runner records exactly one outcome: `pass`, `mismatch` (row count, order or any cell differs), `db_error`, `compile_not_implemented`, `ref_not_implemented`, `load_not_implemented` or `db_unavailable`. Only `pass` counts. A spec passes overall only if all three databases pass.

## 10. Time budgets

Written in `budgets/budgets.json` with their scale and machine. A budget counts as met only when measured at its stated scale on a 4-core, 16 GB machine, and only for answers that also pass the strict comparison.
