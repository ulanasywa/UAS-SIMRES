import type { SimParams } from "./types";
import { WELL_INDEX, type InfoEntry } from "./gridInfo";
import { getWells, rateUnit, type Well } from "./wells";

/**
 * Panel penjelasan tab Sumur: kode asli (simres_py/model.py dan simulate.py) + cara kerjanya.
 * `wellInfo(n)` membuat entri untuk sumur 1 atau 2; kuncinya diberi akhiran n.
 */
const f = (v: number, sig = 6) =>
  Number.isFinite(v) ? v.toLocaleString("id-ID", { maximumSignificantDigits: sig }) : "-";

const BETA_C = 0.001127;
export const wellIndexOf = (p: SimParams) =>
  (BETA_C * 2 * Math.PI * p.kMd * p.hFt) / (Math.log((0.14 * Math.hypot(p.dxFt, p.dyFt)) / Math.max(1e-3, p.wellRwFt)) + p.wellSkin);

const TYPE_LABEL: Record<string, string> = {
  oil_producer: "Produser oil",
  water_injector: "Injektor air",
  gas_injector: "Injektor gas",
};

/** Entri penjelasan untuk sumur yang sedang dipilih (`getSel` mengembalikan indeksnya). */
export function wellInfo(getSel: () => number): InfoEntry[] {
  const cur = (p: SimParams): Well => {
    const ws = getWells(p);
    return ws[Math.min(Math.max(0, getSel()), ws.length - 1)];
  };
  return [
    {
      key: "type",
      symbol: "Tipe",
      title: "Tipe sumur",
      what: "Sumur produksi mengeluarkan fluida dari reservoir; sumur injeksi memasukkan air atau gas.",
      code: [
        {
          label: "model.py · Model.well_rates (model laju tetap)",
          lang: "py",
          src: `rate = max(rate, 0.0)
if wtype == "water_injector":
    qw[w] += rate
elif wtype == "gas_injector":
    qg[w] += rate
else:
    q = -rate
    qo[w] += q
    if lam_o > TINY:  # air dan gas bebas mengikuti rasio mobilitas
        qw[w] += q * lam_w / lam_o
        qg[w] += q * lam_g / lam_o
    qg[w] += fl.rso * q`,
          hl: [3, 5, 7, 8, 9, 10],
        },
        {
          label: "simulate.py · _validate",
          lang: "py",
          src: `if cfg.well_type not in _WELL_TYPES:\n    raise SimError("Tipe sumur tidak dikenal")`,
        },
      ],
      how: [
        "Produksi bertanda negatif, injeksi positif. Injektor air menambah qw, injektor gas menambah qg, produser mengurangi qo.",
        "Produser oil juga ikut mengeluarkan air dan gas bebas sesuai rasio mobilitas (qw = qo·Mw/Mo, qg = qo·Mg/Mo) ditambah gas terlarut Rso × qo.",
        "Tipe selain tiga pilihan ini ditolak saat validasi; berlaku sama untuk semua sumur.",
      ],
      live: (p) => `${cur(p).name}: ${TYPE_LABEL[cur(p).type]}`,
    },
    {
      key: "i",
      symbol: "i",
      title: "Posisi i",
      what: "Nomor kolom blok sumur, dari 1 sampai Nx. Bisa juga diatur dengan menyeret maskot di tampilan 3D.",
      code: [
        {
          label: "model.py · Grid.__init__",
          lang: "py",
          src: `self.well = (_clamp(cfg.well_i, 1, nx) - 1) + nx * (_clamp(cfg.well_j, 1, ny) - 1)`,
        },
        {
          label: "simulate.py · _validate",
          lang: "py",
          src: `if cfg.well_i < 1 or cfg.well_i > cfg.nx or cfg.well_j < 1 or cfg.well_j > cfg.ny:\n    raise SimError("Posisi sumur di luar grid")`,
          hl: [1],
        },
      ],
      how: [
        "Posisi (i, j) diubah menjadi satu nomor blok: (i − 1) + Nx × (j − 1), dihitung dari nol.",
        "Nilai di luar 1…Nx ditolak, jadi sumur selalu berada di dalam grid.",
        "Dua sumur tidak boleh berada di blok yang sama.",
      ],
      live: (p) => {
        const w = cur(p);
        return `blok ${f(w.i - 1 + p.nx * (w.j - 1) + 1)} dari ${f(p.nx * p.ny)}`;
      },
    },
    {
      key: "j",
      symbol: "j",
      title: "Posisi j",
      what: "Nomor baris blok sumur, dari 1 sampai Ny.",
      code: [
        {
          label: "model.py · Grid.__init__",
          lang: "py",
          src: `self.well = (_clamp(cfg.well_i, 1, nx) - 1) + nx * (_clamp(cfg.well_j, 1, ny) - 1)`,
        },
      ],
      how: [
        "j dikali Nx menggeser nomor blok satu baris penuh ke atas.",
        "Posisi di luar grid ditolak saat validasi, sama seperti i.",
      ],
      live: (p) => `i = ${f(cur(p).i)}, j = ${f(cur(p).j)}`,
    },
    {
      key: "rate",
      symbol: "q",
      title: "Laju",
      what: "Laju tetap sumur untuk model Simple flowrate: STB/hari, atau scf/hari untuk injektor gas.",
      code: [
        {
          label: "model.py · Model.well_rates",
          lang: "py",
          src: `rate = max(rate, 0.0)
if wtype == "water_injector":
    qw[w] += rate
else:
    q = -rate
    qo[w] += q`,
          hl: [1, 3, 5],
        },
      ],
      how: [
        "Laju selalu dibaca sebagai besaran positif; arahnya ditentukan tipe sumur.",
        "Produser: q = −laju (keluar dari blok). Injektor: q = +laju (masuk ke blok).",
        "Laju negatif yang diisi akan dijadikan nol.",
      ],
      live: (p) => `${f(cur(p).rate)} ${rateUnit(cur(p).type)}`,
    },
  ];
}

export const wellEntries = (getSel: () => number): InfoEntry[] => wellInfo(getSel);
