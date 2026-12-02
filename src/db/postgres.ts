/**
 * PostgreSQL through the `pg` driver. Set VIZSHELF_PG_URL to enable it,
 * e.g. postgres://localhost/vizshelf. The bulk loader is VS-111.
 */
import { notImplemented } from "../notimpl.js";
import { Db, DbUnavailable } from "./types.js";

export async function openPostgres(url = process.env.VIZSHELF_PG_URL): Promise<Db> {
  if (!url) throw new DbUnavailable("postgres", "VIZSHELF_PG_URL is not set");
  let pg: typeof import("pg");
  try {
    pg = (await import("pg")).default as unknown as typeof import("pg");
  } catch {
    throw new DbUnavailable("postgres", "the pg package is not installed (npm install)");
  }
  const client = new pg.Client({ connectionString: url });
  try {
    await client.connect();
    await client.query("SELECT 1");
  } catch (err) {
    throw new DbUnavailable("postgres", (err as Error).message);
  }
  return {
    dialect: "postgres",
    async load() {
      notImplemented("VS-111", "PostgreSQL bulk loader (COPY from the generated CSV shards)");
    },
    async query(sql, params) {
      const res = await client.query({ text: sql, values: params, rowMode: "array" });
      return res.rows as unknown[][];
    },
    async close() {
      await client.end();
    },
  };
}
