/**
 * Seeded generator for the star schema. Sizes:
 *
 *   dev     20,000 fact rows      (unit tests, quick cross-check)
 *   small   1,000,000
 *   medium  10,000,000
 *   full    100,000,000           (the bar in docs/SPEC.md)
 *
 * Every value is a pure function of (seed, row), see rng.ts.
 */
import { buildJoins, Column, Dataset, TableData } from "./dataset.js";
import { hash3, intIn, skewed, unit } from "./rng.js";
import { DIMENSIONS, FACT, TableDef } from "./schema.js";

export const SCALES: Record<string, number> = {
  dev: 20_000,
  small: 1_000_000,
  medium: 10_000_000,
  full: 100_000_000,
};

export const STORES = 2_000;
export const PRODUCTS = 50_000;
export const FIRST_DAY = Date.UTC(2019, 0, 1);
export const DAYS = 2557; // 2019-01-01 .. 2025-12-31

export function customersFor(rows: number): number {
  return Math.max(1_000, Math.floor(rows / 20));
}

export const REGIONS = ["Americas", "APAC", "EMEA North", "EMEA South", "LATAM", "Middle East"] as const;
export const CATEGORIES = [
  "Audio", "Books", "Cameras", "Garden", "Grocery", "Home", "Kitchen", "Office", "Outdoor", "Sports", "Toys", "Video",
] as const;
export const SEGMENTS = ["Consumer", "Enterprise", "Public Sector", "Small Business"] as const;
export const CHANNELS = ["partner", "phone", "store", "web"] as const;

// Stream numbers keep fields independent of each other.
const S = {
  storeCountry: 1, storeCity: 2, storeCityNull: 3,
  prodSub: 10, prodBrand: 11, prodBrandNull: 12, prodPrice: 13,
  custSeg: 20, custSegNull: 21, custYear: 22,
  day: 30, store: 31, product: 32, custNull: 33, customer: 34, channel: 35, channelNull: 36,
  units: 37, discNull: 38, disc: 39,
};

export interface StoreRow { store_id: number; region: string; country: string; city: string | null }
export interface ProductRow { product_id: number; category: string; subcategory: string; brand: string | null; list_price_cents: number }
export interface CustomerRow { customer_id: number; segment: string | null; signup_year: number }
export interface DateRow { date_key: number; year: number; quarter: number; month: number; month_key: number; weekday: number }
export interface FactRow {
  sale_id: number; date_key: number; store_id: number; product_id: number; customer_id: number | null;
  channel: string | null; units: number; amount_cents: number; discount_cents: number | null;
}

const pad = (n: number, w: number) => String(n).padStart(w, "0");

export function storeRow(seed: number, i: number): StoreRow {
  const region = REGIONS[i % REGIONS.length]!;
  const country = `${region.slice(0, 2).toUpperCase()}-${pad(intIn(seed, i, S.storeCountry, 1, 4), 2)}`;
  const city = unit(seed, i, S.storeCityNull) < 0.02 ? null : `City ${pad(intIn(seed, i, S.storeCity, 1, 600), 3)}`;
  return { store_id: i + 1, region, country, city };
}

export function productRow(seed: number, i: number): ProductRow {
  const category = CATEGORIES[i % CATEGORIES.length]!;
  const subcategory = `${category} ${intIn(seed, i, S.prodSub, 1, 5)}`;
  const brand = unit(seed, i, S.prodBrandNull) < 0.01 ? null : `Brand ${pad(intIn(seed, i, S.prodBrand, 1, 400), 3)}`;
  const list_price_cents = 99 + Math.floor(Math.pow(unit(seed, i, S.prodPrice), 3) * 49_900);
  return { product_id: i + 1, category, subcategory, brand, list_price_cents };
}

export function customerRow(seed: number, i: number): CustomerRow {
  const segment = unit(seed, i, S.custSegNull) < 0.005 ? null : SEGMENTS[intIn(seed, i, S.custSeg, 0, SEGMENTS.length - 1)]!;
  return { customer_id: i + 1, segment, signup_year: intIn(seed, i, S.custYear, 2010, 2025) };
}

export function dateRow(i: number): DateRow {
  const d = new Date(FIRST_DAY + i * 86_400_000);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  const weekday = ((d.getUTCDay() + 6) % 7) + 1; // Monday = 1
  return { date_key: year * 10_000 + month * 100 + day, year, quarter: Math.floor((month - 1) / 3) + 1, month, month_key: year * 100 + month, weekday };
}

/** Product list prices are needed per fact row; callers cache them. */
export function productPrices(seed: number): Int32Array {
  const out = new Int32Array(PRODUCTS);
  for (let i = 0; i < PRODUCTS; i++) out[i] = productRow(seed, i).list_price_cents;
  return out;
}

export function factRow(seed: number, i: number, customers: number, prices: Int32Array): FactRow {
  const day = intIn(seed, i, S.day, 0, DAYS - 1);
  const store = skewed(seed, i, S.store, STORES);
  const product = skewed(seed, i, S.product, PRODUCTS, 2.0);
  const customer_id = unit(seed, i, S.custNull) < 0.03 ? null : skewed(seed, i, S.customer, customers, 1.6) + 1;
  const channel = unit(seed, i, S.channelNull) < 0.01 ? null : CHANNELS[hash3(seed, i, S.channel) % CHANNELS.length]!;
  const units = Math.min(12, 1 + Math.floor(-Math.log(1 - unit(seed, i, S.units)) * 1.8));
  const gross = units * prices[product]!;
  const discount_cents = unit(seed, i, S.discNull) < 0.6 ? null : Math.floor(gross * unit(seed, i, S.disc) * 0.2);
  return {
    sale_id: i + 1,
    date_key: dateRow(day).date_key,
    store_id: store + 1,
    product_id: product + 1,
    customer_id,
    channel,
    units,
    amount_cents: gross - (discount_cents ?? 0),
    discount_cents,
  };
}

function emptyTable(def: TableDef, rows: number): TableData {
  const columns = new Map<string, Column>();
  for (const c of def.columns) {
    columns.set(c.name, c.type === "text"
      ? { kind: "text", values: new Array<string | null>(rows).fill(null) }
      : { kind: "int", values: new Int32Array(rows), nulls: c.nullable ? new Uint8Array(rows) : null });
  }
  return { def, rows, columns };
}

function put(t: TableData, i: number, row: object): void {
  for (const [name, v] of Object.entries(row)) {
    const c = t.columns.get(name)!;
    if (c.kind === "text") c.values[i] = v as string | null;
    else if (v === null) c.nulls![i] = 1;
    else c.values[i] = v as number;
  }
}

export function dimensionRows(seed: number, rows: number): Record<string, object[]> {
  const out: Record<string, object[]> = { store: [], product: [], customer: [], date: [] };
  for (let i = 0; i < STORES; i++) out.store!.push(storeRow(seed, i));
  for (let i = 0; i < PRODUCTS; i++) out.product!.push(productRow(seed, i));
  const customers = customersFor(rows);
  for (let i = 0; i < customers; i++) out.customer!.push(customerRow(seed, i));
  for (let i = 0; i < DAYS; i++) out.date!.push(dateRow(i));
  return out;
}

/** Generates the whole dataset in memory. Fine up to ~20M rows on 16 GB. */
export function generateDataset(seed: number, rows: number): Dataset {
  const dimRows = dimensionRows(seed, rows);
  const dims = new Map<string, TableData>();
  for (const def of DIMENSIONS) {
    const list = dimRows[def.alias]!;
    const t = emptyTable(def, list.length);
    list.forEach((r, i) => put(t, i, r));
    dims.set(def.alias, t);
  }
  const fact = emptyTable(FACT, rows);
  const prices = productPrices(seed);
  const customers = customersFor(rows);
  for (let i = 0; i < rows; i++) put(fact, i, factRow(seed, i, customers, prices));
  return { fact, dims, joins: buildJoins(fact, dims) };
}
