/**
 * Cross-check runner. For every spec: evaluate with the reference, compile
 * for each dialect, run on each database, compare strictly. A spec passes
 * overall only when all three databases agree with the reference.
 */
import { compile } from "../compile/compile.js";
import { Dialect, DIALECTS } from "../compile/types.js";
import { Dataset } from "../data/dataset.js";
import { openDb } from "../db/open.js";
import { Db, DbUnavailable } from "../db/types.js";
import { isNotImplemented } from "../notimpl.js";
import { evaluate } from "../ref/evaluate.js";
import { Result } from "../ref/result.js";
import { ChartSpec } from "../spec/types.js";
import { compareResult } from "./compare.js";

export type Outcome =
  | "pass" | "ref_not_implemented" | "compile_not_implemented" | "db_unavailable" | "load_not_implemented"
  | "db_error" | "mismatch";

export interface SpecOutcome {
  id: string;
  family: string;
  dialect: Dialect;
  outcome: Outcome;
  detail?: string;
}

export interface CheckReport {
  seed: number;
  rows: number;
  specs: number;
  perDialect: Record<Dialect, { pass: number; total: number; outcomes: Partial<Record<Outcome, number>> }>;
  allDialects: { pass: number; total: number };
  byFamily: Record<string, { pass: number; total: number }>;
  dbStatus: Record<Dialect, string>;
  failures: SpecOutcome[];
  elapsedMs: number;
}

export interface CheckOptions {
  seed: number;
  rows: number;
  dialects?: Dialect[];
  /** How many failure details to keep in the report. */
  keepFailures?: number;
  onProgress?: (done: number, total: number) => void;
}

interface DbSlot {
  db: Db | null;
  status: string;
  outcome: Outcome | null;
}

async function prepare(d: Dialect, ds: Dataset): Promise<DbSlot> {
  let db: Db;
  try {
    db = await openDb(d);
  } catch (err) {
    if (err instanceof DbUnavailable) return { db: null, status: err.message, outcome: "db_unavailable" };
    throw err;
  }
  try {
    await db.load(ds);
  } catch (err) {
    await db.close();
    if (isNotImplemented(err)) return { db: null, status: err.message, outcome: "load_not_implemented" };
    throw err;
  }
  return { db, status: "ready", outcome: null };
}

export async function runCheck(ds: Dataset, specs: (ChartSpec & { family?: string })[], opts: CheckOptions): Promise<CheckReport> {
  const t0 = performance.now();
  const dialects = opts.dialects ?? DIALECTS;
  const keep = opts.keepFailures ?? 200;
  const slots = new Map<Dialect, DbSlot>();
  for (const d of dialects) slots.set(d, await prepare(d, ds));

  const perDialect = Object.fromEntries(DIALECTS.map((d) => [d, { pass: 0, total: 0, outcomes: {} }])) as CheckReport["perDialect"];
  const byFamily: CheckReport["byFamily"] = {};
  const failures: SpecOutcome[] = [];
  let allPass = 0;

  for (let i = 0; i < specs.length; i++) {
    const spec = specs[i]!;
    const family = spec.family ?? "unknown";
    let ref: Result | null = null;
    let refErr: string | null = null;
    try {
      ref = evaluate(ds, spec);
    } catch (err) {
      if (!isNotImplemented(err)) throw err;
      refErr = err.message;
    }
    let specOk = dialects.length === DIALECTS.length;
    for (const d of DIALECTS) {
      const bucket = perDialect[d];
      bucket.total++;
      let outcome: Outcome;
      let detail: string | undefined;
      const slot = slots.get(d);
      if (!slot) {
        outcome = "db_unavailable";
        detail = "dialect not selected";
      } else if (!ref) {
        outcome = "ref_not_implemented";
        detail = refErr!;
      } else {
        try {
          const q = compile(spec, d);
          if (!slot.db) {
            outcome = slot.outcome!;
            detail = slot.status;
          } else {
            try {
              const rows = await slot.db.query(q.sql, q.params);
              const cmp = compareResult(ref, rows, q.kinds);
              outcome = cmp.ok ? "pass" : "mismatch";
              detail = cmp.reason;
            } catch (err) {
              outcome = "db_error";
              detail = (err as Error).message;
            }
          }
        } catch (err) {
          if (!isNotImplemented(err)) throw err;
          outcome = "compile_not_implemented";
          detail = err.message;
        }
      }
      bucket.outcomes[outcome] = (bucket.outcomes[outcome] ?? 0) + 1;
      if (outcome === "pass") bucket.pass++;
      else {
        specOk = false;
        if (failures.length < keep && (outcome === "mismatch" || outcome === "db_error")) failures.push({ id: spec.id, family, dialect: d, outcome, detail });
      }
    }
    const fam = (byFamily[family] ??= { pass: 0, total: 0 });
    fam.total++;
    if (specOk) {
      allPass++;
      fam.pass++;
    }
    opts.onProgress?.(i + 1, specs.length);
  }
  for (const s of slots.values()) await s.db?.close();

  return {
    seed: opts.seed,
    rows: opts.rows,
    specs: specs.length,
    perDialect,
    allDialects: { pass: allPass, total: specs.length },
    byFamily,
    dbStatus: Object.fromEntries(DIALECTS.map((d) => [d, slots.get(d)?.status ?? "not selected"])) as Record<Dialect, string>,
    failures,
    elapsedMs: performance.now() - t0,
  };
}
