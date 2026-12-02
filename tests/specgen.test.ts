import { test } from "node:test";
import assert from "node:assert/strict";
import { FAMILY_WEIGHTS, generateSpec, generateSpecs } from "../src/specgen/generate.js";
import { validate } from "../src/spec/validate.js";

test("the official suite is 20,000 valid specs and reproducible", () => {
  const a = generateSpecs(1, 20_000);
  assert.equal(a.length, 20_000);
  for (const s of a) assert.deepEqual(validate(s), [], s.id);
  assert.deepEqual(generateSpec(1, 12_345), a[12_345]);
  assert.equal(new Set(a.map((s) => s.id)).size, 20_000);
});

test("family mix follows the weights", () => {
  const specs = generateSpecs(1, 20_000);
  const total = FAMILY_WEIGHTS.reduce((s, [, w]) => s + w, 0);
  for (const [fam, w] of FAMILY_WEIGHTS) {
    const n = specs.filter((s) => s.family === fam).length;
    const want = (20_000 * w) / total;
    assert.ok(Math.abs(n - want) < want * 0.15, `${fam}: ${n}, expected about ${want}`);
  }
});

test("calculations along a field always have that field on a shelf", () => {
  for (const s of generateSpecs(1, 5_000)) {
    const dims = new Set(s.dimensions.map((d) => d.field));
    for (const m of s.measures) {
      if (m.calc && "along" in m.calc) for (const f of m.calc.along) assert.ok(dims.has(f), `${s.id}: ${f}`);
      if (m.lod?.kind === "exclude") for (const f of m.lod.dims) assert.ok(dims.has(f), `${s.id}: exclude ${f}`);
      if (m.lod?.kind === "include") for (const f of m.lod.dims) assert.ok(!dims.has(f), `${s.id}: include ${f}`);
    }
  }
});
