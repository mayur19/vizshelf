/**
 * Chart spec format, version 1. Semantics are pinned down in docs/SPEC.md;
 * the reference evaluator is the executable form of that document.
 */

export type Mark = "bar" | "line" | "area" | "point" | "table";

export type Aggregate = "sum" | "count" | "count_distinct" | "avg" | "min" | "max";

export interface Dimension {
  /** Field reference such as "store.region". */
  field: string;
  /** Output column name; defaults to the field reference. */
  as?: string;
}

export type FilterOp =
  | "eq" | "neq" | "in" | "not_in" | "lt" | "lte" | "gt" | "gte" | "between" | "is_null" | "not_null";

export interface Filter {
  field: string;
  op: FilterOp;
  value?: number | string;
  values?: (number | string)[];
}

/** Table calculations, evaluated over the aggregated rows of the chart. */
export type TableCalc =
  | { type: "running_total"; along: string[]; partitionBy?: string[] }
  | { type: "rank"; method: "competition" | "dense" | "ordinal" | "percent"; order: "asc" | "desc"; partitionBy?: string[] }
  | { type: "moving_avg"; along: string[]; preceding: number; following: number; minPeriods?: number; partitionBy?: string[] }
  | { type: "percent_of_total"; partitionBy?: string[] }
  | { type: "difference"; along: string[]; lag: number; partitionBy?: string[] };

/**
 * Level-of-detail expression. The inner aggregate is computed per group of
 * the LOD dimensions; the measure's own `agg` then combines those values up
 * to the chart's level (see SPEC §6 for the weighting rule).
 */
export interface Lod {
  kind: "fixed" | "include" | "exclude";
  dims: string[];
  inner: { agg: Aggregate; field?: string };
}

export interface Measure {
  name: string;
  agg: Aggregate;
  /** Omitted only for count, meaning COUNT(*). */
  field?: string;
  lod?: Lod;
  calc?: TableCalc;
}

export interface SortKey {
  /** Output column name (dimension `as`/field, or measure name). */
  by: string;
  dir: "asc" | "desc";
}

export interface ChartSpec {
  version: 1;
  id: string;
  mark: Mark;
  dimensions: Dimension[];
  measures: Measure[];
  filters?: Filter[];
  sort?: SortKey[];
  limit?: number;
}

export function dimName(d: Dimension): string {
  return d.as ?? d.field;
}
