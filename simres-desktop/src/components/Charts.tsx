import React from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceDot,
  ReferenceLine,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import ZoomChart from "./ZoomChart";
import { extent, fixedId, niceScale } from "./axis";
import { IconLegend } from "./LegendIcons";
import type { HistRow } from "../types";

const grid = "#e3e6eb";
const axis = "#5b6371";
const tooltipStyle = {
  background: "#ffffff",
  border: "1px solid #cfd4dc",
  color: "#111111",
  borderRadius: 6,
  fontSize: 12,
};

const fmtInt = (v: number) => Math.round(v).toLocaleString("id-ID");
const fmt1 = (v: number) => v.toLocaleString("id-ID", { maximumFractionDigits: 1 });

/**
 * Satu titik awal perpindahan fasa: langkah pertama di mana jumlah sel undersaturated berubah.
 * Perpindahan terjadi di dalam langkah itu; bila tekanan sumur melewati Pb pada langkah tersebut,
 * titik diletakkan tepat di perpotongan kurva tekanan sumur dengan Pb (interpolasi linear),
 * jika tidak, di akhir langkah.
 */
function firstSwitch(history: HistRow[], pb?: number) {
  for (let i = 1; i < history.length; i++) {
    const a = history[i - 1];
    const b = history[i];
    const from = a.nUndersat ?? 0;
    const to = b.nUndersat ?? 0;
    if (from === to) continue;
    const toSat = to < from;
    if (pb != null && a.pWell !== b.pWell && (a.pWell - pb) * (b.pWell - pb) <= 0) {
      const f = (a.pWell - pb) / (a.pWell - b.pWell);
      return { t: a.tDay + f * (b.tDay - a.tDay), p: pb, toSat };
    }
    return { t: b.tDay, p: b.pWell, toSat };
  }
  return null;
}

export function PressureChart({ history, pb }: { history: HistRow[]; pb?: number }) {
  const sw = firstSwitch(history, pb);
  const SW = "#e11d48";
  // penanda switching hanya tampil saat kursor berada di dekat waktu switching (±4% rentang x yang terlihat)
  const [hoverT, setHoverT] = React.useState<number | null>(null);
  return (
    <ZoomChart data={history} height={280}>{(view, zoomed) => {
      const span = view.length > 1 ? view[view.length - 1].tDay - view[0].tDay : 0;
      const showSw = sw != null && hoverT != null && Math.abs(hoverT - sw.t) <= 0.04 * span;
      return (
      <LineChart data={view} margin={{ top: 8, right: 16, left: 4, bottom: 0 }}
        onMouseMove={(st: any) => setHoverT(typeof st?.activeLabel === "number" ? st.activeLabel : null)}
        onMouseLeave={() => setHoverT(null)}>
        <CartesianGrid stroke={grid} strokeDasharray="3 3" />
        <XAxis
          dataKey="tDay"
          type="number"
          domain={zoomed ? ["dataMin", "dataMax"] : [0, "dataMax"]}
          stroke={axis}
          tick={{ fontSize: 11 }}
          tickFormatter={(v) => `${fmt1(v)}`}
          label={{ value: "hari", position: "insideBottomRight", offset: -2, fill: axis, fontSize: 11 }}
        />
        <YAxis
          stroke={axis}
          tick={{ fontSize: 11 }}
          domain={["auto", "auto"]}
          tickFormatter={(v) => fmt1(v)}
          width={62}
        />
        <YAxis yAxisId="n" hide domain={[0, "dataMax"]} />
        <Tooltip
          contentStyle={tooltipStyle}
          labelFormatter={(v) => `t = ${fmt1(Number(v))} hari`}
          formatter={(v: number, name: string) =>
            name === "Sel undersaturated" ? [`${fmtInt(v)} sel`, name] : [`${fmt1(v)} psia`, name]
          }
        />
        <Legend verticalAlign="top" height={28} content={() => <IconLegend items={[{ kind: "well", name: "Blok sumur", color: "#111111" }, { kind: "avg", name: "Rata-rata reservoir", color: "#2563eb" }]} />} />
        {pb != null ? (
          <ReferenceLine y={pb} stroke="#8a93a3" strokeDasharray="5 4" label={{ value: `Pb ${fmt1(pb)}`, position: "insideBottomLeft", fill: axis, fontSize: 10 }} />
        ) : null}
        {showSw && sw ? (
          <ReferenceLine x={sw.t} stroke={SW} strokeDasharray="3 4" strokeOpacity={0.6}
            label={{ value: sw.toSat ? "switching: mulai jadi saturated (p ≤ Pb)" : "switching: kembali undersaturated", position: "insideTopLeft", fill: SW, fontSize: 10 }} />
        ) : null}
        <Line type="monotone" dataKey="pWell" name="Blok sumur" stroke="#111111" strokeWidth={2.2} dot={false} />
        <Line type="monotone" dataKey="pAvg" name="Rata-rata reservoir" stroke="#2563eb" strokeWidth={2} dot={false} />
        <Line yAxisId="n" type="stepAfter" dataKey="nUndersat" name="Sel undersaturated" stroke="transparent" dot={false} activeDot={false} legendType="none" />
        {showSw && sw ? <ReferenceDot x={sw.t} y={sw.p} r={3} fill="#ffffff" stroke={SW} strokeWidth={1.8} /> : null}
      </LineChart>
      );
    }}</ZoomChart>
  );
}

/** Produksi kumulatif satu fasa (oil atau gas) dengan skalanya sendiri. */
export function ProductionChart({ history, phase }: { history: HistRow[]; phase: "oil" | "gas" }) {
  const oil = phase === "oil";
  const color = oil ? "#111111" : "#2563eb";
  const data = history.map((h) => ({ tDay: h.tDay, v: oil ? h.npOStb : h.npGScf / 1e6 }));
  const unit = oil ? "STB" : "MMscf";
  const show = (v: number) => (oil ? fmtInt(v) : v.toLocaleString("id-ID", { maximumFractionDigits: 2 }));
  const fillId = oil ? "cumOilFill" : "cumGasFill";
  return (
    <ZoomChart data={data} height={280}>{(view, zoomed) => (
      <AreaChart data={view} margin={{ top: 8, right: 16, left: 4, bottom: 0 }}>
        <defs>
          <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.18} />
            <stop offset="100%" stopColor={color} stopOpacity={0.01} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke={grid} strokeDasharray="3 3" />
        <XAxis dataKey="tDay" type="number" domain={zoomed ? ["dataMin", "dataMax"] : [0, "dataMax"]} stroke={axis} tick={{ fontSize: 11 }} tickFormatter={(v) => fmt1(v)} />
        <YAxis
          stroke={color}
          tick={{ fontSize: 11 }}
          tickFormatter={(v) => show(v)}
          width={oil ? 76 : 64}
          label={{ value: oil ? "Np oil (STB)" : "Gp gas (MMscf)", angle: -90, position: "insideLeft", fill: color, fontSize: 10 }}
        />
        <Tooltip
          contentStyle={tooltipStyle}
          labelFormatter={(v) => `t = ${fmt1(Number(v))} hari`}
          formatter={(v: number) => [`${show(v)} ${unit}`, oil ? "Oil" : "Gas"]}
        />
        <Area type="monotone" dataKey="v" name={oil ? "Oil" : "Gas"} stroke={color} fill={`url(#${fillId})`} strokeWidth={2} />
      </AreaChart>
)}</ZoomChart>
  );
}

/** Tooltip batang Δt: step, waktu simulasi, dan ukuran Δt. */
function DtTip({ active, payload }: { active?: boolean; payload?: { payload: { step: number; tDay: number; dtDay: number } }[] }) {
  if (!active || !payload?.length) return null;
  const r = payload[0].payload;
  return (
    <div className="cc-tip" style={{ minWidth: 190 }}>
      <div className="cc-tip-h"><b>Step {r.step}</b><span>t = {fmt1(r.tDay)} hari</span></div>
      <div className="cc-tip-r"><i style={{ background: "#111" }} /><span>Δt</span><b>{r.dtDay.toLocaleString("id-ID", { maximumSignificantDigits: 4 })} hari</b></div>
    </div>
  );
}

/** Diagram batang Δt tiap step (skala log supaya Δt awal yang kecil tetap terlihat). */
export function TimeStepChart({ history }: { history: HistRow[] }) {
  const data = history.slice(1).map((h, i) => ({ step: i + 1, tDay: h.tDay, dtDay: h.dtDay }));
  const pos = data.map((d) => d.dtDay).filter((v) => v > 0);
  const lo = pos.length ? Math.pow(10, Math.floor(Math.log10(Math.min(...pos) * 0.8))) : 0.1;
  const hi = pos.length ? Math.pow(10, Math.ceil(Math.log10(Math.max(...pos) * 1.05))) : 10;
  const ticks: number[] = [];
  for (let k = Math.round(Math.log10(lo)); k <= Math.round(Math.log10(hi)); k++) ticks.push(Math.pow(10, k));
  return (
  <div className="card chart-card">
    <div className="card-head">
      <h3>Time step adaptif</h3>
      <span className="muted">Δt (hari) tiap step, skala log</span>
    </div>
    <ZoomChart data={data} height={240}>{(view) => (
      <BarChart data={view} margin={{ top: 8, right: 16, left: 4, bottom: 18 }} barCategoryGap={view.length > 60 ? 0 : "18%"}>
        <CartesianGrid stroke={grid} strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="step" stroke={axis} tick={{ fontSize: 11 }} interval="preserveStartEnd" minTickGap={14}
          label={{ value: "step", position: "insideBottom", offset: -10, fontSize: 11, fill: axis }} />
        <YAxis stroke={axis} tick={{ fontSize: 11 }} scale="log" domain={[lo, hi]} ticks={ticks} allowDataOverflow width={58}
          tickFormatter={(v) => Number(v).toLocaleString("id-ID", { maximumSignificantDigits: 3 })} />
        <Tooltip content={<DtTip />} cursor={{ fill: "rgba(15,23,42,.06)", radius: 4 }} animationDuration={120} offset={14} wrapperStyle={{ outline: "none", zIndex: 5 }} />
        <Bar dataKey="dtDay" fill="#111111" radius={[3, 3, 0, 0]} isAnimationActive={false} />
      </BarChart>
)}</ZoomChart>
  </div>
  );
}

export function NumericCharts({ history, tol }: { history: HistRow[]; tol?: number }) {
  const data = history.slice(1);
  return (
    <div className="card chart-card">
      <div className="card-head">
        <h3>Residual ternormalisasi</h3>
        <span className="muted">η<sub className="sym-sub">r</sub> akhir tiap step{tol ? `, batas ${tol.toExponential(0).replace("e-", "e-")}` : ""}</span>
      </div>
      <ZoomChart data={data} height={240}>{(view, zoomed) => (
        <LineChart data={view} margin={{ top: 8, right: 16, left: 4, bottom: 0 }}>
          <CartesianGrid stroke={grid} strokeDasharray="3 3" />
          <XAxis dataKey="tDay" type="number" domain={zoomed ? ["dataMin", "dataMax"] : [0, "dataMax"]} stroke={axis} tick={{ fontSize: 11 }} tickFormatter={(v) => fmt1(v)} />
          <YAxis stroke={axis} tick={{ fontSize: 11 }} scale="log" domain={["auto", "auto"]} width={58} />
          <Tooltip
            contentStyle={tooltipStyle}
            labelFormatter={(v) => `t = ${fmt1(Number(v))} hari`}
            formatter={(v: number) => [v.toExponential(2), "eta r"]}
          />
          {tol ? <ReferenceLine y={tol} stroke="#dc2626" strokeDasharray="5 4" label={{ value: "batas", position: "insideTopRight", fill: "#dc2626", fontSize: 11 }} /> : null}
          <Line type="monotone" dataKey="etaR" stroke="#111111" strokeWidth={2} dot={{ r: 2 }} />
        </LineChart>
)}</ZoomChart>
    </div>
  );
}

/** Label penanda sumur: pil putih berbingkai warna sumur, di dalam area plot supaya tidak terpotong. */
function WellTag({ viewBox, text, color }: { viewBox?: { x?: number; y?: number }; text: string; color: string }) {
  const x = viewBox?.x ?? 0;
  const y = (viewBox?.y ?? 0) + 6;
  const w = text.length * 6.4 + 24;
  return (
    <g pointerEvents="none">
      <rect x={x - w / 2} y={y} width={w} height={22} rx={11} fill="#ffffff" stroke={color} strokeOpacity={0.6} />
      <circle cx={x - w / 2 + 11} cy={y + 11} r={3.4} fill={color} />
      <text x={x - w / 2 + 20} y={y + 15} fontSize={11} fontWeight={600} fill={color}>{text}</text>
    </g>
  );
}

/** Profil sepanjang baris sel yang memuat sumur; tiap sumur di baris itu ditandai pada posisinya sendiri. */
export function ProfileChart({
  values,
  dx,
  label,
  title,
  color = "#111111",
  saturation = false,
  wells,
}: {
  values: number[];
  dx: number;
  /** Satuan pada tooltip: "psia" atau "fraksi". */
  label: string;
  /** Nama besaran pada sumbu y dan tooltip. */
  title: string;
  color?: string;
  /** Besaran saturasi: sumbu y diskalakan ke rentang datanya (0 sampai 1). */
  saturation?: boolean;
  /** Sumur pada baris ini: i mulai dari 1. */
  wells: { i: number; name: string; color: string }[];
}) {
  const data = values.map((v, i) => ({ x: (i + 0.5) * dx, value: v }));
  const dots = data.length <= 30;
  const [lo, hi] = extent(data, ["value"]);
  const ys = saturation ? niceScale(lo, hi, { count: 5, pad: 0.2, minSpan: 1e-4, clamp: [0, 1] }) : null;
  return (
    <ZoomChart data={data} height={260}>{(view, zoomed) => (
      <LineChart data={view} margin={{ top: 14, right: 16, left: 0, bottom: 22 }}>
        <CartesianGrid stroke={grid} strokeDasharray="3 3" vertical={false} />
        <XAxis
          dataKey="x"
          type="number"
          domain={zoomed ? ["dataMin", "dataMax"] : [0, data.length * dx]}
          allowDataOverflow
          stroke={axis}
          tick={{ fontSize: 11 }}
          tickFormatter={(v) => fmtInt(v)}
          label={{ value: "Jarak x (ft), sepanjang baris sumur", position: "insideBottom", offset: -10, fill: axis, fontSize: 11 }}
        />
        <YAxis
          stroke={axis}
          tick={{ fontSize: 11 }}
          domain={ys ? ys.domain : ["auto", "auto"]}
          ticks={ys ? ys.ticks : undefined}
          allowDataOverflow={!!ys}
          width={ys && ys.decimals > 3 ? 74 : 62}
          tickFormatter={(v) => (ys ? fixedId(Number(v), ys.decimals) : fmt1(Number(v)))}
          label={{ value: `${title} (${label})`, angle: -90, position: "insideLeft", offset: 4, style: { textAnchor: "middle" }, fill: axis, fontSize: 11 }}
        />
        <Tooltip
          contentStyle={tooltipStyle}
          labelFormatter={(v) => `x = ${fmtInt(Number(v))} ft`}
          formatter={(v: number) => [ys ? `${fixedId(v, Math.max(4, ys.decimals))}` : `${fmt1(v)} ${label}`, title.toLowerCase()]}
        />
        {wells.map((w) => (
          <ReferenceLine
            key={w.name + w.i}
            x={(w.i - 0.5) * dx}
            stroke={w.color}
            strokeWidth={1.4}
            strokeDasharray="5 4"
            label={<WellTag text={w.name} color={w.color} />}
          />
        ))}
        <Line type="monotone" dataKey="value" stroke={color} strokeWidth={2.2} dot={dots ? { r: 2.5, fill: "#fff", stroke: color, strokeWidth: 1.6 } : false} isAnimationActive={false} />
      </LineChart>
)}</ZoomChart>
  );
}
