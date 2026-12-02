/**
 * CSV output for the database loaders. NULL is written as an empty field and
 * the empty string never occurs in generated data, so the two cannot be
 * confused. Text values never contain commas, quotes or newlines.
 */
import { createWriteStream, mkdirSync } from "node:fs";
import { join } from "node:path";
import { once } from "node:events";
import { customersFor, dimensionRows, factRow, productPrices } from "./generate.js";
import { DIMENSIONS, FACT, TableDef } from "./schema.js";
import { notImplemented } from "../notimpl.js";

export function line(def: TableDef, row: Record<string, unknown>): string {
  return def.columns.map((c) => (row[c.name] === null ? "" : String(row[c.name]))).join(",") + "\n";
}

async function writeLines(path: string, lines: Iterable<string>): Promise<void> {
  const out = createWriteStream(path);
  let buf = "";
  for (const l of lines) {
    buf += l;
    if (buf.length > 1 << 20) {
      if (!out.write(buf)) await once(out, "drain");
      buf = "";
    }
  }
  out.end(buf);
  await once(out, "finish");
}

export interface WriteOptions {
  seed: number;
  rows: number;
  dir: string;
  shards: number;
  workers: number;
}

/** Writes dimension files and the fact table split into `shards` files. */
export async function writeCsv(opts: WriteOptions): Promise<string[]> {
  if (opts.workers > 1) notImplemented("VS-108", "parallel generation across worker threads");
  mkdirSync(opts.dir, { recursive: true });
  const written: string[] = [];
  const dims = dimensionRows(opts.seed, opts.rows);
  for (const def of DIMENSIONS) {
    const path = join(opts.dir, `${def.sqlName}.csv`);
    await writeLines(path, (dims[def.alias] as Record<string, unknown>[]).map((r) => line(def, r)));
    written.push(path);
  }
  const prices = productPrices(opts.seed);
  const customers = customersFor(opts.rows);
  const per = Math.ceil(opts.rows / opts.shards);
  for (let s = 0; s < opts.shards; s++) {
    const start = s * per;
    const end = Math.min(opts.rows, start + per);
    const path = join(opts.dir, `${FACT.sqlName}.${String(s).padStart(3, "0")}.csv`);
    function* rows(): Generator<string> {
      for (let i = start; i < end; i++) yield line(FACT, factRow(opts.seed, i, customers, prices) as unknown as Record<string, unknown>);
    }
    await writeLines(path, rows());
    written.push(path);
  }
  return written;
}
