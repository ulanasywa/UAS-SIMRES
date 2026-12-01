import React, { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { defaultParams, type SimParams, type SimResult } from "./types";
import Heatmap from "./components/Heatmap";
import Reservoir3D from "./components/Reservoir3D";
import JacobianCanvas from "./components/JacobianCanvas";
import SaturationDiagnostic from "./components/SaturationDiagnostic";
import { gradientCss } from "./components/colors";
import {
  NumericCharts,
  PressureChart,
  ProductionChart,
  ProfileChart,
} from "./components/Charts";

type Tab = "3d" | "maps" | "production" | "numeric" | "jacobian" | "log";
type Prop3D = "p" | "dp" | "so" | "sw" | "sg" | "dso";

const nf = (v: number, d = 0) =>
  Number.isFinite(v)
    ? v.toLocaleString("id-ID", { minimumFractionDigits: d, maximumFractionDigits: d })
    : "-";
const sci = (v: number) => (Number.isFinite(v) ? v.toExponential(2) : "-");
const wellTypeLabel = (t: string) =>
  t === "water_injector" ? "Injektor air" : t === "gas_injector" ? "Injektor gas" : "Produser oil";
const wellColor = (t: string) =>
  t === "water_injector" ? "#38bdf8" : t === "gas_injector" ? "#34d399" : "#f43f5e";

function rangeOf(values: number[]): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of values) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return [lo, hi];
}

function expandRange([lo, hi]: [number, number], minSpan: number): [number, number] {
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return [0, 1];
  if (hi - lo >= minSpan) return [lo, hi];
  const mid = 0.5 * (lo + hi);
  return [mid - minSpan / 2, mid + minSpan / 2];
}

function useAnimatedNumber(target: number, duration = 850): number {
  const [val, setVal] = useState(0);
  const current = useRef(0);
  useEffect(() => {
    let raf = 0;
    const from = current.current;
    const t0 = performance.now();
    const tick = (now: number) => {
      const k = Math.min(1, (now - t0) / duration);
      const e = 1 - Math.pow(1 - k, 3);
      const v = from + (target - from) * e;
      current.current = v;
      setVal(v);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration]);
  return val;
}

function Stat({
  label,
  value,
  format,
  unit,
  note,
  accent,
  delay = 0,
  duration = 850,
}: {
  label: string;
  value: number;
  format: (v: number) => string;
  unit?: string;
  note?: string;
  accent?: string;
  delay?: number;
  duration?: number;
}) {
  const shown = useAnimatedNumber(value, duration);
  return (
    <div className="stat" style={{ animationDelay: `${delay}ms` }}>
      <div className="stat-label">{label}</div>
      <div className="stat-value" style={accent ? { color: accent } : undefined}>
        {format(shown)}
        {unit ? <span className="stat-unit"> {unit}</span> : null}
      </div>
      {note ? <div className="stat-note">{note}</div> : null}
    </div>
  );
}

function PlaybackBar({
  times,
  index,
  setIndex,
  playing,
  setPlaying,
  speed,
  setSpeed,
  compact = false,
}: {
  times: number[];
  index: number;
  setIndex: (i: number) => void;
  playing: boolean;
  setPlaying: (v: boolean) => void;
  speed: number;
  setSpeed: (v: number) => void;
  compact?: boolean;
}) {
  const nearest = (t: number) =>
    times.reduce((best, v, i) => (Math.abs(v - t) < Math.abs(times[best] - t) ? i : best), 0);
  const jump = (t: number) => {
    setPlaying(false);
    setIndex(nearest(t));
  };
  return (
    <div className={"card playbar" + (compact ? " compact" : "")}>
      <button
        className={"play-btn" + (playing ? " on" : "")}
        onClick={() => {
          if (!playing && index >= times.length - 1) setIndex(0);
          setPlaying(!playing);
        }}
        title={playing ? "Jeda animasi" : "Putar animasi"}
        type="button"
      >
        {playing ? (
          <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
            <path d="M7 5h4v14H7zM13 5h4v14h-4z" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
            <path d="M8 5v14l11-7z" />
          </svg>
        )}
      </button>
      <div className="play-time">
        <span className="play-label">t</span>
        <b>{nf(times[index] ?? 0, 2)}</b>
        <span className="muted">hari</span>
        <span className="muted">· step {index} / {times.length - 1}</span>
      </div>
      <input
        className="slider play-slider"
        type="range"
        min={0}
        max={Math.max(0, times.length - 1)}
        value={index}
        onChange={(e) => {
          setPlaying(false);
          setIndex(Number(e.target.value));
        }}
      />
      <div className="speed">
        {[0.5, 1, 2, 4].map((s) => (
          <button
            key={s}
            className={speed === s ? "active" : ""}
            onClick={() => setSpeed(s)}
            type="button"
          >
            {s}×
          </button>
        ))}
      </div>
      <div className="chips">
        <button onClick={() => jump(0)}>Awal</button>
        <button onClick={() => jump(30)}>30</button>
        <button onClick={() => jump(90)}>90</button>
        <button onClick={() => jump(times[times.length - 1] ?? 0)}>Akhir</button>
      </div>
    </div>
  );
}

export default function App() {
  const [params, setParams] = useState<SimParams>(defaultParams);
  const [result, setResult] = useState<SimResult | null>(null);
  const [lastParams, setLastParams] = useState<SimParams>(defaultParams);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("3d");
  const [snap, setSnap] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [prop3d, setProp3d] = useState<Prop3D>("p");
  const [jacMode, setJacMode] = useState<"heat" | "spy">("heat");
  const [thickness, setThickness] = useState(1.8);
  const [autoRotate, setAutoRotate] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const booted = useRef(false);
  const sideRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLElement>(null);

  async function run(p: SimParams) {
    setRunning(true);
    setError(null);
    try {
      const res = await invoke<SimResult>("run_simulation", { params: p });
      setLastParams(p);
      setResult(res);
    } catch (e) {
      setError(typeof e === "string" ? e : JSON.stringify(e));
    } finally {
      setRunning(false);
    }
  }

  useEffect(() => {
    if ("scrollRestoration" in history) history.scrollRestoration = "manual";
    if (!booted.current) {
      booted.current = true;
      sideRef.current?.scrollTo(0, 0);
      mainRef.current?.scrollTo(0, 0);
      void run(defaultParams);
    }
  }, []);

  useEffect(() => {
    if (result) {
      sideRef.current?.scrollTo(0, 0);
      mainRef.current?.scrollTo(0, 0);
      setSnap(result.times.length - 1);
      setPlaying(false);
    }
  }, [result]);

  useEffect(() => {
    if (!result || !playing) return;
    if (snap >= result.times.length - 1) {
      setPlaying(false);
      return;
    }
    const id = window.setTimeout(() => {
      setSnap((s) => Math.min(result.times.length - 1, s + 1));
    }, 520 / speed);
    return () => window.clearTimeout(id);
  }, [result, playing, speed, snap]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
      if (!result) return;
      if (e.code === "Space") {
        e.preventDefault();
        setPlaying((p) => !p);
      } else if (e.code === "ArrowRight") {
        e.preventDefault();
        setPlaying(false);
        setSnap((s) => Math.min(result.times.length - 1, s + 1));
      } else if (e.code === "ArrowLeft") {
        e.preventDefault();
        setPlaying(false);
        setSnap((s) => Math.max(0, s - 1));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [result]);

  const nt = result?.times.length ?? 1;
  const si = Math.min(Math.max(snap, 0), nt - 1);
  const n = result ? result.nx * result.ny : 0;
  const base = si * n;
  const well = result ? (lastParams.wellI - 1) + result.nx * (lastParams.wellJ - 1) : 0;
  const well2Index = result && lastParams.well2Enabled
    ? (lastParams.well2I - 1) + result.nx * (lastParams.well2J - 1)
    : null;

  const pv = result ? result.p.slice(base, base + n) : [];
  const swv = result ? result.sw.slice(base, base + n) : [];
  const sgv = result ? result.sg.slice(base, base + n) : [];
  const sov = swv.map((v, i) => 1 - v - sgv[i]);
  const pRange = rangeOf(pv);
  // Skala saturasi memakai rentang seluruh run, bukan per snapshot,
  // supaya animasi tidak melompat dan noise Sw 1e-5 tidak jadi hotspot.
  const allSo = result ? result.sw.map((v, i) => 1 - v - result.sg[i]) : [];
  const soScale = expandRange(rangeOf(allSo), 0.04);
  const swScale = expandRange(result ? rangeOf(result.sw) : [0, 1], 0.02);
  const sgScale = expandRange(result ? rangeOf(result.sg) : [0, 1], 0.02);
  const soInit = 0.70;
  const dsov = sov.map((v) => v - soInit);
  const dsoScale = expandRange([soScale[0] - soInit, 0.0], 0.02);
  const p0 = lastParams.p0Psia;
  const dpv = pv.map((v) => v - p0);
  const dpAll = result ? result.p.map((v) => v - p0) : [];
  const dpScale = expandRange(rangeOf(dpAll), 1.0);

  const p3 = {
    p: { values: pv, scale: pRange, data: pRange, label: "Tekanan", unit: "psia", digits: 1, palette: "p" },
    dp: { values: dpv, scale: dpScale, data: rangeOf(dpv), label: "Δp", unit: "psi", digits: 1, palette: "dp" },
    so: { values: sov, scale: soScale, data: rangeOf(sov), label: "Saturasi oil", unit: "-", digits: 4, palette: "so" },
    sw: { values: swv, scale: swScale, data: rangeOf(swv), label: "Saturasi air", unit: "-", digits: 5, palette: "sw" },
    sg: { values: sgv, scale: sgScale, data: rangeOf(sgv), label: "Saturasi gas", unit: "-", digits: 4, palette: "sg" },
    dso: { values: dsov, scale: dsoScale, data: rangeOf(dsov), label: "ΔSo", unit: "-", digits: 3, palette: "dso" },
  }[prop3d];

  const moveWell = (idx: number) => {
    if (!result) return;
    const wi = (idx % result.nx) + 1;
    const wj = Math.floor(idx / result.nx) + 1;
    setParams((p) => ({ ...p, wellI: wi, wellJ: wj }));
  };

  const applyWaterflood = () => {
    const p: SimParams = {
      ...params,
      relpermMode: "corey",
      nx: 5,
      ny: 5,
      dxFt: 200,
      dyFt: 200,
      wellI: 4,
      wellJ: 4,
      wellType: "oil_producer",
      wellRate: 100,
      wellControl: "rate",
      well2Enabled: true,
      well2I: 2,
      well2J: 2,
      well2Name: "Injektor-1",
      well2Type: "water_injector",
      well2Rate: 100,
      well2Control: "rate",
      tEndDay: 180,
    };
    setParams(p);
    void run(p);
  };

  const applyBhpFlood = () => {
    const p: SimParams = {
      ...params,
      relpermMode: "corey",
      nx: 5,
      ny: 5,
      dxFt: 200,
      dyFt: 200,
      wellI: 4,
      wellJ: 4,
      wellType: "oil_producer",
      wellRate: 100,
      wellControl: "bhp",
      wellBhp: 2900,
      well2Enabled: true,
      well2I: 2,
      well2J: 2,
      well2Name: "Injektor-1",
      well2Type: "water_injector",
      well2Rate: 100,
      well2Control: "bhp",
      well2Bhp: 3200,
      tEndDay: 180,
    };
    setParams(p);
    void run(p);
  };

  const setNum = (field: keyof SimParams) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = Number(e.target.value);
    if (Number.isFinite(v)) setParams((p) => ({ ...p, [field]: v }));
  };

  const grid = (nx: number, ny: number) =>
    setParams((p) => ({ ...p, nx, ny, wellI: Math.floor(nx / 2) + 1, wellJ: Math.floor(ny / 2) + 1 }));

  const wellValue = p3.values[well] ?? 0;
  const avgValue = p3.values.length
    ? p3.values.reduce((a, b) => a + b, 0) / p3.values.length
    : 0;
  const rfOil = result ? (100 * result.summary.finalNpOStb) / result.summary.oipStb : 0;
  const domainX = result ? result.nx * lastParams.dxFt : 0;
  const domainY = result ? result.ny * lastParams.dyFt : 0;
  const wellI = result ? (well % result.nx) + 1 : 0;
  const wellJ = result ? Math.floor(well / result.nx) + 1 : 0;
  const wellRateUnit = params.wellType === "gas_injector" ? "scf/hari" : "STB/hari";
  const paramBlock = (params.wellI - 1) + params.nx * (params.wellJ - 1) + 1;
  const wellXft = result ? (wellI - 0.5) * lastParams.dxFt : 0;
  const wellYft = result ? (wellJ - 0.5) * lastParams.dyFt : 0;
  const soWell = sov[well] ?? 0;
  const soEdge = sov[0] ?? 0;
  const dsoWell = dsov[well] ?? 0;
  const dsoEdge = dsov[0] ?? 0;

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.7">
              <path d="M12 3c3.5 4.2 6 7.2 6 10a6 6 0 1 1-12 0c0-2.8 2.5-5.8 6-10Z" />
              <path d="M9 13.5c0 1.9 1.3 3.2 3 3.4" />
            </svg>
          </div>
          <div>
            <div className="brand-title">SimRes 2D</div>
            <div className="brand-sub">Black oil tiga fasa</div>
          </div>
        </div>

        <div className="side-scroll" ref={sideRef}>
          <section className="side-section">
            <h2>Model</h2>
            <label className="field-label">Ukuran grid</label>
            <div className="segmented">
              <button className={params.nx === 5 ? "active" : ""} onClick={() => grid(5, 5)} type="button">5 × 5</button>
              <button className={params.nx === 25 ? "active" : ""} onClick={() => grid(25, 25)} type="button">25 × 25</button>
            </div>


            <label className="field-label">Tekanan awal (psia)</label>
            <input className="field" type="number" step={50} value={params.p0Psia} onChange={setNum("p0Psia")} />

            <label className="field-label">Waktu simulasi (hari)</label>
            <input className="field" type="number" step={10} value={params.tEndDay} onChange={setNum("tEndDay")} />
            <div className="chips time-presets">
              {[180, 365, 730].map((t) => (
                <button key={t} className={params.tEndDay === t ? "active" : ""} onClick={() => setParams((p) => ({ ...p, tEndDay: t }))} type="button">
                  {t}{t === 180 ? " (PRD)" : ""}
                </button>
              ))}
            </div>
            <p className="tiny">180 hari = base case PRD. 365 atau 730 hari untuk melihat drainage yang lebih jelas.</p>

            <label className="field-label">Kecepatan animasi</label>
            <div className="segmented speed-seg">
              {[0.5, 1, 2, 4].map((s) => (
                <button key={s} className={speed === s ? "active" : ""} onClick={() => setSpeed(s)} type="button">{s}×</button>
              ))}
            </div>

          </section>

          <section className="side-section">
            <h2>Data tetap</h2>
            <div className="kv">
              <span>Δx = Δy</span><b>200 ft</b>
              <span>Ketebalan h</span><b>50 ft</b>
              <span>Porositas</span><b>0,20</b>
              <span>Permeabilitas</span><b>100 mD</b>
              <span>Kompresibilitas</span><b>3 × 10⁻⁶ psi⁻¹</b>
              <span>Saturasi awal</span><b>Sw 0,25 · Sg 0,05</b>
              <span>Batas</span><b>No-flow</b>
              <span>Sumur</span><b>{params.wellName} · {wellTypeLabel(params.wellType)}</b>
              <span>Posisi</span><b>({params.wellI}, {params.wellJ}) · blok {paramBlock}</b>
            </div>
            <p className="tiny">
              PVT dan kurva kr dari sheet PVT dan ROCK <i>ressim_NewClass.xlsm</i>,
              geometri dan kontrol dari PRD TM6110 Kelompok 5.
            </p>
          </section>

          {result ? (
            <section className="side-section">
              <h2>Inventori awal</h2>
              <div className="kv">
                <span>OIP</span><b>{nf(result.summary.oipStb)} STB</b>
                <span>WIP</span><b>{nf(result.summary.wipStb)} STB</b>
                <span>GIP</span><b>{nf(result.summary.gipScf / 1e8, 3)} × 10⁸ scf</b>
                <span>PV awal</span><b>{nf(result.summary.pv0Rb)} rb</b>
                <span>RF oil</span><b>{nf((100 * result.summary.finalNpOStb) / result.summary.oipStb, 2)} %</b>
              </div>
            </section>
          ) : null}
        </div>

        <div className="run-dock">
          <button className="run-btn" onClick={() => run(params)} disabled={running} type="button">
            {running ? (<><span className="spinner" /> Menjalankan...</>) : (
              <><svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>Jalankan simulasi</>
            )}
          </button>
        </div>

        <div className="sidebar-foot">
          <span className={"dot " + (playing ? "live" : "ok")} />
          Tauri 2 · React · Rust · Three.js
        </div>
      </aside>

      <main className="main" ref={mainRef}>
        <header className="topbar">
          <div>
            <h1>{result ? `Base case ${result.nx} × ${result.ny}` : "Simulator Reservoir"}</h1>
            <p>Fully implicit · {nf(domainX)} × {nf(domainY)} ft · backward Euler · Newton-Raphson</p>
          </div>
          <div className="topbar-badges">
            {result ? (
              <>
                <span className={"badge " + (result.converged ? "good" : "bad")}>
                  {result.converged ? "Konvergen" : "Belum konvergen"}
                </span>
                <span className="badge">{result.summary.acceptedSteps} step</span>
                <span className="badge">{nf(result.elapsedMs / 1000, 2)} s</span>
                <span className="badge">{lastParams.wellName} · {wellTypeLabel(lastParams.wellType)} · {lastParams.wellControl === "bhp" ? `BHP ${nf(lastParams.wellBhp, 0)}` : `Rate ${nf(lastParams.wellRate, 0)}`}</span>
                {lastParams.well2Enabled ? (
                  <span className="badge">{lastParams.well2Name} · {wellTypeLabel(lastParams.well2Type)}</span>
                ) : null}
                {playing ? <span className="badge live"><span className="live-dot" /> Animasi</span> : null}
              </>
            ) : (
              <span className="badge">menunggu run</span>
            )}
          </div>
        </header>

        {error ? <div className="alert"><b>Simulasi gagal.</b> {error}</div> : null}

        <div className="card well-bar">
          <div className="well-bar-head">
            <span className="well-bar-title">Sumur</span>
            <div className="well-bar-tools">
              <div className="prop-switch kr-switch">
                <button className={params.relpermMode === "base" ? "active" : ""}
                  onClick={() => setParams((p) => ({ ...p, relpermMode: "base" }))} type="button">Kr XLSM</button>
                <button className={params.relpermMode === "corey" ? "active" : ""}
                  onClick={() => setParams((p) => ({ ...p, relpermMode: "corey" }))} type="button">Kr Corey</button>
              </div>
              <button className="preset-btn" onClick={applyWaterflood} type="button">Waterflood</button>
              <button className="preset-btn" onClick={applyBhpFlood} type="button">BHP flood</button>
              <span className="muted">rate / BHP · blok {paramBlock}</span>
            </div>
          </div>
          <div className="well-bar-fields">
            <label className="wb-field">Nama
              <input className="field" value={params.wellName}
                onChange={(e) => setParams((p) => ({ ...p, wellName: e.target.value }))} />
            </label>
            <label className="wb-field">Tipe
              <select className="field" value={params.wellType}
                onChange={(e) => {
                  const t = e.target.value as SimParams["wellType"];
                  setParams((p) => ({ ...p, wellType: t, wellRate: t === "gas_injector" ? 100000 : 100 }));
                }}>
                <option value="oil_producer">Produser oil</option>
                <option value="water_injector">Injektor air</option>
                <option value="gas_injector">Injektor gas</option>
              </select>
            </label>
            <label className="wb-field">Laju ({wellRateUnit})
              <input className="field" type="number" min={0} step={params.wellType === "gas_injector" ? 10000 : 10}
                value={params.wellRate}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v)) setParams((p) => ({ ...p, wellRate: Math.max(0, v) }));
                }} />
            </label>
            <label className="wb-field">Posisi i
              <input className="field" type="number" min={1} max={params.nx} value={params.wellI}
                onChange={(e) => {
                  const v = Math.round(Number(e.target.value));
                  if (Number.isFinite(v)) setParams((p) => ({ ...p, wellI: Math.max(1, Math.min(p.nx, v)) }));
                }} />
            </label>
            <label className="wb-field">Posisi j
              <input className="field" type="number" min={1} max={params.ny} value={params.wellJ}
                onChange={(e) => {
                  const v = Math.round(Number(e.target.value));
                  if (Number.isFinite(v)) setParams((p) => ({ ...p, wellJ: Math.max(1, Math.min(p.ny, v)) }));
                }} />
            </label>
            <label className="wb-field">Kontrol
              <select className="field" value={params.wellControl}
                onChange={(e) => setParams((p) => ({ ...p, wellControl: e.target.value as "rate" | "bhp" }))}>
                <option value="rate">Rate</option>
                <option value="bhp">BHP</option>
              </select>
            </label>
            <label className="wb-field">BHP (psia)
              <input className="field" type="number" min={15} step={50} value={params.wellBhp}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v)) setParams((p) => ({ ...p, wellBhp: v }));
                }} />
            </label>
          </div>

          <div className="well2-head">
            <label className="toggle">
              <input type="checkbox" checked={params.well2Enabled}
                onChange={(e) => setParams((p) => ({ ...p, well2Enabled: e.target.checked }))} />
              <span /> Sumur kedua
            </label>
            <span className="muted">
              {params.well2Enabled
                ? `${params.well2Name} · ${wellTypeLabel(params.well2Type)} · blok ${(params.well2I - 1) + params.nx * (params.well2J - 1) + 1}`
                : "nonaktif"}
            </span>
          </div>
          {params.well2Enabled ? (
            <div className="well-bar-fields second">
              <label className="wb-field">Nama
                <input className="field" value={params.well2Name}
                  onChange={(e) => setParams((p) => ({ ...p, well2Name: e.target.value }))} />
              </label>
              <label className="wb-field">Tipe
                <select className="field" value={params.well2Type}
                  onChange={(e) => {
                    const t = e.target.value as SimParams["wellType"];
                    setParams((p) => ({ ...p, well2Type: t, well2Rate: t === "gas_injector" ? 100000 : 100 }));
                  }}>
                  <option value="oil_producer">Produser oil</option>
                  <option value="water_injector">Injektor air</option>
                  <option value="gas_injector">Injektor gas</option>
                </select>
              </label>
              <label className="wb-field">Laju ({params.well2Type === "gas_injector" ? "scf/hari" : "STB/hari"})
                <input className="field" type="number" min={0} step={params.well2Type === "gas_injector" ? 10000 : 10}
                  value={params.well2Rate}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v)) setParams((p) => ({ ...p, well2Rate: Math.max(0, v) }));
                  }} />
              </label>
              <label className="wb-field">Posisi i
                <input className="field" type="number" min={1} max={params.nx} value={params.well2I}
                  onChange={(e) => {
                    const v = Math.round(Number(e.target.value));
                    if (Number.isFinite(v)) setParams((p) => ({ ...p, well2I: Math.max(1, Math.min(p.nx, v)) }));
                  }} />
              </label>
              <label className="wb-field">Posisi j
                <input className="field" type="number" min={1} max={params.ny} value={params.well2J}
                  onChange={(e) => {
                    const v = Math.round(Number(e.target.value));
                    if (Number.isFinite(v)) setParams((p) => ({ ...p, well2J: Math.max(1, Math.min(p.ny, v)) }));
                  }} />
              </label>
              <label className="wb-field">Kontrol
                <select className="field" value={params.well2Control}
                  onChange={(e) => setParams((p) => ({ ...p, well2Control: e.target.value as "rate" | "bhp" }))}>
                  <option value="rate">Rate</option>
                  <option value="bhp">BHP</option>
                </select>
              </label>
              <label className="wb-field">BHP (psia)
                <input className="field" type="number" min={15} step={50} value={params.well2Bhp}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v)) setParams((p) => ({ ...p, well2Bhp: v }));
                  }} />
              </label>
            </div>
          ) : null}
        </div>

        {result ? (
          <>
            <section className="stats-row">
              <Stat label="Tekanan blok sumur" value={result.summary.finalPWell} format={(v) => nf(v, 1)} unit="psia"
                note={`turun ${nf(params.p0Psia - result.summary.finalPWell, 1)} psi`} accent="#22d3ee" delay={0} />
              <Stat label="Tekanan rata-rata" value={result.summary.finalPAvg} format={(v) => nf(v, 1)} unit="psia"
                note="akhir simulasi" delay={60} />
              <Stat
                label={lastParams.wellType === "water_injector" ? "Injeksi air" : lastParams.wellType === "gas_injector" ? "Injeksi gas" : "Produksi oil"}
                value={
                  lastParams.wellType === "water_injector" ? -(result.history[result.history.length - 1].npWStb)
                    : lastParams.wellType === "gas_injector" ? -(result.history[result.history.length - 1].npGScf) / 1e6
                      : result.history[result.history.length - 1].npOStb
                }
                format={(v) => nf(v, lastParams.wellType === "gas_injector" ? 2 : 0)}
                unit={lastParams.wellType === "gas_injector" ? "MMscf" : "STB"}
                note={lastParams.wellType === "oil_producer" ? (lastParams.wellControl === "bhp" ? "kontrol BHP" : "laju tetap") : "kumulatif injeksi"}
                accent={lastParams.wellType === "water_injector" ? "#38bdf8" : lastParams.wellType === "gas_injector" ? "#34d399" : "#34d399"}
                delay={120} />
              <Stat
                label={lastParams.wellType === "oil_producer" ? "Produksi gas" : "Produksi oil"}
                value={lastParams.wellType === "oil_producer" ? result.history[result.history.length - 1].npGScf / 1e6 : result.history[result.history.length - 1].npOStb}
                format={(v) => nf(v, lastParams.wellType === "oil_producer" ? 2 : 0)}
                unit={lastParams.wellType === "oil_producer" ? "MMscf" : "STB"}
                note={lastParams.wellType === "oil_producer" ? "terlarut dalam oil" : "tidak ada produksi oil"}
                accent="#a78bfa" delay={180} />
              <Stat label="Newton rata-rata" value={result.summary.meanNewtonIter} format={(v) => nf(v, 1)} unit="iterasi"
                note={`${result.summary.rejectedSteps} step ditolak`} delay={240} />
              <Stat label="Galat neraca massa"
                value={Math.max(result.summary.maxEOPct, result.summary.maxEWPct, result.summary.maxEGPct)}
                format={sci} unit="%" note={`eta_r maks ${sci(result.summary.maxEtaR)}`} accent="#f59e0b" delay={300} />
            </section>

            <nav className="tabs">
              <button className={tab === "3d" ? "active" : ""} onClick={() => setTab("3d")}>3D</button>
              <button className={tab === "maps" ? "active" : ""} onClick={() => setTab("maps")}>Peta & profil</button>
              <button className={tab === "production" ? "active" : ""} onClick={() => setTab("production")}>Laju & kumulatif</button>
              <button className={tab === "numeric" ? "active" : ""} onClick={() => setTab("numeric")}>Numerik</button>
              <button className={tab === "jacobian" ? "active" : ""} onClick={() => setTab("jacobian")}>Jacobian</button>
              <button className={tab === "log" ? "active" : ""} onClick={() => setTab("log")}>Log step</button>
            </nav>

            {tab === "3d" ? (
              <div className="tab-panel" key="3d">
                <PlaybackBar times={result.times} index={si} setIndex={setSnap}
                  playing={playing} setPlaying={setPlaying} speed={speed} setSpeed={setSpeed} compact />

                <div className="card three-card">
                  <div className="three-top">
                    <div className="prop-switch">
                      {(["p", "dp", "so", "sw", "sg", "dso"] as Prop3D[]).map((k) => (
                        <button key={k} className={prop3d === k ? "active" : ""} onClick={() => setProp3d(k)} type="button">
                          {k === "p" ? "p" : k === "dp" ? "Δp" : k === "so" ? "So" : k === "sw" ? "Sw" : k === "sg" ? "Sg" : "ΔSo"}
                        </button>
                      ))}
                    </div>
                    <div className="three-tools">
                      <label className="toggle"><input type="checkbox" checked={autoRotate}
                        onChange={(e) => setAutoRotate(e.target.checked)} /><span /> Orbit otomatis</label>
                      <label className="toggle"><input type="checkbox" checked={showGrid}
                        onChange={(e) => setShowGrid(e.target.checked)} /><span /> Grid sel</label>
                      <label className="zscale">Tebal visual
                        <input type="range" min={0.5} max={2} step={0.1} value={thickness}
                          onChange={(e) => setThickness(Number(e.target.value))} />
                      </label>
                    </div>
                  </div>

                  <div className="three-grid-label">
                    Grid {result.nx} × {result.ny} · {result.nx * result.ny} sel · {lastParams.wellName} ({wellTypeLabel(lastParams.wellType)}) sel ({wellI},{wellJ}) blok {well + 1}{lastParams.well2Enabled ? ` + ${lastParams.well2Name} (${wellTypeLabel(lastParams.well2Type)}) sel (${lastParams.well2I},${lastParams.well2J})` : ""}
                  </div>
                  <Reservoir3D key={`${result.nx}x${result.ny}-${well}-${lastParams.wellType}-${well2Index}-${lastParams.well2Type}`} values={p3.values} nx={result.nx} ny={result.ny}
                    min={p3.scale[0]} max={p3.scale[1]} palette={p3.palette} wellIndex={well}
                    wellType={lastParams.wellType} well2Index={well2Index} well2Type={lastParams.well2Type}
                    thicknessScale={thickness} autoRotate={autoRotate} showGrid={showGrid} />

                  <div className="three-legend">
                    <span>{nf(p3.scale[0], p3.digits)}</span>
                    <div className="colorbar-bar" style={{ background: gradientCss(p3.palette) }} />
                    <span>{nf(p3.scale[1], p3.digits)}</span>
                    <span className="legend-tag">
                      {p3.label} · {prop3d === "p" ? "skala per snapshot" : prop3d === "dso" ? "So(t) - 0.70, skala run" : prop3d === "dp" ? "p(t) - p0, skala run" : "skala run"} · {nf(domainX)} × {nf(domainY)} × {nf(lastParams.hFt)} ft
                    </span>
                  </div>
                  {prop3d === "p" ? (
                    <div className="note-inline">
                      Skala tekanan per snapshot menonjolkan cone di sumur. Penurunan total reservoir sekitar
                      {" "}{nf(p0 - result.summary.finalPAvg, 1)} psi tidak terlihat di skala ini;
                      {" "}pilih Δp untuk melihat seluruh blok berubah.
                    </div>
                  ) : null}
                  {prop3d === "dp" ? (
                    <div className="note-inline">
                      Δp = p(t) - {nf(p0, 0)} psia. Seluruh blok turun sekitar {nf(p0 - avgValue, 1)} psi;
                      blok sumur turun sekitar {nf(p0 - pv[well], 1)} psi. Ini yang membuat semua sel berubah warna,
                      bukan hanya sel sumur.
                    </div>
                  ) : null}
                  {prop3d === "so" || prop3d === "dso" ? (
                    <div className="note-inline">
                      RF oil baru {nf(rfOil, 2)}% OIP. {prop3d === "dso" ? `ΔSo blok sumur ${nf(dsoWell, 3)}, tepi ${nf(dsoEdge, 3)}.` : `So blok sumur ${nf(soWell, 3)}, tepi ${nf(soEdge, 3)}; ΔSo ${nf(soWell - soInit, 3)} vs ${nf(soEdge - soInit, 3)}.`}
                      {" "}Perubahan kecil karena produksi total hanya {nf(result.summary.finalNpOStb)} STB.
                    </div>
                  ) : null}
                  {prop3d === "sw" ? (
                    <div className="note-inline">
                      Sw nyaris seragam karena tabel SWOF dari xlsm memberi k<sub>rw</sub> = 0 untuk
                      Sw &lt; 1, sehingga air tidak mengalir.
                    </div>
                  ) : null}
                  {prop3d === "sg" ? (
                    <div className="note-inline">
                      Gas bebas terbentuk dari penurunan R<sub>so</sub> dan menumpuk di blok sumur;
                      free gas tidak diproduksi pada model sumur ini.
                    </div>
                  ) : null}
                </div>

                <div className="three-stats">
                  <Stat label="Nilai di sumur" value={wellValue} format={(v) => nf(v, p3.digits)} unit={p3.unit}
                    note="blok tengah" accent="#f43f5e" duration={320} />
                  <Stat label="Rata-rata bidang" value={avgValue} format={(v) => nf(v, p3.digits)} unit={p3.unit}
                    note={p3.label} duration={320} />
                  <Stat label="Minimum aktual" value={p3.data[0]} format={(v) => nf(v, p3.digits)} unit={p3.unit}
                    note={`snapshot t = ${nf(result.times[si], 1)} hari`} duration={320} />
                  <Stat label="Maksimum aktual" value={p3.data[1]} format={(v) => nf(v, p3.digits)} unit={p3.unit}
                    note="nilai data, bukan batas warna" accent="#fbbf24" duration={320} />
                </div>
              </div>
            ) : null}

            {tab === "maps" ? (
              <div className="tab-panel" key="maps">
                <PlaybackBar times={result.times} index={si} setIndex={setSnap}
                  playing={playing} setPlaying={setPlaying} speed={speed} setSpeed={setSpeed} />

                <div className="snap-meta card snap-strip">
                  <span>p sumur {nf(pv[well] ?? 0, 1)} psia</span>
                  <span>p rata-rata {nf(pv.reduce((a, b) => a + b, 0) / Math.max(1, n), 1)} psia</span>
                  <span>So rata-rata {nf(sov.reduce((a, b) => a + b, 0) / Math.max(1, n), 4)}</span>
                  <span>Sw rata-rata {nf(swv.reduce((a, b) => a + b, 0) / Math.max(1, n), 5)}</span>
                  <span>Sg rata-rata {nf(sgv.reduce((a, b) => a + b, 0) / Math.max(1, n), 4)}</span>
                </div>
                <div className="note-inline">Klik sel pada peta untuk memindahkan sumur, lalu klik Jalankan simulasi.</div>

                <div className="maps-grid">
                  <div className="card map-card">
                    <div className="card-head"><h3>Tekanan</h3><span className="muted">psia</span></div>
                    <Heatmap values={pv} nx={result.nx} ny={result.ny} min={pRange[0]} max={pRange[1]}
                      palette="p" wellIndex={well} wellColor={wellColor(lastParams.wellType)} well2Index={well2Index} well2Color={wellColor(lastParams.well2Type)} onCellClick={moveWell} digits={1} unit="psia" />
                  </div>
                  <div className="card map-card">
                    <div className="card-head"><h3>Saturasi oil</h3><span className="muted">fraksi</span></div>
                    <Heatmap values={sov} nx={result.nx} ny={result.ny} min={soScale[0]} max={soScale[1]}
                      palette="so" wellIndex={well} wellColor={wellColor(lastParams.wellType)} well2Index={well2Index} well2Color={wellColor(lastParams.well2Type)} onCellClick={moveWell} digits={4} />
                  </div>
                  <div className="card map-card">
                    <div className="card-head"><h3>Saturasi air</h3><span className="muted">fraksi</span></div>
                    <Heatmap values={swv} nx={result.nx} ny={result.ny} min={swScale[0]} max={swScale[1]}
                      palette="sw" wellIndex={well} wellColor={wellColor(lastParams.wellType)} well2Index={well2Index} well2Color={wellColor(lastParams.well2Type)} onCellClick={moveWell} digits={5} />
                    <div className="note-inline">Air immobile: k<sub>rw</sub> = 0 pada tabel SWOF xlsm.</div>
                  </div>
                  <div className="card map-card">
                    <div className="card-head"><h3>Saturasi gas</h3><span className="muted">fraksi</span></div>
                    <Heatmap values={sgv} nx={result.nx} ny={result.ny} min={sgScale[0]} max={sgScale[1]}
                      palette="sg" wellIndex={well} wellColor={wellColor(lastParams.wellType)} well2Index={well2Index} well2Color={wellColor(lastParams.well2Type)} onCellClick={moveWell} digits={4} />
                    <div className="note-inline">Gas bebas menumpuk di blok sumur; free gas tidak diproduksi.</div>
                  </div>
                </div>

                <div className="card">
                  <div className="card-head"><h3>Profil tekanan baris sumur</h3>
                    <span className="muted">t = {nf(result.times[si], 1)} hari · sumur di x = {nf((Math.floor(result.nx / 2) + 0.5) * lastParams.dxFt)} ft</span></div>
                  <ProfileChart values={pv.slice(Math.floor(result.ny / 2) * result.nx,
                    (Math.floor(result.ny / 2) + 1) * result.nx)} nx={result.nx} dx={lastParams.dxFt} label="psia" />
                </div>
              </div>
            ) : null}

            {tab === "production" ? (
              <div className="tab-panel two-col" key="production">
                <div className="card chart-card">
                  <div className="card-head"><h3>Tekanan vs waktu</h3><span className="muted">blok sumur dan rata-rata</span></div>
                  <PressureChart history={result.history} />
                </div>
                <div className="card chart-card">
                  <div className="card-head"><h3>Produksi kumulatif</h3><span className="muted">oil dan gas</span></div>
                  <ProductionChart history={result.history} />
                  {lastParams.wellType !== "oil_producer" ? (
                    <div className="note-inline">
                      Mode injeksi: chart produksi tidak menampilkan injeksi. Lihat peta tekanan dan saturasi,
                      serta kartu {lastParams.wellType === "water_injector" ? "Injeksi air" : "Injeksi gas"} di atas.
                    </div>
                  ) : null}
                </div>
              </div>
            ) : null}

            {tab === "numeric" ? (
              <div className="tab-panel" key="numeric">
                <NumericCharts history={result.history} />
                <div className="card">
                  <div className="card-head"><h3>Ringkasan numerik</h3><span className="muted">per step diterima</span></div>
                  <div className="table-wrap">
                    <table>
                      <thead><tr><th>Step</th><th>t (hari)</th><th>dt (hari)</th><th>Iterasi</th><th>η r</th><th>Status</th><th>Alasan</th></tr></thead>
                      <tbody>
                        {result.steps.slice(-24).map((s) => (
                          <tr key={s.step}>
                            <td>{s.step}</td><td>{nf(s.tDay, 2)}</td><td>{nf(s.dtDay, 4)}</td>
                            <td>{s.newtonIter}</td><td className="mono">{sci(s.etaR)}</td>
                            <td>{s.accepted ? <span className="tag good">diterima</span> : <span className="tag bad">ditolak</span>}</td>
                            <td className="muted">{s.reason}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            ) : null}

            {tab === "jacobian" ? (
              <div className="tab-panel" key="jacobian">
                {result.jacobian ? (
                  <>
                    <div className="stats-row jac-stats">
                      <Stat label="Dimensi" value={result.jacobian.n} format={(v) => nf(v)} unit="unknown"
                        note="3N, cell-major" delay={0} />
                      <Stat label="Nonzero" value={result.jacobian.nnz} format={(v) => nf(v)}
                        note={`dari ${nf(result.jacobian.n * result.jacobian.n)}`} delay={40} />
                      <Stat label="Bandwidth" value={result.jacobian.bandwidth} format={(v) => nf(v)}
                        note="3Nx + 2" delay={80} />
                      <Stat label="max |J|" value={result.jacobian.maxAbs} format={sci}
                        note="nilai absolut terbesar" delay={120} />
                      <Stat label="eta transpose" value={result.jacobian.etaT} format={(v) => nf(v, 3)}
                        note="diagnostik, bukan nol" delay={160} />
                      <Stat label="eta refleksi" value={result.jacobian.etaP} format={sci}
                        note="B2 sumur tengah" delay={200} />
                    </div>

                    <div className="card">
                      <div className="card-head">
                        <h3>Matriks Jacobian {result.jacobian.n} × {result.jacobian.n}</h3>
                        <div className="prop-switch">
                          <button className={jacMode === "heat" ? "active" : ""} onClick={() => setJacMode("heat")} type="button">Heatmap</button>
                          <button className={jacMode === "spy" ? "active" : ""} onClick={() => setJacMode("spy")} type="button">Spy</button>
                        </div>
                      </div>
                      <div className="jac-wrap">
                        <JacobianCanvas values={result.jacobian.values} n={result.jacobian.n} mode={jacMode} />
                      </div>
                      <div className="note-inline">
                        Baris/kolom = [p, Sw, Sg] per blok. Heatmap memakai log10|J|, spy menunjukkan pola nonzero.
                        Garis merah adalah diagonal; garis abu-abu setiap 3 unknown (satu blok).
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="card">
                    <div className="note-inline">
                      Jacobian penuh hanya ditampilkan untuk grid dengan 300 unknown atau kurang. Grid 25 × 25
                      memiliki 1.875 unknown, jadi matriks penuh tidak dimuat ke UI. Jalankan grid 5 × 5 untuk
                      melihat matriks 75 × 75.
                    </div>
                  </div>
                )}
                <SaturationDiagnostic result={result} lastParams={lastParams} />
              </div>
            ) : null}

            {tab === "log" ? (
              <div className="tab-panel card" key="log">
                <div className="card-head"><h3>Log seluruh time step</h3>
                  <span className="muted">{result.summary.acceptedSteps} diterima · {result.summary.rejectedSteps} ditolak</span></div>
                <div className="table-wrap tall">
                  <table>
                    <thead><tr><th>Step</th><th>t (hari)</th><th>dt (hari)</th><th>Iterasi</th><th>η r</th><th>Status</th><th>Alasan</th></tr></thead>
                    <tbody>
                      {result.steps.map((s) => (
                        <tr key={s.step}>
                          <td>{s.step}</td><td>{nf(s.tDay, 2)}</td><td>{nf(s.dtDay, 4)}</td>
                          <td>{s.newtonIter}</td><td className="mono">{sci(s.etaR)}</td>
                          <td>{s.accepted ? <span className="tag good">diterima</span> : <span className="tag bad">ditolak</span>}</td>
                          <td className="muted">{s.reason}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}

            <footer className="foot">
              <span>{result.message}</span>
              <span>PVT dan kr dari xlsm · 2D satu lapisan · spasi: play/pause · ← →: step</span>
            </footer>
          </>
        ) : (
          <div className="empty">
            <div className="empty-mark">
              <svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" strokeWidth="1.4">
                <rect x="3" y="3" width="18" height="18" rx="3" /><path d="M3 9h18M9 9v12" />
              </svg>
            </div>
            <h2>{running ? "Menjalankan simulasi..." : "Belum ada hasil"}</h2>
            <p>Pilih model di panel kiri lalu tekan Jalankan simulasi.</p>
          </div>
        )}
      </main>
    </div>
  );
}
