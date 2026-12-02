/**
 * Strict comparison of a database result with the reference result.
 * Same number of rows, same order, and every cell identical after
 * canonicalisation (SPEC §7). There is no tolerance: a rank that differs on a
 * tie, a NULL in a different position, or a value that rounds differently in
 * the sixth decimal is a failure.
 */
import { canonicalize, ColKind } from "../ref/decimal.js";
import { Result } from "../ref/result.js";

export interface Mismatch {
  row: number;
  column: string;
  expected: string | null;
  actual: string | null | undefined;
  raw?: unknown;
}

export interface Comparison {
  ok: boolean;
  reason?: string;
  mismatch?: Mismatch;
}

export function compareResult(ref: Result, rows: unknown[][], kinds: ColKind[] = ref.kinds): Comparison {
  if (rows.length !== ref.rows.length) {
    return { ok: false, reason: `row count ${rows.length}, expected ${ref.rows.length}` };
  }
  for (let r = 0; r < rows.length; r++) {
    const got = rows[r]!;
    const want = ref.rows[r]!;
    if (got.length !== want.length) return { ok: false, reason: `row ${r} has ${got.length} columns, expected ${want.length}` };
    for (let c = 0; c < want.length; c++) {
      const actual = canonicalize(got[c], kinds[c]!);
      if (actual !== want[c]) {
        const mismatch: Mismatch = { row: r, column: ref.columns[c]!, expected: want[c]!, actual, raw: typeof got[c] === "bigint" ? String(got[c]) : got[c] };
        return { ok: false, reason: `row ${r} column ${ref.columns[c]}: expected ${want[c]}, got ${actual === undefined ? `unrepresentable ${String(got[c])}` : actual}`, mismatch };
      }
    }
  }
  return { ok: true };
}
