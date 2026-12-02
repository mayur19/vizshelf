import { ColKind, toScaled } from "./decimal.js";

export type OutCell = string | null;

export interface Result {
  columns: string[];
  kinds: ColKind[];
  rows: OutCell[][];
}

/**
 * Total order used for every sort in the system (SPEC §5): text compares by
 * Unicode code point, numbers by value, and NULL is greater than any value,
 * so NULLs come last ascending and first descending.
 */
export function compareCells(a: OutCell, b: OutCell, kind: ColKind): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  if (kind === "text") {
    const ca = [...a];
    const cb = [...b];
    const n = Math.min(ca.length, cb.length);
    for (let i = 0; i < n; i++) {
      const x = ca[i]!.codePointAt(0)!;
      const y = cb[i]!.codePointAt(0)!;
      if (x !== y) return x < y ? -1 : 1;
    }
    return ca.length - cb.length;
  }
  const x = toScaled(a);
  const y = toScaled(b);
  return x < y ? -1 : x > y ? 1 : 0;
}
