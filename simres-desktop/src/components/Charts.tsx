import React from "react";
import {
  Area,
  AreaChart,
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

export function ProductionChart({ history }: { history: HistRow[] }) {
  const data = history.map((h) => ({ ...h, npGMmscf: h.npGScf / 1e6 }));
  return (
    <ZoomChart data={data} height={280}>{(view, zoomed) => (
      <AreaChart data={view} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
        <defs>
          <linearGradient id="oilFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#111111" stopOpacity={0.18} />
            <stop offset="100%" stopColor="#111111" stopOpacity={0.01} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke={grid} strokeDasharray="3 3" />
        <XAxis dataKey="tDay" type="number" domain={zoomed ? ["dataMin", "dataMax"] : [0, "dataMax"]} stroke={axis} tick={{ fontSize: 11 }} tickFormatter={(v) => fmt1(v)} />
        <YAxis
          yAxisId="oil"
          stroke="#111111"
          tick={{ fontSize: 11 }}
          tickFormatter={(v) => fmtInt(v)}
          width={76}
          label={{ value: "Np oil (STB)", angle: -90, position: "insideLeft", fill: "#111111", fontSize: 10 }}
        />
        <YAxis
          yAxisId="gas"
          orientation="right"
          stroke="#2563eb"
          tick={{ fontSize: 11 }}
          tickFormatter={(v) => fmt1(v)}
          width={58}
          label={{ value: "gas (MMscf)", angle: 90, position: "insideRight", fill: "#2563eb", fontSize: 10 }}
        />
        <Tooltip
          contentStyle={tooltipStyle}
          labelFormatter={(v) => `t = ${fmt1(Number(v))} hari`}
          formatter={(v: number, name: string) =>
            name === "Oil" ? [`${fmtInt(v)} STB`, name] : [`${fmt1(v)} MMscf`, name]
          }
        />
        <Legend verticalAlign="top" height={28} content={() => <IconLegend items={[{ kind: "so", name: "Oil", color: "#111111" }, { kind: "sg", name: "Gas", color: "#2563eb" }]} />} />
        <Area yAxisId="oil" type="monotone" dataKey="npOStb" name="Oil" stroke="#111111" fill="url(#oilFill)" strokeWidth={2} />
        <Line yAxisId="gas" type="monotone" dataKey="npGMmscf" name="Gas" stroke="#2563eb" dot={false} strokeWidth={2} />
      </AreaChart>
)}</ZoomChart>
  );
}

export function NumericCharts({ history }: { history: HistRow[] }) {
  const data = history.slice(1);
  return (
    <div className="two-col">
      <div className="card chart-card">
        <div className="card-head">
          <h3>Time step adaptif</h3>
          <span className="muted">Δ t (hari), skala log</span>
        </div>
        <ZoomChart data={data} height={240}>{(view, zoomed) => (
          <LineChart data={view} margin={{ top: 8, right: 16, left: 4, bottom: 0 }}>
            <CartesianGrid stroke={grid} strokeDasharray="3 3" />
            <XAxis dataKey="tDay" type="number" domain={zoomed ? ["dataMin", "dataMax"] : [0, "dataMax"]} stroke={axis} tick={{ fontSize: 11 }} tickFormatter={(v) => fmt1(v)} />
            <YAxis stroke={axis} tick={{ fontSize: 11 }} scale="log" domain={["auto", "auto"]} width={58} />
            <Tooltip
              contentStyle={tooltipStyle}
              labelFormatter={(v) => `t = ${fmt1(Number(v))} hari`}
              formatter={(v: number) => [`${v.toFixed(4)} hari`, "dt"]}
            />
            <Line type="monotone" dataKey="dtDay" stroke="#111111" strokeWidth={2} dot={{ r: 2 }} />
          </LineChart>
)}</ZoomChart>
      </div>
      <div className="card chart-card">
        <div className="card-head">
          <h3>Residual ternormalisasi</h3>
          <span className="muted">η r akhir step, batas 1e-7</span>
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
            <Line type="monotone" dataKey="etaR" stroke="#111111" strokeWidth={2} dot={{ r: 2 }} />
          </LineChart>
)}</ZoomChart>
      </div>
    </div>
  );
}

export function ProfileChart({
  values,
  nx,
  dx,
  label,
}: {
  values: number[];
  nx: number;
  dx: number;
  label: string;
}) {
  const data = values.map((v, i) => ({ x: (i + 0.5) * dx, value: v }));
  const wellX = (Math.floor(nx / 2) + 0.5) * dx;
  return (
    <ZoomChart data={data} height={205}>{(view, zoomed) => (
      <LineChart data={view} margin={{ top: 8, right: 12, left: 0, bottom: 16 }}>
        <CartesianGrid stroke={grid} strokeDasharray="3 3" />
        <XAxis
          dataKey="x"
          stroke={axis}
          tick={{ fontSize: 10 }}
          tickFormatter={(v) => fmtInt(v)}
          label={{ value: "Jarak x (ft), bukan kedalaman", position: "insideBottom", offset: -8, fill: axis, fontSize: 10 }}
        />
        <YAxis
          stroke={axis}
          tick={{ fontSize: 10 }}
          domain={["auto", "auto"]}
          width={58}
          label={{ value: "Tekanan (psia)", angle: -90, position: "insideLeft", offset: 6, fill: axis, fontSize: 9 }}
        />
        <Tooltip
          contentStyle={tooltipStyle}
          labelFormatter={(v) => `x = ${fmtInt(Number(v))} ft`}
          formatter={(v: number) => [`${fmt1(v)} ${label}`, "tekanan"]}
        />
        <ReferenceLine
          x={wellX}
          stroke="#b91c1c"
          strokeDasharray="4 4"
          label={{ value: "sumur", position: "top", fill: "#b91c1c", fontSize: 10 }}
        />
        <Line type="monotone" dataKey="value" stroke="#111111" strokeWidth={2} dot={{ r: 2.5 }} />
      </LineChart>
)}</ZoomChart>
  );
}
