/**
 * Reference evaluator: the slow, obvious, exact implementation of SPEC.md.
 * Database output is judged against this, so clarity beats speed here.
 *
 * Implemented: filters, joins, grouping, the six aggregates, ordering,
 * limit. Table calculations and level-of-detail measures are stubs.
 */
import { Cell, cell, Dataset, getColumn } from "../data/dataset.js";
import { field, FieldType } from "../data/schema.js";
import { notImplemented } from "../notimpl.js";
import { ChartSpec, dimName, Filter, Measure } from "../spec/types.js";
import { ColKind, ratioDec6 } from "./decimal.js";
import { compareCells, OutCell, Result } from "./result.js";

type Getter = (row: number) => Cell;

export function getter(ds: Dataset, ref: string): Getter {
  const f = field(ref);
  if (f.isFact) {
    const c = getColumn(ds.fact, f.column.name);
    return (i) => cell(c, i);
  }
  const dim = ds.dims.get(f.table.alias)!;
  const c = getColumn(dim, f.column.name);
  const join = ds.joins.get(f.table.alias)!;
  // LEFT JOIN: a NULL or dangling key yields NULL for every dimension field.
  return (i) => {
    const r = join[i]!;
    return r < 0 ? null : cell(c, r);
  };
}

export function kindOfField(t: FieldType): ColKind {
  return t === "text" ? "text" : "int";
}

export function measureKind(m: Measure): ColKind {
  if (m.calc) {
    if (m.calc.type === "rank" && m.calc.method !== "percent") return "int";
    if (m.calc.type === "running_total" || m.calc.type === "difference") return m.agg === "avg" ? "dec6" : "int";
    return "dec6";
  }
  if (m.agg === "avg") return "dec6";
  if (m.agg === "count" || m.agg === "count_distinct") return "int";
  const ref = m.field ?? m.lod?.inner.field;
  return ref ? kindOfField(field(ref).column.type) : "int";
}

function cmpValue(a: number | string, b: number | string): number {
  if (typeof a === "number" && typeof b === "number") return a - b;
  return compareCells(String(a), String(b), "text");
}

function filterPredicate(ds: Dataset, f: Filter): (row: number) => boolean {
  const get = getter(ds, f.field);
  const v = f.value;
  const vs = f.values ?? [];
  // SQL three-valued logic: any comparison with NULL is unknown, so the row is dropped.
  switch (f.op) {
    case "is_null": return (i) => get(i) === null;
    case "not_null": return (i) => get(i) !== null;
    case "eq": return (i) => { const x = get(i); return x !== null && cmpValue(x, v!) === 0; };
    case "neq": return (i) => { const x = get(i); return x !== null && cmpValue(x, v!) !== 0; };
    case "lt": return (i) => { const x = get(i); return x !== null && cmpValue(x, v!) < 0; };
    case "lte": return (i) => { const x = get(i); return x !== null && cmpValue(x, v!) <= 0; };
    case "gt": return (i) => { const x = get(i); return x !== null && cmpValue(x, v!) > 0; };
    case "gte": return (i) => { const x = get(i); return x !== null && cmpValue(x, v!) >= 0; };
    case "between": return (i) => { const x = get(i); return x !== null && cmpValue(x, vs[0]!) >= 0 && cmpValue(x, vs[1]!) <= 0; };
    case "in": return (i) => { const x = get(i); return x !== null && vs.some((y) => cmpValue(x, y) === 0); };
    case "not_in": return (i) => { const x = get(i); return x !== null && vs.every((y) => cmpValue(x, y) !== 0); };
  }
}

interface Acc {
  sum: number;
  nonNull: number;
  rows: number;
  min: Cell;
  max: Cell;
  distinct: Set<Cell> | null;
}

function newAcc(m: Measure): Acc {
  return { sum: 0, nonNull: 0, rows: 0, min: null, max: null, distinct: m.agg === "count_distinct" ? new Set() : null };
}

function finish(m: Measure, a: Acc, kind: ColKind): OutCell {
  switch (m.agg) {
    case "count": return String(m.field === undefined ? a.rows : a.nonNull);
    case "count_distinct": return String(a.distinct!.size);
    case "sum": return a.nonNull === 0 ? null : String(a.sum);
    case "avg": return a.nonNull === 0 ? null : ratioDec6(BigInt(a.sum), BigInt(a.nonNull));
    case "min": return a.min === null ? null : String(a.min);
    case "max": return a.max === null ? null : String(a.max);
  }
  void kind;
}

export function evaluate(ds: Dataset, spec: ChartSpec): Result {
  for (const m of spec.measures) {
    if (m.lod) {
      const task = { fixed: "VS-311", include: "VS-312", exclude: "VS-313" }[m.lod.kind];
      notImplemented(task, `${m.lod.kind} level-of-detail measures in the reference evaluator`);
    }
    if (m.calc) {
      const task = { running_total: "VS-301", rank: "VS-302", moving_avg: "VS-303", percent_of_total: "VS-304", difference: "VS-305" }[m.calc.type];
      notImplemented(task, `${m.calc.type} table calculation in the reference evaluator`);
    }
  }

  const preds = (spec.filters ?? []).map((f) => filterPredicate(ds, f));
  const dimGets = spec.dimensions.map((d) => getter(ds, d.field));
  const dimKinds = spec.dimensions.map((d) => kindOfField(field(d.field).column.type));
  const mGets = spec.measures.map((m) => (m.field ? getter(ds, m.field) : null));
  const mKinds = spec.measures.map(measureKind);

  const groups = new Map<string, { keys: Cell[]; accs: Acc[] }>();
  const n = ds.fact.rows;
  rows: for (let i = 0; i < n; i++) {
    for (const p of preds) if (!p(i)) continue rows;
    const keys = dimGets.map((g) => g(i));
    const k = JSON.stringify(keys);
    let g = groups.get(k);
    if (!g) {
      g = { keys, accs: spec.measures.map(newAcc) };
      groups.set(k, g);
    }
    for (let j = 0; j < spec.measures.length; j++) {
      const a = g.accs[j]!;
      a.rows++;
      const get = mGets[j];
      if (!get) continue;
      const v = get(i);
      if (v === null) continue;
      a.nonNull++;
      if (typeof v === "number") a.sum += v;
      if (a.min === null || cmpValue(v, a.min) < 0) a.min = v;
      if (a.max === null || cmpValue(v, a.max) > 0) a.max = v;
      a.distinct?.add(v);
    }
  }
  // An ungrouped aggregate over zero rows still returns one row (SQL semantics).
  if (spec.dimensions.length === 0 && groups.size === 0) {
    groups.set("[]", { keys: [], accs: spec.measures.map(newAcc) });
  }

  const columns = [...spec.dimensions.map(dimName), ...spec.measures.map((m) => m.name)];
  const kinds = [...dimKinds, ...mKinds];
  const rowsOut: OutCell[][] = [];
  for (const g of groups.values()) {
    rowsOut.push([
      ...g.keys.map((k) => (k === null ? null : String(k))),
      ...spec.measures.map((m, j) => finish(m, g.accs[j]!, mKinds[j]!)),
    ]);
  }
  sortRows(rowsOut, columns, kinds, spec);
  const limited = spec.limit !== undefined ? rowsOut.slice(0, spec.limit) : rowsOut;
  return { columns, kinds, rows: limited };
}

/** Sort keys from the spec, then every dimension ascending (SPEC §5.2). */
export function sortRows(rows: OutCell[][], columns: string[], kinds: ColKind[], spec: ChartSpec): void {
  const keys: { idx: number; dir: number }[] = [];
  for (const s of spec.sort ?? []) keys.push({ idx: columns.indexOf(s.by), dir: s.dir === "desc" ? -1 : 1 });
  spec.dimensions.forEach((_, i) => keys.push({ idx: i, dir: 1 }));
  rows.sort((a, b) => {
    for (const k of keys) {
      const c = compareCells(a[k.idx]!, b[k.idx]!, kinds[k.idx]!);
      if (c !== 0) return c * k.dir;
    }
    return 0;
  });
}
