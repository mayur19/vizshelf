import { test } from "node:test";
import assert from "node:assert/strict";
import { cell, getColumn } from "../src/data/dataset.js";
import { customersFor, DAYS, factRow, generateDataset, PRODUCTS, productPrices, STORES } from "../src/data/generate.js";

test("dataset has the documented dimension sizes", () => {
  const ds = generateDataset(1, 5_000);
  assert.equal(ds.dims.get("store")!.rows, STORES);
  assert.equal(ds.dims.get("product")!.rows, PRODUCTS);
  assert.equal(ds.dims.get("date")!.rows, DAYS);
  assert.equal(ds.dims.get("customer")!.rows, customersFor(5_000));
  assert.equal(ds.fact.rows, 5_000);
});

test("any fact row can be produced on its own (shard independence)", () => {
  const prices = productPrices(1);
  const ds = generateDataset(1, 3_000);
  const amount = getColumn(ds.fact, "amount_cents");
  const customer = getColumn(ds.fact, "customer_id");
  for (const i of [0, 17, 1234, 2999]) {
    const r = factRow(1, i, customersFor(3_000), prices);
    assert.equal(cell(amount, i), r.amount_cents);
    assert.equal(cell(customer, i), r.customer_id);
  }
});

test("NULL rates are near their targets", () => {
  const ds = generateDataset(2, 50_000);
  const rate = (name: string) => {
    const c = getColumn(ds.fact, name);
    let n = 0;
    for (let i = 0; i < ds.fact.rows; i++) if (cell(c, i) === null) n++;
    return n / ds.fact.rows;
  };
  assert.ok(Math.abs(rate("customer_id") - 0.03) < 0.005);
  assert.ok(Math.abs(rate("channel") - 0.01) < 0.003);
  assert.ok(Math.abs(rate("discount_cents") - 0.6) < 0.01);
});

test("every foreign key joins", () => {
  const ds = generateDataset(3, 10_000);
  for (const alias of ["store", "product", "date"]) {
    const j = ds.joins.get(alias)!;
    for (let i = 0; i < j.length; i++) assert.ok(j[i]! >= 0, `${alias} key missing at row ${i}`);
  }
});

test("amount equals units times list price minus discount", () => {
  const prices = productPrices(1);
  for (let i = 0; i < 1000; i++) {
    const r = factRow(1, i, 1000, prices);
    assert.equal(r.amount_cents, r.units * prices[r.product_id - 1]! - (r.discount_cents ?? 0));
  }
});
