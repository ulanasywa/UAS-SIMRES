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
 * Jaringan semua blok dan semua koneksi pada satu waktu. Tiap blok membawa tiga variabel [p, Sw, Sg]
 * (So = 1 − Sw − Sg) yang diselesaikan serempak oleh Newton (fully implicit). Panah di koneksi
 * menunjukkan arah beda tekanan: dari blok initial (p lebih tinggi) ke final.
 */
/** Panah penghubung tetangga ke blok tengah: arah = arah aliran, tebal = |T·Δp|. */
function Link({ area, lab, ok, f, maxF }: { area: string; lab: string; ok: boolean; f: number; maxF: number }) {
  const vertical = lab === "Atas" || lab === "Bawah";
  const still = !ok || Math.abs(f) < 1e-9;
  const into = f < 0;
  // arah panah dalam sumbu layar: +1 = ke kanan/bawah, -1 = ke kiri/atas
  const toward = lab === "Kiri" || lab === "Atas" ? 1 : -1; // menuju blok tengah
  const dir = into ? toward : -toward;
  const w = 2 + 3.5 * (Math.abs(f) / maxF);
  const col = still ? "#c9ced8" : into ? "#15803d" : "#b45309";
  const L = 30;
  const c = 15;
  const h = 6 + w; // kepala panah
  const x1 = dir > 0 ? 3 : L - 3;
  const x2 = dir > 0 ? L - 3 : 3;
  const hx = x2 - dir * h * 0.9;
  const line = (
    <>
      <line x1={x1} y1={c} x2={still ? L - 3 : hx} y2={c} stroke={col} strokeWidth={still ? 1.6 : w} strokeLinecap="round" strokeDasharray={still ? "3 3" : undefined} transform="" />
      {!still ? <polygon points={`${x2},${c} ${hx},${c - h * 0.7} ${hx},${c + h * 0.7}`} fill={col} /> : null}
    </>
  );
  return (
    <div className="gc-link" style={{ gridArea: area }} aria-hidden="true">
      <svg viewBox={`0 0 ${L} ${L}`} width="100%" height="100%" preserveAspectRatio="xMidYMid meet" style={vertical ? { transform: "rotate(90deg)" } : undefined}>
        {line}
      </svg>
    </div>
  );
}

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
  const cs = clamp(Math.floor(860 / Math.max(nx, ny)), 22, 170);
  const pad = 14;
  const W = nx * cs + 2 * pad;
  const H = ny * cs + 2 * pad;
  const ctr = (idx: number) => {
    const i = idx % nx;
    const j = Math.floor(idx / nx);
    return { x: pad + (i + 0.5) * cs, y: pad + (ny - 1 - j + 0.5) * cs }; // j = 1 di bawah
  };
  const box = cs * 0.7; // celah 30% antar kotak untuk garis dan panah
  const palette = FIELDS.find((f) => f.id === field)?.palette ?? "p";
  const series = field === "all" ? p : vals[field];
  const lo = Math.min(...series);
  const hi = Math.max(...series);
  const norm = (v: number) => (hi - lo < 1e-12 ? 0.5 : (v - lo) / (hi - lo));
  const showAll = field === "all" && cs >= 60;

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
          <svg className="gc-svg" viewBox={`0 0 ${W} ${H}`} style={{ maxWidth: `min(100%, calc((100vh - 230px) * ${(W / H).toFixed(4)}))` }} role="group" aria-label="Jaringan blok dan koneksi">
            <defs>
              <filter id="gc-shadow" x="-20%" y="-20%" width="140%" height="150%">
                <feDropShadow dx="0" dy="1.5" stdDeviation="2" floodColor="#0f172a" floodOpacity="0.13" />
              </filter>
            </defs>
            {flow.map((f, k) => {
              const A = ctr(f.up);
              const B = ctr(f.down);
              const q = f.pot / maxPot;
              const w = 1.4 + 2.4 * q;
              const moving = f.pot > 1e-9;
              const dx = B.x - A.x;
              const dy = B.y - A.y;
              const len = Math.hypot(dx, dy) || 1;
              const ux = dx / len;
              const uy = dy / len;
              const mid = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 };
              const hs = clamp(cs * 0.045, 4, 7) + 2.5 * q; // ukuran kepala panah, kecil agar muat di celah
              const tip = { x: mid.x + ux * hs, y: mid.y + uy * hs };
              const base = { x: mid.x - ux * hs, y: mid.y - uy * hs };
              const nxp = -uy * hs * 0.85;
              const nyp = ux * hs * 0.85;
              const col = moving ? "#111" : "#d3d8e0";
              return (
                <g key={k}>
                  <line x1={A.x} y1={A.y} x2={B.x} y2={B.y} stroke={col} strokeWidth={moving ? w : 1.4} strokeLinecap="round" opacity={moving ? 0.85 : 1} />
                  {moving ? (
                    <polygon points={`${tip.x},${tip.y} ${base.x + nxp},${base.y + nyp} ${base.x - nxp},${base.y - nyp}`} fill={col} />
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
                  <rect x={c.x - box / 2} y={c.y - box / 2} width={box} height={box} rx={Math.max(4, box * 0.12)} fill={fill}
                    stroke={isSel ? "#111" : field === "all" ? "#a9b0bd" : "rgba(15,23,42,.18)"} strokeWidth={isSel ? 3 : 1.2}
                    filter="url(#gc-shadow)" />
                  {showAll ? (
                    <g fontSize={clamp(box * 0.125, 8, 14)} fill={fg} textAnchor="middle" fontWeight="600">
                      <text x={c.x} y={c.y - box * 0.27} fontSize={clamp(box * 0.115, 7, 12)} fill="#6b7280" fontWeight="500">{idx + 1}</text>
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
            <span className="gc-arrow">→ panah: dari blok initial (p tinggi) ke final, tebal ∝ |T·Δp|</span>
          </div>
        </div>

        <div className="gc-right">
          <section className="gc-card gc-hero">
            <header>
              <h4>Fully implicit</h4>
            </header>
            <div className="gc-kpis">
              <div><b>{nf(3 * n)}</b><span>Unknown</span></div>
              <div><b>{nf(nx * ny + 2 * edges.length)}</b><span>Jacobian</span></div>
              <div><b>{nf(edges.length)}</b><span>Connectivity (intercell)</span></div>
            </div>
            <div className="gc-chips">
              {stepHere ? (
                <>
                  <span>Step {stepHere.step}</span>
                  <span>t = {nf(t, 2)} hari</span>
                  <span><b>{stepHere.newtonIter}</b> iterasi Newton</span>
                  <span>η<sub className="sym-sub">r</sub> = {stepHere.etaR.toExponential(2)}</span>
                </>
              ) : (
                <span>t = 0, kondisi awal</span>
              )}
            </div>
          </section>

          <section className="gc-card">
            <header>
              <h4>Blok {sel + 1}</h4>
              <span className="gc-tag">i = {(sel % nx) + 1}, j = {Math.floor(sel / nx) + 1}</span>
            </header>
            <div className="gc-unk">
              <div><span>p</span><b>{nf(p[sel], 2)}</b><em>psia</em></div>
              <div><span><Sym>Sw</Sym></span><b>{nf(sw[sel], 5)}</b></div>
              <div><span><Sym>Sg</Sym></span><b>{nf(sg[sel], 5)}</b></div>
              <div title="Dihitung: So = 1 − Sw − Sg"><span><Sym>So</Sym></span><b>{nf(so[sel], 5)}</b></div>
            </div>
            <div className="gc-mix" role="img" aria-label="Komposisi pori blok">
              <i style={{ flex: Math.max(0, sw[sel]), background: "#257de0" }} title={`Air ${nf(100 * sw[sel], 1)}%`} />
              <i style={{ flex: Math.max(0, so[sel]), background: "#2f9e5b" }} title={`Oil ${nf(100 * so[sel], 1)}%`} />
              <i style={{ flex: Math.max(0, sg[sel]), background: "#e5484d" }} title={`Gas ${nf(100 * sg[sel], 1)}%`} />
            </div>
            {(() => {
              const fl = (lab: string, idx: number) => (lab === "Kiri" || lab === "Kanan" ? tx : ty) * (p[sel] - p[idx]);
              const maxF = Math.max(1e-12, ...nb.filter((q) => q.ok).map((q) => Math.abs(fl(q.label, q.idx))));
              const cell = (lab: "Atas" | "Kiri" | "Kanan" | "Bawah") => {
                const x = nb.find((q) => q.label === lab)!;
                const area = lab.toLowerCase();
                const link = (
                  <Link key={lab + "-l"} area={"l" + area} lab={lab} ok={x.ok} f={x.ok ? fl(lab, x.idx) : 0} maxF={maxF} />
                );
                if (!x.ok) {
                  return [
                    <div key={lab} className={`gc-c gc-n off`} style={{ gridArea: area }}>
                      <small>{lab}</small>
                      <span>batas luar</span>
                    </div>,
                    link,
                  ];
                }
                const dp = p[sel] - p[x.idx];
                const still = Math.abs(dp) < 1e-9;
                return [
                  <div
                    key={lab}
                    className={`gc-c gc-n ${still ? "" : dp < 0 ? "in" : "out"}`}
                    style={{ gridArea: area }}
                    title={`Δp = p blok ${sel + 1} − p blok ${x.idx + 1}. ${still ? "Tanpa aliran." : dp < 0 ? "Fluida masuk ke blok ini." : "Fluida keluar dari blok ini."}`}
                  >
                    <small>{lab} · blok {x.idx + 1}</small>
                    <b>{nf(dp, 3)}</b>
                    <span>T·Δp {nf(fl(lab, x.idx), 3)}</span>
                  </div>,
                  link,
                ];
              };
              return (
                <div className="gc-cross" aria-label="Tetangga blok dan arah aliran">
                  {cell("Atas")}
                  {cell("Kiri")}
                  <div className="gc-c gc-center" style={{ gridArea: "center" }}>
                    <small>blok</small>
                    <b>{sel + 1}</b>
                  </div>
                  {cell("Kanan")}
                  {cell("Bawah")}
                </div>
              );
            })()}
            {(() => {
              let inn = 0;
              let out = 0;
              for (const x of nb) {
                if (!x.ok) continue;
                const f = (x.label === "Kiri" || x.label === "Kanan" ? tx : ty) * (p[sel] - p[x.idx]);
                if (f > 0) out += f;
                else inn -= f;
              }
              const net = out - inn;
              return (
                <div className="gc-flow">
                  <div className="in"><span>Masuk</span><b>{nf(inn, 3)}</b></div>
                  <div className="out"><span>Keluar</span><b>{nf(out, 3)}</b></div>
                  <div><span>Netto (keluar − masuk)</span><b>{net > 0 ? "+" : net < 0 ? "−" : ""}{nf(Math.abs(net), 3)}</b></div>
                </div>
              );
            })()}
            <p className="gc-note">
              <i className="in" />masuk <i className="out" />keluar · Δp = p blok − p tetangga · tebal panah ∝ |T·Δp|
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
