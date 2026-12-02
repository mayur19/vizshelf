import { SCALES } from "./generate.js";
import { writeCsv } from "./csv.js";
import { parseArgs } from "../args.js";

const args = parseArgs(process.argv.slice(2), { scale: "dev", seed: "1", shards: "4", workers: "1", out: "data" });
const rows = args.rows ? Number(args.rows) : SCALES[args.scale!];
if (!rows) throw new Error(`unknown scale ${args.scale}`);
const dir = `${args.out}/${args.scale}-s${args.seed}`;
const t0 = performance.now();
const files = await writeCsv({ seed: Number(args.seed), rows, dir, shards: Number(args.shards), workers: Number(args.workers) });
const secs = (performance.now() - t0) / 1000;
console.log(`wrote ${files.length} files for ${rows.toLocaleString("en-US")} fact rows to ${dir} in ${secs.toFixed(1)} s`);
