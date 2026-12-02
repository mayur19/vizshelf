/**
 * Chart spec -> SQL. The plan is a straight translation for now: one
 * SELECT over the fact table with LEFT JOINs to the dimensions a spec
 * touches. Table calculations and LOD measures need the logical plan from
 * VS-401 before they can be emitted for any dialect.
 */
import { DIMENSIONS, FACT, field, FOREIGN_KEYS } from "../data/schema.js";
import { notImplemented } from "../notimpl.js";
import { kindOfField, measureKind } from "../ref/evaluate.js";
import { ChartSpec, dimName, Filter, Measure } from "../spec/types.js";
import { CompiledQuery, Dialect } from "./types.js";

const ALIAS: Record<string, string> = { sales: "s", store: "st", product: "p", customer: "cu", date: "d" };

interface Emitter {
  quote(id: string): string;
  placeholder(n: number): string;
  orderNulls(dir: "asc" | "desc"): string;
}

const SQLITE: Emitter = {
  quote: (id) => `"${id.replace(/"/g, '""')}"`,
  placeholder: () => "?",
  // NULL sorts after every value (SPEC §5.1).
  orderNulls: (dir) => (dir === "asc" ? " NULLS LAST" : " NULLS FIRST"),
};

function emitterFor(d: Dialect): Emitter {
  if (d === "sqlite") return SQLITE;
  if (d === "postgres") notImplemented("VS-501", "PostgreSQL emitter");
  return notImplemented("VS-601", "MariaDB emitter");
}

function col(ref: string): string {
  const f = field(ref);
  return `${ALIAS[f.table.alias]}.${f.column.name}`;
}

function aggSql(m: Measure): string {
  if (m.agg === "count" && m.field === undefined) return "COUNT(*)";
  const x = col(m.field!);
  switch (m.agg) {
    case "count": return `COUNT(${x})`;
    case "count_distinct": return `COUNT(DISTINCT ${x})`;
    case "sum": return `SUM(${x})`;
    case "avg": return `AVG(${x})`;
    case "min": return `MIN(${x})`;
    case "max": return `MAX(${x})`;
  }
}

function filterSql(f: Filter, e: Emitter, params: (number | string)[]): string {
  const x = col(f.field);
  const p = (v: number | string) => {
    params.push(v);
    return e.placeholder(params.length);
  };
  switch (f.op) {
    case "is_null": return `${x} IS NULL`;
    case "not_null": return `${x} IS NOT NULL`;
    case "eq": return `${x} = ${p(f.value!)}`;
    case "neq": return `${x} <> ${p(f.value!)}`;
    case "lt": return `${x} < ${p(f.value!)}`;
    case "lte": return `${x} <= ${p(f.value!)}`;
    case "gt": return `${x} > ${p(f.value!)}`;
    case "gte": return `${x} >= ${p(f.value!)}`;
    case "between": return `${x} BETWEEN ${p(f.values![0]!)} AND ${p(f.values![1]!)}`;
    case "in": return `${x} IN (${f.values!.map(p).join(", ")})`;
    case "not_in": return `${x} NOT IN (${f.values!.map(p).join(", ")})`;
  }
}

export function compile(spec: ChartSpec, dialect: Dialect): CompiledQuery {
  const e = emitterFor(dialect);
  for (const m of spec.measures) {
    if (m.lod) notImplemented("VS-431", "level-of-detail measures in the compiler");
    if (m.calc) notImplemented("VS-421", "table calculations in the compiler");
  }
  const params: (number | string)[] = [];
  const used = new Set<string>();
  const touch = (ref: string) => used.add(field(ref).table.alias);
  spec.dimensions.forEach((d) => touch(d.field));
  spec.measures.forEach((m) => m.field && touch(m.field));
  (spec.filters ?? []).forEach((f) => touch(f.field));

  const out: string[] = [];
  spec.dimensions.forEach((d, i) => out.push(`${col(d.field)} AS ${e.quote(`c${i}`)}`));
  spec.measures.forEach((m, j) => out.push(`${aggSql(m)} AS ${e.quote(`c${spec.dimensions.length + j}`)}`));

  let sql = `SELECT ${out.join(", ")}\nFROM ${FACT.sqlName} s`;
  for (const d of DIMENSIONS) {
    if (!used.has(d.alias)) continue;
    const a = ALIAS[d.alias]!;
    sql += `\nLEFT JOIN ${d.sqlName} ${a} ON ${a}.${d.key} = s.${FOREIGN_KEYS[d.alias]}`;
  }
  const where = (spec.filters ?? []).map((f) => filterSql(f, e, params));
  if (where.length) sql += `\nWHERE ${where.join("\n  AND ")}`;
  if (spec.dimensions.length) sql += `\nGROUP BY ${spec.dimensions.map((_, i) => i + 1).join(", ")}`;

  const columns = [...spec.dimensions.map(dimName), ...spec.measures.map((m) => m.name)];
  const order: string[] = [];
  for (const s of spec.sort ?? []) order.push(`${e.quote(`c${columns.indexOf(s.by)}`)} ${s.dir.toUpperCase()}${e.orderNulls(s.dir)}`);
  spec.dimensions.forEach((_, i) => order.push(`${e.quote(`c${i}`)} ASC${e.orderNulls("asc")}`));
  if (order.length) sql += `\nORDER BY ${order.join(", ")}`;
  if (spec.limit !== undefined) sql += `\nLIMIT ${spec.limit}`;

  return {
    dialect,
    sql,
    params,
    columns,
    kinds: [...spec.dimensions.map((d) => kindOfField(field(d.field).column.type)), ...spec.measures.map(measureKind)],
  };
}
