import type { SimParams } from "./types";

export type WellType = SimParams["wellType"];
export type WellControl = "rate" | "bhp";

/** Satu sumur dalam bentuk seragam, tanpa memandang disimpan di field well*, well2*, atau extraWells. */
export interface Well {
  i: number;
  j: number;
  type: WellType;
  rate: number;
  control: WellControl;
  bhpPsia: number;
  name: string;
}

export const TYPE_LABEL: Record<WellType, string> = {
  oil_producer: "Produksi",
  water_injector: "Injeksi air",
  gas_injector: "Injeksi gas",
};

/** Semua sumur memakai model Simple flowrate (laju tetap); model BHP/Peaceman sudah dihapus dari UI. */
export const defaultRate = (t: WellType) => (t === "gas_injector" ? 100000 : 100);
export const rateUnit = (t: WellType) => (t === "gas_injector" ? "scf/hari" : "STB/hari");

/** Semua sumur aktif: sumur 1, sumur 2 (bila aktif), lalu sumur tambahan. */
export function getWells(p: SimParams): Well[] {
  const out: Well[] = [
    { i: p.wellI, j: p.wellJ, type: p.wellType, rate: p.wellRate, control: "rate", bhpPsia: p.wellBhpPsia, name: p.wellName },
  ];
  if (p.well2Enabled) {
    out.push({ i: p.well2I, j: p.well2J, type: p.well2Type, rate: p.well2Rate, control: "rate", bhpPsia: p.well2BhpPsia, name: p.well2Name });
  }
  return out.concat(p.extraWells.map((w) => ({ ...w })));
}

/** Tulis kembali daftar sumur (minimal satu) ke field params. */
export function setWells(p: SimParams, ws: Well[]): SimParams {
  const [a, b, ...rest] = ws;
  const next: SimParams = {
    ...p,
    wellI: a.i, wellJ: a.j, wellType: a.type, wellRate: a.rate, wellControl: "rate", wellBhpPsia: a.bhpPsia, wellName: a.name,
    extraWells: rest,
  };
  if (b) {
    Object.assign(next, {
      well2Enabled: true,
      well2I: b.i, well2J: b.j, well2Type: b.type, well2Rate: b.rate, well2Control: "rate", well2BhpPsia: b.bhpPsia, well2Name: b.name,
    });
  } else {
    next.well2Enabled = false;
  }
  return next;
}

/** Sel kosong pertama yang dekat tengah grid; null bila grid penuh. */
export function freeCellNear(p: SimParams, wells: Well[]): { i: number; j: number } | null {
  const taken = new Set(wells.map((w) => `${w.i},${w.j}`));
  const cx = (p.nx + 1) / 2, cy = (p.ny + 1) / 2;
  let best: { i: number; j: number } | null = null;
  let bd = Infinity;
  for (let j = 1; j <= p.ny; j++)
    for (let i = 1; i <= p.nx; i++) {
      if (taken.has(`${i},${j}`)) continue;
      const d = (i - cx) ** 2 + (j - cy) ** 2;
      if (d < bd) { bd = d; best = { i, j }; }
    }
  return best;
}

export const newWell = (type: WellType, i: number, j: number, n: number): Well => ({
  i, j, type, rate: defaultRate(type), control: "rate", bhpPsia: type === "water_injector" || type === "gas_injector" ? 3100 : 2900,
  name: `${type === "oil_producer" ? "Produser" : "Injektor"}-${n}`,
});
