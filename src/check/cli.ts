import { mkdirSync, writeFileSync } from "node:fs";
import { parseArgs } from "../args.js";
import { generateDataset, SCALES } from "../data/generate.js";
import { notImplemented } from "../notimpl.js";
import { generateSpecs } from "../specgen/generate.js";
import { runCheck } from "./runner.js";

const args = parseArgs(process.argv.slice(2), { seed: "1", specs: "20000", scale: "dev", out: "out/check-report.json" });
const rows = args.rows ? Number(args.rows) : SCALES[args.scale!];
if (!rows) throw new Error(`unknown scale ${args.scale}`);
if (rows > 20_000_000) notImplemented("VS-321", "out-of-core reference evaluation for tables larger than memory");
const seed = Number(args.seed);

console.log(`generating ${rows.toLocaleString("en-US")} fact rows and ${args.specs} specs (seed ${seed})`);
const ds = generateDataset(seed, rows);
const specs = generateSpecs(seed, Number(args.specs));
const report = await runCheck(ds, specs, {
  seed,
  rows,
  onProgress: (done, total) => {
    if (done % 1000 === 0 || done === total) process.stdout.write(`\r  ${done}/${total}`);
  },
});
process.stdout.write("\n");

for (const [d, r] of Object.entries(report.perDialect)) {
  const parts = Object.entries(r.outcomes).map(([k, v]) => `${k}=${v}`).join(" ");
  console.log(`${d.padEnd(9)} ${String(r.pass).padStart(6)}/${r.total}   ${parts}`);
  console.log(`          db: ${report.dbStatus[d as keyof typeof report.dbStatus]}`);
}
console.log(`all three ${String(report.allDialects.pass).padStart(6)}/${report.allDialects.total}`);
mkdirSync(args.out!.replace(/\/[^/]*$/, ""), { recursive: true });
writeFileSync(args.out!, JSON.stringify(report, null, 2));
console.log(`report: ${args.out} (${(report.elapsedMs / 1000).toFixed(1)} s)`);
