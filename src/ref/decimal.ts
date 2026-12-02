/**
 * Number policy (SPEC §7). Every numeric result is compared as a canonical
 * decimal string:
 *
 *   "int"   whole numbers, no decimal point: "1234", "-5", "0"
 *   "dec6"  exactly six decimals, rounded half away from zero: "838.833333"
 *
 * The reference evaluator produces these strings with exact integer
 * arithmetic. Database values are converted with canonicalize(); a database
 * that returns a binary float which rounds differently is a mismatch.
 */

export type ColKind = "text" | "int" | "dec6";

const SCALE = 1_000_000n;

/** num/den rounded half away from zero to six decimals. */
export function ratioDec6(num: bigint, den: bigint): string {
  if (den === 0n) throw new Error("division by zero");
  const neg = num < 0n !== den < 0n && num !== 0n;
  const n = num < 0n ? -num : num;
  const d = den < 0n ? -den : den;
  const scaled = (n * SCALE * 2n + d) / (2n * d); // half up on magnitude
  return formatScaled(neg ? -scaled : scaled);
}

/** Formats an integer count of millionths as a dec6 string. */
export function formatScaled(v: bigint): string {
  const neg = v < 0n;
  const a = neg ? -v : v;
  const whole = a / SCALE;
  const frac = (a % SCALE).toString().padStart(6, "0");
  return `${neg && a !== 0n ? "-" : ""}${whole}.${frac}`;
}

/** Parses a canonical int or dec6 string into millionths, for ordering. */
export function toScaled(s: string): bigint {
  const neg = s.startsWith("-");
  const body = neg ? s.slice(1) : s;
  const [w, f = ""] = body.split(".");
  const v = BigInt(w || "0") * SCALE + BigInt((f + "000000").slice(0, 6));
  return neg ? -v : v;
}

/** Expands a JS number into a plain decimal string (no exponent). */
function plain(n: number): string {
  const s = String(n);
  if (!/e/i.test(s)) return s;
  const [mant, expStr] = s.toLowerCase().split("e");
  const exp = Number(expStr);
  const neg = mant!.startsWith("-");
  const digits = mant!.replace("-", "");
  const [w, f = ""] = digits.split(".");
  const all = w! + f;
  const point = w!.length + exp;
  let out: string;
  if (point <= 0) out = "0." + "0".repeat(-point) + all;
  else if (point >= all.length) out = all + "0".repeat(point - all.length);
  else out = all.slice(0, point) + "." + all.slice(point);
  return (neg ? "-" : "") + out;
}

/** Rounds a plain decimal string half away from zero to six places. */
export function roundDecimalString(s: string): string {
  const neg = s.startsWith("-");
  const body = neg ? s.slice(1) : s;
  const [w, f = ""] = body.split(".");
  const padded = (f + "0000000").slice(0, 7);
  let v = BigInt(w || "0") * SCALE + BigInt(padded.slice(0, 6));
  if (Number(padded[6]) >= 5) v += 1n;
  return formatScaled(neg ? -v : v);
}

/**
 * Converts a value returned by a database driver into the canonical form for
 * a column kind. Returns undefined when the value cannot represent that kind
 * at all (for example 2.5 in an "int" column), which counts as a mismatch.
 */
export function canonicalize(v: unknown, kind: ColKind): string | null | undefined {
  if (v === null || v === undefined) return null;
  if (kind === "text") return typeof v === "string" ? v : String(v);
  let s: string;
  if (typeof v === "bigint") s = v.toString();
  else if (typeof v === "number") {
    if (!Number.isFinite(v)) return undefined;
    s = plain(v);
  } else if (typeof v === "string") {
    if (!/^-?\d+(\.\d+)?$/.test(v.trim())) return undefined;
    s = v.trim();
  } else return undefined;
  if (kind === "int") {
    const [w, f = ""] = s.replace("-", "").split(".");
    if (/[1-9]/.test(f)) return undefined;
    const whole = BigInt(w || "0");
    return (s.startsWith("-") && whole !== 0n ? "-" : "") + whole.toString();
  }
  return roundDecimalString(s);
}
