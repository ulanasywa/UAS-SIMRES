import React from "react";
import { CartesianGrid, Legend, Line, LineChart, ReferenceLine, Tooltip, XAxis, YAxis } from "recharts";
import type { SimParams, SimResult } from "../types";
import ZoomChart from "./ZoomChart";
import { IconLegend } from "./LegendIcons";

const GRID = "#e3e6eb";
const AXIS = "#5b6371";
const tip = { background: "#ffffff", border: "1px solid #cfd4dc", color: "#111111", borderRadius: 6, fontSize: 12 };
const fmt = (v: number, d = 5) => v.toLocaleString("id-ID", { maximumFractionDigits: d });
const fmtT = (v: number) => v.toLocaleString("id-ID", { maximumFractionDigits: 1 });

/** Seri Rso (blok sumur, rata-rata) dan GOR produksi dari hasil run. */
export function gorRsoData(result: SimResult, params: SimParams) {
  const n = result.nx * result.ny;
  const h = result.history;
  const wellIdx = (params.wellI - 1) + result.nx * (params.wellJ - 1);
  // R_so dari tabel PVT pada tekanan sel. Sel yang belum pernah melepas gas (p > Pb) tetap di Rso(Pb),
  // sel yang sudah saturated mengikuti Rso jenuh pada tekanannya.
  const pvt = params.pvt;
  const rsoAt = (p: number): number => {
    if (pvt.length < 2) return NaN;
    const q = Math.min(p, params.pb);
    if (q <= pvt[0].p) return pvt[0].rso;
    for (let i = 0; i < pvt.length - 1; i++) {
      const a = pvt[i], b = pvt[i + 1];
      if (q >= a.p && q <= b.p) return a.rso + ((b.rso - a.rso) * (q - a.p)) / (b.p - a.p || 1);
    }
    return pvt[pvt.length - 1].rso;
  };
  const rsoSeries = result.times.map((t, s) => {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += rsoAt(result.p[s * n + i]);
    return { t, well: rsoAt(result.p[s * n + wellIdx]), avg: sum / n };
  });
  // GOR produksi = laju gas / laju oil di sumur; hanya bermakna bila oil mengalir (produser)
  const gorSeries = h.map((r, s) => ({
    t: r.tDay,
    gor: Math.abs(r.qoStbd) > 1e-9 ? r.qgScfd / r.qoStbd : null,
    rso: rsoSeries[s]?.well ?? null,
  }));
  const hasGor = gorSeries.some((x) => x.gor != null);
  return { rsoSeries, gorSeries, hasGor };
}

/** Halaman GOR dan R_so: rasio gas-oil produksi dan kelarutan gas dalam oil terhadap waktu. */
export default function GorRsoCharts({ result, params }: { result: SimResult | null; params: SimParams }) {
  if (!result) {
    return <div className="sat-page"><div className="card"><div className="note-inline">Belum ada hasil. Jalankan simulasi dulu.</div></div></div>;
  }
  const { rsoSeries, gorSeries, hasGor } = gorRsoData(result, params);
  const h = result.history;
  const pAvgSeries = h.map((r) => ({ t: r.tDay, avg: r.pAvg }));

  return (
    <div className="sat-page">
      <div className="sat-top">
        <span className="muted">Ctrl + scroll untuk zoom, seret untuk geser, klik dua kali untuk reset</span>
      </div>
      <div className="sat-row">
        <div className="card chart-card">
          <div className="card-head"><h3>Tekanan rata-rata vs waktu</h3><span className="muted">psia · rata-rata semua blok</span></div>
          <ZoomChart data={pAvgSeries} height={270}>{(view, zoomed) => (
            <LineChart data={view} margin={{ top: 8, right: 16, left: 4, bottom: 22 }}>
              <CartesianGrid stroke={GRID} strokeDasharray="3 3" />
              <XAxis dataKey="t" type="number" domain={zoomed ? ["dataMin", "dataMax"] : [0, "dataMax"]} stroke={AXIS} tick={{ fontSize: 11 }} tickFormatter={fmtT}
                label={{ value: "Waktu (hari)", position: "insideBottom", offset: -12, fill: AXIS, fontSize: 11 }} />
              <YAxis stroke={AXIS} tick={{ fontSize: 11 }} domain={["auto", "auto"]} width={62} tickFormatter={(v) => fmt(Number(v), 0)} />
              <Tooltip contentStyle={tip} labelFormatter={(v) => `t = ${fmtT(Number(v))} hari`} formatter={(v: number) => [`${fmt(v, 1)} psia`, "Tekanan rata-rata"]} />
              {params.pb != null ? <ReferenceLine y={params.pb} stroke="#8a93a3" strokeDasharray="5 4" label={{ value: `Pb ${fmt(params.pb, 1)}`, position: "insideBottomLeft", fill: AXIS, fontSize: 10 }} /> : null}
              <Line type="monotone" dataKey="avg" name="Tekanan rata-rata" stroke="#2563eb" strokeWidth={2.4} dot={false} isAnimationActive={false} />
            </LineChart>
          )}</ZoomChart>
        </div>

        <div className="card chart-card">
          <div className="card-head"><h3>GOR produksi vs waktu</h3><span className="muted">scf/STB · laju gas ÷ laju oil di sumur</span></div>
          {hasGor ? (
            <ZoomChart data={gorSeries} height={270}>{(view, zoomed) => (
              <LineChart data={view} margin={{ top: 8, right: 16, left: 4, bottom: 22 }}>
                <CartesianGrid stroke={GRID} strokeDasharray="3 3" />
                <XAxis dataKey="t" type="number" domain={zoomed ? ["dataMin", "dataMax"] : [0, "dataMax"]} stroke={AXIS} tick={{ fontSize: 11 }} tickFormatter={fmtT}
                label={{ value: "Waktu (hari)", position: "insideBottom", offset: -12, fill: AXIS, fontSize: 11 }} />
                <YAxis stroke={AXIS} tick={{ fontSize: 11 }} domain={["auto", "auto"]} width={62} tickFormatter={(v) => fmt(Number(v), 0)} />
                <Tooltip contentStyle={tip} labelFormatter={(v) => `t = ${fmtT(Number(v))} hari`} formatter={(v: number, name: string) => [`${fmt(v, 1)} scf/STB`, name]} />
                <Legend verticalAlign="top" height={28} content={() => <IconLegend items={[{ kind: "gor", name: "GOR produksi", color: "#00b894" }, { kind: "rso", name: "Rso di blok sumur", color: "#111111" }]} />} />
                <Line type="monotone" dataKey="gor" name="GOR produksi" stroke="#00b894" strokeWidth={2.2} dot={false} connectNulls isAnimationActive={false} />
                <Line type="monotone" dataKey="rso" name="Rso di blok sumur" stroke="#111111" strokeWidth={1.6} strokeDasharray="5 4" dot={false} connectNulls isAnimationActive={false} />
              </LineChart>
            )}</ZoomChart>
          ) : (
            <div className="note-inline">GOR hanya ada bila sumur memproduksi oil (produser).</div>
          )}
        </div>

        <div className="card chart-card">
          <div className="card-head"><h3>R<sub>so</sub> vs waktu</h3><span className="muted">scf/STB · dari tabel PVT pada tekanan sel</span></div>
          <ZoomChart data={rsoSeries} height={270}>{(view, zoomed) => (
            <LineChart data={view} margin={{ top: 8, right: 16, left: 4, bottom: 22 }}>
              <CartesianGrid stroke={GRID} strokeDasharray="3 3" />
              <XAxis dataKey="t" type="number" domain={zoomed ? ["dataMin", "dataMax"] : [0, "dataMax"]} stroke={AXIS} tick={{ fontSize: 11 }} tickFormatter={fmtT}
                label={{ value: "Waktu (hari)", position: "insideBottom", offset: -12, fill: AXIS, fontSize: 11 }} />
              <YAxis stroke={AXIS} tick={{ fontSize: 11 }} domain={["auto", "auto"]} width={62} tickFormatter={(v) => fmt(Number(v), 0)} />
              <Tooltip contentStyle={tip} labelFormatter={(v) => `t = ${fmtT(Number(v))} hari`} formatter={(v: number, name: string) => [`${fmt(v, 1)} scf/STB`, name]} />
              <Legend verticalAlign="top" height={28} content={() => <IconLegend items={[{ kind: "avg", name: "Rata-rata semua blok", color: "#111111" }, { kind: "well", name: "Blok sumur", color: "#f47230" }]} />} />
              <Line type="monotone" dataKey="avg" name="Rata-rata semua blok" stroke="#111111" strokeWidth={1.8} strokeDasharray="5 4" dot={false} isAnimationActive={false} />
              <Line type="monotone" dataKey="well" name="Blok sumur" stroke="#f47230" strokeWidth={2.2} dot={false} isAnimationActive={false} />
            </LineChart>
          )}</ZoomChart>
        </div>
      </div>
    </div>
  );
}
