import { memo, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { SimParams, SimProgress, SimResult } from "../types";
import { getWells, TYPE_LABEL } from "../wells";
import WellIcon from "./WellIcon";
import { isMuted, setMuted, startRunSound } from "../meow";
import { InfoDrawer } from "./FormKit";
import { RUN_BY_KEY, RUN_INFO, runLive } from "../runInfo";

const fmt = (ms: number) => {
  const s = ms / 1000;
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, "0")}:${(s - m * 60).toFixed(1).padStart(4, "0")}`;
};

const sci = (v: number) => (Number.isFinite(v) ? v.toExponential(1).replace(".", ",") : "-");
const num = (v: number, d = 2) => v.toLocaleString("id-ID", { minimumFractionDigits: d, maximumFractionDigits: d });
const KEEP = 300; // jumlah langkah terakhir yang disimpan di daftar (bisa di-scroll)
const HIST_MAX = 4000; // batas titik grafik riwayat

/** Tombol "i" kecil yang membuka panel penjelasan (rumus dan kode Python) untuk satu elemen layar ini. */
const RoI = memo(function RoI({ k, on, onI }: { k: string; on: boolean; onI: (k: string) => void }) {
  return (
    <button type="button" className={"ro-i" + (on ? " on" : "")} aria-pressed={on} aria-label={`Penjelasan ${RUN_BY_KEY[k].title}`} title="Apa ini?" onClick={() => onI(k)}>
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
        <circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" strokeWidth="1.3" />
        <circle cx="8" cy="4.9" r="0.95" fill="currentColor" />
        <path d="M8 7.4v4.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    </button>
  );
});
type InfoProps = { ik?: string; io?: boolean; onI?: (k: string) => void };

/** Kartu ringkasan minimalis: label, angka besar, keterangan. */
function Kpi({ label, value, sub, ik, io, onI }: { label: string; value: string; sub: React.ReactNode } & InfoProps) {
  return (
    <div className="kpi">
      <small>{label}{ik && onI ? <RoI k={ik} on={!!io} onI={onI} /> : null}</small>
      <b>{value}</b>
      <em>{sub}</em>
    </div>
  );
}

/** Kurva galat residual tiap iterasi Newton (skala log): zona hijau di bawah garis toleransi = konvergen. */
function ConvergenceChart({ eta, tol }: { eta: number[]; tol: number }) {
  const W = 340;
  const H = 150;
  const L = 38;
  const R = 14;
  const T = 20;
  const B = 24;
  const gid = useId().replace(/:/g, "");
  // rentang sumbu hanya boleh melebar selama run: langkah normal (1 iterasi, galat kecil) dan langkah ditolak
  // (banyak iterasi, galat besar) bergantian, dan sumbu yang ikut berganti membuat grafik bergetar
  const rng = useRef({ lo: Infinity, hi: -Infinity, n: 4 });
  const pts = eta.filter((v) => v > 0 && Number.isFinite(v));
  if (pts.length === 0) return <svg className="ro-spark" viewBox={`0 0 ${W} ${H}`} />;
  const n = pts.length;
  const logs = pts.map((v) => Math.log10(v));
  const lt = Math.log10(Math.max(tol, 1e-30));
  rng.current.lo = Math.min(rng.current.lo, Math.min(...logs, lt) - 0.6);
  rng.current.hi = Math.max(rng.current.hi, Math.max(...logs, lt) + 0.7);
  rng.current.n = Math.max(rng.current.n, n);
  const { lo, hi, n: nMax } = rng.current;
  const X = (i: number) => L + (i * (W - L - R)) / Math.max(1, nMax - 1);
  const Y = (l: number) => T + ((hi - l) / Math.max(1e-9, hi - lo)) * (H - T - B);
  const ok = logs[n - 1] <= lt;
  const d = logs.map((l, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(l).toFixed(1)}`).join("");
  const kHi = Math.floor(hi);
  const kLo = Math.ceil(lo);
  const kStep = Math.max(1, Math.ceil((kHi - kLo + 1) / 4));
  const ticks: number[] = [];
  for (let k = kHi; k >= kLo; k -= kStep) ticks.push(k);
  const xStep = Math.max(1, Math.ceil(nMax / 5));
  return (
    <svg className={"ro-spark " + (ok ? "ok" : "bad")} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Galat residual tiap iterasi Newton">
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--cc)" stopOpacity=".26" />
          <stop offset="1" stopColor="var(--cc)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect x={L} y={Y(lt)} width={W - L - R} height={Math.max(0, H - B - Y(lt))} className="zone" />
      {ticks.map((k) => (
        <g key={k}>
          <line x1={L} x2={W - R} y1={Y(k)} y2={Y(k)} className="grid" />
          <text x={L - 6} y={Y(k) + 3} textAnchor="end">1e{k}</text>
        </g>
      ))}
      <line x1={L} x2={W - R} y1={H - B} y2={H - B} className="axis" />
      <line x1={L} x2={W - R} y1={Y(lt)} y2={Y(lt)} className="tol" />
      <text x={W - R} y={Y(lt) - 4} textAnchor="end" className="tol-t">toleransi {sci(tol)}</text>
      {n > 1 ? <path d={`${d}L${X(n - 1)},${H - B}L${X(0)},${H - B}Z`} fill={`url(#${gid})`} stroke="none" /> : null}
      <path d={d} pathLength={1} className="curve" />
      {logs.map((l, i) => (
        <g key={i}>
          <circle cx={X(i)} cy={Y(l)} r={i === n - 1 ? 4.2 : 3} className="pt" />
          {i === 0 || i === n - 1 ? <text x={X(i)} y={Y(l) - 9} textAnchor={i === 0 ? "start" : i === n - 1 && n > 1 ? "end" : "middle"} className="val">{sci(pts[i])}</text> : null}
          {i % xStep === 0 || i === n - 1 ? <text x={X(i)} y={H - 8} textAnchor="middle">{i}</text> : null}
        </g>
      ))}
    </svg>
  );
}

type Pt = { x: number; y: number; bad?: boolean; label?: string };

/** Batas atas "bulat" (1, 2, 5 × 10ⁿ) di atas v: sumbu waktu melebar bertahap, bukan tiap langkah. */
const niceCeil = (v: number) => {
  if (!(v > 0)) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const m = v / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
};

/** Digit desimal sumbu supaya rentang kecil (mis. tekanan 2.999,7 – 3.000) tetap terbaca. */
const axisDigits = (range: number) => Math.min(4, Math.max(0, 2 - Math.floor(Math.log10(Math.max(range, 1e-9)))));

/** Grafik riwayat yang tumbuh tiap langkah: area gradien, sorotan titik terakhir, dan crosshair + tooltip saat kursor lewat. */
const Trace = memo(function Trace({ title, unit, pts, xMax, xUnit, kind, zero, int, ik, io, onI }: { title: string; unit: string; pts: Pt[]; xMax: number; xUnit: string; kind: "step" | "line" | "bar"; zero?: boolean; int?: boolean } & InfoProps) {
  const W = 440;
  const H = 124;
  const L = 46;
  const R = 12;
  const T = 10;
  const B = 20;
  const gid = useId().replace(/:/g, "");
  const [hv, setHv] = useState<number | null>(null);
  const last = pts[pts.length - 1];
  let lo = pts.length ? Math.min(...pts.map((p) => p.y)) : 0;
  let hi = pts.length ? Math.max(...pts.map((p) => p.y)) : 1;
  if (zero) lo = 0;
  if (hi - lo < 1e-9) { hi = lo + 1; }
  const pad = zero ? 0 : (hi - lo) * 0.12;
  const yLo = zero ? 0 : lo - pad;
  // sumbu bilangan bulat (iterasi): tinggi minimal 4 supaya batang tidak selalu penuh
  const yHi = int ? Math.max(4, Math.ceil(hi) + 1) : hi + (zero ? (hi - lo) * 0.1 : pad);
  const d = int ? 0 : axisDigits(yHi - yLo);
  const X = (x: number) => L + (x / Math.max(xMax, 1e-9)) * (W - L - R);
  const Y = (y: number) => T + ((yHi - y) / Math.max(yHi - yLo, 1e-9)) * (H - T - B);
  let path = "";
  if (kind === "step") path = pts.map((p, i) => (i ? `H${X(p.x).toFixed(1)}V${Y(p.y).toFixed(1)}` : `M${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`)).join("");
  else if (kind === "line") path = pts.map((p, i) => `${i ? "L" : "M"}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join("");
  const area = path && last ? `${path}${kind === "step" ? `H${X(last.x).toFixed(1)}` : ""}V${H - B}H${X(pts[0].x).toFixed(1)}Z` : "";
  const bw = Math.max(1, ((W - L - R) / Math.max(xMax, 1)) * 0.72);
  const iStep = Math.ceil(yHi / 4);
  const ticks = int ? Array.from({ length: Math.floor(yHi / iStep) + 1 }, (_, i) => i * iStep) : [yLo, (yLo + yHi) / 2, yHi];
  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!pts.length) return;
    const r = e.currentTarget.getBoundingClientRect();
    const xv = ((((e.clientX - r.left) * W) / r.width - L) / (W - L - R)) * xMax;
    let best = 0;
    let bd = Infinity;
    for (let i = 0; i < pts.length; i++) {
      const dd = Math.abs(pts[i].x - xv);
      if (dd < bd) { bd = dd; best = i; }
    }
    setHv(best);
  };
  const hp = hv != null && hv < pts.length ? pts[hv] : null;
  let tip: JSX.Element | null = null;
  if (hp) {
    const lines = [hp.label ?? `${num(hp.x, 1)} ${xUnit}`, `${num(hp.y, d)} ${unit}${hp.bad ? " · ditolak" : ""}`];
    const tw = Math.max(...lines.map((s) => s.length)) * 5.4 + 16;
    const th = 31;
    const px = X(hp.x);
    const tx = px + 10 + tw > W - R ? px - 10 - tw : px + 10;
    tip = (
      <g className="tip" pointerEvents="none">
        <line x1={px} x2={px} y1={T} y2={H - B} className="cross" />
        <circle cx={px} cy={Y(hp.y)} r={4} className="hpt" />
        <rect x={tx} y={T + 2} width={tw} height={th} rx="7" />
        <text x={tx + 8} y={T + 14} className="t1">{lines[0]}</text>
        <text x={tx + 8} y={T + 26} className="t2">{lines[1]}</text>
      </g>
    );
  }
  return (
    <div className="ro-trace">
      <div className="ro-trace-h">
        <span><i className="sw" />{title}{ik && onI ? <RoI k={ik} on={!!io} onI={onI} /> : null}</span>
        <b>{last ? `${num(last.y, d)} ${unit}` : "-"}</b>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title} onMouseMove={onMove} onMouseLeave={() => setHv(null)}>
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--c)" stopOpacity=".28" />
            <stop offset="1" stopColor="var(--c)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {ticks.map((v, i) => (
          <g key={i}>
            <line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} className="grid" />
            <text x={L - 7} y={Y(v) + 3} textAnchor="end">{num(v, d)}</text>
          </g>
        ))}
        <line x1={L} x2={W - R} y1={H - B} y2={H - B} className="axis" />
        <text x={L} y={H - 5} textAnchor="start">0</text>
        <text x={W - R} y={H - 5} textAnchor="end">{num(xMax, xMax < 10 ? 1 : 0)} {xUnit}</text>
        {kind === "bar"
          ? pts.map((p, i) => (
              <rect key={i} x={X(p.x) - bw / 2} y={Y(p.y)} width={bw} height={Math.max(0, H - B - Y(p.y))} rx={Math.min(2.5, bw / 2)}
                className={(p.bad ? "bad" : "bar") + (i === hv ? " hv" : "") + (i === pts.length - 1 ? " cur" : "")} />
            ))
          : <>
              {area ? <path d={area} className="area" fill={`url(#${gid})`} /> : null}
              <path d={path} className="ln" />
            </>}
        {kind !== "bar" ? pts.filter((p) => p.bad).map((p, i) => <circle key={i} cx={X(p.x)} cy={Y(p.y)} r={3} className="rej" />) : null}
        {kind !== "bar" && last && !hp ? (
          <>
            <circle cx={X(last.x)} cy={Y(last.y)} r={8} className="halo" />
            <circle cx={X(last.x)} cy={Y(last.y)} r={3.6} className="dot" />
          </>
        ) : null}
        {tip}
      </svg>
    </div>
  );
});

/**
 * Posisi tekanan rata-rata terhadap bubble point, satu baris. Skala mengikuti rentang tekanan yang sudah terjadi
 * (bukan 0 sampai maksimum), jadi penurunan beberapa psi pun terlihat bergeser. Pita abu-abu = jejak tekanan sejauh ini.
 */
function PbGauge({ p, pb, p0, lo: hLo, hi: hHi, io, onI }: { p: number; pb: number; p0: number; lo: number; hi: number; io: boolean; onI: (k: string) => void }) {
  const lo0 = Math.min(pb, p0, hLo, p);
  const hi0 = Math.max(pb, p0, hHi, p);
  const pad = Math.max((hi0 - lo0) * 0.18, 20);
  const lo = lo0 - pad;
  const hi = hi0 + pad;
  const pct = (v: number) => Math.min(100, Math.max(0, ((v - lo) / (hi - lo)) * 100));
  const under = p > pb;
  const gap = Math.abs(p - pb);
  const trailL = pct(Math.min(hLo, p0));
  const trailR = pct(Math.max(hHi, p0));
  return (
    <div className={"ro-pbg " + (under ? "is-under" : "is-sat")}>
      <span className="ro-pbg-v">p̄ <b>{num(p, 1)}</b> psia<RoI k="pb" on={io} onI={onI} /></span>
      <small>{num(lo, 0)}</small>
      <div className="ro-pbg-track" role="img" aria-label={`Tekanan rata-rata ${num(p, 1)} psia terhadap Pb ${num(pb, 1)} psia`}>
        <i className="sat" style={{ width: `${pct(pb)}%` }} />
        <i className="und" style={{ width: `${100 - pct(pb)}%` }} />
        <u className="trail" style={{ left: `${trailL}%`, width: `${Math.max(0, trailR - trailL)}%` }} />
        <span className="mk pb" style={{ left: `${pct(pb)}%` }}><em>Pb {num(pb, 0)}</em></span>
        <span className="mk cur" style={{ left: `${pct(p)}%` }} />
      </div>
      <small>{num(hi, 0)}</small>
      <span className="ro-pbg-t">{gap < 0.05 ? "tepat di Pb" : <><b>{num(gap, 1)}</b> psi {under ? "di atas" : "di bawah"} Pb</>}</span>
    </div>
  );
}

/** Lapisan proses saat simulasi berjalan: ikon sumur (pumpjack mengangguk), waktu berjalan, ringkasan kasus, dan jalannya iterasi. */
export default function RunOverlay({ params, progress, done = false, summary = null, onCancel, onDone }: {
  params: SimParams; progress?: SimProgress | null; done?: boolean; summary?: SimResult["summary"] | null; onCancel: () => void; onDone?: () => void;
}) {
  const [ms, setMs] = useState(0);
  // riwayat langkah terakhir dari event progres (bukan state mesin, hanya tampilan)
  const [recent, setRecent] = useState<SimProgress[]>([]);
  // seluruh riwayat langkah untuk grafik (hanya tampilan)
  const [hist, setHist] = useState<SimProgress[]>([]);
  useEffect(() => {
    if (!progress) { setRecent([]); setHist([]); return; }
    // nomor langkah turun = run baru dimulai (atau event run lama menyelip): riwayat mulai dari awal
    setRecent((r) => (r.length && r[r.length - 1].step === progress.step ? r : [...(r.length && progress.step < r[r.length - 1].step ? [] : r.slice(-(KEEP - 1))), progress]));
    setHist((h) => (h.length && h[h.length - 1].step === progress.step ? h : [...(h.length && progress.step < h[h.length - 1].step ? [] : h.slice(-(HIST_MAX - 1))), progress]));
  }, [progress]);
  // turunan riwayat untuk grafik dan kartu; dihitung ulang hanya saat riwayat berubah (bukan tiap tick pencacah waktu)
  // dt terhadap nomor langkah (bukan waktu): dt naik berkali lipat di awal, dan pada run bertahun-tahun semua langkah awal
  // akan menumpuk di tepi kiri bila sumbunya waktu penuh. Sumbu sama dengan grafik iterasi Newton di bawahnya.
  const dtPts = useMemo<Pt[]>(() => hist.map((h, i) => ({ x: i + 0.5, y: h.dt, bad: !h.accepted, label: `langkah #${h.step} · t ${num(h.t, 2)} hari` })), [hist]);
  const iterPts = useMemo<Pt[]>(() => hist.map((h, i) => ({ x: i + 0.5, y: h.iter, bad: !h.accepted, label: `langkah #${h.step}` })), [hist]);
  const pPts = useMemo<Pt[]>(() => hist.map((h) => ({ x: h.t, y: h.pAvg, label: `t ${num(h.t, 2)} hari · #${h.step}` })), [hist]);
  // rentang tekanan rata-rata yang sudah terjadi, untuk skala indikator Pb
  const pRange = useMemo<[number, number]>(() => {
    let lo = Infinity;
    let hi = -Infinity;
    for (const h of hist) { if (h.pAvg < lo) lo = h.pAvg; if (h.pAvg > hi) hi = h.pAvg; }
    return Number.isFinite(lo) ? [lo, hi] : [params.p0Psia, params.p0Psia];
  }, [hist, params.p0Psia]);
  // panel penjelasan (rumus + kode Python); angka "nilai sekarang" mengikuti progres run
  const [infoKey, setInfoKey] = useState<string | null>(null);
  const infoOpen = useRef(false);
  infoOpen.current = infoKey !== null;
  const toggleInfo = useCallback((k: string) => setInfoKey((c) => (c === k ? null : k)), []);
  const goInfo = useCallback((dir: 1 | -1) => setInfoKey((c) => {
    const i = RUN_INFO.findIndex((e) => e.key === c);
    return RUN_INFO[Math.min(RUN_INFO.length - 1, Math.max(0, i + dir))].key;
  }), []);
  const closeInfo = useCallback(() => setInfoKey(null), []);
  const liveText = useCallback((e: { key: string }) => runLive(e.key, params, progress ?? null, recent), [params, progress, recent]);
  const [cancelling, setCancelling] = useState(false);
  const [muted, setMutedState] = useState(isMuted);
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  // suara (klip bila ada, jika tidak kucing mengeong) selama simulasi berjalan; berhenti otomatis saat overlay hilang
  useEffect(() => (done ? undefined : startRunSound(() => mutedRef.current)), [done]);
  const toggleMute = () => {
    setMuted(!muted);
    setMutedState(!muted);
  };
  // pencacah waktu berhenti saat selesai (angka terakhir tetap terlihat)
  useEffect(() => {
    if (done) return;
    const t0 = performance.now();
    const id = window.setInterval(() => setMs(performance.now() - t0), 100);
    return () => window.clearInterval(id);
  }, [done]);
  // Enter atau Esc menutup setelah selesai
  useEffect(() => {
    if (!done || !onDone) return;
    const h = (e: KeyboardEvent) => { if (e.key === "Enter" || (e.key === "Escape" && !infoOpen.current)) onDone(); };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [done, onDone]);
  const wells = getWells(params);
  const solver = params.linearSolver === "direct" ? "Direct (banded LU)" : params.linearSolver === "gmres" ? "GMRES + ILU(0)" : "BiCGSTAB + ILU(0)";
  return (
    <div className={"ro-backdrop" + (infoKey ? " has-info" : "")} role="status" aria-live="polite">
      <div className="ro-card">
        {done ? null : (
          <button
            type="button"
            className="ro-mute"
            onClick={toggleMute}
            aria-label={muted ? "Nyalakan suara kucing" : "Matikan suara kucing"}
            title={muted ? "Nyalakan suara kucing" : "Matikan suara kucing"}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor" stroke="none" />
              {muted ? <path d="M16 9.5l5 5M21 9.5l-5 5" /> : <path d="M15.5 9a4 4 0 010 6M18 6.5a7.5 7.5 0 010 11" />}
            </svg>
          </button>
        )}
        <div className="ro-left">
        <div className="ro-mascots" aria-hidden="true">
          {wells.slice(0, 6).map((w, k) => (
            <span key={k} className={"ro-hop" + (done ? " still" : "")} style={{ animationDelay: `${k * 0.14}s` }}>
              <WellIcon type={w.type} animate />
            </span>
          ))}
        </div>
        <h2>{done ? "Simulasi selesai" : "Menjalankan simulasi"}</h2>
        <p>
          {done && summary
            ? `${num(summary.acceptedSteps, 0)} step diterima · ${num(summary.rejectedSteps, 0)} ditolak`
            : "Newton-Raphson fully implicit, dihitung oleh Python (simres_py)"}
        </p>
        <div className={"ro-timer" + (done ? " done" : "")}>{fmt(ms)}</div>
        {progress ? (
          <>
            <div className="ro-bar real" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((100 * progress.t) / progress.tEnd)}>
              <i style={{ width: `${done ? 100 : Math.min(100, (100 * progress.t) / progress.tEnd)}%` }} />
            </div>
            <div className="ro-pct">
              <span>t = {num(done ? progress.tEnd : progress.t, 1)} dari {num(progress.tEnd, 0)} hari{!done && progress.t > 0 && progress.t < progress.tEnd ? ` · sisa ± ${fmt((ms * (progress.tEnd - progress.t)) / progress.t).slice(0, 5)}` : ""}</span>
              <b>{done ? 100 : Math.min(100, Math.floor((100 * progress.t) / progress.tEnd))}%</b>
            </div>
          </>
        ) : (
          <div className="ro-bar" aria-hidden="true"><i /></div>
        )}
        {done ? (
          <button type="button" className="ro-done" onClick={onDone} autoFocus>Selesai</button>
        ) : (
          <button
            type="button"
            className="ro-cancel"
            disabled={cancelling}
            onClick={() => { setCancelling(true); onCancel(); }}
          >
            {cancelling ? "Membatalkan..." : "Batalkan"}
          </button>
        )}
        <div className="ro-chips">
          <span>Grid {params.nx} × {params.ny}<RoI k="grid" on={infoKey === "grid"} onI={toggleInfo} /></span>
          <span>{params.tEndDay} hari<RoI k="tend" on={infoKey === "tend"} onI={toggleInfo} /></span>
          <span>{wells.length} sumur<RoI k="wells" on={infoKey === "wells"} onI={toggleInfo} /></span>
          <span>{solver}<RoI k="solver" on={infoKey === "solver"} onI={toggleInfo} /></span>
        </div>
        <ul className="ro-wells">
          {wells.map((w, k) => (
            <li key={k}>
              <i className={`ro-dot t-${w.type}`} />
              {w.name}
              <em>{TYPE_LABEL[w.type]} · ({w.i}, {w.j})</em>
            </li>
          ))}
        </ul>
        <small>{done ? "Hasil sudah dimuat. Tekan Selesai (atau Enter) untuk melihatnya." : "Grid besar atau solver iteratif butuh waktu lebih lama. Hasil lama tetap aman sampai proses selesai, atau jika dibatalkan."}</small>
        </div>
        {progress ? (
          <div className="ro-live">
            <PbGauge p={progress.pAvg} pb={params.pb} p0={params.p0Psia} lo={pRange[0]} hi={pRange[1]} io={infoKey === "pb"} onI={toggleInfo} />
            <div className="ro-live-grid">
              <Kpi label="Langkah waktu" value={`#${progress.step}`} sub={<>{progress.nAccepted} diterima · {progress.nRejected} ditolak</>} ik="step" io={infoKey === "step"} onI={toggleInfo} />
              <Kpi label="Ukuran dt" value={num(progress.dt, progress.dt < 0.1 ? 4 : 3)} sub="hari" ik="dt" io={infoKey === "dt"} onI={toggleInfo} />
              <Kpi label="Iterasi Newton" value={String(progress.iter)} sub="langkah ini" ik="iter" io={infoKey === "iter"} onI={toggleInfo} />
              <Kpi label="Tekanan rata-rata" value={num(progress.pAvg, 1)} sub={<>psia{progress.nUndersat > 0 ? ` · ${progress.nUndersat} sel undersat` : ""}</>} ik="pavg" io={infoKey === "pavg"} onI={toggleInfo} />
            </div>
            <div className="ro-live-cols">
              <div className="ro-traces">
                <Trace title="Ukuran dt" unit="hari" kind="step" zero xMax={Math.max(20, hist.length)} xUnit="langkah" pts={dtPts} ik="dt" io={infoKey === "dt"} onI={toggleInfo} />
                <Trace title="Iterasi Newton per langkah" unit="iter" kind="bar" zero int xMax={Math.max(20, hist.length)} xUnit="langkah" pts={iterPts} ik="iter" io={infoKey === "iter"} onI={toggleInfo} />
                <Trace title="Tekanan rata-rata" unit="psia" kind="line" xMax={Math.min(progress.tEnd, niceCeil(progress.t))} xUnit="hari" pts={pPts} ik="pavg" io={infoKey === "pavg"} onI={toggleInfo} />
              </div>
              <div className="ro-side">
                <div className="ro-conv">
                  <div className="ro-conv-h">
                    <span>Galat residual tiap iterasi<RoI k="residual" on={infoKey === "residual"} onI={toggleInfo} /></span>
                    <em className={progress.accepted ? "ok" : "bad"} title={progress.accepted ? undefined : progress.reason}><i />{progress.accepted ? "konvergen" : `ditolak: ${progress.reason}`}</em>
                  </div>
                  <ConvergenceChart eta={progress.eta} tol={params.tolRes} />
                </div>
                <div className="ro-steps-h"><span>Langkah terakhir<RoI k="steps" on={infoKey === "steps"} onI={toggleInfo} /></span></div>
                <ol className="ro-steps" aria-label="Langkah terakhir">
                  {[...recent].reverse().map((r) => (
                    <li key={r.step} className={r.accepted ? "ok" : "bad"}>
                      <i aria-hidden="true">{r.accepted ? "✓" : "✕"}</i>
                      <span>#{r.step}</span>
                      <span>t {num(r.t, 2)}</span>
                      <span>dt {num(r.dt, r.dt < 0.1 ? 4 : 2)}</span>
                      <span>{r.iter} iter</span>
                      <em>η<sub className="sym-sub">r</sub> {sci(r.eta[r.eta.length - 1])}</em>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </div>
        ) : (
          <div className="ro-live ro-wait">{done ? "Rincian langkah tidak tersedia untuk run ini." : "Menunggu langkah waktu pertama..."}</div>
        )}
      </div>
      {infoKey && RUN_BY_KEY[infoKey] ? (
        <InfoDrawer entry={RUN_BY_KEY[infoKey]} entries={RUN_INFO} params={params} onClose={closeInfo} onGo={goInfo} liveText={liveText} className="on-top" />
      ) : null}
    </div>
  );
}
