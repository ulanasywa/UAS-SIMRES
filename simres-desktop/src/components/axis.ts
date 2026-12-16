/**
 * Skala sumbu "nice" untuk grafik: batas dan tick jatuh di kelipatan 1, 2, atau 5 × 10^k,
 * jaraknya sama, dan jumlah desimal label seragam. Dipakai supaya sumbu tidak berisi angka acak
 * seperti 0,765 / 0,75 / 0,735 hasil domain "auto" Recharts.
 */
export interface Scale {
  domain: [number, number];
  ticks: number[];
  step: number;
  /** jumlah desimal yang cukup untuk menulis semua tick */
  decimals: number;
}

const STEPS = [1, 2, 5, 10];

/** Kelipatan yang enak dibaca untuk waktu (hari): 30, 60, 90, ... */
export const TIME_STEPS = [1, 2, 3, 5, 10];

function niceStep(raw: number, steps: number[]): number {
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const m = steps.find((s) => s * mag >= raw * (1 - 1e-9)) ?? 10;
  return m * mag;
}

function decimalsOf(step: number): number {
  for (let d = 0; d <= 8; d++) {
    const v = step * Math.pow(10, d);
    if (Math.abs(v - Math.round(v)) < 1e-9) return d;
  }
  return 8;
}

const clean = (v: number, d: number) => Number(v.toFixed(d));

/**
 * @param lo,hi   rentang data
 * @param count   jumlah interval yang diinginkan (tick ≈ count + 1)
 * @param pad     tambahan ruang di atas dan bawah, sebagai pecahan rentang (hanya sumbu nilai)
 * @param minSpan rentang minimum, supaya data yang hampir konstan tidak memperbesar derau
 * @param clamp   batas keras (mis. [0, 1] untuk saturasi)
 * @param snap    true: batas domain dibulatkan keluar ke tick; false: domain = persis data, tick di dalamnya
 */
export function niceScale(
  lo: number,
  hi: number,
  opts: { count?: number; pad?: number; minSpan?: number; clamp?: [number, number]; snap?: boolean; steps?: number[] } = {},
): Scale {
  const { count = 5, pad = 0, minSpan = 0, clamp, snap = true, steps = STEPS } = opts;
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return { domain: [0, 1], ticks: [0, 0.5, 1], step: 0.5, decimals: 1 };
  let a = lo;
  let b = hi;
  if (b - a < minSpan) {
    const c = (a + b) / 2;
    a = c - minSpan / 2;
    b = c + minSpan / 2;
  }
  const p = (b - a) * pad;
  a -= p;
  b += p;
  if (clamp) {
    a = Math.max(a, clamp[0]);
    b = Math.min(b, clamp[1]);
  }
  if (b - a <= 0) b = a + 1;

  const step = niceStep((b - a) / count, steps);
  const decimals = decimalsOf(step);
  const first = Math.ceil(a / step - 1e-9);
  const last = Math.floor(b / step + 1e-9);
  const ticks: number[] = [];
  for (let i = first; i <= last; i++) ticks.push(clean(i * step, decimals));

  let d0 = a;
  let d1 = b;
  if (snap) {
    d0 = clean(Math.floor(a / step + 1e-9) * step, decimals);
    d1 = clean(Math.ceil(b / step - 1e-9) * step, decimals);
    if (clamp) {
      d0 = Math.max(d0, clamp[0]);
      d1 = Math.min(d1, clamp[1]);
    }
    const all: number[] = [];
    for (let i = Math.round(d0 / step); i <= Math.round(d1 / step); i++) all.push(clean(i * step, decimals));
    return { domain: [d0, d1], ticks: all, step, decimals };
  }
  return { domain: [d0, d1], ticks, step, decimals };
}

/** Rentang min dan max dari beberapa kolom data. */
export function extent<T>(rows: T[], keys: (keyof T)[]): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const r of rows) {
    for (const k of keys) {
      const v = r[k] as unknown as number;
      if (Number.isFinite(v)) {
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
    }
  }
  return [lo, hi];
}

/** Format angka gaya Indonesia dengan jumlah desimal tetap. */
export const fixedId = (v: number, d: number) =>
  v.toLocaleString("id-ID", { minimumFractionDigits: d, maximumFractionDigits: d });
