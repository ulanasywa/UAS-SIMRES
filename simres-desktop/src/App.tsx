import React, { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { defaultParams, type SimParams, type SimProgress, type SimResult } from "./types";
import SettingsToolbar, { type PageId } from "./components/SettingsToolbar";
import Heatmap from "./components/Heatmap";
import Reservoir3D from "./components/Reservoir3D";
import SymmetryPanel from "./components/SymmetryPanel";
import JacobianCanvas from "./components/JacobianCanvas";
import { Sym } from "./components/FormKit";
import RunOverlay from "./components/RunOverlay";
import NumericIcon from "./components/NumericIcons";
import ResultHero from "./components/ResultHero";
import { pickInfo, useInfoHost } from "./components/InfoHost";
import { RESULT_INFO } from "./resultInfo";
import { useAnimatedNumber } from "./useAnimatedNumber";
import { getWells, TYPE_LABEL, rateUnit } from "./wells";
import { gradientCss } from "./components/colors";
import {
  PressureChart,
  ProductionChart,
  ProfileChart,
} from "./components/Charts";

// Kartu editor sumur di halaman Hasil disembunyikan sementara.
const SHOW_WELL_BAR = false;

type Tab = "3d" | "maps" | "pressure" | "cumulative" | "jacobian" | "symmetry";
type Prop3D = "p" | "so" | "sw" | "sg";

const nf = (v: number, d = 0) =>
  Number.isFinite(v)
    ? v.toLocaleString("id-ID", { minimumFractionDigits: d, maximumFractionDigits: d })
    : "-";
/** Pesan error dari Rust (pyengine::CANCEL_MSG) saat run dibatalkan. */
const CANCELLED_MSG = "dibatalkan";
const wellTypeLabel = (t: string) =>
  t === "water_injector" ? "Injektor air" : t === "gas_injector" ? "Injektor gas" : "Produser oil";
const wellColor = (t: string) =>
  t === "water_injector" ? "#1d4ed8" : t === "gas_injector" ? "#15803d" : "#b91c1c";

function rangeOf(values: number[]): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of values) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return [lo, hi];
}

const SCALE_HINT =
  "Skala warna mengikuti snapshot yang sedang tampil, tanpa blok sumur, supaya selisih antarblok terlihat. Skala ikut berubah saat animasi berjalan.";

function expandRange([lo, hi]: [number, number], minSpan: number): [number, number] {
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return [0, 1];
  if (hi - lo >= minSpan) return [lo, hi];
  const mid = 0.5 * (lo + hi);
  return [mid - minSpan / 2, mid + minSpan / 2];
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

const HASIL_INFO = pickInfo(RESULT_INFO, ["pw", "pa", "npo", "npg", "rf", "inj", "it", "conv", "maps", "ptime", "cum", "jac", "sym"]);

export default function App() {
  const [params, setParams] = useState<SimParams>(defaultParams);
  const [result, setResult] = useState<SimResult | null>(null);
  const [lastParams, setLastParams] = useState<SimParams>(defaultParams);
  const [running, setRunning] = useState(false);
  // lapisan proses tetap tampil setelah run selesai sampai user menekan "Selesai"
  const [showDone, setShowDone] = useState(false);
  const [progress, setProgress] = useState<SimProgress | null>(null);
  const [runParams, setRunParams] = useState<SimParams>(defaultParams);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState<PageId>("result");
  const [tab, setTab] = useState<Tab>("3d");
  const [snap, setSnap] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [prop3d, setProp3d] = useState<Prop3D>("p");
  const [mapView, setMapView] = useState<"2d" | "3d">("2d");
  const [profProp, setProfProp] = useState<"p" | "so" | "sw" | "sg">("p");
  const [thickness, setThickness] = useState(0.8);
  const [autoRotate, setAutoRotate] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const booted = useRef(false);
  const sideRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLElement>(null);

  async function run(p: SimParams, confirmDone = true) {
    setRunning(true);
    setShowDone(false);
    setRunParams(p);
    setError(null);
    setProgress(null);
    // jalannya iterasi dari mesin; bila event tidak ada (di luar Tauri atau mesin lama) overlay tetap tampil tanpa rincian
    let unlisten: (() => void) | null = null;
    try {
      // dua run bisa tumpang tindih (mis. run otomatis awal belum selesai): hanya event run terbaru yang dipakai
      let seenRun = 0;
      unlisten = await listen<SimProgress>("sim-progress", (e) => {
        const r = e.payload.run ?? 0;
        if (r < seenRun) return;
        seenRun = r;
        setProgress(e.payload);
      });
    } catch {
      unlisten = null;
    }
    try {
      // Semua sumur memakai kontrol laju (rate), default engine.
      const res = await invoke<SimResult>("run_simulation", { params: p });
      setLastParams(p);
      setResult(res);
      setShowDone(confirmDone);
    } catch (e) {
      // dibatalkan user: hasil lama dibiarkan, tidak ditampilkan sebagai error
      if (e !== CANCELLED_MSG) setError(typeof e === "string" ? e : JSON.stringify(e));
    } finally {
      unlisten?.();
      setRunning(false);
    }
  }

  const cancelRun = () => { void invoke("cancel_simulation"); };

  useEffect(() => {
    if ("scrollRestoration" in history) history.scrollRestoration = "manual";
    if (!booted.current) {
      booted.current = true;
      sideRef.current?.scrollTo(0, 0);
      mainRef.current?.scrollTo(0, 0);
      void run(defaultParams, false); // run otomatis saat aplikasi dibuka tidak perlu konfirmasi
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
  // Skala saturasi: dari snapshot yang tampil, TANPA blok sumur. Blok sumur (sink satu sel) jauh melampaui
  // blok lain, dan selisih antarblok pada satu waktu jauh lebih kecil daripada perubahan sepanjang run,
  // jadi skala seluruh run membuat semua sel jatuh ke satu warna. minSpan menjaga selisih kecil tidak dibesar-besarkan.
  const wellSet = new Set<number>([well, ...(well2Index !== null ? [well2Index] : [])]);
  const scaleOf = (cur: number[], minSpan: number): [number, number] => {
    const m = Math.max(1, n);
    const keep = cur.filter((_, idx) => !wellSet.has(idx % m));
    return expandRange(rangeOf(keep.length ? keep : cur), minSpan);
  };
  const soScale = scaleOf(sov, 0.002);
  const swScale = scaleOf(swv, 0.0002);
  const sgScale = scaleOf(sgv, 0.002);
  // tekanan 3D: skala tanpa blok sumur (cone sumur menyeret semua blok lain ke satu warna), selisih minimal 1 psi
  const pScale = scaleOf(pv, 1);
  const p0 = lastParams.p0Psia;
  const wellOut = [swv, sgv, sov].some((arr, k) => {
    const sc = [swScale, sgScale, soScale][k];
    const v = arr[well];
    return v !== undefined && (v < sc[0] - 1e-12 || v > sc[1] + 1e-12);
  });
  const p3 = {
    p: { values: pv, scale: pScale, data: pRange, label: "Tekanan", unit: "psia", digits: 1, palette: "p" },
    so: { values: sov, scale: soScale, data: rangeOf(sov), label: "Saturasi oil", unit: "-", digits: 4, palette: "so" },
    sw: { values: swv, scale: swScale, data: rangeOf(swv), label: "Saturasi air", unit: "-", digits: 5, palette: "sw" },
    sg: { values: sgv, scale: sgScale, data: rangeOf(sgv), label: "Saturasi gas", unit: "-", digits: 4, palette: "sg" },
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
      well2Enabled: true,
      well2I: 2,
      well2J: 2,
      well2Name: "Injektor-1",
      well2Type: "water_injector",
      well2Rate: 100,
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
  // sel (i, j) tempat nilai terendah/tertinggi pada snapshot yang tampil
  const cellAt = (idx: number) => (result ? `sel (${(idx % result.nx) + 1}, ${Math.floor(idx / result.nx) + 1})` : "");
  let idxMin = 0;
  let idxMax = 0;
  p3.values.forEach((v, k) => {
    if (v < p3.values[idxMin]) idxMin = k;
    if (v > p3.values[idxMax]) idxMax = k;
  });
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

  const info = useInfoHost(HASIL_INFO, lastParams, result, page);

  return (
    <div className="app">
      <SettingsToolbar
        params={params}
        setParams={setParams}
        result={result}
        running={running}
        onRun={() => { setPage("result"); void run(params); }}
        live={playing}
        page={page}
        onPage={setPage}
        runParams={lastParams}
      />

      {page === "result" ? (
      <main className="main" ref={mainRef}>
        {info.mark}
        {info.drawer}
        {running || showDone ? (
          <RunOverlay params={runParams} progress={progress} done={!running} summary={result?.summary ?? null} onCancel={cancelRun} onDone={() => setShowDone(false)} />
        ) : null}

        {error ? (
          <div className="alert" role="alert">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="12" r="9.5" /><path d="M12 7v6M12 16.5v.5" strokeLinecap="round" /></svg>
            <div className="alert-tx"><b>Simulasi gagal</b><span>{error}</span></div>
            <button type="button" className="alert-x" aria-label="Tutup" onClick={() => setError(null)}>×</button>
          </div>
        ) : null}

        {SHOW_WELL_BAR ? (
        <div className="card well-bar">
          <div className="well-bar-head">
            <span className="well-bar-title">Sumur</span>
            <div className="well-bar-tools">
              <div className="prop-switch kr-switch">
                <button className={params.relpermMode === "base" ? "active" : ""}
                  onClick={() => setParams((p) => ({ ...p, relpermMode: "base" }))} type="button">Dataset 1</button>
                <button className={params.relpermMode === "corey" ? "active" : ""}
                  onClick={() => setParams((p) => ({ ...p, relpermMode: "corey" }))} type="button">Dataset 2</button>
              </div>
              <button className="preset-btn" onClick={applyWaterflood} type="button">Waterflood</button>
              <span className="muted">blok {paramBlock}</span>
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
            </div>
          ) : null}
        </div>
        ) : null}

        {result ? (
          <>
            <ResultHero
              info={info.I}
              result={result}
              params={lastParams}
              domainX={domainX}
              domainY={domainY}
              playing={playing}
              snapshot={{
                label: p3.label,
                unit: p3.unit,
                digits: p3.digits,
                tDay: result.times[si] ?? 0,
                well: { value: wellValue, cell: `sel (${wellI}, ${wellJ})` },
                avg: { value: avgValue, count: n },
                min: { value: p3.data[0], cell: cellAt(idxMin) },
                max: { value: p3.data[1], cell: cellAt(idxMax) },
              }}
            />

            <nav className="tabs sv-tabs" role="tablist" aria-label="Tampilan hasil">
              {([
                ["3d", "3D", "cube"],
                ["maps", "Peta & profil", "map"],
                ["pressure", "Tekanan", "rate"],
                ["cumulative", "Kumulatif", "cum"],
                ["jacobian", "Jacobian", "jacobian"],
                ["symmetry", "Simetri", "symmetry"],
              ] as const).map(([id, label, icon]) => (
                <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? "active" : ""} onClick={() => setTab(id)}>
                  <NumericIcon kind={icon} />
                  <span>{label}</span>
                </button>
              ))}
            </nav>

            {tab === "3d" ? (
              <div className="tab-panel" key="3d">
                <PlaybackBar times={result.times} index={si} setIndex={setSnap}
                  playing={playing} setPlaying={setPlaying} speed={speed} setSpeed={setSpeed} compact />

                <div className="card three-card">
                  <div className="three-top">
                    <div className="prop-switch">
                      {(["p", "so", "sw", "sg"] as Prop3D[]).map((k) => (
                        <button key={k} className={prop3d === k ? "active" : ""} onClick={() => setProp3d(k)} type="button">
                          <Sym>{k === "p" ? "p" : k === "so" ? "So" : k === "sw" ? "Sw" : "Sg"}</Sym>
                        </button>
                      ))}
                    </div>
                    <div className="three-tools" role="group" aria-label="Pengaturan tampilan 3D">
                      <label className="toggle" title="Putar reservoir otomatis">
                        <input type="checkbox" checked={autoRotate} onChange={(e) => setAutoRotate(e.target.checked)} /><span />
                        Orbit otomatis
                      </label>
                      <i className="tt-sep" aria-hidden="true" />
                      <label className="toggle" title="Tampilkan garis batas antar sel">
                        <input type="checkbox" checked={showGrid} onChange={(e) => setShowGrid(e.target.checked)} /><span />
                        Grid sel
                      </label>
                      <i className="tt-sep" aria-hidden="true" />
                      <label className="zscale" title="Skala tinggi visual blok (tidak mengubah hasil)">
                        <span>Tebal visual</span>
                        <input type="range" min={0.2} max={2} step={0.1} value={thickness}
                          style={{ ["--fill" as string]: `${((thickness - 0.2) / 1.8) * 100}%` }}
                          onChange={(e) => setThickness(Number(e.target.value))} />
                        <output>{nf(thickness, 1)}×</output>
                      </label>
                    </div>
                  </div>

                  <Reservoir3D key={`${result.nx}x${result.ny}-${getWells(lastParams).map((w) => `${w.i},${w.j},${w.type},${w.name}`).join("|")}`} values={p3.values} nx={result.nx} ny={result.ny}
                    min={p3.scale[0]} max={p3.scale[1]} palette={p3.palette} wells={getWells(lastParams)}
                    thicknessScale={thickness} autoRotate={autoRotate} showGrid={showGrid} />

                  <div className="three-legend">
                    <span>{nf(p3.scale[0], p3.digits)}</span>
                    <div className="colorbar-bar" style={{ background: gradientCss(p3.palette) }} />
                    <span>{nf(p3.scale[1], p3.digits)}</span>
                  </div>
                  {prop3d === "so" ? (
                    <div className="note-inline">
                      RF oil baru {nf(rfOil, 2)}% OIP. So blok sumur {nf(soWell, 3)}, tepi {nf(soEdge, 3)}.
                      {" "}Perubahan kecil karena produksi total hanya {nf(result.summary.finalNpOStb)} STB.
                    </div>
                  ) : null}
                  {prop3d === "sw" ? (
                    <div className="note-inline">
                      <Sym>Sw</Sym> nyaris seragam karena tabel SWOF dari xlsm memberi k<sub>rw</sub> = 0 untuk{" "}
                      <Sym>Sw</Sym> &lt; 1, sehingga air tidak mengalir.
                    </div>
                  ) : null}
                  {prop3d === "sg" ? (
                    <div className="note-inline">
                      Free gas terbentuk dari penurunan R<sub>so</sub> dan menumpuk di blok sumur;
                      free gas tidak diproduksi pada model sumur ini.
                    </div>
                  ) : null}
                </div>
              </div>
            ) : null}

            {tab === "maps" ? (
              <div className="tab-panel" key="maps">
                <PlaybackBar times={result.times} index={si} setIndex={setSnap}
                  playing={playing} setPlaying={setPlaying} speed={speed} setSpeed={setSpeed} />

                <div className="map-view-bar">
                  <div className="prop-switch" role="tablist" aria-label="Tampilan peta">
                    {([["2d", "2D", "map"], ["3d", "3D", "cube"]] as const).map(([id, label, icon]) => (
                      <button key={id} type="button" role="tab" aria-selected={mapView === id} className={mapView === id ? "active" : ""} onClick={() => setMapView(id)}>
                        <NumericIcon kind={icon} />
                        <span>{label}</span>
                      </button>
                    ))}
                  </div>
                  {mapView === "3d" ? <span className="muted">drag untuk orbit · scroll untuk zoom · klik sel untuk memindahkan sumur</span> : null}
                </div>

                <div className="maps-grid">
                  {([
                    { k: "p", title: "Tekanan", unit: "psia", vals: pv, scale2: pRange, scale3: pScale, palette: "p", digits: 1, note: null },
                    { k: "so", title: "Saturasi oil", unit: "fraksi", vals: sov, scale2: soScale, scale3: soScale, palette: "so", digits: 4, note: null },
                    { k: "sw", title: "Saturasi air", unit: "fraksi", vals: swv, scale2: swScale, scale3: swScale, palette: "sw", digits: 5, note: <>Air immobile: k<sub>rw</sub> = 0 pada tabel SWOF xlsm.</> },
                    { k: "sg", title: "Saturasi gas", unit: "fraksi", vals: sgv, scale2: sgScale, scale3: sgScale, palette: "sg", digits: 4, note: <>Free gas menumpuk di blok sumur dan tidak diproduksi.</> },
                  ] as const).map((m) => (
                    <div className="card map-card" key={m.k}>
                      <div className="card-head"><h3>{m.title}{info.I("maps")}</h3><span className="muted">{m.unit}</span></div>
                      <div className="map-stats">
                        <span>sumur <b>{nf(m.vals[well] ?? 0, m.digits)}</b></span>
                        <span>rata-rata <b>{nf(m.vals.reduce((a, b) => a + b, 0) / Math.max(1, n), m.digits)}</b></span>
                      </div>
                      {mapView === "2d" ? (
                        <Heatmap values={m.vals} nx={result.nx} ny={result.ny} min={m.scale2[0]} max={m.scale2[1]}
                          palette={m.palette} wellIndex={well} wellColor={wellColor(lastParams.wellType)} well2Index={well2Index} well2Color={wellColor(lastParams.well2Type)} onCellClick={moveWell} digits={m.digits} unit={m.k === "p" ? "psia" : undefined} />
                      ) : (
                        <>
                          <Reservoir3D key={`${m.k}-${result.nx}x${result.ny}-${getWells(lastParams).map((w) => `${w.i},${w.j},${w.type},${w.name}`).join("|")}`}
                            values={m.vals} nx={result.nx} ny={result.ny} min={m.scale3[0]} max={m.scale3[1]} palette={m.palette}
                            wells={getWells(lastParams)} thicknessScale={thickness} autoRotate={false} showGrid={showGrid}
                            selected={well} onSelect={moveWell} />
                          <div className="three-legend">
                            <span>{nf(m.scale3[0], m.digits)}</span>
                            <div className="colorbar-bar" style={{ background: gradientCss(m.palette) }} />
                            <span>{nf(m.scale3[1], m.digits)}</span>
                          </div>
                        </>
                      )}
                      {m.note ? <div className="note-inline">{m.note}</div> : null}
                    </div>
                  ))}
                </div>

                <div className="card">
                  {(() => {
                    const PROF = {
                      p: { name: "Tekanan", vals: pv, unit: "psia", color: "#111111", sat: false },
                      so: { name: "Saturasi oil", vals: sov, unit: "fraksi", color: "#f47230", sat: true },
                      sw: { name: "Saturasi air", vals: swv, unit: "fraksi", color: "#257de0", sat: true },
                      sg: { name: "Saturasi gas", vals: sgv, unit: "fraksi", color: "#00b894", sat: true },
                    } as const;
                    const pr = PROF[profProp];
                    const row = lastParams.wellJ - 1;
                    return (
                      <>
                        <div className="card-head">
                          <h3>Profil {pr.name.toLowerCase()} baris sumur</h3>
                          <span className="muted">t = {nf(result.times[si], 1)} hari · baris {lastParams.wellJ} · {lastParams.wellName} di sel ({lastParams.wellI}, {lastParams.wellJ}), x = {nf((lastParams.wellI - 0.5) * lastParams.dxFt)} ft</span>
                        </div>
                        <div className="prop-switch prof-switch" role="tablist" aria-label="Besaran profil">
                          {(["p", "so", "sw", "sg"] as const).map((k) => (
                            <button key={k} type="button" role="tab" aria-selected={profProp === k} className={profProp === k ? "active" : ""} onClick={() => setProfProp(k)}>
                              <i style={{ background: PROF[k].color }} />
                              <span>{PROF[k].name}</span>
                            </button>
                          ))}
                        </div>
                        <ProfileChart values={pr.vals.slice(row * result.nx, (row + 1) * result.nx)} dx={lastParams.dxFt}
                          label={pr.unit} title={pr.name} color={pr.color} saturation={pr.sat}
                          wells={getWells(lastParams).filter((w) => w.j === lastParams.wellJ).map((w) => ({ i: w.i, name: w.name, color: wellColor(w.type) }))} />
                      </>
                    );
                  })()}
                </div>
              </div>
            ) : null}

            {tab === "pressure" ? (
              <div className="tab-panel" key="pressure">
                <div className="card chart-card">
                  <div className="card-head"><h3>Tekanan vs waktu{info.I("ptime")}</h3><span className="muted">blok sumur dan rata-rata</span></div>
                  <PressureChart history={result.history} pb={lastParams.pb} />
                </div>
              </div>
            ) : null}

            {tab === "cumulative" ? (
              <div className="tab-panel" key="cumulative">
                <div className="cum-grid">
                <div className="card chart-card">
                  <div className="card-head"><h3>Produksi kumulatif oil{info.I("cum")}</h3><span className="muted">STB</span></div>
                  <ProductionChart history={result.history} phase="oil" />
                </div>
                <div className="card chart-card">
                  <div className="card-head"><h3>Produksi kumulatif gas{info.I("cum")}</h3><span className="muted">MMscf</span></div>
                  <ProductionChart history={result.history} phase="gas" />
                </div>
                </div>
                {lastParams.wellType !== "oil_producer" ? (
                  <div className="note-inline">
                    Mode injeksi: chart produksi tidak menampilkan injeksi. Lihat peta tekanan dan saturasi,
                    serta kartu {lastParams.wellType === "water_injector" ? "Injeksi air" : "Injeksi gas"} di atas.
                  </div>
                ) : null}
              </div>
            ) : null}

            {tab === "jacobian" ? (
              <div className="tab-panel" key="jacobian">
                {result.jacobian ? (
                  <>
                    <div className="stats-row jac-stats">
                      <Stat label="Ukuran matriks" value={result.jacobian.n} format={(v) => `${nf(v)} × ${nf(v)}`}
                        note="3 variabel × jumlah blok" delay={0} />
                      <Stat label="Elemen terisi" value={result.jacobian.nnz} format={(v) => nf(v)}
                        note={`dari ${nf(result.jacobian.n * result.jacobian.n)} elemen (${nf((100 * result.jacobian.nnz) / (result.jacobian.n * result.jacobian.n), 1)}%)`} delay={40} />
                    </div>

                    <div className="card">
                      <div className="card-head">
                        <h3>Matriks Jacobian {result.jacobian.n} × {result.jacobian.n}{info.I("jac")}</h3>
                      </div>
                      <div className="jac-wrap">
                        <JacobianCanvas rows={result.jacobian.rows} cols={result.jacobian.cols} vals={result.jacobian.vals} n={result.jacobian.n} nx={result.nx} />
                      </div>
                      <div className="note-inline">
                        Kolom = variabel [p, <Sym>Sw</Sym>, <Sym>Sg</Sym>] per blok; baris = persamaan [R<sub>o</sub>, R<sub>w</sub>, R<sub>g</sub>] per blok.
                        Warna menunjukkan log10|J|, putih berarti nol (tidak ada koneksi). Scroll untuk zoom, seret untuk geser, klik dua kali untuk reset.
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="card">
                    <div className="note-inline">
                      Jacobian penuh hanya ditampilkan untuk grid dengan 300 variabel atau kurang. Grid 25 × 25
                      memiliki 1.875 variabel, jadi matriks penuh tidak dimuat ke UI. Jalankan grid 5 × 5 untuk
                      melihat matriks 75 × 75.
                    </div>
                  </div>
                )}
              </div>
            ) : null}

            {tab === "symmetry" ? (
              <div className="tab-panel" key="symmetry">
                <SymmetryPanel result={result} params={lastParams} info={info.I} />
              </div>
            ) : null}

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
      ) : null}
    </div>
  );
}
