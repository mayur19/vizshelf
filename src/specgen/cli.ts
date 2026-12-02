import { writeFileSync, mkdirSync } from "node:fs";
import { parseArgs } from "../args.js";
import { validate } from "../spec/validate.js";
import { generateSpecs } from "./generate.js";

const args = parseArgs(process.argv.slice(2), { seed: "1", count: "20000", out: "out/specs.jsonl" });
const specs = generateSpecs(Number(args.seed), Number(args.count));
const bad = specs.filter((s) => validate(s).length > 0);
if (bad.length) throw new Error(`${bad.length} generated specs are invalid, first: ${bad[0]!.id}: ${validate(bad[0]!).join("; ")}`);
const byFamily = new Map<string, number>();
for (const s of specs) byFamily.set(s.family, (byFamily.get(s.family) ?? 0) + 1);
mkdirSync(args.out!.replace(/\/[^/]*$/, ""), { recursive: true });
writeFileSync(args.out!, specs.map((s) => JSON.stringify(s)).join("\n") + "\n");
console.log(`wrote ${specs.length} specs to ${args.out}`);
for (const [f, n] of [...byFamily].sort()) console.log(`  ${f.padEnd(18)} ${n}`);
