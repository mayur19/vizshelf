import { test } from "node:test";
import assert from "node:assert/strict";
import { canonicalize, ratioDec6, roundDecimalString, toScaled } from "../src/ref/decimal.js";

test("ratio rounds half away from zero", () => {
  assert.equal(ratioDec6(5033n, 6n), "838.833333");
  assert.equal(ratioDec6(1n, 3n), "0.333333");
  assert.equal(ratioDec6(2n, 3n), "0.666667");
  assert.equal(ratioDec6(1n, 2_000_000n), "0.000001"); // exactly half a millionth
  assert.equal(ratioDec6(-1n, 2_000_000n), "-0.000001");
  assert.equal(ratioDec6(-1n, 3n), "-0.333333");
  assert.equal(ratioDec6(0n, 5n), "0.000000");
});

test("decimal strings round the same way", () => {
  assert.equal(roundDecimalString("1.0000005"), "1.000001");
  assert.equal(roundDecimalString("1.00000049"), "1.000000");
  assert.equal(roundDecimalString("-2.5"), "-2.500000");
  assert.equal(roundDecimalString("7"), "7.000000");
});

test("canonicalize accepts driver shapes and rejects non-integers in int columns", () => {
  assert.equal(canonicalize("123", "int"), "123");
  assert.equal(canonicalize("123.000", "int"), "123");
  assert.equal(canonicalize(123n, "int"), "123");
  assert.equal(canonicalize(2.5, "int"), undefined);
  assert.equal(canonicalize(838.8333333333334, "dec6"), "838.833333");
  assert.equal(canonicalize("1633.5000", "dec6"), "1633.500000");
  assert.equal(canonicalize(1e-7, "dec6"), "0.000000");
  assert.equal(canonicalize(null, "dec6"), null);
});

test("driver floats are rounded from their shortest decimal form (SPEC 7.3)", () => {
  // 1.0000005 is stored as 1.00000049999..., but its shortest form is
  // "1.0000005", and that string is what gets rounded.
  assert.equal(canonicalize(1.0000005, "dec6"), "1.000001");
  assert.equal(canonicalize(0.0000005, "dec6"), "0.000001");
});

test("scaled ordering", () => {
  assert.ok(toScaled("10") > toScaled("9.999999"));
  assert.ok(toScaled("-1.5") < toScaled("-1.499999"));
});
