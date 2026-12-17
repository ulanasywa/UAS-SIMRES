import type React from "react";
import { useMemo, useState } from "react";
import type { SimParams, SimResult } from "../types";
import { getWells } from "../wells";
import Reservoir3D from "./Reservoir3D";
import { denseJacobian, diagonalNorms, symmetryPartners } from "../symmetry";

const nf = (v: number, d = 0) => v.toLocaleString("id-ID", { minimumFractionDigits: d, maximumFractionDigits: d });
const sci = (v: number) => (v === 0 ? "0" : Number.isFinite(v) ? v.toExponential(2).replace(".", ",") : "-");
const pct = (v: number) => (v === 0 ? "0%" : `${nf(100 * v, v < 0.0001 ? 6 : v < 0.01 ? 4 : 2)}%`);

function verdict(rel: number): { text: string; tone: "ok" | "mid" | "bad" } {
  if (rel < 1e-3) return { text: "Simetris", tone: "ok" };
  if (rel < 0.05) return { text: "Hampir simetris", tone: "mid" };
  return { text: "Tidak simetris", tone: "bad" };
}

/**
 * Tab Simetri: sumur menjadi pusat simetri. Pilih satu sel di grid 3D; sel yang simetris dengannya
 * (cermin kiri–kanan, atas–bawah, diagonal, putaran) ikut tersorot, dan nilai Jacobian keduanya dibandingkan.
 */
export default function SymmetryPanel({ result, params, info }: { result: SimResult; params: SimParams; info?: (k: string) => React.ReactNode }) {
  const jac = result.jacobian;
  const { nx, ny } = result;
  const wells = getWells(params);
  const wellCells = new Set(wells.map((w) => w.i - 1 + nx * (w.j - 1)));
  const squareCells = params.dxFt === params.dyFt;
  const [sel, setSel] = useState<number>(0); // awalnya pojok grid

  const data = useMemo(() => {
    if (!jac) return null;
    const d = denseJacobian(jac);
    const norms = diagonalNorms(d, jac.n);
    const lo = Math.min(...norms);
    const hi = Math.max(...norms);
    return { d, norms, lo, hi };
  }, [jac]);

  const partners = useMemo(
    () => {
      if (!data || !jac) return [];
      const seen = new Set<number>();
      // satu pasangan per sel: sel yang sama dari dua transformasi cukup ditampilkan sekali
      return symmetryPartners(data.d, jac.n, nx, ny, sel, squareCells).filter((p) => (seen.has(p.cell) ? false : (seen.add(p.cell), true)));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, jac, nx, ny, sel, squareCells],
  );

  if (!jac || !data) {
    return (
      <div className="card">
        <div className="note-inline">
          Uji simetri butuh Jacobian penuh, yang hanya dimuat untuk grid dengan 300 variabel atau kurang
          (sampai 10 × 10). Jalankan grid yang lebih kecil untuk memakai tab ini.
        </div>
      </div>
    );
  }

  const selDiag = partners[0]?.dirs[0].a;
  const si = sel % nx;
  const sj = Math.floor(sel / nx);
  const onWell = wellCells.has(sel);
  const nearest = wells.reduce((best, w) => {
    const dd = Math.hypot((si - (w.i - 1)) * params.dxFt, (sj - (w.j - 1)) * params.dyFt);
    return dd < best.d ? { d: dd, blocks: Math.abs(si - (w.i - 1)) + Math.abs(sj - (w.j - 1)), name: w.name } : best;
  }, { d: Infinity, blocks: 0, name: "" });
  const worst = partners.length ? Math.max(...partners.map((p) => p.rel)) : 0;
  const v = verdict(worst);
  const span = Math.max(data.hi - data.lo, 1e-12);
  const scaled = data.norms.map((x) => (x - data.lo) / span);
  const coord = (k: number) => `(${(k % nx) + 1}, ${Math.floor(k / nx) + 1})`;

  return (
    <div className="sy">
      <div className="card sy-3d">
        <div className="card-head">
          <h3>Pilih sel{info ? info("sym") : null}</h3>
          <span className="muted">pusat simetri = pusat grid</span>
        </div>
        <Reservoir3D
          key={`sy-${nx}x${ny}-${wells.map((w) => `${w.i},${w.j},${w.type},${w.name}`).join("|")}`}
          values={scaled} nx={nx} ny={ny} min={0} max={1} palette="sym" wells={wells}
          thicknessScale={0.6} autoRotate={false} showGrid
          selected={sel} marked={partners.map((p) => p.cell)}
          onSelect={setSel}
        />
        <div className="sy-key">
          <span><i style={{ background: "#e8606a" }} />Sel terpilih</span>
          <span><i style={{ background: "#f4aaaa" }} />Pasangan simetri</span>
          <span><i style={{ background: "#e3e6ec", boxShadow: "inset 0 0 0 1px #cfd4dc" }} />Sel lain</span>
        </div>
      </div>

      <div className="card sy-detail">
        <div className="card-head">
          <h3>Sel {coord(sel)}</h3>
          {partners.length ? <span className={"sy-badge " + v.tone}>{v.text}</span> : null}
        </div>
        <div className="sy-chips">
          <span>{onWell ? <b>Blok sumur · {nearest.name}</b> : <>Jarak dari sumur <b>{nf(nearest.blocks)}</b> blok · <b>{nf(nearest.d, 0)}</b> ft</>}</span>
        </div>

        {!partners.length ? (
          <div className="note-inline">
            Sel ini berada di pusat grid, jadi bayangannya adalah dirinya sendiri dan tidak ada pasangan untuk dibandingkan. Klik sel lain.
          </div>
        ) : (
          <>
            <div className="sy-orbit">
              <div className="sy-cell ref">
                <div className="sy-cell-h"><b>{coord(sel)}{onWell ? " · sumur" : ""}</b><span>terpilih</span></div>
                <div className="sy-res"><small>Acuan</small></div>
              </div>
              {partners.map((p) => {
                const vv = verdict(p.rel);
                return (
                  <div key={p.cell} className="sy-cell">
                    <div className="sy-cell-h"><b>{coord(p.cell)}{wellCells.has(p.cell) ? " · sumur" : ""}</b><span className={"sy-rel " + vv.tone}>{vv.text}</span></div>
                    <div className="sy-res"><small>Residual</small><b>{sci(p.rel)}</b></div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

