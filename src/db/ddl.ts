import { ColumnDef, DIMENSIONS, FACT, TableDef } from "../data/schema.js";

/** Portable CREATE TABLE text. Every dialect accepts these types. */
export function createTable(t: TableDef, quote: (s: string) => string = (s) => s): string {
  const type = (c: ColumnDef) => (c.type === "text" ? "VARCHAR(64)" : c.type === "money" || c.name === "sale_id" ? "BIGINT" : "INTEGER");
  const cols = t.columns.map((c) => `${quote(c.name)} ${type(c)}${c.nullable ? "" : " NOT NULL"}`);
  cols.push(`PRIMARY KEY (${quote(t.key)})`);
  return `CREATE TABLE ${quote(t.sqlName)} (\n  ${cols.join(",\n  ")}\n)`;
}

export const ALL_TABLES: TableDef[] = [...DIMENSIONS, FACT];
