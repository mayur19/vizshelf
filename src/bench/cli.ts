/**
 * Bench harness for budgets/budgets.json. Budgets that need code which does
 * not exist yet are reported as blocked with the owning task.
 */
import { readFileSync } from "node:fs";
import { parseArgs } from "../args.js";
import { customersFor, factRow, generateDataset, productPrices } from "../data/generate.js";
import { line } from "../data/csv.js";
import { FACT } from "../data/schema.js";
import { evaluate } from "../ref/evaluate.js";
import { ChartSpec } from "../spec/types.js";

interface Budget { id: string; what: string; limit_ms: number | Record<string, number>; scale: string; bench: string }
type Status = { id: string; status: "met" | "missed" | "projected" | "blocked"; measured?: string; note: string };

const args = parseArgs(process.argv.slice(2), { rows: "10000000", seed: "1" });
const rows = Number(args.rows);
const seed = Number(args.seed);
const budgets = (JSON.parse(readFileSync("budgets/budgets.json", "utf8")) as { budgets: Budget[] }).budgets;

const BLOCKED: Record<string, string> = {
  compile: "VS-501/VS-601 (PostgreSQL and MariaDB emitters) and VS-421/VS-431 must exist before every spec compiles",
  ref_calc: "VS-301..VS-313 (table calculations and LOD in the reference evaluator)",
  load: "VS-111, VS-112, VS-113 (bulk loaders)",
  cold: "VS-1004 (chart endpoint against a database) and VS-1305 (dashboard bench)",
  interactive: "VS-901..VS-912 (rollups and result cache)",
  interactive_calc: "VS-913..VS-918 (rollups for calculations and LOD)",
  server: "VS-1004 (chart endpoint)",
  render: "VS-1103 (canvas renderer) and VS-1208 (render bench)",
  crosscheck: "VS-111, VS-112, VS-321 and the dialect emitters",
};

const PLAIN: ChartSpec = {
  version: 1, id: "bench-plain", mark: "bar",
  dimensions: [{ field: "store.region" }, { field: "date.year" }],
  measures: [
    { name: "total", agg: "sum", field: "sales.amount_cents" },
    { name: "avg_units", agg: "avg", field: "sales.units" },
    { name: "customers", agg: "count", field: "sales.customer_id" },
  ],
  filters: [{ field: "sales.channel", op: "neq", value: "phone" }],
};

function ms(t0: number): number {
  return performance.now() - t0;
}

const results: Status[] = [];
for (const b of budgets) {
  const limit = typeof b.limit_ms === "number" ? b.limit_ms : NaN;
  if (b.bench === "ref_plain") {
    console.log(`B02: generating ${rows.toLocaleString("en-US")} rows in memory...`);
    const ds = generateDataset(seed, rows);
    evaluate(ds, PLAIN); // warm up
    const times: number[] = [];
    for (let i = 0; i < 3; i++) {
      const t0 = performance.now();
      evaluate(ds, PLAIN);
      times.push(ms(t0));
    }
    const best = Math.min(...times);
    const atScale = rows === 10_000_000;
    results.push({
      id: b.id,
      status: atScale ? (best <= limit ? "met" : "missed") : "projected",
      measured: `${best.toFixed(0)} ms at ${rows.toLocaleString("en-US")} rows (limit ${limit} ms at 10M)`,
      note: atScale ? "" : `projected ${(best * (10_000_000 / rows)).toFixed(0)} ms at 10M`,
    });
  } else if (b.bench === "generate") {
    const sample = 1_000_000;
    const prices = productPrices(seed);
    const customers = customersFor(100_000_000);
    const t0 = performance.now();
    let bytes = 0;
    for (let i = 0; i < sample; i++) bytes += line(FACT, factRow(seed, i, customers, prices) as unknown as Record<string, unknown>).length;
    const perRow = ms(t0) / sample;
    const projected = perRow * 100_000_000;
    results.push({
      id: b.id,
      status: "projected",
      measured: `${(perRow * 1000).toFixed(2)} us/row on one thread (${(bytes / sample).toFixed(0)} B/row)`,
      note: `one thread projects to ${(projected / 1000).toFixed(0)} s for 100M rows (limit ${limit / 1000} s with 4 workers; parallel writer is VS-108)`,
    });
  } else {
    results.push({ id: b.id, status: "blocked", note: BLOCKED[b.bench] ?? "no bench yet" });
  }
}

for (const r of results) console.log(`${r.id}  ${r.status.padEnd(9)} ${r.measured ?? ""}${r.note ? `  ${r.note}` : ""}`);
console.log(`budgets met: ${results.filter((r) => r.status === "met").length}/${results.length}`);
