/**
 * Seeded chart-spec generator. The official suite is 20,000 specs from
 * seed 1; a spec is a pure function of (seed, index), so a failing spec can
 * be regenerated alone from its id.
 */
import { CATEGORIES, CHANNELS, REGIONS, SEGMENTS } from "../data/generate.js";
import { Stream } from "../data/rng.js";
import { Aggregate, ChartSpec, Dimension, Filter, Lod, Mark, Measure, TableCalc } from "../spec/types.js";

export type Family =
  | "plain" | "running_total" | "rank" | "moving_avg" | "percent_of_total" | "difference"
  | "lod_fixed" | "lod_include" | "lod_exclude" | "mixed";

export const FAMILY_WEIGHTS: readonly (readonly [Family, number])[] = [
  ["plain", 18], ["running_total", 12], ["rank", 14], ["moving_avg", 10], ["percent_of_total", 10],
  ["difference", 5], ["lod_fixed", 10], ["lod_include", 7], ["lod_exclude", 7], ["mixed", 7],
];

const DATE_DIMS = ["date.year", "date.quarter", "date.month", "date.month_key", "date.weekday"];
const CAT_DIMS = [
  "store.region", "store.country", "store.city", "product.category", "product.subcategory", "product.brand",
  "customer.segment", "customer.signup_year", "sales.channel", "sales.units",
];
const NUMERIC_FIELDS = ["sales.amount_cents", "sales.units", "sales.discount_cents", "product.list_price_cents"];
const MARKS: Mark[] = ["bar", "line", "area", "point", "table"];

function measure(st: Stream, name: string): Measure {
  const kind = st.weighted([["numeric", 6], ["count", 2], ["distinct", 1], ["text", 1]] as const);
  if (kind === "count") return st.chance(0.5) ? { name, agg: "count" } : { name, agg: "count", field: st.pick(["sales.customer_id", "sales.discount_cents", "sales.channel"]) };
  if (kind === "distinct") return { name, agg: "count_distinct", field: st.pick(["sales.customer_id", "sales.product_id", "store.city", "product.brand"]) };
  if (kind === "text") return { name, agg: st.pick(["min", "max"] as Aggregate[]), field: st.pick(["product.brand", "store.city", "sales.channel"]) };
  return { name, agg: st.pick(["sum", "sum", "avg", "min", "max"] as Aggregate[]), field: st.pick(NUMERIC_FIELDS) };
}

function numericMeasure(st: Stream, name: string): Measure {
  if (st.chance(0.2)) return { name, agg: "count" };
  return { name, agg: st.pick(["sum", "sum", "avg", "max"] as Aggregate[]), field: st.pick(NUMERIC_FIELDS) };
}

function filter(st: Stream): Filter {
  switch (st.int(0, 10)) {
    case 0: return { field: "store.region", op: "in", values: [st.pick(REGIONS), st.pick(REGIONS)] };
    case 1: return { field: "sales.channel", op: st.pick(["eq", "neq"] as const), value: st.pick(CHANNELS) };
    case 2: { const y = st.int(2019, 2024); return { field: "date.year", op: "between", values: [y, y + st.int(0, 1)] }; }
    case 3: { const m = st.int(1, 12); return { field: "date.date_key", op: "between", values: [20200100 + m, 20211231] }; }
    case 4: return { field: "sales.discount_cents", op: st.pick(["is_null", "not_null"] as const) };
    case 5: return { field: "sales.units", op: st.pick(["gte", "lt"] as const), value: st.int(2, 5) };
    case 6: return { field: "customer.segment", op: st.pick(["eq", "not_in"] as const), ...(st.chance(0.5) ? { value: st.pick(SEGMENTS) } : { values: [st.pick(SEGMENTS)] }) };
    case 7: return { field: "product.category", op: "in", values: [st.pick(CATEGORIES), st.pick(CATEGORIES), st.pick(CATEGORIES)] };
    case 8: return { field: "store.city", op: st.pick(["is_null", "not_null"] as const) };
    case 9: return { field: "sales.amount_cents", op: "gt", value: st.int(1, 20) * 1000 };
    default: return { field: "product.brand", op: "neq", value: `Brand ${String(st.int(1, 400)).padStart(3, "0")}` };
  }
}

function fixFilter(f: Filter): Filter {
  // eq/neq take value; in/not_in take values.
  if ((f.op === "eq" || f.op === "neq") && f.value === undefined) return { field: f.field, op: f.op, value: f.values![0]! };
  if ((f.op === "in" || f.op === "not_in") && f.values === undefined) return { field: f.field, op: f.op, values: [f.value!] };
  return f;
}

function pickDims(st: Stream, count: number, needDate: boolean): Dimension[] {
  const out: string[] = [];
  if (needDate) out.push(st.pick(DATE_DIMS));
  while (out.length < count) {
    const f = st.chance(0.3) ? st.pick(DATE_DIMS) : st.pick(CAT_DIMS);
    if (!out.includes(f)) out.push(f);
  }
  return out.map((f) => ({ field: f }));
}

function partitionOf(st: Stream, dims: Dimension[], exclude: string[]): string[] | undefined {
  const rest = dims.map((d) => d.field).filter((f) => !exclude.includes(f));
  if (rest.length === 0 || st.chance(0.5)) return undefined;
  return [st.pick(rest)];
}

function calcFor(st: Stream, type: TableCalc["type"], dims: Dimension[]): TableCalc {
  const along = [dims[0]!.field];
  switch (type) {
    case "running_total": return { type, along, partitionBy: partitionOf(st, dims, along) };
    case "difference": return { type, along, lag: st.int(1, 3), partitionBy: partitionOf(st, dims, along) };
    case "moving_avg": return { type, along, preceding: st.int(1, 6), following: st.int(0, 2), minPeriods: st.int(1, 3), partitionBy: partitionOf(st, dims, along) };
    case "rank": return { type, method: st.pick(["competition", "dense", "ordinal", "percent"] as const), order: st.pick(["asc", "desc"] as const), partitionBy: partitionOf(st, dims, []) };
    case "percent_of_total": return { type, partitionBy: partitionOf(st, dims, []) };
  }
}

function lodFor(st: Stream, kind: Lod["kind"], dims: Dimension[]): Lod {
  const inner = st.chance(0.8) ? { agg: "sum" as Aggregate, field: st.pick(NUMERIC_FIELDS) } : { agg: "count" as Aggregate };
  const viewFields = dims.map((d) => d.field);
  if (kind === "exclude") return { kind, dims: [st.pick(viewFields)], inner };
  const candidates = ["customer.customer_id", "sales.product_id", "store.store_id", "date.month_key", "product.category", "store.region"]
    .filter((f) => !viewFields.includes(f));
  return { kind, dims: [st.pick(candidates)], inner };
}

function clean<T extends object>(o: T): T {
  return JSON.parse(JSON.stringify(o)) as T;
}

export function generateSpec(seed: number, index: number): ChartSpec & { family: Family } {
  const st = new Stream(seed, index);
  const family = st.weighted(FAMILY_WEIGHTS);
  const calcFamily = ["running_total", "moving_avg", "difference"].includes(family);
  const dimCount = family === "plain" ? st.int(0, 3) : family === "lod_exclude" ? st.int(2, 3) : st.int(1, 3);
  const dims = pickDims(st, dimCount, calcFamily);
  const measures: Measure[] = [];
  const extra = st.int(0, 2);

  if (family === "plain") {
    for (let i = 0; i <= extra; i++) measures.push(measure(st, `m${i}`));
  } else if (family.startsWith("lod_") || family === "mixed") {
    const kind = family === "mixed" ? st.pick(["fixed", "include", "exclude"] as const) : (family.slice(4) as Lod["kind"]);
    const lodKind = kind === "exclude" && dims.length < 2 ? "fixed" : kind;
    const m: Measure = { name: "m0", agg: st.pick(["sum", "avg", "max", "min"] as Aggregate[]), lod: lodFor(st, lodKind, dims) };
    if (family === "mixed") m.calc = calcFor(st, st.pick(["rank", "percent_of_total"] as const), dims);
    measures.push(m);
    for (let i = 1; i <= extra; i++) measures.push(measure(st, `m${i}`));
  } else {
    const base = numericMeasure(st, "m0");
    base.calc = calcFor(st, family as TableCalc["type"], dims);
    measures.push(base);
    for (let i = 1; i <= extra; i++) measures.push(measure(st, `m${i}`));
  }

  const filters: Filter[] = [];
  const nf = st.weighted([[0, 3], [1, 4], [2, 2], [3, 1]] as const);
  for (let i = 0; i < nf; i++) filters.push(fixFilter(filter(st)));

  const spec: ChartSpec & { family: Family } = {
    version: 1,
    id: `s${String(index).padStart(5, "0")}`,
    family,
    mark: st.pick(MARKS),
    dimensions: dims,
    measures,
  };
  if (filters.length) spec.filters = filters;
  if (st.chance(0.5)) {
    const cols = [...dims.map((d) => d.field), ...measures.map((m) => m.name)];
    spec.sort = [{ by: st.pick(cols), dir: st.pick(["asc", "desc"] as const) }];
  }
  if (dims.length > 0 && st.chance(0.3)) spec.limit = st.pick([5, 10, 20, 50]);
  return clean(spec);
}

export function generateSpecs(seed: number, count: number): (ChartSpec & { family: Family })[] {
  const out = [];
  for (let i = 0; i < count; i++) out.push(generateSpec(seed, i));
  return out;
}
