import React, { useEffect, useMemo, useState } from "react";
import type { SimParams, SimResult } from "../types";
import { cssAt, rgbAt } from "./colors";
import { Sym } from "./FormKit";

const BETA_C = 0.001127;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const nf = (v: number, d = 0) =>
  Number.isFinite(v) ? v.toLocaleString("id-ID", { minimumFractionDigits: d, maximumFractionDigits: d }) : "-";

type Field = "all" | "p" | "sw" | "sg" | "so";
const FIELDS: { id: Field; label: string; palette: string }[] = [
  { id: "all", label: "Semua", palette: "p" },
  { id: "p", label: "p", palette: "p" },
  { id: "sw", label: "Sw", palette: "sw" },
  { id: "sg", label: "Sg", palette: "sg" },
  { id: "so", label: "So", palette: "so" },
];

/**
 * Jaringan semua blok dan semua koneksi pada satu waktu. Tiap blok membawa tiga unknown [p, Sw, Sg]
 * (So = 1 − Sw − Sg) yang diselesaikan serempak oleh Newton (fully implicit). Panah di koneksi
 * menunjukkan arah beda tekanan: dari blok hulu (p lebih tinggi) ke hilir.
 */
export default function GridConnections({ result, params }: { result: SimResult; params: SimParams }) {
  const { nx, ny } = result;
  const n = nx * ny;
  const nt = result.times.length;
  const [ti, setTi] = useState(nt - 1);
  const [field, setField] = useState<Field>(n <= 36 ? "all" : "p");
  const [sel, setSel] = useState<number>(clamp((params.wellJ - 1) * nx + (params.wellI - 1), 0, n - 1));

  useEffect(() => {
    setTi(nt - 1);
    setSel((s) => clamp(s, 0, n - 1));
  }, [nt, n]);

  const snap = (arr: number[]) => arr.slice(ti * n, (ti + 1) * n);
  const p = useMemo(() => snap(result.p), [result, ti, n]); // eslint-disable-line react-hooks/exhaustive-deps
  const sw = useMemo(() => snap(result.sw), [result, ti, n]); // eslint-disable-line react-hooks/exhaustive-deps
  const sg = useMemo(() => snap(result.sg), [result, ti, n]); // eslint-disable-line react-hooks/exhaustive-deps
  const so = useMemo(() => sw.map((v, i) => 1 - v - sg[i]), [sw, sg]);
  const vals = { p, sw, sg, so } as const;

  const tx = (BETA_C * params.kMd * params.dyFt * params.hFt) / params.dxFt;
  const ty = (BETA_C * params.kMd * params.dxFt * params.hFt) / params.dyFt;

  // semua koneksi: [a, b, T, sumbu]
  const edges = useMemo(() => {
    const e: { a: number; b: number; t: number; axis: "x" | "y" }[] = [];
    for (let j = 0; j < ny; j++) for (let i = 1; i < nx; i++) e.push({ a: i - 1 + nx * j, b: i + nx * j, t: tx, axis: "x" });
    for (let j = 1; j < ny; j++) for (let i = 0; i < nx; i++) e.push({ a: i + nx * (j - 1), b: i + nx * j, t: ty, axis: "y" });
    return e;
  }, [nx, ny, tx, ty]);

  const flow = edges.map((e) => {
    const dp = p[e.a] - p[e.b];
    return { ...e, dp, pot: Math.abs(e.t * dp), up: dp > 0 ? e.a : e.b, down: dp > 0 ? e.b : e.a };
  });
  const maxPot = Math.max(1e-12, ...flow.map((f) => f.pot));

  // tampilan
  const cs = clamp(Math.floor(560 / Math.max(nx, ny)), 22, 100);
  const pad = 14;
  const W = nx * cs + 2 * pad;
  const H = ny * cs + 2 * pad;
  const ctr = (idx: number) => {
    const i = idx % nx;
    const j = Math.floor(idx / nx);
    return { x: pad + (i + 0.5) * cs, y: pad + (ny - 1 - j + 0.5) * cs }; // j = 1 di bawah
  };
  const box = cs * 0.78;
  const palette = FIELDS.find((f) => f.id === field)?.palette ?? "p";
  const series = field === "all" ? p : vals[field];
  const lo = Math.min(...series);
  const hi = Math.max(...series);
  const norm = (v: number) => (hi - lo < 1e-12 ? 0.5 : (v - lo) / (hi - lo));
  const showAll = field === "all" && cs >= 70;

  const t = result.times[ti];
  const stepHere = result.steps.find((s) => s.accepted && Math.abs(s.tDay - t) < 1e-9);

  const nb = [
    { label: "Kiri", d: -1, ok: sel % nx > 0, idx: sel - 1 },
    { label: "Kanan", d: 1, ok: sel % nx < nx - 1, idx: sel + 1 },
    { label: "Bawah", d: -nx, ok: Math.floor(sel / nx) > 0, idx: sel - nx },
    { label: "Atas", d: nx, ok: Math.floor(sel / nx) < ny - 1, idx: sel + nx },
  ];

  return (
    <div className="gc">
      <div className="gc-bar">
        <div className="gc-fields" role="tablist" aria-label="Besaran yang ditampilkan">
          {FIELDS.map((f) => (
            <button key={f.id} type="button" className={field === f.id ? "on" : ""} onClick={() => setField(f.id)}>
              {f.id === "sw" || f.id === "sg" || f.id === "so" ? <Sym>{`S${f.id[1]}`}</Sym> : f.label}
            </button>
          ))}
        </div>
        <label className="gc-time">
          <span>t = <b>{nf(t, 2)}</b> hari</span>
          <input type="range" min={0} max={nt - 1} value={ti} onChange={(e) => setTi(Number(e.target.value))} aria-label="Waktu" />
        </label>
      </div>

      <div className="gc-main">
        <div className="gc-left">
          <svg className="gc-svg" viewBox={`0 0 ${W} ${H}`} style={{ maxWidth: `min(${W}px, calc((100vh - 330px) * ${(W / H).toFixed(4)}))` }} role="group" aria-label="Jaringan blok dan koneksi">
            <defs>
              <marker id="gc-arrow" viewBox="0 0 10 10" refX="5" refY="5" markerUnits="userSpaceOnUse" markerWidth="11" markerHeight="11" orient="auto-start-reverse">
                <path d="M0 0L10 5L0 10z" fill="#111" />
              </marker>
            </defs>
            {flow.map((f, k) => {
              const a = ctr(f.up);
              const b = ctr(f.down);
              const w = 1.5 + 4.5 * (f.pot / maxPot);
              const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
              const moving = f.pot > 1e-9;
              return (
                <g key={k}>
                  <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={moving ? "#111" : "#c9ced8"} strokeWidth={moving ? w : 1.5} strokeLinecap="round" opacity={0.85} />
                  {moving ? (
                    <line x1={mid.x - (b.x - a.x) * 0.08} y1={mid.y - (b.y - a.y) * 0.08} x2={mid.x + (b.x - a.x) * 0.08} y2={mid.y + (b.y - a.y) * 0.08} stroke="#111" strokeWidth={w} markerEnd="url(#gc-arrow)" />
                  ) : null}
                </g>
              );
            })}
            {Array.from({ length: n }, (_, idx) => {
              const c = ctr(idx);
              const v = series[idx];
              const [r, g, b] = rgbAt(field === "all" ? 0.1 : norm(v), palette);
              const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
              const dark = field !== "all" && lum < 0.55;
              const isSel = idx === sel;
              const fill = field === "all" ? "#f4f5f8" : cssAt(norm(v), palette);
              const fg = field === "all" ? "#111" : dark ? "#fff" : "#111";
              const digits = field === "p" ? 1 : 4;
              return (
                <g key={idx} onClick={() => setSel(idx)} style={{ cursor: "pointer" }}>
                  <rect x={c.x - box / 2} y={c.y - box / 2} width={box} height={box} rx={Math.max(4, box * 0.12)} fill={fill} stroke={isSel ? "#111" : "#a9b0bd"} strokeWidth={isSel ? 3 : 1.2} />
                  {showAll ? (
                    <g fontSize={clamp(box * 0.14, 8, 11)} fill={fg} textAnchor="middle" fontWeight="600">
                      <text x={c.x} y={c.y - box * 0.27} fontSize={clamp(box * 0.13, 7, 10)} fill="#6b7280" fontWeight="500">{idx + 1}</text>
                      <text x={c.x} y={c.y - box * 0.06}>p {nf(p[idx], 1)}</text>
                      <text x={c.x} y={c.y + box * 0.12}>Sw {nf(sw[idx], 4)}</text>
                      <text x={c.x} y={c.y + box * 0.30}>Sg {nf(sg[idx], 4)}</text>
                    </g>
                  ) : cs >= 36 ? (
                    <g fill={fg} textAnchor="middle">
                      <text x={c.x} y={c.y - box * 0.18} fontSize={clamp(box * 0.16, 8, 10)} opacity={0.7}>{idx + 1}</text>
                      <text x={c.x} y={c.y + box * 0.16} fontSize={clamp(box * 0.2, 9, 14)} fontWeight="700">{field === "all" ? nf(p[idx], 1) : nf(v, digits)}</text>
                    </g>
                  ) : null}
                </g>
              );
            })}
          </svg>
          <div className="gc-legend">
            {field !== "all" ? (
              <>
                <span>{nf(lo, field === "p" ? 1 : 4)}</span>
                <i style={{ background: `linear-gradient(90deg, ${Array.from({ length: 17 }, (_, k) => k / 16).map((q) => cssAt(q, palette)).join(",")})` }} />
                <span>{nf(hi, field === "p" ? 1 : 4)}</span>
              </>
            ) : (
              <span>kotak: nomor blok, p (psia), S<sub className="sym-sub">w</sub>, S<sub className="sym-sub">g</sub></span>
            )}
            <span className="gc-arrow">→ panah: dari blok hulu (p tinggi) ke hilir, tebal ∝ |T·Δp|</span>
          </div>
        </div>

        <div className="gc-right">
          <section className="gc-card">
            <h4>Fully implicit: semua unknown dikerjakan serempak</h4>
            <p>
              Tiap blok punya tiga unknown [<i>p</i>, <i>S</i><sub className="sym-sub">w</sub>, <i>S</i><sub className="sym-sub">g</sub>] (<i>S</i><sub className="sym-sub">o</sub> = 1 − <i>S</i><sub className="sym-sub">w</sub> − <i>S</i><sub className="sym-sub">g</sub>).
              Seluruh <b>3N = {nf(3 * n)}</b> unknown di level n+1 dicari bersamaan lewat {nf(nx * ny + 2 * edges.length)} blok 3×3 Jacobian yang mengikuti {nf(edges.length)} koneksi pada jaringan, jadi saturasi dan tekanan saling terkopel, tidak dipisah seperti IMPES.
            </p>
            {stepHere ? (
              <p className="gc-step">
                Step {stepHere.step} ke t = {nf(t, 2)} hari: <b>{stepHere.newtonIter}</b> iterasi Newton, η<sub className="sym-sub">r</sub> = {stepHere.etaR.toExponential(2)}
              </p>
            ) : (
              <p className="gc-step">t = 0: kondisi awal, belum ada iterasi Newton.</p>
            )}
          </section>

          <section className="gc-card">
            <h4>Blok {sel + 1} <span>i = {(sel % nx) + 1}, j = {Math.floor(sel / nx) + 1}</span></h4>
            <div className="gc-unk">
              <div><span>p</span><b>{nf(p[sel], 2)}</b><em>psia</em></div>
              <div><span><Sym>Sw</Sym></span><b>{nf(sw[sel], 5)}</b></div>
              <div><span><Sym>Sg</Sym></span><b>{nf(sg[sel], 5)}</b></div>
              <div className="derived"><span><Sym>So</Sym></span><b>{nf(so[sel], 5)}</b><em>turunan</em></div>
            </div>
            <ul className="gc-nb">
              {nb.map((x) => {
                if (!x.ok) {
                  return (
                    <li key={x.label} className="off">
                      <span>{x.label}</span><span>batas luar, no-flow</span><span />
                    </li>
                  );
                }
                const dp = p[sel] - p[x.idx];
                const t_ = x.label === "Kiri" || x.label === "Kanan" ? tx : ty;
                const out = dp > 0;
                return (
                  <li key={x.label}>
                    <span>{x.label}</span>
                    <span>blok {x.idx + 1}</span>
                    <span className="gc-dp">
                      Δp = {nf(dp, 3)} <em>{Math.abs(dp) < 1e-9 ? "tanpa aliran" : out ? `→ keluar ke ${x.idx + 1}` : `← masuk dari ${x.idx + 1}`}</em>
                      <small>T·Δp = {nf(t_ * dp, 3)}</small>
                    </span>
                  </li>
                );
              })}
            </ul>
            <p className="gc-note">Hulu = blok dengan p lebih tinggi. Mobilitas λ dan fluks fasa dihitung di blok hulu itu pada tiap iterasi Newton.</p>
          </section>
        </div>
      </div>
    </div>
  );
}
