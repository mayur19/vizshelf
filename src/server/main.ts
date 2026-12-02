import { parseArgs } from "../args.js";
import { generateDataset } from "../data/generate.js";
import { makeServer } from "./server.js";

const args = parseArgs(process.argv.slice(2), { port: "8640", rows: "200000", seed: "1" });
console.log(`generating ${Number(args.rows).toLocaleString("en-US")} rows...`);
const ds = generateDataset(Number(args.seed), Number(args.rows));
makeServer({ ds, staticDirs: ["web", "dist/web"] }).listen(Number(args.port), "127.0.0.1", () => {
  console.log(`vizshelf on http://127.0.0.1:${args.port}`);
});
