import { test } from "node:test";
import assert from "node:assert/strict";
import { AddressInfo } from "node:net";
import { generateDataset } from "../src/data/generate.js";
import { makeServer } from "../src/server/server.js";

test("chart endpoint answers, validates, and reports unbuilt features", async () => {
  const srv = makeServer({ ds: generateDataset(1, 2_000), staticDirs: ["web"] });
  await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  const spec = { version: 1, id: "x", mark: "bar", dimensions: [{ field: "store.region" }], measures: [{ name: "n", agg: "count" }] };
  const post = (path: string, body: unknown) => fetch(base + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

  const ok = await post("/api/chart", spec);
  assert.equal(ok.status, 200);
  const body = (await ok.json()) as { result: { rows: unknown[] } };
  assert.equal(body.result.rows.length, 6);

  const bad = await post("/api/chart", { ...spec, measures: [] });
  assert.equal(bad.status, 400);

  const db = await post("/api/chart?source=db", spec);
  assert.equal(db.status, 501);
  assert.equal(((await db.json()) as { task: string }).task, "VS-1004");

  srv.close();
});
