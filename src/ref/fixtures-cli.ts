import { loadFixtures, runFixtures } from "./fixtures.js";

const { ds, cases } = loadFixtures("tests/fixtures/ref");
const out = runFixtures(ds, cases);
for (const o of out) console.log(`${o.status.padEnd(16)} ${o.name}${o.status === "pass" ? "" : `  -- ${o.detail}`}`);
console.log(`reference fixtures: ${out.filter((o) => o.status === "pass").length}/${out.length} pass`);
