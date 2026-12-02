/**
 * MariaDB through the `mysql2` driver. Set VIZSHELF_MARIADB_URL to enable
 * it, e.g. mysql://user@localhost/vizshelf. The bulk loader is VS-112.
 */
import { notImplemented } from "../notimpl.js";
import { Db, DbUnavailable } from "./types.js";

export async function openMariadb(url = process.env.VIZSHELF_MARIADB_URL): Promise<Db> {
  if (!url) throw new DbUnavailable("mariadb", "VIZSHELF_MARIADB_URL is not set");
  let mysql: typeof import("mysql2/promise");
  try {
    mysql = await import("mysql2/promise");
  } catch {
    throw new DbUnavailable("mariadb", "the mysql2 package is not installed (npm install)");
  }
  let conn: Awaited<ReturnType<typeof mysql.createConnection>>;
  try {
    conn = await mysql.createConnection({ uri: url, rowsAsArray: true, supportBigNumbers: true, bigNumberStrings: true, decimalNumbers: false });
    await conn.query("SELECT 1");
  } catch (err) {
    throw new DbUnavailable("mariadb", (err as Error).message);
  }
  return {
    dialect: "mariadb",
    async load() {
      notImplemented("VS-112", "MariaDB bulk loader (LOAD DATA from the generated CSV shards)");
    },
    async query(sql, params) {
      const [rows] = await conn.query({ sql, values: params, rowsAsArray: true });
      return rows as unknown[][];
    },
    async close() {
      await conn.end();
    },
  };
}
