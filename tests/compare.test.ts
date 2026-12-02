import { test } from "node:test";
import assert from "node:assert/strict";
import { compareResult } from "../src/check/compare.js";
import { Result } from "../src/ref/result.js";

const ref: Result = {
  columns: ["region", "avg", "rank"],
  kinds: ["text", "dec6", "int"],
  rows: [["North", "838.833333", "1"], ["South", "838.833333", "1"], [null, null, null]],
};

test("identical values in driver shapes pass", () => {
  const got = [["North", 838.8333333333334, 1n], ["South", "838.8333333", "1"], [null, null, null]];
  assert.ok(compareResult(ref, got).ok);
});

test("a tie ranked differently fails", () => {
  const got = [["North", 838.8333333333334, 1], ["South", 838.8333333333334, 2], [null, null, null]];
  const c = compareResult(ref, got);
  assert.equal(c.ok, false);
  assert.equal(c.mismatch?.column, "rank");
});

test("NULL group in the wrong position fails", () => {
  const got = [[null, null, null], ["North", 838.8333333333334, 1], ["South", 838.8333333333334, 1]];
  assert.equal(compareResult(ref, got).ok, false);
});

test("a value off by one in the sixth decimal fails", () => {
  const got = [["North", 838.833334, 1], ["South", 838.8333333, 1], [null, null, null]];
  assert.equal(compareResult(ref, got).ok, false);
});

test("a fractional value in an int column fails", () => {
  const got = [["North", 838.8333333, 1.5], ["South", 838.8333333, 1], [null, null, null]];
  assert.equal(compareResult(ref, got).ok, false);
});

test("missing rows fail", () => {
  assert.equal(compareResult(ref, ref.rows.slice(0, 2)).ok, false);
});
