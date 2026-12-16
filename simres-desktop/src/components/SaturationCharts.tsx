import React, { useEffect, useMemo, useState } from "react";
import { Area, AreaChart, CartesianGrid, Legend, Line, LineChart, ReferenceLine, Tooltip, XAxis, YAxis } from "recharts";
import type { SimParams, SimResult } from "../types";
import ZoomChart from "./ZoomChart";
import { Sym } from "./FormKit";
import { IconLegend, LegendIcon, type LegendKind } from "./LegendIcons";
import { gorRsoData } from "./GorRsoCharts";
import { TIME_STEPS, extent, fixedId, niceScale } from "./axis";
import SaturationDiagnostic from "./SaturationDiagnostic";

type Ph = "so" | "sw" | "sg";
type View = Ph | "comp" | "pres" | "gor" | "rso" | "diag";

const PH: Record<Ph, { label: string; name: string; color: string }> = {
  so: { label: "So", name: "Saturasi oil", color: "#f47230" },
  sw: { label: "Sw", name: "Saturasi air", color: "#257de0" },
  sg: { label: "Sg", name: "Saturasi gas", color: "#00b894" },
};

const VIEWS: { id: View; kind: LegendKind; label: React.ReactNode; hint: string }[] = [
  { id: "so", kind: "so", label: <Sym>So</Sym>, hint: "Saturasi oil rata-rata semua blok" },
  { id: "sw", kind: "sw", label: <Sym>Sw</Sym>, hint: "Saturasi air rata-rata semua blok" },
  { id: "sg", kind: "sg", label: <Sym>Sg</Sym>, hint: "Saturasi gas rata-rata semua blok" },
  { id: "comp", kind: "comp", label: "Komposisi", hint: "Komposisi fluida rata-rata, So + Sw + Sg = 1" },
  { id: "pres", kind: "pres", label: "Tekanan", hint: "Tekanan: blok sumur, rata-rata, minimum, maksimum" },
  { id: "gor", kind: "gor", label: "GOR", hint: "Rasio gas-oil produksi di sumur" },
  { id: "rso", kind: "rso", label: <>R<sub>so</sub></>, hint: "Kelarutan gas dalam oil dari tabel PVT" },
  { id: "diag", kind: "avg", label: "Diagnostik", hint: "Tabel awal, akhir, minimum, dan maksimum saturasi" },
];

const GRID = "#e3e6eb";
const AXIS = "#5b6371";
const tip = { background: "#ffffff", border: "1px solid #cfd4dc", color: "#111111", borderRadius: 6, fontSize: 12 };
const fmt = (v: number, d = 5) => v.toLocaleString("id-ID", { maximumFractionDigits: d });
const fmtT = (v: number) => v.toLocaleString("id-ID", { maximumFractionDigits: 1 });
const timeLabel = { value: "Waktu (hari)", position: "insideBottom" as const, offset: -12, fill: AXIS, fontSize: 11 };
const MARGIN = { top: 10, right: 20, left: 4, bottom: 22 };

/** Titik hover: inti berwarna dengan cincin putih dan halo lembut. */
function HoverDot({ cx, cy, color }: { cx?: number; cy?: number; color: string }) {
  if (cx == null || cy == null) return null;
  return (
    <g pointerEvents="none">
      <circle cx={cx} cy={cy} r={11} fill={color} fillOpacity={0.16} />
      <circle cx={cx} cy={cy} r={5.5} fill={color} stroke="#ffffff" strokeWidth={2.2} />
    </g>
  );
}

/** Tooltip hover: waktu di kepala, nilai besar berpenanda warna fasa, perubahan terhadap awal. */
function HoverTip({ active, payload, color, label, decimals }: {
  active?: boolean;
  payload?: { value?: number; payload?: { t: number } }[];
  color: string;
  label: string;
  decimals: number;
}) {
  if (!active || !payload?.length) return null;
  const v = payload[0].value;
  const t = payload[0].payload?.t;
  if (v == null || t == null) return null;
  return (
    <div className="sat-tip" style={{ ["--ph" as string]: color }}>
      <small>t = {fmtT(t)} hari</small>
      <div><i /><span>{label} rata-rata</span><b>{fmt(v, decimals)}</b></div>
    </div>
  );
}

/**
 * Halaman grafik saturasi: satu grafik dipilih lewat switcher (So, Sw, Sg, komposisi,
 * tekanan, GOR, Rso). Semua dihitung dari snapshot dan history hasil mesin.
 */
export default function SaturationCharts({ result, params }: { result: SimResult | null; params: SimParams }) {
  const [view, setView] = useState<View>("sg");
  // grafik mengisi sisa layar: tinggi mengikuti jendela
  const [winH, setWinH] = useState(() => window.innerHeight);
  useEffect(() => {
    const on = () => setWinH(window.innerHeight);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  const chartH = Math.max(360, winH - 330);

  const d = useMemo(() => {
    if (!result) return null;
    const n = result.nx * result.ny;
    const val = (p: Ph, s: number, i: number) =>
      p === "sw" ? result.sw[s * n + i] : p === "sg" ? result.sg[s * n + i] : 1 - result.sw[s * n + i] - result.sg[s * n + i];
    const mean = (p: Ph, s: number) => {
      let sum = 0;
      for (let i = 0; i < n; i++) sum += val(p, s, i);
      return sum / n;
    };
    return {
      avg: { so: result.times.map((t, s) => ({ t, avg: mean("so", s) })), sw: result.times.map((t, s) => ({ t, avg: mean("sw", s) })), sg: result.times.map((t, s) => ({ t, avg: mean("sg", s) })) },
      comp: result.times.map((t, s) => ({ t, so: mean("so", s), sw: mean("sw", s), sg: mean("sg", s) })),
      pres: result.history.map((r) => ({ t: r.tDay, well: r.pWell, avg: r.pAvg, min: r.pMin, max: r.pMax })),
      ...gorRsoData(result, params),
    };
  }, [result, params]);

  if (!result || !d) {
    return <div className="sat-page"><div className="card"><div className="note-inline">Belum ada hasil. Jalankan simulasi dulu.</div></div></div>;
  }

  const cur = VIEWS.find((v) => v.id === view)!;

  const switcher = (
    <div className="prop-switch prop-switch-wide">
      {VIEWS.map((v) => (
        <button key={v.id} type="button" className={view === v.id ? "active" : ""} onClick={() => setView(v.id)} title={v.hint}>
          <LegendIcon kind={v.kind} color={v.id === "so" || v.id === "sw" || v.id === "sg" ? PH[v.id].color : "currentColor"} />
          <span>{v.label}</span>
        </button>
      ))}
    </div>
  );

  // sumbu x waktu bersama untuk grafik berbasis snapshot
  const xAxis = (v: { t: number }[], zoomed: boolean) => {
    const [t0, t1] = extent(v, ["t"]);
    return niceScale(zoomed ? t0 : 0, t1, { count: 6, snap: false, steps: TIME_STEPS });
  };
  const timeAxisProps = (xs: ReturnType<typeof niceScale>) => ({
    dataKey: "t", type: "number" as const, domain: xs.domain, ticks: xs.ticks, allowDataOverflow: true,
    stroke: AXIS, tick: { fontSize: 11 }, tickFormatter: (v: number) => fixedId(Number(v), xs.decimals), label: timeLabel,
  });
  const pbLine = params.pb != null
    ? <ReferenceLine y={params.pb} stroke="#8a93a3" strokeDasharray="5 4" label={{ value: `Pb ${fmt(params.pb, 1)}`, position: "insideBottomLeft", fill: AXIS, fontSize: 10 }} />
    : null;

  let card: React.ReactNode = null;

  if (view === "so" || view === "sw" || view === "sg") {
    const P = PH[view];
    card = (
      <>
        <div className="card-head"><h3>{P.name} rata-rata vs waktu</h3><span className="muted">rata-rata semua blok</span></div>
        <ZoomChart data={d.avg[view]} height={chartH}>{(vw, zoomed) => {
          const xs = xAxis(vw, zoomed);
          const [lo, hi] = extent(vw, ["avg"]);
          const ys = niceScale(lo, hi, { count: 5, pad: 0.15, minSpan: 1e-4, clamp: [0, 1] });
          return (
            <LineChart data={vw} margin={MARGIN}>
              <CartesianGrid stroke={GRID} strokeDasharray="3 3" />
              <XAxis {...timeAxisProps(xs)} />
              <YAxis stroke={AXIS} tick={{ fontSize: 11 }} domain={ys.domain} ticks={ys.ticks} allowDataOverflow width={ys.decimals > 3 ? 74 : 62} tickFormatter={(v) => fixedId(Number(v), ys.decimals)}
                label={{ value: `${P.label} (fraksi)`, angle: -90, position: "insideLeft", offset: 8, style: { textAnchor: "middle" }, fill: AXIS, fontSize: 11 }} />
              <Tooltip
                cursor={{ stroke: P.color, strokeWidth: 1.2, strokeDasharray: "4 3", strokeOpacity: 0.7 }}
                content={<HoverTip color={P.color} label={P.label} decimals={Math.max(4, ys.decimals)} />}
                isAnimationActive={false}
              />
              <Line type="linear" dataKey="avg" name={`${P.name} rata-rata`} stroke={P.color} strokeWidth={2.4} dot={false}
                activeDot={<HoverDot color={P.color} />} isAnimationActive={false} />
            </LineChart>
          );
        }}</ZoomChart>
      </>
    );
  } else if (view === "comp") {
    card = (
      <>
        <div className="card-head"><h3>Komposisi fluida rata-rata</h3><span className="muted"><Sym>So</Sym> + <Sym>Sw</Sym> + <Sym>Sg</Sym> = 1</span></div>
        <ZoomChart data={d.comp} height={chartH}>{(vw, zoomed) => {
          const xs = xAxis(vw, zoomed);
          return (
            <AreaChart data={vw} margin={MARGIN}>
              <CartesianGrid stroke={GRID} strokeDasharray="3 3" />
              <XAxis {...timeAxisProps(xs)} />
              <YAxis stroke={AXIS} tick={{ fontSize: 11 }} domain={[0, 1]} ticks={[0, 0.25, 0.5, 0.75, 1]} width={62} tickFormatter={(v) => fixedId(Number(v), 2)}
                label={{ value: "Saturasi (fraksi)", angle: -90, position: "insideLeft", offset: 8, style: { textAnchor: "middle" }, fill: AXIS, fontSize: 11 }} />
              <Tooltip contentStyle={tip} labelFormatter={(v) => `t = ${fmtT(Number(v))} hari`} formatter={(v: number, name: string) => [fmt(v, 5), name]} />
              <Legend verticalAlign="top" align="right" height={26} content={() => <IconLegend align="right" items={[{ kind: "sw", name: "Sw (air)", color: PH.sw.color }, { kind: "so", name: "So (oil)", color: PH.so.color }, { kind: "sg", name: "Sg (gas)", color: PH.sg.color }]} />} />
              <Area type="linear" dataKey="sw" name="Sw (air)" stackId="c" stroke={PH.sw.color} fill={PH.sw.color} fillOpacity={0.55} isAnimationActive={false} />
              <Area type="linear" dataKey="so" name="So (oil)" stackId="c" stroke={PH.so.color} fill={PH.so.color} fillOpacity={0.55} isAnimationActive={false} />
              <Area type="linear" dataKey="sg" name="Sg (gas)" stackId="c" stroke={PH.sg.color} fill={PH.sg.color} fillOpacity={0.7} isAnimationActive={false} />
            </AreaChart>
          );
        }}</ZoomChart>
      </>
    );
  } else if (view === "pres") {
    card = (
      <>
        <div className="card-head"><h3>Tekanan vs waktu</h3><span className="muted">psia · blok sumur, rata-rata, minimum, maksimum</span></div>
        <ZoomChart data={d.pres} height={chartH}>{(vw, zoomed) => {
          const xs = xAxis(vw, zoomed);
          return (
            <LineChart data={vw} margin={MARGIN}>
              <CartesianGrid stroke={GRID} strokeDasharray="3 3" />
              <XAxis {...timeAxisProps(xs)} />
              <YAxis stroke={AXIS} tick={{ fontSize: 11 }} domain={["auto", "auto"]} width={62} tickFormatter={(v) => fmt(Number(v), 0)} />
              <Tooltip contentStyle={tip} labelFormatter={(v) => `t = ${fmtT(Number(v))} hari`} formatter={(v: number, name: string) => [`${fmt(v, 1)} psia`, name]} />
              <Legend verticalAlign="top" height={28} content={() => <IconLegend items={[{ kind: "well", name: "Blok sumur", color: "#111111" }, { kind: "avg", name: "Rata-rata", color: "#2563eb" }, { kind: "max", name: "Maksimum", color: "#9aa3b2", textColor: "#6b7385" }, { kind: "min", name: "Minimum", color: "#9aa3b2", textColor: "#6b7385" }]} />} />
              {pbLine}
              <Line type="monotone" dataKey="max" name="Maksimum" stroke="#9aa3b2" strokeWidth={1.2} dot={false} isAnimationActive={false} />
              <Line type="monotone" dataKey="avg" name="Rata-rata" stroke="#2563eb" strokeWidth={2} dot={false} isAnimationActive={false} />
              <Line type="monotone" dataKey="well" name="Blok sumur" stroke="#111111" strokeWidth={2.2} dot={false} isAnimationActive={false} />
              <Line type="monotone" dataKey="min" name="Minimum" stroke="#9aa3b2" strokeWidth={1.2} strokeDasharray="4 3" dot={false} isAnimationActive={false} />
            </LineChart>
          );
        }}</ZoomChart>
      </>
    );
  } else if (view === "gor") {
    card = (
      <>
        <div className="card-head"><h3>GOR produksi vs waktu</h3><span className="muted">scf/STB · laju gas ÷ laju oil di sumur</span></div>
        {d.hasGor ? (
          <ZoomChart data={d.gorSeries} height={chartH}>{(vw, zoomed) => {
            const xs = xAxis(vw, zoomed);
            return (
              <LineChart data={vw} margin={MARGIN}>
                <CartesianGrid stroke={GRID} strokeDasharray="3 3" />
                <XAxis {...timeAxisProps(xs)} />
                <YAxis stroke={AXIS} tick={{ fontSize: 11 }} domain={["auto", "auto"]} width={62} tickFormatter={(v) => fmt(Number(v), 0)} />
                <Tooltip contentStyle={tip} labelFormatter={(v) => `t = ${fmtT(Number(v))} hari`} formatter={(v: number, name: string) => [`${fmt(v, 1)} scf/STB`, name]} />
                <Legend verticalAlign="top" height={28} content={() => <IconLegend items={[{ kind: "gor", name: "GOR produksi", color: "#00b894" }, { kind: "rso", name: "Rso di blok sumur", color: "#111111" }]} />} />
                <Line type="monotone" dataKey="gor" name="GOR produksi" stroke="#00b894" strokeWidth={2.2} dot={false} connectNulls isAnimationActive={false} />
                <Line type="monotone" dataKey="rso" name="Rso di blok sumur" stroke="#111111" strokeWidth={1.6} strokeDasharray="5 4" dot={false} connectNulls isAnimationActive={false} />
              </LineChart>
            );
          }}</ZoomChart>
        ) : (
          <div className="note-inline">GOR hanya ada bila sumur memproduksi oil (produser).</div>
        )}
      </>
    );
  } else {
    card = (
      <>
        <div className="card-head"><h3>R<sub>so</sub> vs waktu</h3><span className="muted">scf/STB · dari tabel PVT pada tekanan sel</span></div>
        <ZoomChart data={d.rsoSeries} height={chartH}>{(vw, zoomed) => {
          const xs = xAxis(vw, zoomed);
          return (
            <LineChart data={vw} margin={MARGIN}>
              <CartesianGrid stroke={GRID} strokeDasharray="3 3" />
              <XAxis {...timeAxisProps(xs)} />
              <YAxis stroke={AXIS} tick={{ fontSize: 11 }} domain={["auto", "auto"]} width={62} tickFormatter={(v) => fmt(Number(v), 0)} />
              <Tooltip contentStyle={tip} labelFormatter={(v) => `t = ${fmtT(Number(v))} hari`} formatter={(v: number, name: string) => [`${fmt(v, 1)} scf/STB`, name]} />
              <Legend verticalAlign="top" height={28} content={() => <IconLegend items={[{ kind: "avg", name: "Rata-rata semua blok", color: "#111111" }, { kind: "well", name: "Blok sumur", color: "#f47230" }]} />} />
              <Line type="monotone" dataKey="avg" name="Rata-rata semua blok" stroke="#111111" strokeWidth={1.8} strokeDasharray="5 4" dot={false} isAnimationActive={false} />
              <Line type="monotone" dataKey="well" name="Blok sumur" stroke="#f47230" strokeWidth={2.2} dot={false} isAnimationActive={false} />
            </LineChart>
          );
        }}</ZoomChart>
      </>
    );
  }

  return (
    <div className="sat-page">
      <div className="sat-top">
        {switcher}
        <span className="muted">{cur.hint}{view === "diag" ? "" : " · Ctrl + scroll untuk zoom, seret untuk geser, klik dua kali untuk reset"}</span>
      </div>
      {view === "diag" ? <SaturationDiagnostic result={result} lastParams={params} /> : <div className="card chart-card">{card}</div>}
    </div>
  );
}
