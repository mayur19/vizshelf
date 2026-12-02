import { test } from "node:test";
import assert from "node:assert/strict";
import { openMariadb } from "../src/db/mariadb.js";
import { openPostgres } from "../src/db/postgres.js";
import { DbUnavailable } from "../src/db/types.js";

// These run only when a server is configured; otherwise they are skipped.

test("postgres answers SELECT 1", { skip: !process.env.VIZSHELF_PG_URL && "VIZSHELF_PG_URL not set" }, async () => {
  const db = await openPostgres();
  assert.deepEqual(await db.query("SELECT 1::int AS one", []), [[1]]);
  await db.close();
});

test("mariadb answers SELECT 1", { skip: !process.env.VIZSHELF_MARIADB_URL && "VIZSHELF_MARIADB_URL not set" }, async () => {
  const db = await openMariadb();
  const rows = await db.query("SELECT 1 AS one", []);
  assert.equal(Number(rows[0]![0]), 1);
  await db.close();
});

test("an unreachable server is reported, not thrown as a crash", async () => {
  await assert.rejects(openPostgres("postgres://127.0.0.1:1/none"), (e) => e instanceof DbUnavailable);
});
