import { useId, useMemo, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis,
} from "recharts";
import { NumInput, Sym } from "./FormKit";
import { Ib, InfoProvider, pickInfo, useInfoHost } from "./InfoHost";
import { RESULT_INFO } from "../resultInfo";

const VAL_INFO = {
  theis: pickInfo(RESULT_INFO, ["theis", "e1", "r0", "pass"]),
  thiem: pickInfo(RESULT_INFO, ["thiem", "r0", "pass"]),
};
import { niceScale, fixedId } from "./axis";
import { cssAt, gradientCss } from "./colors";
import type { SimParams, SimProgress, SimResult } from "../types";
import {
  TOL_PCT,
  THEIS_T_MIN_DAY,
  buildCase,
  caseProps,
  cellRadii,
  cfgFromMain,
  cfgIssues,
  defaultCfg,
  evaluate,
  theisField,
  thiemSteady,
  type CaseCfg,
  type CaseProps,
  type ValKind,
  type ValOutcome,
  type ValPoint,
} from "../validation";

const nf = (v: number, d = 0) =>
  Number.isFinite(v) ? v.toLocaleString("id-ID", { minimumFractionDigits: d, maximumFractionDigits: d }) : "-";
const sci = (v: number) => (Number.isFinite(v) ? v.toExponential(2).replace(".", ",") : "-");
/** Galat dalam persen; angka sangat kecil ditulis ilmiah supaya tidak tampil 0,0000. */
const pct = (v: number) => (!Number.isFinite(v) ? "-" : v === 0 ? "0" : v < 0.001 ? sci(v) : nf(v, 4));

const GRID = "#e3e6eb";
const AXIS = "#5b6371";
const WELL = "#111111";
const AVG = "#2563eb";
const TIP = { background: "#fff", border: "1px solid #cfd4dc", borderRadius: 6, fontSize: 12 };

/** Hasil run terakhir dan isian tiap halaman, supaya tidak hilang saat pindah halaman. */
const cfgCache: Partial<Record<ValKind, CaseCfg>> = {};
const cache: Partial<Record<ValKind, { params: SimParams; result: SimResult; out: ValOutcome }>> = {};

const TEXT: Record<ValKind, { title: string; sub: string; run: string }> = {
  theis: {
    title: "Validasi Theis",
    sub: "Solusi transien, satu sumur produser di grid tertutup",
    run: "dibandingkan tiap time step mulai t ≥ " + THEIS_T_MIN_DAY + " hari",
  },
  thiem: {
    title: "Validasi Thiem",
    sub: "Solusi steady state, produser laju tetap dan sumber tekanan tetap",
    run: "dibandingkan pada keadaan steady (akhir simulasi)",
  },
};

/** Keadaan langsung selama simulasi berjalan (dari event progres mesin: waktu, p rata-rata, dan tekanan tiap blok). */
interface Live {
  pts: { t: number; sim: number; ref: number }[];
  last: SimProgress | null;
  /** tekanan analitik per blok pada waktu terakhir (Theis) atau steady (Thiem) */
  field: number[] | null;
  /** tekanan simulator per blok pada langkah terakhir (null bila mesin lama belum mengirimnya) */
  sim: number[] | null;
}

/**
 * Skala warna dan sumbu tekanan: satu nilai tetap untuk seluruh run, slider waktu, dan hasil akhir,
 * supaya warna yang sama selalu berarti tekanan yang sama.
 * Theis: dari tekanan terendah pada akhir run sampai tekanan awal. Thiem: rentang solusi steady.
 */
function fieldScale(kind: ValKind, params: SimParams, pr: CaseProps): [number, number] {
  if (kind === "theis") {
    const fin = theisField(params, pr, params.tEndDay).map((d) => params.p0Psia - d);
    return [Math.min(...fin), params.p0Psia];
  }
  const st = thiemSteady(params, pr);
  return [Math.min(...st.cells), Math.max(...st.cells)];
}

/* ------------------------------------------------------------------ parameter */
function Params({ items }: { items: { sym: string; val: string; unit?: string }[] }) {
  return (
    <div className="val-params">
      {items.map((it) => (
        <span key={it.sym}>
          <Sym>{it.sym}</Sym> <b>{it.val}</b>{it.unit ? <i>{it.unit}</i> : null}
        </span>
      ))}
    </div>
  );
}

/** Sifat turunan dari tabel PVT, SWOF, dan kompresibilitas (isian kasus sudah tampil di panel pengaturan). */
function caseItems(kind: ValKind, p: SimParams, pr: CaseProps) {
  const base = [
    { sym: "k_eff", val: nf(pr.keff), unit: "mD" },
    { sym: "μ_o", val: nf(pr.muo, 3), unit: "cP" },
    { sym: "B_o", val: nf(pr.bo, 4), unit: "rb/STB" },
  ];
  if (kind === "theis") return [...base, { sym: "c_t", val: sci(pr.ct), unit: "1/psi" }];
  return [...base, { sym: "r_w", val: nf(p.wellRwFt, 2), unit: "ft" }];
}

/* ------------------------------------------------------------ pengaturan kasus */
function CfgPanel({ kind, cfg, setCfg, issues }: {
  kind: ValKind; cfg: CaseCfg; setCfg: (c: CaseCfg) => void; issues: string[];
}) {
  const set = (k: keyof CaseCfg) => (v: number) => setCfg({ ...cfg, [k]: v });
  // fungsi biasa (bukan komponen) supaya input tidak di-mount ulang dan kehilangan fokus tiap ketikan
  const F = (k: keyof CaseCfg, label: string, step: number, o: { int?: boolean; unit?: string; wide?: boolean } = {}) => (
    <label className={"val-f" + (o.wide ? " wide" : "")} key={k}>
      <span><Sym>{label}</Sym></span>
      <NumInput label={label} value={cfg[k]} int={o.int} step={step} unit={o.unit} onChange={set(k)} />
    </label>
  );
  const G = (title: string, ...kids: React.ReactNode[]) => (
    <div className="val-g" key={title}>
      <b>{title}</b>
      <div className="val-g-row">{kids}</div>
    </div>
  );
  // lebar kolom grup sebanding dengan jumlah dan bobot isiannya
  const cols = kind === "thiem" ? "5fr 2.5fr 3.5fr 3.5fr 1.5fr" : "5fr 2.5fr 3.5fr 1.5fr";
  return (
    <div className="val-cfg">
      <div className="val-cfg-groups" style={{ gridTemplateColumns: cols }}>
        {G("Grid", F("nx", "Nx", 1, { int: true }), F("ny", "Ny", 1, { int: true }), F("dx", "Δx", 10, { unit: "ft", wide: true }), F("h", "h", 5, { unit: "ft", wide: true }))}
        {G("Batuan", F("k", "k", 10, { unit: "mD", wide: true }), F("phi", "φ", 0.01))}
        {G("Sumur", F("q", "q", 50, { unit: "STB/hari", wide: true }), F("wi", "i", 1, { int: true }), F("wj", "j", 1, { int: true }))}
        {kind === "thiem"
          ? G("Sumber p tetap", F("w2i", "i", 1, { int: true }), F("w2j", "j", 1, { int: true }), F("bhp", "p_bhp", 50, { unit: "psia", wide: true }))
          : null}
        {G("Waktu", F("tEnd", "Durasi", 10, { unit: "hari", wide: true }))}
      </div>
      {issues.length ? <div className="val-error">{issues.join(" ")}</div> : null}
    </div>
  );
}

/* ---------------------------------------------------------------------- tabel */
function ErrCell({ v }: { v: number }) {
  return <td className={"mono val-err" + (v < TOL_PCT ? "" : " bad")}>{pct(v)}</td>;
}

/** Cuplikan baris tabel: paling banyak `max` titik, tersebar rata dan selalu memuat titik terakhir. */
function sample(rows: ValPoint[], max: number): ValPoint[] {
  if (rows.length <= max) return rows;
  const out: ValPoint[] = [];
  for (let k = 0; k < max; k++) out.push(rows[Math.round((k * (rows.length - 1)) / (max - 1))]);
  return out;
}

function TheisTable({ out }: { out: ValOutcome }) {
  const rows = sample(out.checked, 8);
  return (
    <div className="table-wrap">
      <table className="pvt-table val-table">
        <thead>
          <tr>
            <th rowSpan={2}>t (hari)</th>
            <th colSpan={3}>Blok sumur (psia)</th>
            <th colSpan={3}>Rata-rata semua blok (psia)</th>
          </tr>
          <tr>
            <th>Simulator</th><th>Theis</th><th>Galat (%)</th>
            <th>Simulator</th><th>Theis</th><th>Galat (%)</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.t}>
              <td>{nf(r.t, 2)}</td>
              <td className="mono">{nf(r.pwSim, 3)}</td><td className="mono">{nf(r.pwRef, 3)}</td><ErrCell v={r.pwErr} />
              <td className="mono">{nf(r.paSim, 3)}</td><td className="mono">{nf(r.paRef, 3)}</td><ErrCell v={r.paErr} />
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td>Maksimum</td>
            <td /><td /><td className={"mono val-err" + (out.maxWell < TOL_PCT ? "" : " bad")}>{pct(out.maxWell)}</td>
            <td /><td /><td className={"mono val-err" + (out.maxAvg < TOL_PCT ? "" : " bad")}>{pct(out.maxAvg)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function ThiemTable({ out }: { out: ValOutcome }) {
  const last = out.checked[0];
  if (!last) return null;
  const rows = [
    { name: "Blok sumur", sim: last.pwSim, ref: last.pwRef, err: last.pwErr },
    { name: "Rata-rata semua blok", sim: last.paSim, ref: last.paRef, err: last.paErr },
  ];
  return (
    <div className="table-wrap">
      <table className="pvt-table val-table">
        <thead>
          <tr><th>Tekanan</th><th>Simulator (psia)</th><th>Thiem (psia)</th><th>Galat (%)</th><th>Status</th></tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name}>
              <td>{r.name}</td>
              <td className="mono">{nf(r.sim, 3)}</td>
              <td className="mono">{nf(r.ref, 3)}</td>
              <ErrCell v={r.err} />
              <td>{r.err < TOL_PCT ? <span className="tag good">lulus</span> : <span className="tag bad">tidak lulus</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TableCard({ kind, out, result }: { kind: ValKind; out: ValOutcome | null; result: SimResult | null }) {
  return (
    <div className="card">
      <div className="card-head">
        <h3>Perbandingan tekanan<Ib k="pass" /></h3>
        <span className="muted">
          {!out || !result
            ? "terisi setelah simulasi selesai"
            : kind === "theis"
              ? `${out.checked.length} time step, t ≥ ${THEIS_T_MIN_DAY} hari`
              : `t = ${nf(result.times[result.times.length - 1], 0)} hari`}
        </span>
      </div>
      {out ? (
        kind === "theis" ? <TheisTable out={out} /> : <ThiemTable out={out} />
      ) : (
        <div className="val-wait">Tabel blok sumur dan rata-rata akan muncul di sini.</div>
      )}
      {out && kind === "thiem" && out.drift != null && out.drift > 1e-3 ? (
        <div className="val-warn">Belum steady penuh: p masih berubah {sci(out.drift)} psi/hari. Perpanjang durasi.</div>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------- grafik waktu */
/** embedded: dipasang di dalam kartu lain (tanpa bingkai kartu sendiri) */
function TimeCard({ kind, out, live, tEnd, embedded = false }: { kind: ValKind; out: ValOutcome | null; live: Live; tEnd: number; embedded?: boolean }) {
  const name = kind === "theis" ? "Theis" : "Thiem";
  const data = useMemo(() => {
    if (out) return out.points.filter((r, i, a) => i === 0 || r.t > a[i - 1].t);
    return live.pts.map((d) => ({ t: d.t, pwSim: NaN, pwRef: NaN, paSim: d.sim, paRef: d.ref }));
  }, [out, live.pts]);
  const ys = data.flatMap((r) => [r.pwSim, r.pwRef, r.paSim, r.paRef]).filter((v) => Number.isFinite(v));
  const sc = ys.length ? niceScale(Math.min(...ys), Math.max(...ys), { count: 5, pad: 0.05, minSpan: 1 }) : niceScale(2900, 3000, { count: 5 });
  const steadyAvg = kind === "thiem" && live.field ? live.field.reduce((a, b) => a + b, 0) / live.field.length : null;
  const thiem = kind === "thiem";
  // Thiem hanya berlaku pada keadaan steady: tandai waktu saat simulator masuk dan tetap di dalam kriteria
  const steadyAt = useMemo(() => {
    if (!thiem || !out) return null;
    const pts = out.points.filter((r) => r.t > 0);
    let k = pts.length;
    while (k > 0 && pts[k - 1].pwErr < TOL_PCT && pts[k - 1].paErr < TOL_PCT) k--;
    return k < pts.length ? pts[k].t : null;
  }, [thiem, out]);
  const tMax = data.length ? Math.max(...data.map((r) => r.t)) : tEnd;
  const xs = niceScale(0, out ? tMax : tEnd, { count: 5, steps: [1, 2, 2.5, 5] });
  return (
    <div className={embedded ? "val-time-card" : "card val-time-card"}>
      <div className="card-head">
        <h3>Tekanan terhadap waktu<Ib k={kind === "theis" ? "theis" : "thiem"} /></h3>
        <span className="muted">{thiem ? "garis putus = Thiem (steady), garis penuh = simulator" : `garis = ${name}, titik = simulator`}</span>
      </div>
      <div className="val-legend">
        {out ? <span><i style={{ background: WELL }} />Blok sumur</span> : null}
        <span><i style={{ background: AVG }} />Rata-rata semua blok</span>
        {!out ? <span className="muted">tekanan blok sumur menyusul setelah selesai</span> : null}
      </div>
      <ResponsiveContainer width="100%" height={280}>
        <LineChart data={data} margin={{ top: 8, right: 18, left: 4, bottom: 4 }}>
          <CartesianGrid stroke={GRID} strokeDasharray="3 3" />
          <XAxis
            dataKey="t" type="number" domain={[0, out ? "dataMax" : tEnd]} allowDataOverflow
            ticks={thiem ? xs.ticks.filter((v) => v <= (out ? tMax : tEnd) + 1e-9) : undefined}
            stroke={AXIS} tick={{ fontSize: 11 }} tickFormatter={(v) => nf(v, v < 10 && v % 1 ? 1 : 0)}
            label={{ value: "hari", position: "insideBottomRight", offset: -2, fill: AXIS, fontSize: 11 }}
          />
          <YAxis stroke={AXIS} tick={{ fontSize: 11 }} width={62} domain={sc.domain} ticks={sc.ticks} tickFormatter={(v) => fixedId(v, sc.decimals)} />
          <Tooltip
            contentStyle={TIP}
            labelFormatter={(v) => `t = ${nf(Number(v), 2)} hari`}
            formatter={(v: number, n: string) => [`${nf(v, 3)} psia`, n]}
          />
          {steadyAvg != null && !out ? <ReferenceLine y={steadyAvg} stroke={AVG} strokeOpacity={0.55} strokeDasharray="5 4" /> : null}
          {steadyAt != null ? (
            <ReferenceLine x={steadyAt} stroke="#8a93a3" strokeDasharray="2 4"
              label={{ value: `steady ≈ ${nf(steadyAt, 0)} hari`, position: "insideTopLeft", offset: 8, fill: AXIS, fontSize: 11 }} />
          ) : null}
          {out ? <Line type="monotone" dataKey="pwRef" name={`Blok sumur (${name})`} stroke={WELL} strokeWidth={thiem ? 1.5 : 2} strokeDasharray={thiem ? "6 5" : undefined} strokeOpacity={thiem ? 0.75 : 1} dot={false} isAnimationActive={false} /> : null}
          <Line type="monotone" dataKey="paRef" name={`Rata-rata (${name})`} stroke={AVG} strokeWidth={thiem ? 1.5 : 2} strokeDasharray={thiem ? "6 5" : undefined} strokeOpacity={thiem ? 0.75 : 1} dot={false} isAnimationActive={false} connectNulls />
          {out ? (
            thiem ? (
              <Line type="monotone" dataKey="pwSim" name="Blok sumur (simulator)" stroke={WELL} strokeWidth={2} dot={false} activeDot={{ r: 4 }} isAnimationActive={false} />
            ) : (
              <Line dataKey="pwSim" name="Blok sumur (simulator)" stroke="none" isAnimationActive={false}
                dot={{ r: 3, fill: "#fff", stroke: WELL, strokeWidth: 1.5 }} activeDot={{ r: 4 }} />
            )
          ) : null}
          {thiem ? (
            <Line type="monotone" dataKey="paSim" name="Rata-rata (simulator)" stroke={AVG} strokeWidth={2} dot={false} activeDot={{ r: 4 }} isAnimationActive={false} connectNulls />
          ) : (
            <Line dataKey="paSim" name="Rata-rata (simulator)" stroke="none" isAnimationActive={false}
              dot={{ r: 3, fill: "#fff", stroke: AVG, strokeWidth: 1.5 }} activeDot={{ r: 4 }} />
          )}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/* ------------------------------------------------------------ peta tekanan */
const BOX = 320; // sisi kanvas SVG (px)

/**
 * Peta tekanan: Theis = lingkaran berpusat di blok sumur, Thiem = seluruh grid.
 * Separuh kiri simulator, separuh kanan solusi analitik. Tanpa data simulator (left = null) seluruhnya analitik.
 */
function ScaleBar({ lo, hi }: { lo: number; hi: number }) {
  return (
    <div className="val-bar-scale">
      <span>{nf(lo, 1)}</span>
      <div style={{ background: gradientCss("p") }} />
      <span>{nf(hi, 1)}</span>
    </div>
  );
}

function FieldView({ params, shape, left, right, lo, hi, labels, bar = true, wellRings = false }: {
  params: SimParams; shape: "disc" | "rect"; left: number[] | null; right: number[]; lo: number; hi: number; labels: [string, string]; bar?: boolean;
  /** shape "rect": gambar cincin jarak berpusat di blok sumur (bukan di tengah kanvas) */
  wellRings?: boolean;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const span = Math.max(hi - lo, 1e-9);
  const col = (v: number) => cssAt(Math.min(1, Math.max(0, (v - lo) / span)), "p");
  const { nx, ny, dxFt, dyFt } = params;
  const n = nx * ny;
  const Lx = nx * dxFt;
  const Ly = ny * dyFt;
  const c = BOX / 2;

  let sc: number;
  let toXY: (i: number, j: number) => [number, number];
  let H = BOX;
  const rings: number[] = [];
  let R = 0;
  if (shape === "disc") {
    const rMax = Math.min(Lx, Ly) / 2;
    R = BOX / 2 - 6;
    sc = R / rMax;
    const xw = (params.wellI - 0.5) * dxFt;
    const yw = (params.wellJ - 0.5) * dyFt;
    toXY = (i, j) => [c + ((i + 0.5) * dxFt - xw) * sc, c + ((j + 0.5) * dyFt - yw) * sc];
    for (const r of [500, 1000, 1500, 2000, 2500]) if (r <= rMax + 1) rings.push(r);
  } else {
    sc = (BOX - 4) / Math.max(Lx, Ly);
    const w = Lx * sc;
    H = Ly * sc + 4;
    toXY = (i, j) => [c - w / 2 + (i + 0.5) * dxFt * sc, 2 + (j + 0.5) * dyFt * sc];
    if (wellRings) {
      // cincin jarak berpusat di sumur; sampai sudut grid terjauh
      const xw = (params.wellI - 0.5) * dxFt;
      const yw = (params.wellJ - 0.5) * dyFt;
      const far = Math.hypot(Math.max(xw, Lx - xw), Math.max(yw, Ly - yw));
      for (const r of [500, 1000, 1500, 2000, 2500, 3000, 3500, 4000, 4500, 5000]) if (r <= far) rings.push(r);
    }
  }
  const cw = dxFt * sc + 0.4;
  const ch = dyFt * sc + 0.4;
  const cells = Array.from({ length: n }, (_, q) => {
    const [x, y] = toXY(q % nx, Math.floor(q / nx));
    return { q, x, y };
  });
  const wp = toXY(params.wellI - 1, params.wellJ - 1);
  const ws = params.well2Enabled ? toXY(params.well2I - 1, params.well2J - 1) : null;
  const Rects = ({ f }: { f: number[] }) => (
    <>{cells.map((e) => <rect key={e.q} x={e.x - cw / 2} y={e.y - ch / 2} width={cw} height={ch} fill={col(f[e.q])} />)}</>
  );
  return (
    <div className="val-disc">
      <svg viewBox={`0 0 ${BOX} ${H}`} role="img" aria-label="Peta tekanan">
        <defs>
          <clipPath id={`${uid}c`}>{shape === "disc" ? <circle cx={c} cy={c} r={R} /> : <rect x={0} y={0} width={BOX} height={H} />}</clipPath>
          <clipPath id={`${uid}l`}><rect x={0} y={0} width={c} height={H} /></clipPath>
          <clipPath id={`${uid}r`}><rect x={c} y={0} width={c} height={H} /></clipPath>
        </defs>
        <g clipPath={`url(#${uid}c)`}>
          {left ? (
            <>
              <g clipPath={`url(#${uid}l)`}><Rects f={left} /></g>
              <g clipPath={`url(#${uid}r)`}><Rects f={right} /></g>
            </>
          ) : (
            <Rects f={right} />
          )}
        </g>
        {rings.map((r) => {
          // disc: pusat cincin = pusat kanvas (= sumur); rect: pusat cincin = sumur
          const [ox, oy] = shape === "disc" ? [c, c] : wp;
          const rr = r * sc;
          // label di puncak cincin; bila di luar grid, pindah ke dasar / kanan / kiri
          const spots: [number, number][] = [[ox + 4, oy - rr + 11], [ox + 4, oy + rr - 4], [ox + rr - 34, oy - 4], [ox - rr + 4, oy - 4]];
          const sp = shape === "disc" ? spots[0] : spots.find(([x, y]) => x > 2 && x < BOX - 36 && y > 10 && y < H - 2);
          return (
            <g key={r}>
              <circle cx={ox} cy={oy} r={rr} fill="none" stroke="#fff" strokeOpacity={0.75} strokeDasharray="3 4" />
              {sp ? <text x={sp[0]} y={sp[1]} fontSize="9.5" fill="#fff" stroke="#111" strokeOpacity={0.55} strokeWidth={2.2} paintOrder="stroke">{nf(r)} ft</text> : null}
            </g>
          );
        })}
        {shape === "disc" ? <circle cx={c} cy={c} r={R} fill="none" stroke="#cfd4dc" /> : null}
        {left ? <line x1={c} y1={shape === "disc" ? c - R : 0} x2={c} y2={shape === "disc" ? c + R : H} stroke="#fff" strokeWidth={1.2} /> : null}
        <circle cx={wp[0]} cy={wp[1]} r={3.4} fill="#fff" stroke="#111" strokeWidth={1.4} />
        {ws ? <rect x={ws[0] - 3.4} y={ws[1] - 3.4} width={6.8} height={6.8} fill="#fff" stroke="#111" strokeWidth={1.4} /> : null}
      </svg>
      <div className={"val-disc-lab" + (left ? "" : " one")}>
        {left ? <span>{labels[0]}</span> : null}
        <span>{labels[1]}</span>
      </div>
      {bar ? <ScaleBar lo={lo} hi={hi} /> : null}
    </div>
  );
}

/** Tekanan tiap blok terhadap jarak ke sumur (sumbu jarak log). */
// catatan: jangan beri nama prop `ref`, itu nama khusus React dan nilainya tidak diteruskan
function ProfileScatter({ radii, sim, analytic, range, name }: { radii: number[]; sim: number[] | null; analytic: number[]; range: [number, number]; name: string }) {
  // diurutkan menurut jarak supaya solusi analitik tergambar sebagai garis
  const refPts = useMemo(() => radii.map((r, q) => ({ r, p: analytic[q] })).sort((a, b) => a.r - b.r), [radii, analytic]);
  const simPts = useMemo(() => (sim ? radii.map((r, q) => ({ r, p: sim[q] })).sort((a, b) => a.r - b.r) : []), [radii, sim]);
  const ysc = niceScale(range[0], range[1], { count: 5, pad: 0.05, minSpan: 1 });
  const rHi = Math.max(3200, Math.ceil(Math.max(...radii) * 1.05));
  return (
    <div className="val-prof">
      <div className="val-legend">
        <span><i style={{ background: WELL }} />{name}</span>
        {sim ? <span><i className="ring" />Simulator</span> : null}
        <span className="muted">garis = {name}, titik = simulator (tiap titik satu blok)</span>
      </div>
      <ResponsiveContainer width="100%" height={300}>
        <ScatterChart margin={{ top: 8, right: 18, left: 4, bottom: 4 }}>
          <CartesianGrid stroke={GRID} strokeDasharray="3 3" />
          <XAxis
            type="number" dataKey="r" scale="log" domain={[30, rHi]} allowDataOverflow
            ticks={[50, 100, 200, 500, 1000, 2000, 4000].filter((v) => v <= rHi)} stroke={AXIS} tick={{ fontSize: 11 }} tickFormatter={(v) => nf(v)}
            label={{ value: "jarak dari sumur (ft)", position: "insideBottomRight", offset: -2, fill: AXIS, fontSize: 11 }}
          />
          <YAxis type="number" dataKey="p" stroke={AXIS} tick={{ fontSize: 11 }} width={62} domain={ysc.domain} ticks={ysc.ticks} tickFormatter={(v) => fixedId(v, ysc.decimals)} />
          <Tooltip cursor={{ strokeDasharray: "3 3" }} contentStyle={TIP} formatter={(v: number, name: string) => (name === "r" ? [`${nf(v, 0)} ft`, "jarak"] : [`${nf(v, 3)} psia`, name])} />
          <Scatter name={name} data={refPts} isAnimationActive={false} line={{ stroke: WELL, strokeWidth: 2 }} shape={() => <g />} />
          {sim ? (
            <Scatter name="Simulator" data={simPts} isAnimationActive={false}
              shape={(q: { cx?: number; cy?: number }) => <circle cx={q.cx} cy={q.cy} r={3.2} fill="#fff" stroke={AVG} strokeWidth={1.4} />} />
          ) : null}
        </ScatterChart>
      </ResponsiveContainer>
    </div>
  );
}

/**
 * Kartu radial: peta lingkaran berpusat di blok sumur + profil tekanan terhadap jarak.
 * Theis: separuh simulator, separuh analitik (medan simetris), dengan slider waktu.
 * Thiem: dua lingkaran penuh berdampingan (simulator dan Thiem), keduanya memuat sumur dan sumber tekanan tetap,
 * karena medannya tidak simetris dan separuh-separuh akan menyembunyikan salah satu sumur.
 */
function RadialCard({ kind, params, pr, result, live, scale, side }: { kind: ValKind; params: SimParams; pr: CaseProps; result: SimResult | null; live: Live; scale: [number, number]; side?: ReactNode }) {
  const thiem = kind === "thiem";
  const name = thiem ? "Thiem" : "Theis";
  const radii = useMemo(() => cellRadii(params, pr), [params, pr]);
  const idxs = useMemo(() => (result ? result.times.map((t, i) => (t > 0 ? i : -1)).filter((i) => i >= 0) : []), [result]);
  const [pos, setPos] = useState(Number.MAX_SAFE_INTEGER);
  const k = Math.min(Math.max(pos, 0), Math.max(0, idxs.length - 1));
  const ti = thiem ? Math.max(0, (result?.times.length ?? 1) - 1) : idxs[k] ?? 0;
  const n = params.nx * params.ny;
  const t = result ? result.times[ti] : live.last?.t ?? 0;

  const sim = useMemo(() => (result ? result.p.slice(ti * n, (ti + 1) * n) : live.sim), [result, ti, n, live.sim]);
  const steady = useMemo(() => (thiem ? thiemSteady(params, pr).cells : null), [thiem, params, pr]);
  const ref = useMemo(() => {
    if (steady) return steady;
    if (result) return theisField(params, pr, t).map((d) => params.p0Psia - d);
    return live.field ?? new Array(n).fill(params.p0Psia);
  }, [steady, result, params, pr, t, live.field, n]);
  const diff = useMemo(() => {
    if (!thiem || !sim || sim.length !== n) return null;
    let mx = 0;
    for (let q = 0; q < n; q++) mx = Math.max(mx, Math.abs(sim[q] - ref[q]));
    return mx;
  }, [thiem, sim, ref, n]);

  const [lo, hi] = scale;
  return (
    <div className="card">
      <div className="card-head">
        <h3>Distribusi radial tekanan<Ib k="r0" /></h3>
        <span className="muted">{thiem ? "pusat = blok sumur · keadaan steady" : result ? "pusat = blok sumur" : "pusat = blok sumur · mengikuti waktu simulasi"}</span>
      </div>
      {thiem ? null : (
        <div className="val-time">
          <span>t</span>
          {result ? (
            <input
              type="range" min={0} max={Math.max(0, idxs.length - 1)} step={1} value={k}
              onChange={(e) => setPos(Number(e.target.value))} aria-label="Waktu"
            />
          ) : (
            <div className="val-prog"><i style={{ width: `${Math.min(100, (100 * t) / params.tEndDay)}%` }} /></div>
          )}
          <output>{nf(t, 2)} hari</output>
        </div>
      )}
      <div className={"val-radial" + (thiem ? " pair" : "")}>
        {thiem ? (
          <div>
            <div className="val-pair">
              {sim ? <FieldView params={params} shape="rect" wellRings left={null} right={sim} lo={lo} hi={hi} labels={["", "Simulator"]} bar={false} /> : null}
              <FieldView params={params} shape="rect" wellRings left={null} right={ref} lo={lo} hi={hi} labels={["", "Thiem"]} bar={false} />
            </div>
            <ScaleBar lo={lo} hi={hi} />
            <div className="val-marks">
              <span><i className="well" />sumur produksi</span>
              <span><i className="src" />sumber tekanan tetap</span>
              {diff != null ? <span className="val-diff">selisih terbesar <b>{nf(diff, 2)} psi</b></span> : null}
            </div>
          </div>
        ) : (
          <FieldView params={params} shape="disc" left={sim} right={ref} lo={lo} hi={hi} labels={["Simulator", name]} />
        )}
        {thiem ? side ?? null : <ProfileScatter radii={radii} sim={sim} analytic={ref} range={scale} name={name} />}
      </div>
    </div>
  );
}

/* --------------------------------------------------------------------- rumus */
function Formula({ kind }: { kind: ValKind }) {
  if (kind === "theis") {
    return (
      <>
        <div className="sv-eq">
          p(t) = p<sub>0</sub> − (70,6 · q B<sub>o</sub> μ<sub>o</sub> / k h) · Σ E<sub>1</sub>(948 φ μ<sub>o</sub> c<sub>t</sub> r<sub>k</sub>² / k t)<Ib k="theis" /><Ib k="e1" />
          <span>Jumlah atas sumur dan bayangannya. Tepi no-flow dibuat dengan pencerminan sumur, jadi berlaku di seluruh waktu.</span>
        </div>
        <div className="sv-eq">
          r = r<sub>0</sub> = 0,14 √(Δx² + Δy²) di blok sumur<Ib k="r0" />
          <span>Jari-jari ekuivalen Peaceman: tekanan blok sumur sama dengan tekanan di jarak r<sub>0</sub>.</span>
        </div>
        <div className="sv-eq">
          p̄ = rata-rata p di pusat semua blok
          <span>Dihitung dari solusi yang sama, bukan dari simulator.</span>
        </div>
      </>
    );
  }
  return (
    <>
      <div className="sv-eq">
        p(x) = C + (141,2 · q B<sub>o</sub> μ<sub>o</sub> / k h) · Σ s<sub>k</sub> ln r<sub>k</sub><Ib k="thiem" />
        <span>s = +1 untuk produser dan −1 untuk sumber, masing-masing dengan bayangannya (batas no-flow).</span>
      </div>
      <div className="sv-eq">
        p<sub>sumber</sub> = p<sub>bhp</sub> − (141,2 · q B<sub>o</sub> μ<sub>o</sub> / k h) · ln(r<sub>0</sub> / r<sub>w</sub>)
        <span>Menentukan konstanta C: pada steady, laju masuk sama dengan laju produksi.</span>
      </div>
      <div className="sv-eq">
        p̄ = rata-rata p di pusat semua blok
        <span>Dihitung dari solusi yang sama, bukan dari simulator.</span>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------- halaman */
const EMPTY_LIVE: Live = { pts: [], last: null, field: null, sim: null };

export default function ValidationPage({ kind, locked = false, main }: { kind: ValKind; locked?: boolean; main: SimParams }) {
  const [cfg, setCfgState] = useState<CaseCfg>(cfgCache[kind] ?? defaultCfg(kind));
  const setCfg = (c: CaseCfg) => { cfgCache[kind] = c; setCfgState(c); };
  const params = useMemo(() => buildCase(kind, cfg), [kind, cfg]);
  const pr = useMemo(() => caseProps(params), [params]);
  const issues = useMemo(() => cfgIssues(kind, cfg), [kind, cfg]);
  const [state, setState] = useState(cache[kind] ?? null);
  const [busy, setBusy] = useState<"" | "sim" | "calc">("");
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState<Live>(EMPTY_LIVE);
  const scale = useMemo(() => fieldScale(kind, params, pr), [kind, params, pr]);
  const t = TEXT[kind];
  const { I, drawer, mark } = useInfoHost(VAL_INFO[kind], params, null, kind);

  async function run() {
    setBusy("sim");
    setError(null);
    // dasar tampilan langsung: Theis dihitung ulang tiap event; Thiem steady tetap
    let steady: ReturnType<typeof thiemSteady> | null = null;
    if (kind === "theis") {
      setLive({ pts: [], last: null, field: null, sim: null });
    } else {
      steady = thiemSteady(params, pr);
      setLive({ pts: [], last: null, field: steady.cells, sim: null });
    }
    let unlisten: (() => void) | null = null;
    try {
      let seenRun = 0;
      unlisten = await listen<SimProgress>("sim-progress", (e) => {
        const ev = e.payload;
        const r = ev.run ?? 0;
        if (r < seenRun) return;
        seenRun = r;
        if (!ev.accepted || !(ev.t > 0)) return;
        if (kind === "theis") {
          const f = theisField(params, pr, ev.t).map((d) => params.p0Psia - d);
          const avg = f.reduce((a, b) => a + b, 0) / f.length;
          setLive((l) => ({ ...l, last: ev, field: f, sim: ev.p ?? l.sim, pts: [...l.pts.slice(-399), { t: ev.t, sim: ev.pAvg, ref: avg }] }));
        } else if (steady) {
          const ref = steady.avg;
          setLive((l) => ({ ...l, last: ev, sim: ev.p ?? l.sim, pts: [...l.pts.slice(-399), { t: ev.t, sim: ev.pAvg, ref }] }));
        }
      });
    } catch {
      unlisten = null; // di luar Tauri tidak ada event: halaman tetap jalan tanpa tampilan langsung
    }
    try {
      const result = await invoke<SimResult>("run_simulation", { params });
      setBusy("calc");
      // beri kesempatan tampilan menyegarkan sebelum hitungan analitik (blok sinkron)
      await new Promise((r) => setTimeout(r, 30));
      const out = evaluate(kind, params, result);
      const next = { params, result, out };
      cache[kind] = next;
      setState(next);
    } catch (e) {
      setError(typeof e === "string" ? e : e instanceof Error ? e.message : JSON.stringify(e));
    } finally {
      unlisten?.();
      setBusy("");
    }
  }

  const fresh = !!state && JSON.stringify(state.params) === JSON.stringify(params);
  const running = busy !== "";
  const out = !running && fresh ? state!.out : null;
  const result = !running && fresh ? state!.result : null;
  const belowPb = !!result && result.history.some((h) => h.pMin < params.pb);
  const show = running || !!out;

  const lastPt = live.pts[live.pts.length - 1];
  const liveErr = lastPt ? (100 * Math.abs(lastPt.sim - lastPt.ref)) / lastPt.ref : NaN;
  const prog = live.last ? Math.min(100, (100 * live.last.t) / params.tEndDay) : 0;
  const timeCard = <TimeCard kind={kind} out={out} live={live} tEnd={params.tEndDay} embedded={kind === "thiem"} />;
  const tableCard = <TableCard kind={kind} out={out} result={result} />;

  return (
    <div className="sat-page val-page">
      {mark}
      {drawer}
      <InfoProvider value={I}>
      <div className="card val-head">
        <div className="val-title">
          <div>
            <h3>{t.title}</h3>
            <span className="muted">{t.sub}</span>
          </div>
          <button type="button" className="val-run" onClick={run} disabled={running || locked || issues.length > 0}>
            {running ? <span className="spinner" /> : <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>}
            {busy === "sim" ? "Menjalankan" : busy === "calc" ? "Menghitung" : out ? "Jalankan ulang" : "Jalankan validasi"}
          </button>
        </div>
        <CfgPanel kind={kind} cfg={cfg} setCfg={setCfg} issues={issues} />
        <div className="val-foot">
          <Params items={caseItems(kind, params, pr)} />
          <div className="val-cfg-act">
            <button type="button" className="val-ghost" onClick={() => setCfg(cfgFromMain(kind, main, cfg))}>Ikuti simulator utama</button>
            <button type="button" className="val-ghost" onClick={() => setCfg(defaultCfg(kind))}>Kembalikan default</button>
          </div>
        </div>
        <div className="val-note">
          Kriteria diterima: galat tekanan &lt; {nf(TOL_PCT, 1)}% · {t.run} · fluida dipaksa satu fasa (oil undersaturated, air immobile)
          {locked ? " · menunggu simulasi utama selesai" : ""}
        </div>
        {error ? <div className="val-error">{error}</div> : null}
      </div>

      {show ? (
        <>
          {belowPb ? (
            <div className="val-warn">
              Tekanan turun di bawah Pb ({nf(params.pb)} psia): muncul free gas, jadi bukan satu fasa lagi dan solusi analitik tidak berlaku. Kecilkan laju q atau perbesar grid.
            </div>
          ) : null}

          <div className="val-kpis">
            {out ? (
              <>
                <div><small>Galat blok sumur (maks)</small><b>{pct(out.maxWell)}<i>%</i></b></div>
                <div><small>Galat p rata-rata (maks)</small><b>{pct(out.maxAvg)}<i>%</i></b></div>
                <div>
                  <small>Kriteria &lt; {nf(TOL_PCT, 1)}%</small>
                  <b>{out.pass ? <span className="tag good val-tag">LULUS</span> : <span className="tag bad val-tag">TIDAK LULUS</span>}</b>
                </div>
              </>
            ) : (
              <>
                <div><small>Progres simulasi</small><b>{nf(prog, 0)}<i>%</i></b></div>
                <div><small>Time step</small><b>{live.last ? nf(live.last.nAccepted) : "-"}<i>diterima</i></b></div>
                <div><small>Galat p rata-rata sementara</small><b>{Number.isFinite(liveErr) ? pct(liveErr) : "-"}<i>%</i></b></div>
              </>
            )}
          </div>

          <RadialCard kind={kind} params={params} pr={pr} result={result} live={live} scale={scale} side={kind === "thiem" ? timeCard : undefined} />
          {kind === "thiem" ? tableCard : (
            <div className="val-row2">
              {timeCard}
              {tableCard}
            </div>
          )}

          <details className="card val-formula">
            <summary>Rumus solusi analitik</summary>
            <Formula kind={kind} />
          </details>
        </>
      ) : (
        <div className="card"><div className="note-inline">{state && !fresh ? "Isian berubah. Tekan Jalankan ulang untuk memperbarui hasil." : "Belum dijalankan. Tekan Jalankan validasi."}</div></div>
      )}
      </InfoProvider>
    </div>
  );
}
