import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import ZoomChart from "./ZoomChart";
import { Sym } from "./FormKit";
import { Ib } from "./InfoHost";

/** judul grafik -> kunci penjelasan (tombol "i") di halaman PVT dan Rock */
const CHART_INFO: Record<string, string> = { Bo: "bo", "μo": "muo", Rso: "rso", Bg: "bg", "μg": "mug", Bw: "bw", "μw": "muw", "Kr oil-water": "krw", "Kr gas-oil": "krg" };
import { fmtNum, type PvtRow, type SgofRow, type SwofRow, type UnderRow } from "../pvtData";

// Seri kategorikal berurutan tetap (slot 1, 2, 3 palet dataviz yang sudah divalidasi).
// Warna mengikuti entitas: air biru, oil oranye, gas aqua. Oil juga putus-putus
// sebagai encoding kedua agar tetap terbaca untuk buta warna.
const WATER = "#257de0";
const OIL = "#f47230";
const GAS = "#00b894";
const GRID = "#e3e6eb";
const AXIS = "#5b6371";

const tooltipStyle = {
  background: "#ffffff",
  border: "1px solid #cfd4dc",
  color: "#111111",
  borderRadius: 6,
  fontSize: 12,
};

interface Series {
  key: string;
  name: string;
  color: string;
  dash?: string;
}

type Pt = { x: number } & Record<string, number | undefined>;

const ok = (v: number) => Number.isFinite(v);

/** Legend HTML: teks netral, penanda garis mengikuti gaya seri (solid / putus-putus). */
function LegendRow({ series }: { series: Series[] }) {
  return (
    <div className="prop-legend">
      {series.map((s) => (
        <span key={s.key}>
          <svg width="22" height="8" aria-hidden="true">
            <line x1="1" y1="4" x2="21" y2="4" stroke={s.color} strokeWidth="2.4" strokeDasharray={s.dash} strokeLinecap="round" />
          </svg>
          {s.name}
        </span>
      ))}
    </div>
  );
}

interface TipProps {
  active?: boolean;
  label?: number | string;
  payload?: { dataKey?: string | number; name?: string; value?: number; color?: string }[];
  xLabel: string;
}

/** Label sumbu X di SVG: S dengan subskrip (tspan), karena <sub> HTML tidak jalan di SVG. */
function AxisSym({ viewBox, value, fill, fontSize }: { viewBox?: { x: number; y: number; width: number; height: number }; value?: string; fill?: string; fontSize?: number }) {
  const m = /^(S)([wgo])$/.exec(value ?? "");
  if (!viewBox) return null;
  const x = viewBox.x + viewBox.width / 2;
  const y = viewBox.y + viewBox.height + 4;
  return (
    <text x={x} y={y} textAnchor="middle" fill={fill} fontSize={fontSize}>
      {m ? (
        <>
          {m[1]}
          <tspan baselineShift="sub" fontSize={(fontSize ?? 10) * 0.7}>{m[2]}</tspan>
        </>
      ) : (
        value
      )}
    </text>
  );
}

function Tip({ active, payload, label, xLabel }: TipProps) {
  const rows = (payload ?? []).filter((p) => typeof p.value === "number");
  if (!active || rows.length === 0) return null;
  return (
    <div className="prop-tip">
      <div className="prop-tip-h"><Sym>{xLabel}</Sym> = {fmtNum(Number(label), 5)}</div>
      {rows.map((p) => (
        <div key={String(p.dataKey)} className="prop-tip-r">
          <i style={{ background: p.color }} />
          <span>{p.name}</span>
          <b>{fmtNum(p.value as number)}</b>
        </div>
      ))}
    </div>
  );
}

function Mini({
  title,
  unit,
  xLabel,
  yLabel,
  data,
  series,
  log = false,
  yDomain,
  refX,
  refLabel,
  xDomain,
  height = 210,
}: {
  title: string;
  unit?: string;
  xLabel: string;
  yLabel?: string;
  data: Pt[];
  series: Series[];
  log?: boolean;
  yDomain?: [number, number];
  refX?: number;
  refLabel?: string;
  xDomain?: [number | string, number | string];
  height?: number;
}) {
  const pts = data.filter((d) => ok(d.x)).sort((a, b) => a.x - b.x);
  const dots = pts.length <= 24;
  return (
    <div className="prop-chart">
      <div className="prop-head">
        <h3>{title}{CHART_INFO[title] ? <Ib k={CHART_INFO[title]} /> : null}</h3>
        {unit ? <span><Sym>{unit}</Sym></span> : null}
      </div>
      {series.length > 1 ? <LegendRow series={series} /> : null}
      <ZoomChart data={pts} height={height}>{(view, zoomed) => (
        <LineChart data={view} margin={{ top: 10, right: 16, left: 0, bottom: 18 }}>
          <CartesianGrid stroke={GRID} strokeDasharray="3 4" vertical={false} />
          <XAxis
            dataKey="x"
            type="number"
            domain={zoomed ? ["dataMin", "dataMax"] : (xDomain ?? ["dataMin", "dataMax"])}
            stroke={AXIS}
            tick={{ fontSize: 10, fill: AXIS }}
            tickLine={false}
            axisLine={{ stroke: "#cfd4dc" }}
            tickFormatter={(v) => fmtNum(Number(v), 4)}
            label={{ value: xLabel, position: "insideBottom", offset: -10, fill: AXIS, fontSize: 10, content: (p: any) => <AxisSym {...p} /> }}
          />
          <YAxis
            stroke={AXIS}
            tick={{ fontSize: 10, fill: AXIS }}
            tickLine={false}
            axisLine={false}
            scale={log ? "log" : "auto"}
            domain={yDomain ?? ["auto", "auto"]}
            allowDataOverflow={log}
            tickFormatter={(v) => fmtNum(Number(v), 3)}
            width={54}
            label={yLabel ? { value: yLabel, angle: -90, position: "insideLeft", offset: 12, fill: AXIS, fontSize: 10 } : undefined}
          />
          <Tooltip
            cursor={{ stroke: "#9aa3b2", strokeDasharray: "3 3" }}
            content={<Tip xLabel={xLabel} />}
          />
          {refX != null ? (
            <ReferenceLine
              x={refX}
              stroke="#8a93a3"
              strokeDasharray="4 4"
              label={{ value: refLabel, position: "insideTopRight", fill: AXIS, fontSize: 10 }}
            />
          ) : null}
          {series.map((s) => (
            <Line
              key={s.key}
              type="linear"
              dataKey={s.key}
              name={s.name}
              stroke={s.color}
              strokeWidth={2.4}
              strokeDasharray={s.dash}
              strokeLinecap="round"
              dot={dots ? { r: 2.6, fill: s.color, stroke: "#ffffff", strokeWidth: 1.2 } : false}
              activeDot={{ r: 5, fill: s.color, stroke: "#ffffff", strokeWidth: 2 }}
              connectNulls
              isAnimationActive={false}
            />
          ))}
        </LineChart>
)}</ZoomChart>
    </div>
  );
}

/** Gabungkan dua seri berbeda-x menjadi satu dataset (tooltip bersama per x). */
function merge(a: [number, number][], b: [number, number][], ka: string, kb: string): Pt[] {
  const m = new Map<number, Pt>();
  for (const [x, y] of a) m.set(x, { ...(m.get(x) ?? { x }), [ka]: y });
  for (const [x, y] of b) m.set(x, { ...(m.get(x) ?? { x }), [kb]: y });
  return [...m.values()];
}

export function PvtCharts({ rows, under, pb }: { rows: PvtRow[]; under: UnderRow[]; pb: number }) {
  const sat = (f: (r: PvtRow) => number): [number, number][] =>
    rows.filter((r) => ok(r.p) && ok(f(r))).map((r) => [r.p, f(r)]);
  const und = (f: (r: UnderRow) => number): [number, number][] =>
    under.filter((r) => ok(f(r))).map((r) => [r.p, f(r)]);
  // Titik di Pb: baris pertama tabel undersaturated adalah nilai jenuh di Pb (interpolasi tabel).
  const pbPt = under.find((r) => r.p === pb) ?? under[0];
  /** Seri saturated hanya sampai Pb (di atas Pb oil sudah undersaturated), ditutup tepat di titik Pb. */
  const satBelow = (fs: (r: PvtRow) => number, fu: (r: UnderRow) => number): [number, number][] => [
    ...rows.filter((r) => ok(r.p) && ok(fs(r)) && r.p < pb).map((r): [number, number] => [r.p, fs(r)]),
    ...(pbPt && ok(fu(pbPt)) ? ([[pb, fu(pbPt)]] as [number, number][]) : []),
  ];
  const one = (f: (r: PvtRow) => number, positiveOnly = false): Pt[] =>
    sat(f)
      .filter(([, y]) => !positiveOnly || y > 0)
      .map(([x, y]) => ({ x, y }));

  const S: Series = { key: "y", name: "Saturated", color: WATER };
  const both = (fs: (r: PvtRow) => number, fu: (r: UnderRow) => number) => ({
    data: merge(satBelow(fs, fu), und(fu), "sat", "und"),
    series: [
      { key: "sat", name: "Saturated (p ≤ Pb)", color: WATER },
      { key: "und", name: "Undersaturated (p ≥ Pb)", color: OIL, dash: "5 4" },
    ] as Series[],
  });
  const bo = both((r) => r.bo, (r) => r.bo);
  const rso = both((r) => r.rso, (r) => r.rso);
  const bw = both((r) => r.bw, (r) => r.bw);
  const muo = both((r) => r.muo, (r) => r.muo);

  return (
    <div className="prop-charts">
      <Mini title="Bo" unit="rb/STB" xLabel="p (psia)" data={bo.data} series={bo.series} refX={pb} refLabel="Pb" />
      <Mini title="μo" unit="cP" xLabel="p (psia)" data={muo.data} series={muo.series} refX={pb} refLabel="Pb" />
      <Mini title="Rso" unit="scf/STB" xLabel="p (psia)" data={rso.data} series={rso.series} refX={pb} refLabel="Pb" />
      <Mini title="Bg" unit="rcf/scf, skala log" xLabel="p (psia)" data={one((r) => r.bgRcf, true)} series={[S]} log />
      <Mini title="μg" unit="cP" xLabel="p (psia)" data={one((r) => r.mug)} series={[S]} />
      <Mini title="Bw" unit="rb/STB" xLabel="p (psia)" data={bw.data} series={bw.series} refX={pb} refLabel="Pb" />
      <Mini title="μw" unit="cP" xLabel="p (psia)" data={one((r) => r.muw)} series={[S]} />
    </div>
  );
}

/** Parameter Corey yang dipakai mesin (simres_py/model.py COREY); mesin tidak membacanya dari UI. */
export const COREY = { swc: 0.2, sorw: 0.2, sorg: 0.1, sgc: 0.05, krw0: 0.5, kro0: 1.0, krg0: 0.8, nw: 2, no: 2, ng: 2, nog: 2 };

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Kurva Corey (krw, krow terhadap Sw; krg, krog terhadap Sg) dengan rumus yang sama dengan mesin. */
function coreyCurves(n = 101) {
  const c = COREY;
  const xs = Array.from({ length: n }, (_, k) => k / (n - 1));
  return {
    ow: xs.map((x) => ({
      x,
      krw: c.krw0 * clamp01((x - c.swc) / (1 - c.swc - c.sorw)) ** c.nw,
      krow: c.kro0 * clamp01((1 - x - c.sorw) / (1 - c.swc - c.sorw)) ** c.no,
    })),
    go: xs.map((x) => ({
      x,
      krg: c.krg0 * clamp01((x - c.sgc) / (1 - c.swc - c.sorg - c.sgc)) ** c.ng,
      krog: c.kro0 * clamp01((1 - x - c.swc - c.sorg) / (1 - c.swc - c.sorg)) ** c.nog,
    })),
  };
}

export function KrCharts({ swof, sgof, mode = "base" }: { swof: SwofRow[]; sgof: SgofRow[]; mode?: "base" | "corey" }) {
  const corey = mode === "corey";
  const cur = corey ? coreyCurves() : null;
  return (
    <div className="prop-charts prop-charts-2">
      <Mini
        title="Kr oil-water"
        unit={corey ? "vs Sw · Dataset 2" : "vs Sw"}
        xLabel="Sw"
        yLabel="Kr"
        xDomain={[0, 1]}
        yDomain={[0, 1]}
        height={250}
        data={cur ? cur.ow : swof.map((r) => ({ x: r.sw, krw: r.krw, krow: r.krow }))}
        series={[
          { key: "krw", name: "Krw (air)", color: WATER },
          { key: "krow", name: "Krow (oil)", color: OIL, dash: "5 4" },
        ]}
      />
      <Mini
        title="Kr gas-oil"
        unit={corey ? "vs Sg · Dataset 2" : "vs Sg"}
        xLabel="Sg"
        yLabel="Kr"
        xDomain={[0, 1]}
        yDomain={[0, 1]}
        height={250}
        data={cur ? cur.go : sgof.map((r) => ({ x: r.sg, krg: r.krg, krog: r.krog }))}
        series={[
          { key: "krg", name: "Krg (gas)", color: GAS },
          { key: "krog", name: "Krog (oil)", color: OIL, dash: "5 4" },
        ]}
      />
    </div>
  );
}
