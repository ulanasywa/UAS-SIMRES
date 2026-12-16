import React, { useEffect, useMemo, useRef } from "react";
import { GRAINS, PORE_CENTERS, PORE_H, PORE_W, SDF_B64, SDF_COLS, SDF_K, SDF_ROWS, SDF_STEP } from "./poreGeometry";
import { Sym } from "./FormKit";

const WATER = "#257de0";
const OIL = "#2f9e5b";
const GAS = "#e5484d";
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const pct = (v: number) => `${(100 * v).toLocaleString("id-ID", { maximumFractionDigits: 1 })}%`;
const nf2 = (v: number) => v.toLocaleString("id-ID", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const rgb = (hex: string): [number, number, number] => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
const C_WATER = rgb(WATER);
const C_OIL = rgb(OIL);
const C_GAS = rgb(GAS);
const C_GAS_LIGHT = rgb("#ff9fa2");
const C_GAS_RIM = rgb("#a8262b");
const SCALE = 2; // resolusi kanvas relatif terhadap viewBox

// Gas lebih dulu menempati pori besar: jari-jari efektif dibobot (v / vmax)^3, jadi pori kecil baru terisi saat S_g besar.
const CENTERS = PORE_CENTERS.map(([x, y, v]) => [x, y, v * Math.pow(v / 33, 3)] as [number, number, number]);

// Peta jarak ke butir terdekat (sekali decode).
const SDF = Uint8Array.from(atob(SDF_B64), (c) => c.charCodeAt(0));
const NPORE = SDF.reduce((n, q) => n + (q > 0 ? 1 : 0), 0);
const PORE_SORTED = (() => {
  const v = SDF.filter((q) => q > 0);
  v.sort();
  return v;
})();

// Untuk tiap sel pori: jarak ternormalisasi ke pusat pori terdekat, m = min(jarak / jari-jari pori).
// Bola gas berjari-jari f x jari-jari pori menutupi sel dengan m <= f.
const CELL_Q: number[] = [];
const CELL_M: number[] = [];
for (let j = 0; j < SDF_ROWS; j++) {
  for (let i = 0; i < SDF_COLS; i++) {
    const q = SDF[j * SDF_COLS + i];
    if (q <= 0) continue;
    const x = i * SDF_STEP;
    const y = j * SDF_STEP;
    let m = Infinity;
    for (const [cx, cy, v] of CENTERS) m = Math.min(m, Math.hypot(x - cx, y - cy) / v);
    CELL_Q.push(q);
    CELL_M.push(m);
  }
}

/**
 * Penampang pori skematis. Air mengisi sel pori terdekat ke dinding butir (batuan water-wet),
 * gas berupa gelembung bulat di pusat pori, oil sisanya. Ambang air dan ukuran gelembung dicari
 * dari kuantil, jadi luas tiap fasa di ruang pori sama dengan S_w0, S_g0, dan S_o0.
 */
export default function PoreIllustration({ sw0, sg0 }: { sw0: number; sg0: number }) {
  const so0 = 1 - sw0 - sg0;
  const ref = useRef<HTMLCanvasElement>(null);
  const sw = clamp(sw0, 0, 1);
  const sg = clamp(sg0, 0, 1);

  const th = useMemo(() => {
    const at = (f: number) => PORE_SORTED[clamp(Math.floor(f * NPORE), 0, NPORE - 1)];
    const tw = sw <= 0 ? -1 : at(sw);
    let f = 0;
    if (sg > 0) {
      const ms: number[] = [];
      for (let k = 0; k < CELL_Q.length; k++) if (CELL_Q[k] >= tw) ms.push(CELL_M[k]);
      ms.sort((x, y) => x - y);
      const target = Math.floor(sg * NPORE);
      f = ms.length ? ms[clamp(target, 0, ms.length - 1)] : 0;
      f = Math.max(f, 0.15);
    }
    return { tw, f };
  }, [sw, sg]);

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const w = PORE_W * SCALE;
    const h = PORE_H * SCALE;
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const img = ctx.createImageData(w, h);
    const d = img.data;
    const { tw, f } = th;
    const aa = 0.5 * SCALE * SDF_K * 0.5;
    const inv = 1 / (SCALE * SDF_STEP);

    // lapisan gas: m terkecil per piksel dan indeks pusat pori terdekat
    const mBuf = new Float32Array(w * h).fill(Infinity);
    const idxBuf = new Int16Array(w * h).fill(-1);
    if (f > 0) {
      CENTERS.forEach(([cx, cy, v], k) => {
        const R = f * v + 1;
        const x0 = Math.max(0, Math.floor((cx - R) * SCALE));
        const x1 = Math.min(w - 1, Math.ceil((cx + R) * SCALE));
        const y0 = Math.max(0, Math.floor((cy - R) * SCALE));
        const y1 = Math.min(h - 1, Math.ceil((cy + R) * SCALE));
        for (let y = y0; y <= y1; y++) {
          for (let x = x0; x <= x1; x++) {
            const m = Math.hypot(x / SCALE - cx, y / SCALE - cy) / v;
            const o = y * w + x;
            if (m < mBuf[o]) {
              mBuf[o] = m;
              idxBuf[o] = k;
            }
          }
        }
      });
    }

    let o = 0;
    for (let y = 0; y < h; y++) {
      const gy = y * inv;
      const y0 = Math.min(SDF_ROWS - 2, Math.floor(gy));
      const fy = gy - y0;
      for (let x = 0; x < w; x++) {
        const gx = x * inv;
        const x0 = Math.min(SDF_COLS - 2, Math.floor(gx));
        const fx = gx - x0;
        const i0 = y0 * SDF_COLS + x0;
        const q =
          SDF[i0] * (1 - fx) * (1 - fy) + SDF[i0 + 1] * fx * (1 - fy) + SDF[i0 + SDF_COLS] * (1 - fx) * fy + SDF[i0 + SDF_COLS + 1] * fx * fy;
        let r = C_OIL[0];
        let g = C_OIL[1];
        let b = C_OIL[2];
        const aw = clamp((tw - q) / aa + 0.5, 0, 1);
        const k = idxBuf[y * w + x];
        if (k >= 0 && aw < 1) {
          const m = mBuf[y * w + x];
          const v = CENTERS[k][2];
          const ag = clamp((f - m) * v * SCALE + 0.5, 0, 1) * (1 - aw);
          if (ag > 0) {
            const t = clamp(m / f, 0, 1);
            const rim = clamp((t - 0.84) / 0.16, 0, 1) * 0.65;
            const lt = clamp(t * 1.15, 0, 1);
            let gr = C_GAS_LIGHT[0] + (C_GAS[0] - C_GAS_LIGHT[0]) * lt;
            let gg = C_GAS_LIGHT[1] + (C_GAS[1] - C_GAS_LIGHT[1]) * lt;
            let gb = C_GAS_LIGHT[2] + (C_GAS[2] - C_GAS_LIGHT[2]) * lt;
            gr += (C_GAS_RIM[0] - gr) * rim;
            gg += (C_GAS_RIM[1] - gg) * rim;
            gb += (C_GAS_RIM[2] - gb) * rim;
            // kilap kecil di kiri atas gelembung
            const rho = f * v;
            const hx = x / SCALE - (CENTERS[k][0] - 0.3 * rho);
            const hy = y / SCALE - (CENTERS[k][1] - 0.35 * rho);
            const hl = clamp(1 - Math.hypot(hx / (0.3 * rho), hy / (0.18 * rho)), 0, 1) * 0.55;
            gr += (255 - gr) * hl;
            gg += (255 - gg) * hl;
            gb += (255 - gb) * hl;
            r += (gr - r) * ag;
            g += (gg - g) * ag;
            b += (gb - b) * ag;
          }
        }
        if (aw > 0) {
          r += (C_WATER[0] - r) * aw;
          g += (C_WATER[1] - g) * aw;
          b += (C_WATER[2] - b) * aw;
        }
        d[o++] = r;
        d[o++] = g;
        d[o++] = b;
        d[o++] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }, [th]);

  const rows = [
    { c: WATER, sym: "S_w0", name: "Saturasi air", desc: "Menempel di dinding butir dan mengisi celah sempit.", v: sw0 },
    { c: OIL, sym: "S_o0", name: "Saturasi oil", desc: "Mengisi sisa pori, di antara air dan gas.", v: so0 },
    { c: GAS, sym: "S_g0", name: "Saturasi gas", desc: "Gelembung gas bebas di pusat pori, jauh dari dinding.", v: sg0 },
  ];
  const segLabel = (v: number) => (v >= 0.07 ? pct(v) : "");

  return (
    <div className="pore">
      <div className="pore-left">
        <div className="pore-frame">
          <canvas ref={ref} className="pore-canvas" role="img" aria-label="Isi ruang pori: air di dekat dinding butir, gas di pusat pori besar, oil di antaranya" />
          <svg className="pore-svg" viewBox={`0 0 ${PORE_W} ${PORE_H}`} aria-hidden="true">
            <defs>
              <radialGradient id="poreGrain" cx="35%" cy="30%" r="80%">
                <stop offset="0" stopColor="#f1ece1" />
                <stop offset="1" stopColor="#cfc6b4" />
              </radialGradient>
            </defs>
            {GRAINS.map((d, i) => (
              <path key={i} d={d} fill="url(#poreGrain)" stroke="#a79d88" strokeWidth="1.5" strokeLinejoin="round" />
            ))}
          </svg>
        </div>
        <ul className="pore-legend" aria-label="Keterangan warna">
          <li><i style={{ background: WATER }} />Air</li>
          <li><i style={{ background: OIL }} />Oil</li>
          <li><i style={{ background: GAS }} />Gas</li>
          <li><i className="grain" />Butir batuan (matriks), bukan bagian dari saturasi</li>
        </ul>
      </div>

      <div className="pore-side">
        {rows.map((r) => (
          <div className="pore-row" key={r.sym} style={{ "--c": r.c } as React.CSSProperties}>
            <span className="pore-dot" aria-hidden="true" />
            <div className="pore-txt">
              <div className="pore-head">
                <b className="pore-sym"><Sym>{r.sym}</Sym></b>
                <span className="pore-name">{r.name}</span>
              </div>
              <span className="pore-desc">{r.desc}</span>
            </div>
            <div className="pore-num">
              <b className="pore-val">{nf2(r.v)}</b>
              <span className="pore-pct">{pct(Math.max(0, r.v))}</span>
            </div>
          </div>
        ))}
        <div className="pore-bar" role="img" aria-label={`Komposisi pori: air ${pct(sw0)}, oil ${pct(Math.max(0, so0))}, gas ${pct(sg0)}`}>
          <i style={{ flex: Math.max(0, sw0), background: WATER }}>{segLabel(sw0)}</i>
          <i style={{ flex: Math.max(0, so0), background: OIL }}>{segLabel(so0)}</i>
          <i style={{ flex: Math.max(0, sg0), background: GAS }}>{segLabel(sg0)}</i>
        </div>
        <div className="pore-eq">
          <b>
            <Sym>S_o0</Sym> = 1 − <Sym>S_w0</Sym> − <Sym>S_g0</Sym> = <em>{nf2(so0)}</em>
          </b>
          <span>
            Oil dihitung dari sisa pori, jadi unknown simulator hanya p, <Sym>S_w</Sym>, dan <Sym>S_g</Sym>. Luas tiap warna di gambar mengikuti saturasi yang Anda masukkan (irisan 2D, skematis).
          </span>
        </div>
      </div>
    </div>
  );
}
