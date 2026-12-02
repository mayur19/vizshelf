import { field, hasField, isNumeric } from "../data/schema.js";
import { ChartSpec, dimName } from "./types.js";

const AGGS = new Set(["sum", "count", "count_distinct", "avg", "min", "max"]);
const OPS = new Set(["eq", "neq", "in", "not_in", "lt", "lte", "gt", "gte", "between", "is_null", "not_null"]);

/** Returns a list of problems; an empty list means the spec is valid. */
export function validate(spec: ChartSpec): string[] {
  const errs: string[] = [];
  if (spec.version !== 1) errs.push("version must be 1");
  if (!spec.id) errs.push("id is required");
  if (spec.measures.length === 0) errs.push("at least one measure is required");
  const names = new Set<string>();
  const addName = (n: string) => {
    if (names.has(n)) errs.push(`duplicate output column "${n}"`);
    names.add(n);
  };
  for (const d of spec.dimensions) {
    if (!hasField(d.field)) errs.push(`unknown dimension field "${d.field}"`);
    addName(dimName(d));
  }
  for (const m of spec.measures) {
    addName(m.name);
    if (!AGGS.has(m.agg)) errs.push(`measure ${m.name}: unknown aggregate ${m.agg}`);
    if (m.lod) {
      for (const d of m.lod.dims) if (!hasField(d)) errs.push(`measure ${m.name}: unknown LOD field "${d}"`);
      if (m.lod.inner.field && !hasField(m.lod.inner.field)) errs.push(`measure ${m.name}: unknown field "${m.lod.inner.field}"`);
      if (m.field) errs.push(`measure ${m.name}: an LOD measure takes its field from lod.inner`);
      continue;
    }
    if (m.field === undefined) {
      if (m.agg !== "count") errs.push(`measure ${m.name}: field is required for ${m.agg}`);
      continue;
    }
    if (!hasField(m.field)) {
      errs.push(`measure ${m.name}: unknown field "${m.field}"`);
      continue;
    }
    if ((m.agg === "sum" || m.agg === "avg") && !isNumeric(field(m.field).column.type)) {
      errs.push(`measure ${m.name}: ${m.agg} needs a numeric field`);
    }
  }
  for (const f of spec.filters ?? []) {
    if (!hasField(f.field)) errs.push(`unknown filter field "${f.field}"`);
    if (!OPS.has(f.op)) errs.push(`unknown filter op ${f.op}`);
    if ((f.op === "in" || f.op === "not_in") && !(f.values && f.values.length > 0)) errs.push(`${f.op} needs values`);
    if (f.op === "between" && f.values?.length !== 2) errs.push("between needs exactly two values");
  }
  for (const s of spec.sort ?? []) if (!names.has(s.by)) errs.push(`sort on unknown column "${s.by}"`);
  if (spec.limit !== undefined && (!Number.isInteger(spec.limit) || spec.limit < 1)) errs.push("limit must be a positive integer");
  return errs;
}
