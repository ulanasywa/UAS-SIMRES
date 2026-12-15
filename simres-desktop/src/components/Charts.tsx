import React from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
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

export function PressureChart({ history }: { history: HistRow[] }) {
  return (
    <ResponsiveContainer width="100%" height={280}>
      <LineChart data={history} margin={{ top: 8, right: 16, left: 4, bottom: 0 }}>
        <CartesianGrid stroke={grid} strokeDasharray="3 3" />
        <XAxis
          dataKey="tDay"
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
        <Tooltip
          contentStyle={tooltipStyle}
          labelFormatter={(v) => `t = ${fmt1(Number(v))} hari`}
          formatter={(v: number, name: string) => [`${fmt1(v)} psia`, name]}
        />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <Line type="monotone" dataKey="pWell" name="Blok sumur" stroke="#111111" strokeWidth={2.2} dot={false} />
        <Line type="monotone" dataKey="pAvg" name="Rata-rata reservoir" stroke="#2563eb" strokeWidth={2} dot={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function ProductionChart({ history }: { history: HistRow[] }) {
  const data = history.map((h) => ({ ...h, npGMmscf: h.npGScf / 1e6 }));
  return (
    <ResponsiveContainer width="100%" height={280}>
      <AreaChart data={data} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
        <defs>
          <linearGradient id="oilFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#111111" stopOpacity={0.18} />
            <stop offset="100%" stopColor="#111111" stopOpacity={0.01} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke={grid} strokeDasharray="3 3" />
        <XAxis dataKey="tDay" stroke={axis} tick={{ fontSize: 11 }} tickFormatter={(v) => fmt1(v)} />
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
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <Area yAxisId="oil" type="monotone" dataKey="npOStb" name="Oil" stroke="#111111" fill="url(#oilFill)" strokeWidth={2} />
        <Line yAxisId="gas" type="monotone" dataKey="npGMmscf" name="Gas" stroke="#2563eb" dot={false} strokeWidth={2} />
      </AreaChart>
    </ResponsiveContainer>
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
        <ResponsiveContainer width="100%" height={240}>
          <LineChart data={data} margin={{ top: 8, right: 16, left: 4, bottom: 0 }}>
            <CartesianGrid stroke={grid} strokeDasharray="3 3" />
            <XAxis dataKey="tDay" stroke={axis} tick={{ fontSize: 11 }} tickFormatter={(v) => fmt1(v)} />
            <YAxis stroke={axis} tick={{ fontSize: 11 }} scale="log" domain={["auto", "auto"]} width={58} />
            <Tooltip
              contentStyle={tooltipStyle}
              labelFormatter={(v) => `t = ${fmt1(Number(v))} hari`}
              formatter={(v: number) => [`${v.toFixed(4)} hari`, "dt"]}
            />
            <Line type="monotone" dataKey="dtDay" stroke="#111111" strokeWidth={2} dot={{ r: 2 }} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="card chart-card">
        <div className="card-head">
          <h3>Residual ternormalisasi</h3>
          <span className="muted">η r akhir step, batas 1e-7</span>
        </div>
        <ResponsiveContainer width="100%" height={240}>
          <LineChart data={data} margin={{ top: 8, right: 16, left: 4, bottom: 0 }}>
            <CartesianGrid stroke={grid} strokeDasharray="3 3" />
            <XAxis dataKey="tDay" stroke={axis} tick={{ fontSize: 11 }} tickFormatter={(v) => fmt1(v)} />
            <YAxis stroke={axis} tick={{ fontSize: 11 }} scale="log" domain={["auto", "auto"]} width={58} />
            <Tooltip
              contentStyle={tooltipStyle}
              labelFormatter={(v) => `t = ${fmt1(Number(v))} hari`}
              formatter={(v: number) => [v.toExponential(2), "eta r"]}
            />
            <Line type="monotone" dataKey="etaR" stroke="#111111" strokeWidth={2} dot={{ r: 2 }} />
          </LineChart>
        </ResponsiveContainer>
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
    <ResponsiveContainer width="100%" height={205}>
      <LineChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 16 }}>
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
    </ResponsiveContainer>
  );
}
