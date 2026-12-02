/**
 * Hand-worked reference cases (tests/fixtures/ref). Each case carries the
 * arithmetic in plain words so a reviewer can redo it on paper.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Cell, Dataset, datasetFromRows } from "../data/dataset.js";
import { isNotImplemented } from "../notimpl.js";
import { ChartSpec } from "../spec/types.js";
import { evaluate } from "./evaluate.js";

export interface FixtureCase {
  name: string;
  working: string;
  spec: ChartSpec;
  expected: { columns: string[]; rows: (string | null)[][] };
}

export interface FixtureOutcome {
  name: string;
  status: "pass" | "fail" | "not_implemented";
  detail?: string;
}

export function loadFixtures(dir: string): { ds: Dataset; cases: FixtureCase[] } {
  const tables = JSON.parse(readFileSync(join(dir, "dataset.json"), "utf8")) as Record<string, Record<string, Cell>[]>;
  const cases = JSON.parse(readFileSync(join(dir, "cases.json"), "utf8")) as FixtureCase[];
  return { ds: datasetFromRows(tables), cases };
}

export function runFixtures(ds: Dataset, cases: FixtureCase[]): FixtureOutcome[] {
  return cases.map((c) => {
    try {
      const got = evaluate(ds, c.spec);
      const same = JSON.stringify(got.columns) === JSON.stringify(c.expected.columns) && JSON.stringify(got.rows) === JSON.stringify(c.expected.rows);
      return same ? { name: c.name, status: "pass" } : { name: c.name, status: "fail", detail: `got ${JSON.stringify(got.rows)}` };
    } catch (err) {
      if (isNotImplemented(err)) return { name: c.name, status: "not_implemented", detail: err.message };
      throw err;
    }
  });
}
