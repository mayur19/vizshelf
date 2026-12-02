import { test } from "node:test";
import assert from "node:assert/strict";
import { compile } from "../src/compile/compile.js";
import { compareResult } from "../src/check/compare.js";
import { openSqlite } from "../src/db/sqlite.js";
import { isNotImplemented } from "../src/notimpl.js";
import { evaluate } from "../src/ref/evaluate.js";
import { loadFixtures } from "../src/ref/fixtures.js";
import { ChartSpec } from "../src/spec/types.js";

const spec: ChartSpec = {
  version: 1, id: "t", mark: "bar",
  dimensions: [{ field: "store.region" }],
  measures: [{ name: "total", agg: "sum", field: "sales.amount_cents" }],
  filters: [{ field: "sales.channel", op: "in", values: ["web", "store"] }],
  sort: [{ by: "total", dir: "desc" }],
  limit: 5,
};

test("sqlite: one join, parameters, NULL-aware ordering", () => {
  const q = compile(spec, "sqlite");
  assert.match(q.sql, /LEFT JOIN dim_store st ON st\.store_id = s\.store_id/);
  assert.match(q.sql, /WHERE s\.channel IN \(\?, \?\)/);
  assert.match(q.sql, /ORDER BY "c1" DESC NULLS FIRST, "c0" ASC NULLS LAST/);
  assert.match(q.sql, /LIMIT 5$/);
  assert.deepEqual(q.params, ["web", "store"]);
  assert.doesNotMatch(q.sql, /dim_product/);
});

test("postgres and mariadb emitters are not written yet", () => {
  for (const d of ["postgres", "mariadb"] as const) {
    assert.throws(() => compile(spec, d), (e) => isNotImplemented(e));
  }
});

test("every fixture the reference can evaluate matches on SQLite", async () => {
  const { ds, cases } = loadFixtures("tests/fixtures/ref");
  const db = await openSqlite();
  await db.load(ds);
  let checked = 0;
  for (const c of cases) {
    let ref;
    try {
      ref = evaluate(ds, c.spec);
    } catch (e) {
      if (isNotImplemented(e)) continue;
      throw e;
    }
    const q = compile(c.spec, "sqlite");
    const rows = await db.query(q.sql, q.params);
    const cmp = compareResult(ref, rows, q.kinds);
    assert.ok(cmp.ok, `${c.name}: ${cmp.reason}\n${q.sql}`);
    checked++;
  }
  await db.close();
  assert.ok(checked >= 10);
});
