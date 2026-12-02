import { test } from "node:test";
import assert from "node:assert/strict";
import { loadFixtures, runFixtures } from "../src/ref/fixtures.js";

const { ds, cases } = loadFixtures("tests/fixtures/ref");

test("no hand-worked fixture produces a wrong answer", () => {
  const out = runFixtures(ds, cases);
  const wrong = out.filter((o) => o.status === "fail");
  assert.deepEqual(wrong, []);
});

test("plain aggregate fixtures pass", () => {
  const out = runFixtures(ds, cases);
  const pass = out.filter((o) => o.status === "pass").length;
  assert.ok(pass >= 10, `only ${pass} fixtures pass`);
});
