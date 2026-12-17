import type { SimParams } from "./types";
import { ALPHA_C } from "./pvtData";

/** Interpolasi linear dengan penjepit di ujung tabel (sama dengan `interp` di simres_py/tables.py). */
function lerp(xs: number[], ys: number[], x: number): number {
  if (x <= xs[0]) return ys[0];
  for (let i = 1; i < xs.length; i++) {
    if (x <= xs[i]) {
      const f = (x - xs[i - 1]) / (xs[i] - xs[i - 1]);
      return ys[i - 1] + f * (ys[i] - ys[i - 1]);
    }
  }
  return ys[ys.length - 1];
}

export interface InPlace {
  /** volume pori satu sel pada p0 (rb) */
  pvCellRb: number;
  oipStb: number;
  wipStb: number;
  gipScf: number;
}

/**
 * Fluida di tempat saat t = 0, dihitung langsung dari input (tanpa menjalankan simulasi).
 * Rumus sama dengan Model.initial_state dan Model.inventory di simres_py/model.py:
 * p0 > Pb → semua sel undersaturated (Sg = 0, Rso(Pb), Bo dan Bw mengembang menurut c_o dan c_w);
 * p0 ≤ Pb → saturated dengan Sg0 dan properti langsung dari tabel PVT.
 */
export function inPlace(p: SimParams): InPlace | null {
  const pvt = p.pvt;
  if (!pvt || pvt.length < 2) return null;
  const ps = pvt.map((r) => r.p);
  const col = (k: "bo" | "rso" | "bw" | "bgRcf") => pvt.map((r) => r[k]);
  const p0 = p.p0Psia;
  const undersat = p0 > p.pb;

  let bo: number, bw: number, rso: number, sg: number;
  if (undersat) {
    sg = 0;
    rso = lerp(ps, col("rso"), p.pb);
    bo = lerp(ps, col("bo"), p.pb) * Math.exp(-p.coPsiInv * (p0 - p.pb));
    bw = lerp(ps, col("bw"), p.pb) * Math.exp(-p.cwPsiInv * (p0 - p.pb));
  } else {
    sg = p.sg0;
    rso = lerp(ps, col("rso"), p0);
    bo = lerp(ps, col("bo"), p0);
    bw = lerp(ps, col("bw"), p0);
  }
  const bg = lerp(ps, col("bgRcf"), p0) / ALPHA_C;
  const so = 1 - p.sw0 - sg;
  const phi = p.phiRef * (1 + p.crPsiInv * (p0 - p.pRefPsia));
  const pvCellRb = (p.dxFt * p.dyFt * p.hFt * phi) / ALPHA_C;
  const n = p.nx * p.ny;
  return {
    pvCellRb,
    oipStb: (n * pvCellRb * so) / bo,
    wipStb: (n * pvCellRb * p.sw0) / bw,
    gipScf: n * pvCellRb * (sg / bg + (rso * so) / bo),
  };
}
