/**
 * SQLite through Node's built-in node:sqlite. In-memory by default, which is
 * enough for the dev-scale cross-check. Loading 100M rows into a file
 * database within budget is VS-113.
 */
import { cell, Dataset, getColumn, TableData } from "../data/dataset.js";
import { ALL_TABLES, createTable } from "./ddl.js";
import { Db, DbUnavailable } from "./types.js";

type SqliteModule = typeof import("node:sqlite");

async function loadModule(): Promise<SqliteModule> {
  try {
    return await import("node:sqlite");
  } catch (err) {
    throw new DbUnavailable("sqlite", `node:sqlite not available (${(err as Error).message}); Node 22.13 or newer is required`);
  }
}

export async function openSqlite(path = ":memory:"): Promise<Db> {
  const mod = await loadModule();
  const db = new mod.DatabaseSync(path);
  const tableData = (ds: Dataset, alias: string): TableData => (alias === "sales" ? ds.fact : ds.dims.get(alias)!);
  return {
    dialect: "sqlite",
    async load(ds) {
      for (const t of ALL_TABLES) {
        db.exec(`DROP TABLE IF EXISTS ${t.sqlName}`);
        db.exec(createTable(t));
        const data = tableData(ds, t.alias);
        const cols = t.columns.map((c) => getColumn(data, c.name));
        const ins = db.prepare(`INSERT INTO ${t.sqlName} VALUES (${t.columns.map(() => "?").join(", ")})`);
        db.exec("BEGIN");
        for (let i = 0; i < data.rows; i++) ins.run(...cols.map((c) => cell(c, i)));
        db.exec("COMMIT");
      }
      db.exec("ANALYZE");
    },
    async query(sql, params) {
      const rows = db.prepare(sql).all(...params) as Record<string, unknown>[];
      return rows.map((r) => Object.values(r));
    },
    async close() {
      db.close();
    },
  };
}
