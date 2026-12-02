/**
 * Counter-based randomness. Every generated value is a pure function of
 * (seed, row, stream), so any shard of a 100M-row table can be produced on
 * its own, in any order, and still match a single-process run byte for byte.
 */

/** 32-bit finaliser with good avalanche (the usual xor-shift-multiply mix). */
export function fmix32(h: number): number {
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** Hash of a seed, a row index (may exceed 2^32) and a stream number. */
export function hash3(seed: number, row: number, stream: number): number {
  const lo = row >>> 0;
  const hi = Math.floor(row / 4294967296) >>> 0;
  let h = fmix32((seed ^ 0x9e3779b9) >>> 0);
  h = fmix32((h ^ lo) >>> 0);
  h = fmix32((h ^ Math.imul(hi + 1, 0x27d4eb2d)) >>> 0);
  h = fmix32((h ^ Math.imul(stream + 1, 0x165667b1)) >>> 0);
  return h;
}

/** Uniform float in [0, 1). */
export function unit(seed: number, row: number, stream: number): number {
  return hash3(seed, row, stream) / 4294967296;
}

/** Uniform integer in [lo, hi]. */
export function intIn(seed: number, row: number, stream: number, lo: number, hi: number): number {
  return lo + Math.floor(unit(seed, row, stream) * (hi - lo + 1));
}

/**
 * Skewed pick in [0, n): small indexes are much more likely. Real sales data
 * has a few huge stores and best-selling products; uniform data hides
 * planner and rollup problems that skew exposes.
 */
export function skewed(seed: number, row: number, stream: number, n: number, power = 2.4): number {
  const u = unit(seed, row, stream);
  return Math.min(n - 1, Math.floor(n * Math.pow(u, power)));
}

/** Small sequential generator for things that are not per-row (spec generation). */
export class Stream {
  private counter = 0;
  constructor(private readonly seed: number, private readonly id: number) {}
  next(): number {
    return unit(this.seed, this.id, this.counter++);
  }
  int(lo: number, hi: number): number {
    return lo + Math.floor(this.next() * (hi - lo + 1));
  }
  pick<T>(items: readonly T[]): T {
    const v = items[Math.floor(this.next() * items.length)];
    if (v === undefined) throw new Error("pick from empty list");
    return v;
  }
  chance(p: number): boolean {
    return this.next() < p;
  }
  weighted<T>(items: readonly (readonly [T, number])[]): T {
    const total = items.reduce((s, [, w]) => s + w, 0);
    let r = this.next() * total;
    for (const [v, w] of items) {
      r -= w;
      if (r < 0) return v;
    }
    const last = items[items.length - 1];
    if (!last) throw new Error("weighted pick from empty list");
    return last[0];
  }
}
