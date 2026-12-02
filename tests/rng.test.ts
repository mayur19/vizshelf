import { test } from "node:test";
import assert from "node:assert/strict";
import { hash3, skewed, Stream, unit } from "../src/data/rng.js";

test("hash is a pure function of its inputs", () => {
  assert.equal(hash3(1, 42, 3), hash3(1, 42, 3));
  assert.notEqual(hash3(1, 42, 3), hash3(2, 42, 3));
  assert.notEqual(hash3(1, 42, 3), hash3(1, 43, 3));
  assert.notEqual(hash3(1, 42, 3), hash3(1, 42, 4));
});

test("rows beyond 2^32 do not alias low rows", () => {
  assert.notEqual(hash3(1, 5, 0), hash3(1, 5 + 4294967296, 0));
});

test("unit stays in [0,1) and is roughly uniform", () => {
  let sum = 0;
  for (let i = 0; i < 100_000; i++) {
    const u = unit(7, i, 0);
    assert.ok(u >= 0 && u < 1);
    sum += u;
  }
  assert.ok(Math.abs(sum / 100_000 - 0.5) < 0.01);
});

test("skewed favours small indexes", () => {
  let low = 0;
  for (let i = 0; i < 10_000; i++) if (skewed(1, i, 0, 1000) < 100) low++;
  assert.ok(low > 3000, `only ${low} of 10000 picks landed in the first 10%`);
});

test("stream is reproducible", () => {
  const a = new Stream(3, 9);
  const b = new Stream(3, 9);
  for (let i = 0; i < 50; i++) assert.equal(a.next(), b.next());
});
