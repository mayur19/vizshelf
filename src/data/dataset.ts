/**
 * In-memory columnar copy of the star schema. The reference evaluator reads
 * this directly; the database loaders read the same rows, so both sides of
 * every comparison start from identical data.
 */
import { DIMENSIONS, FACT, FOREIGN_KEYS, TableDef } from "./schema.js";

export type Cell = number | string | null;

/** Integer column with an optional null mask (1 = NULL). */
export interface IntColumn {
  kind: "int";
  values: Int32Array;
  nulls: Uint8Array | null;
}

/** Text column; NULL is stored as null. */
export interface TextColumn {
  kind: "text";
  values: (string | null)[];
}

export type Column = IntColumn | TextColumn;

export interface TableData {
  def: TableDef;
  rows: number;
  columns: Map<string, Column>;
}

export interface Dataset {
  fact: TableData;
  dims: Map<string, TableData>;
  /** For each dimension alias: fact row -> dimension row index, -1 when the key is NULL or dangling. */
  joins: Map<string, Int32Array>;
}

export function cell(col: Column, i: number): Cell {
  if (col.kind === "text") return col.values[i] ?? null;
  if (col.nulls && col.nulls[i] === 1) return null;
  return col.values[i] ?? null;
}

export function getColumn(t: TableData, name: string): Column {
  const c = t.columns.get(name);
  if (!c) throw new Error(`table ${t.def.alias} has no column ${name}`);
  return c;
}

/** Builds the fact-to-dimension row maps. Call once after all tables are filled. */
export function buildJoins(fact: TableData, dims: Map<string, TableData>): Map<string, Int32Array> {
  const joins = new Map<string, Int32Array>();
  for (const [alias, dim] of dims) {
    const fkName = FOREIGN_KEYS[alias];
    if (!fkName) throw new Error(`no foreign key for ${alias}`);
    const keyCol = getColumn(dim, dim.def.key);
    const index = new Map<number, number>();
    for (let r = 0; r < dim.rows; r++) {
      const k = cell(keyCol, r);
      if (typeof k === "number") index.set(k, r);
    }
    const fk = getColumn(fact, fkName);
    const map = new Int32Array(fact.rows);
    for (let i = 0; i < fact.rows; i++) {
      const k = cell(fk, i);
      map[i] = typeof k === "number" ? (index.get(k) ?? -1) : -1;
    }
    joins.set(alias, map);
  }
  return joins;
}

/** Builds a dataset from plain row objects (used for hand-written fixtures). */
export function datasetFromRows(tables: Record<string, Record<string, Cell>[]>): Dataset {
  const make = (def: TableDef, rows: Record<string, Cell>[]): TableData => {
    const columns = new Map<string, Column>();
    for (const c of def.columns) {
      if (c.type === "text") {
        columns.set(c.name, { kind: "text", values: rows.map((r) => (r[c.name] ?? null) as string | null) });
      } else {
        const values = new Int32Array(rows.length);
        const nulls = new Uint8Array(rows.length);
        let anyNull = false;
        rows.forEach((r, i) => {
          const v = r[c.name];
          if (v === null || v === undefined) {
            nulls[i] = 1;
            anyNull = true;
          } else values[i] = Number(v);
        });
        columns.set(c.name, { kind: "int", values, nulls: anyNull ? nulls : null });
      }
    }
    return { def, rows: rows.length, columns };
  };
  const fact = make(FACT, tables[FACT.alias] ?? []);
  const dims = new Map<string, TableData>();
  for (const d of DIMENSIONS) dims.set(d.alias, make(d, tables[d.alias] ?? []));
  return { fact, dims, joins: buildJoins(fact, dims) };
}
