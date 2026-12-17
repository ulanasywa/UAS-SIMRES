import { Ib } from "./InfoHost";
import React, { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ReferenceLine,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import NumericIcon, { type NumericIconKind } from "./NumericIcons";
import ZoomChart from "./ZoomChart";
import type { SimParams, SimResult, StepRow } from "../types";
import GridConnections from "./GridConnections";

const grid = "#e3e6eb";
const axis = "#5b6371";
const INK = "#111111";
const BAD = "#dc2626";
const BLUE = "#257de0";
const tip = { background: "#fff", border: "1px solid #cfd4dc", color: INK, borderRadius: 6, fontSize: 12 };

const nf = (v: number, d = 0) =>
  Number.isFinite(v) ? v.toLocaleString("id-ID", { minimumFractionDigits: d, maximumFractionDigits: d }) : "-";
const sci = (v: number) => (Number.isFinite(v) ? v.toExponential(2) : "-");
const pos = (v: number) => (v > 1e-16 ? v : 1e-16); // lantai untuk sumbu log

/** Sumbu log: domain diberi ruang setengah sampai dua kali lipat di kedua ujung (titik tidak terpotong), tick di tiap dekade. */
function logAxis(vals: (number | null | undefined)[], extra: number[] = []): { domain: [number, number]; ticks: number[] } {
  const all = [...vals, ...extra].filter((v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0);
  if (!all.length) return { domain: [1e-10, 1e-6], ticks: [1e-10, 1e-8, 1e-6] };
  const lo = Math.min(...all) / 2;
  const hi = Math.max(...all) * 2;
  const k0 = Math.ceil(Math.log10(lo) - 1e-9);
  const k1 = Math.floor(Math.log10(hi) + 1e-9);
  const stepK = k1 - k0 > 7 ? 2 : 1;
  const ticks: number[] = [];
  for (let k = k0; k <= k1; k += stepK) ticks.push(Number(`1e${k}`));
  if (ticks.length < 3) {
    for (let k = k0 - 1; k <= k1; k++) for (const m of [2, 5]) {
      const v = Number(`${m}e${k}`);
      if (v >= lo && v <= hi) ticks.push(v);
    }
    ticks.sort((a, b) => a - b);
  }
  return { domain: [lo, hi], ticks };
}
const logTick = (v: number) => {
  const e = Math.floor(Math.log10(v) + 1e-9);
  const m = v / Math.pow(10, e);
  return Math.abs(m - 1) < 1e-6 ? `1e${e}` : `${Math.round(m)}e${e}`;
};

type YMode = "log" | "lin";

/** Props sumbu y η: log (tick tiap dekade) atau linear mulai dari 0 (batas toleransi hanya tampil bila masuk rentang data). */
function etaAxis(mode: YMode, vals: (number | null | undefined)[], tol: number | null) {
  if (mode === "log") {
    const ya = logAxis(vals, tol === null ? [] : [tol]);
    return { scale: "log" as const, domain: ya.domain, ticks: ya.ticks, tickFormatter: logTick };
  }
  const mx = Math.max(0, ...vals.filter((v): v is number => typeof v === "number" && Number.isFinite(v)));
  return { scale: "linear" as const, domain: [0, mx > 0 ? mx * 1.15 : 1] as [number, number], ticks: undefined, tickFormatter: (v: number) => (v === 0 ? "0" : v.toExponential(1)) };
}

function YModeSwitch({ mode, onChange }: { mode: YMode; onChange: (m: YMode) => void }) {
  return (
    <div className="cr-seg" role="group" aria-label="Skala sumbu y">
      {(["log", "lin"] as const).map((m) => (
        <button key={m} type="button" className={mode === m ? "on" : ""} onClick={() => onChange(m)}>{m === "log" ? "Log" : "Linier"}</button>
      ))}
    </div>
  );
}

export type SolverSub = "residual" | "convergence" | "retries" | "grid" | "newton";
type Sub = SolverSub | "lead";
const SUBS: { id: SolverSub; label: string; icon: NumericIconKind }[] = [
  { id: "residual", label: "Residual", icon: "residual" },
  { id: "convergence", label: "Konvergensi", icon: "convergence" },
  { id: "retries", label: "Langkah diulang", icon: "retry" },
  { id: "grid", label: "Koneksi grid", icon: "grid" },
  { id: "newton", label: "Koreksi Newton", icon: "newton" },
];

const Eq = ({ children }: { children: React.ReactNode }) => <div className="sv-eq">{children}</div>;

const PHASE_NAME = { o: "Oil", w: "Air", g: "Gas" } as const;

/**
 * Tabel residual tak berdimensi per sel (baris) dan per fasa (kolom) pada satu iterasi Newton.
 * Grid kecil: semua sel. Grid besar: hanya sel dengan residual terbesar (`worst` dari mesin).
 */
function CellResidualTable({ step, nx, ny, tol }: { step: StepRow | undefined; nx: number; ny: number; tol: number }) {
  const its = (step?.iters ?? []).filter((it) => (it.cells && it.cells.length > 0) || (it.worst && it.worst.length > 0));
  const [it, setIt] = useState<number | null>(null);
  const [byMax, setByMax] = useState(true);
  if (!step || its.length === 0) {
    const hasLog = (step?.iters?.length ?? 0) > 0;
    return (
      <div className="card sv-empty">
        <b>Residual per sel dan fasa belum tersedia untuk step ini.</b>
        <span>
          {hasLog
            ? "Anggaran data run untuk catatan per sel sudah habis sebelum step ini. Perkecil grid atau persingkat simulasi."
            : "Jalankan ulang simulasi (tombol ▶) dengan mesin terbaru supaya residual per sel tercatat."}
        </span>
      </div>
    );
  }
  const cur = its.find((x) => x.iter === it) ?? its[its.length - 1];
  const full = !!cur.cells && cur.cells.length > 0;
  const nCells = nx * ny;
  type Row = { k: number; o: number; w: number; g: number; m: number };
  const rows: Row[] = full
    ? Array.from({ length: cur.cells!.length / 3 }, (_, k) => {
        const o = cur.cells![3 * k];
        const w = cur.cells![3 * k + 1];
        const g = cur.cells![3 * k + 2];
        return { k, o, w, g, m: Math.max(o, w, g) };
      })
    : (cur.worst as number[][]).map(([k, o, w, g]) => ({ k, o, w, g, m: Math.max(o, w, g) }));
  const sorted = full && !byMax ? rows : [...rows].sort((a, b) => b.m - a.m);
  const maxOf = (f: (r: Row) => number) => Math.max(...rows.map(f));
  const tot = { o: maxOf((r) => r.o), w: maxOf((r) => r.w), g: maxOf((r) => r.g) };
  const all = Math.max(tot.o, tot.w, tot.g, 1e-300);
  const FLOOR = 1e-16;
  const lo = Math.log10(FLOOR);
  const hi = Math.log10(Math.max(all, FLOOR * 10));
  const bar = (v: number) => Math.max(0, Math.min(1, (Math.log10(Math.max(v, FLOOR)) - lo) / (hi - lo)));
  // hanya satu sel per fasa yang ditandai sebagai terbesar (kalau semua sama, baris pertama saja)
  const topAt = {
    o: sorted.findIndex((r) => r.o === tot.o),
    w: sorted.findIndex((r) => r.w === tot.w),
    g: sorted.findIndex((r) => r.g === tot.g),
  };
  const nOver = full ? rows.filter((r) => r.m > tol).length : cur.nOver ?? 0;
  const worstRow = sorted.reduce((a, b) => (b.m > a.m ? b : a), sorted[0]);
  const worstPh = (["o", "w", "g"] as const).reduce((a, b) => (worstRow[b] > worstRow[a] ? b : a), "o" as "o" | "w" | "g");
  const ij = (k: number) => `(${(k % nx) + 1}, ${Math.floor(k / nx) + 1})`;
  const cell = (v: number, ph: "o" | "w" | "g", idx: number) => (
    <td className={"cr-num" + (v > tol ? " over" : "") + (idx === topAt[ph] ? " top" : "")}>
      <span>{sci(v)}</span>
      <i style={{ ["--w" as string]: bar(v) }} />
    </td>
  );
  return (
    <div className="card cr">
      <div className="card-head">
        <h3>Residual per sel dan fasa<Ib k="residual" /></h3>
        <span className="muted">step #{step.step}</span>
      </div>
      <p className="cr-how">
        Tiap angka menunjukkan seberapa jauh kesetimbangan massa sebuah sel (untuk satu fasa) belum terpenuhi, dibagi volume pori
        supaya bisa dibandingkan antar sel. Newton berhenti bila <b>semua</b> angka di bawah toleransi {sci(tol)}.
      </p>
      <div className="cr-sum">
        <div>
          <small>Sel paling jauh dari konvergen</small>
          <b>Blok {worstRow.k + 1} {ij(worstRow.k)}</b>
          <em>fasa {PHASE_NAME[worstPh]} · {sci(worstRow.m)}</em>
        </div>
        <div className={nOver === 0 ? "ok" : "bad"}>
          <small>Sel di atas toleransi</small>
          <b>{nOver === 0 ? "Tidak ada" : `${nf(nOver)} dari ${nf(nCells)}`}</b>
          <em>{nOver === 0 ? "semua sel sudah konvergen" : `${nf((100 * nOver) / nCells, nOver / nCells < 0.1 ? 1 : 0)}% sel belum konvergen`}</em>
        </div>
        <div>
          <small>η<sub>r</sub> iterasi ini</small>
          <b>{sci(cur.etaR)}</b>
          <em>nilai terbesar di tabel</em>
        </div>
      </div>
      <div className="cr-tools">
        <label className="sv-pick">
          <span>Iterasi</span>
          <select value={cur.iter} onChange={(e) => setIt(Number(e.target.value))}>
            {its.map((x) => (
              <option key={x.iter} value={x.iter}>
                {x.iter === 0 ? "0 · awal step" : `${x.iter} · setelah koreksi`} · ηᵣ = {sci(x.etaR)}
              </option>
            ))}
          </select>
        </label>
        {full ? (
          <div className="cr-seg" role="group" aria-label="Urutan baris">
            <button type="button" className={byMax ? "on" : ""} onClick={() => setByMax(true)}>Terbesar dulu</button>
            <button type="button" className={!byMax ? "on" : ""} onClick={() => setByMax(false)}>Nomor blok</button>
          </div>
        ) : (
          <span className="cr-limit">Grid {nx} × {ny}: menampilkan {rows.length} sel dengan residual terbesar dari {nf(nCells)} sel</span>
        )}
        <span className="cr-key"><i className="over" /> di atas toleransi</span>
      </div>
      <div className="table-wrap cr-wrap">
        <table className="cr-table">
          <colgroup><col className="c-blk" /><col className="c-ij" /><col /><col /><col /><col /></colgroup>
          <thead>
            <tr><th>Blok</th><th>(i, j)</th><th>Oil</th><th>Air</th><th>Gas</th><th>Terbesar di sel</th></tr>
          </thead>
          <tbody>
            {sorted.map((r, ri) => (
              <tr key={r.k}>
                <td>{r.k + 1}</td>
                <td className="muted">{ij(r.k)}</td>
                {cell(r.o, "o", ri)}
                {cell(r.w, "w", ri)}
                {cell(r.g, "g", ri)}
                <td className={"mono" + (r.m > tol ? " over-t" : "")}>{sci(r.m)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={2}>Terbesar per fasa</td>
              <td className="mono">{sci(tot.o)}</td>
              <td className="mono">{sci(tot.w)}</td>
              <td className="mono">{sci(tot.g)}</td>
              <td className="mono"><b>{sci(all)}</b></td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

/**
 * Panel solver. `subs` memilih sub-tab yang ditampilkan (default semua); `lead` menambahkan satu sub-tab pembuka
 * dengan isi sendiri. Satu sub-tab saja berarti bilah sub-tab disembunyikan.
 */
export default function SolverPanel({
  result,
  params,
  subs = SUBS.map((s) => s.id),
  lead,
}: {
  result: SimResult;
  params: SimParams;
  subs?: SolverSub[];
  lead?: { label: string; icon?: NumericIconKind; node: React.ReactNode };
}) {
  const tabs: { id: Sub; label: string; icon?: NumericIconKind }[] = [
    ...(lead ? [{ id: "lead" as Sub, label: lead.label, icon: lead.icon }] : []),
    ...SUBS.filter((s) => subs.includes(s.id)),
  ];
  const [sub, setSub] = useState<Sub>(tabs[0]?.id ?? "residual");
  const steps = result.steps;
  const hasIters = steps.some((s) => (s.iters?.length ?? 0) > 0);
  // default: step diterima terakhir yang paling banyak iterasinya
  const defaultStep = useMemo(() => {
    const acc = steps.filter((s) => s.accepted);
    if (!acc.length) return steps[steps.length - 1]?.step ?? 1;
    return acc.reduce((m, s) => (s.newtonIter >= m.newtonIter ? s : m), acc[0]).step;
  }, [steps]);
  const [stepNo, setStepNo] = useState<number | null>(null);
  const [yMode, setYMode] = useState<YMode>("log");
  const cur: StepRow | undefined = steps.find((s) => s.step === (stepNo ?? defaultStep)) ?? steps[0];

  const stepPicker = (
    <label className="sv-pick">
      <span>Step</span>
      <select value={cur?.step ?? 1} onChange={(e) => setStepNo(Number(e.target.value))}>
        {steps.map((s) => (
          <option key={s.step} value={s.step}>
            #{s.step} · t = {nf(s.tDay, 2)} · Δt = {nf(s.dtDay, 4)} · {s.accepted ? "diterima" : "ditolak"} · {s.newtonIter} iter
          </option>
        ))}
      </select>
    </label>
  );

  const NoIters = (
    <div className="card sv-empty">
      <b>Log per iterasi belum ada di hasil ini.</b>
      <span>Jalankan ulang simulasi (tombol ▶) dengan mesin terbaru supaya residual dan koreksi tiap iterasi Newton tercatat.</span>
    </div>
  );

  const iters = (cur?.iters ?? []).map((it) => ({ ...it, eta: pos(it.etaR) }));
  const rejected = steps.filter((s) => !s.accepted);

  return (
    <div className="sv">
      {tabs.length > 1 ? (
      <nav className="tabs sv-tabs" role="tablist" aria-label="Solver">
        {tabs.map((s) => (
          <button key={s.id} role="tab" aria-selected={sub === s.id} className={sub === s.id ? "active" : ""} onClick={() => setSub(s.id)} type="button">
            {s.icon ? <NumericIcon kind={s.icon} /> : null}
            <span>{s.label}</span>
          </button>
        ))}
      </nav>
      ) : null}

      {sub === "lead" && lead ? <div className="sv-pane" key="lead">{lead.node}</div> : null}

      {sub === "residual" ? (
        <div className="sv-pane" key="residual">
          <div className="sv-row">
            {stepPicker}
          </div>
          <div className="two-col">
            <div className="card chart-card">
              <div className="card-head">
                <h3>Tiap iterasi Newton<Ib k="iter" /></h3>
                <span className="muted">step #{cur?.step}</span>
                <YModeSwitch mode={yMode} onChange={setYMode} />
              </div>
              {hasIters ? (
                <ZoomChart data={iters} height={270}>{(view, zoomed) => {
                  const ya = etaAxis(yMode, view.map((d) => d.eta), params.tolRes);
                  return (
                  <LineChart data={view} margin={{ top: 12, right: 20, left: 4, bottom: 24 }}>
                    <CartesianGrid stroke={grid} strokeDasharray="3 3" />
                    <XAxis dataKey="iter" type="number" domain={zoomed ? ["dataMin", "dataMax"] : [0, "dataMax"]} allowDecimals={false} stroke={axis} tick={{ fontSize: 11 }} label={{ value: "iterasi Newton", position: "insideBottom", offset: -12, fontSize: 11, fill: axis }} />
                    <YAxis scale={ya.scale} domain={ya.domain} ticks={ya.ticks} stroke={axis} tick={{ fontSize: 11 }} width={58} tickFormatter={ya.tickFormatter} allowDataOverflow
                      label={{ value: "ηᵣ", angle: -90, position: "insideLeft", offset: 8, fill: axis, fontSize: 12 }} />
                    <Tooltip contentStyle={tip} labelFormatter={(v) => `iterasi ${v}`} formatter={(v: number) => [sci(v), "ηᵣ"]} />
                    <ReferenceLine y={params.tolRes} stroke={BAD} strokeDasharray="5 4" label={{ value: `batas ${sci(params.tolRes)}`, position: "insideTopRight", fill: BAD, fontSize: 11 }} />
                    <Line type="linear" dataKey="eta" stroke={INK} strokeWidth={2.2} dot={{ r: 3.5, fill: "#fff", stroke: INK, strokeWidth: 2 }} isAnimationActive={false} />
                  </LineChart>
                  );
                }}</ZoomChart>
              ) : (
                NoIters
              )}
            </div>
            <div className="card chart-card">
              <div className="card-head">
                <h3>Residual akhir tiap step<Ib k="residual" /></h3>
                <span className="muted">merah = ditolak</span>
                <YModeSwitch mode={yMode} onChange={setYMode} />
              </div>
              <ZoomChart data={steps.map((s) => ({ step: s.step, ok: s.accepted ? pos(s.etaR) : null, bad: s.accepted ? null : pos(s.etaR) }))} height={270}>{(view) => {
                const ya = etaAxis(yMode, view.flatMap((d) => [d.ok, d.bad]), null);
                return (
                <LineChart data={view} margin={{ top: 12, right: 20, left: 4, bottom: 24 }}>
                  <CartesianGrid stroke={grid} strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="step" type="number" domain={["dataMin", "dataMax"]} allowDecimals={false} interval="preserveStartEnd" minTickGap={14} stroke={axis} tick={{ fontSize: 11 }} label={{ value: "step", position: "insideBottom", offset: -12, fontSize: 11, fill: axis }} />
                  <YAxis scale={ya.scale} domain={ya.domain} ticks={ya.ticks} stroke={axis} tick={{ fontSize: 11 }} width={58} tickFormatter={ya.tickFormatter} allowDataOverflow
                    label={{ value: "ηᵣ", angle: -90, position: "insideLeft", offset: 8, fill: axis, fontSize: 12 }} />
                  <Tooltip contentStyle={tip} labelFormatter={(v) => `step ${v}`} formatter={(v: number, k) => [sci(v), k === "bad" ? "ditolak" : "diterima"]} />
                  <Line type="linear" dataKey="ok" stroke={INK} strokeWidth={2} dot={{ r: 2.6, fill: "#fff", stroke: INK, strokeWidth: 1.6 }} connectNulls isAnimationActive={false} />
                  <Line dataKey="bad" stroke={BAD} strokeWidth={0} dot={{ r: 4.5, fill: BAD, stroke: "#fff", strokeWidth: 1.5 }} isAnimationActive={false} />
                </LineChart>
                );
              }}</ZoomChart>
            </div>
          </div>
          <CellResidualTable step={cur} nx={result.nx} ny={result.ny} tol={params.tolRes} />
        </div>
      ) : null}

      {sub === "convergence" ? (
        <div className="sv-pane" key="convergence">
          <div className="sv-stats">
            <div><span>Step diterima</span><b>{nf(result.summary.acceptedSteps)}</b></div>
            <div><span>Step ditolak</span><b>{nf(result.summary.rejectedSteps)}</b></div>
            <div><span>Iterasi Newton rata-rata</span><b>{nf(result.summary.meanNewtonIter, 2)}</b></div>
            <div><span>Iterasi Newton maksimum</span><b>{nf(result.summary.maxNewtonIter)}</b></div>
            <div><span>η<sub>r</sub> maksimum</span><b>{sci(result.summary.maxEtaR)}</b></div>
          </div>
          <div className="two-col">
            <div className="card chart-card">
              <div className="card-head">
                <h3>Iterasi Newton per step<Ib k="iter" /></h3>
                <span className="muted">batas {params.newtonMaxIter}</span>
              </div>
              <ZoomChart data={steps} height={240}>{(view, zoomed) => (
                <BarChart data={view} margin={{ top: 8, right: 16, left: 4, bottom: 0 }}>
                  <CartesianGrid stroke={grid} strokeDasharray="3 3" />
                  <XAxis dataKey="step" stroke={axis} tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} stroke={axis} tick={{ fontSize: 11 }} width={34} />
                  <Tooltip contentStyle={tip} labelFormatter={(v) => `step ${v}`} formatter={(v: number) => [v, "iterasi"]} />
                  <Bar dataKey="newtonIter" isAnimationActive={false}>
                    {view.map((s) => (
                      <Cell key={s.step} fill={s.accepted ? INK : BAD} />
                    ))}
                  </Bar>
                </BarChart>
)}</ZoomChart>
            </div>
            <div className="card chart-card">
              <div className="card-head">
                <h3>Material Balance<Ib k="mb" /></h3>
                <span className="muted">galat dalam % terhadap inventaris, skala log</span>
              </div>
              <ZoomChart data={result.history.slice(1).map((h) => ({ t: h.tDay, o: pos(h.eOPct), w: pos(h.eWPct), g: pos(h.eGPct) }))} height={240}>{(view, zoomed) => (
                <LineChart data={view} margin={{ top: 8, right: 16, left: 4, bottom: 0 }}>
                  <CartesianGrid stroke={grid} strokeDasharray="3 3" />
                  <XAxis dataKey="t" stroke={axis} tick={{ fontSize: 11 }} tickFormatter={(v) => nf(Number(v), 0)} />
                  <YAxis scale="log" domain={["auto", "auto"]} stroke={axis} tick={{ fontSize: 11 }} width={62} tickFormatter={(v) => Number(v).toExponential(0)} allowDataOverflow />
                  <Tooltip contentStyle={tip} labelFormatter={(v) => `t = ${nf(Number(v), 2)} hari`} formatter={(v: number, k) => [sci(v) + " %", k === "o" ? "oil" : k === "w" ? "air" : "gas"]} />
                  <Line dataKey="o" stroke={INK} strokeWidth={2} dot={false} isAnimationActive={false} />
                  <Line dataKey="w" stroke={BLUE} strokeWidth={2} dot={false} isAnimationActive={false} />
                  <Line dataKey="g" stroke={BAD} strokeWidth={2} dot={false} isAnimationActive={false} />
                </LineChart>
)}</ZoomChart>
              <div className="sv-legend"><span><i style={{ background: INK }} />oil</span><span><i style={{ background: BLUE }} />air</span><span><i style={{ background: BAD }} />gas</span></div>
            </div>
          </div>
          <div className="card">
            <div className="card-head">
              <h3>Kriteria konvergensi<Ib k="tolRes" /></h3>
              {stepPicker}
            </div>
            {hasIters && iters.length > 0 ? (
              (() => {
                const last = iters[iters.length - 1];
                const rows = [
                  { k: <>max Δt·|R|·B / V<sub>p</sub></>, v: last.etaR, tol: params.tolRes, u: "" },
                ];
                return (
                  <table className="sv-table">
                    <thead><tr><th>Kriteria (iterasi terakhir)</th><th>Nilai</th><th>Toleransi</th><th>Lolos</th></tr></thead>
                    <tbody>
                      {rows.map((r, i) => (
                        <tr key={i}>
                          <td>{r.k}</td>
                          <td className="mono">{sci(r.v)}{r.u}</td>
                          <td className="mono">{sci(r.tol)}{r.u}</td>
                          <td>{r.v <= r.tol ? <span className="tag good">ya</span> : <span className="tag bad">tidak</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                );
              })()
            ) : (
              NoIters
            )}
            <p className="sv-note">
              Step dinyatakan konvergen bila galat residual ≤ MaxResidErr, lalu perubahan p, Sw, Sg sejak awal step masih di bawah batas. Alasan step #{cur?.step}: <b>{cur?.reason}</b>.
            </p>
          </div>
        </div>
      ) : null}

      {sub === "retries" ? (
        <div className="sv-pane" key="retries">
          <div className="sv-stats">
            <div><span>Step ditolak (retry)</span><b>{nf(rejected.length)}</b></div>
            <div><span>Pemotongan Δt</span><b>× {nf(params.fCut, 2)}</b></div>
            <div><span>Pertumbuhan Δt</span><b>× {nf(params.fGrow, 2)}</b></div>
            <div><span>Δt maks / min</span><b>{nf(params.dtMaxDay)} / {sci(params.dtMinDay)} hari</b></div>
          </div>
          <div className="two-col">
            <div className="card chart-card">
              <div className="card-head">
                <h3>Δt tiap step<Ib k="dt" /></h3>
                <span className="muted">hari, skala log, merah = ditolak</span>
              </div>
              <ZoomChart data={steps.map((s) => ({ step: s.step, ok: s.accepted ? pos(s.dtDay) : null, bad: s.accepted ? null : pos(s.dtDay) }))} height={240}>{(view, zoomed) => (
                <LineChart data={view} margin={{ top: 8, right: 16, left: 4, bottom: 0 }}>
                  <CartesianGrid stroke={grid} strokeDasharray="3 3" />
                  <XAxis dataKey="step" stroke={axis} tick={{ fontSize: 11 }} />
                  <YAxis scale="log" domain={["auto", "auto"]} stroke={axis} tick={{ fontSize: 11 }} width={50} tickFormatter={(v) => nf(Number(v), Number(v) < 1 ? 3 : 1)} />
                  <Tooltip contentStyle={tip} labelFormatter={(v) => `step ${v}`} formatter={(v: number, k) => [`${nf(v, 4)} hari`, k === "bad" ? "ditolak" : "diterima"]} />
                  <ReferenceLine y={params.dtMaxDay} stroke={axis} strokeDasharray="5 4" label={{ value: "Δt maks", position: "insideTopRight", fill: axis, fontSize: 11 }} />
                  <Line type="stepAfter" dataKey="ok" stroke={INK} strokeWidth={2} dot={{ r: 2 }} connectNulls isAnimationActive={false} />
                  <Line dataKey="bad" stroke={BAD} strokeWidth={0} dot={{ r: 4, fill: BAD }} isAnimationActive={false} />
                </LineChart>
)}</ZoomChart>
            </div>
            <div className="card">
              <div className="card-head"><h3>Aturan Δt<Ib k="fGrow" /></h3></div>
              <Eq>Δt<sub>n+1</sub> = min(f<sub>grow</sub> · Δt<sub>n</sub>, Δt<sub>maks</sub>) <span>bila Newton konvergen</span></Eq>
              <Eq>Δt ← f<sub>cut</sub> · Δt <span>bila gagal, lalu step diulang dari state awal</span></Eq>
              <Eq>Δt &lt; Δt<sub>min</sub> <span>simulasi berhenti dengan galat</span></Eq>
              <p className="sv-note">Fully implicit tidak punya batas CFL; Δt hanya dipotong kalau Newton tidak konvergen.</p>
            </div>
          </div>
          <div className="card">
            <div className="card-head"><h3>Step yang diulang<Ib k="fCut" /></h3><span className="muted">{rejected.length ? `${rejected.length} step` : "tidak ada"}</span></div>
            {rejected.length ? (
              <div className="table-wrap">
                <table className="sv-table">
                  <thead><tr><th>Step</th><th>t (hari)</th><th>Δt dicoba</th><th>Iterasi</th><th>η<sub>r</sub></th><th>Alasan</th><th>Δt berikutnya</th></tr></thead>
                  <tbody>
                    {rejected.map((s) => (
                      <tr key={s.step}>
                        <td>{s.step}</td><td>{nf(s.tDay, 3)}</td><td>{nf(s.dtDay, 5)}</td><td>{s.newtonIter}</td>
                        <td className="mono">{sci(s.etaR)}</td><td className="muted">{s.reason}</td><td>{nf(s.dtDay * params.fCut, 5)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="sv-ok">Tidak ada retry: semua {nf(result.summary.acceptedSteps)} step konvergen pada percobaan pertama.</p>
            )}
          </div>
        </div>
      ) : null}

      {sub === "grid" ? (
        <div className="sv-pane" key="grid">
          <GridConnections result={result} params={params} />
        </div>
      ) : null}

      {sub === "newton" ? (
        <div className="sv-pane" key="newton">
          <div className="sv-row">
            <p className="sv-lead">
              Tiap iterasi memecahkan J δx = −r untuk seluruh unknown [<i>p</i>, <i>S</i><sub>w</sub>, <i>S</i><sub>g</sub>], lalu x<sup>k+1</sup> = x<sup>k</sup> + δx (Newton penuh, p, Sw, Sg dipotong ke batas fisik).
            </p>
            {stepPicker}
          </div>
          {hasIters && iters.length > 1 ? (
            <>
              <Eq>
                x<sup>k+1</sup> = x<sup>k</sup> + δx <span>batas {nf(params.dpMaxIterPsia)} psi dan {nf(params.dsMaxIter, 2)} berlaku per langkah waktu, bukan per iterasi</span>
              </Eq>
              <div className="three-col">
                <div className="card chart-card">
                  <div className="card-head"><h3>maks |δp|<Ib k="dpMax" /></h3><span className="muted">psi per iterasi</span></div>
                  <ZoomChart data={iters.slice(1)} height={200}>{(view, zoomed) => (
                    <BarChart data={view} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                      <CartesianGrid stroke={grid} strokeDasharray="3 3" />
                      <XAxis dataKey="iter" stroke={axis} tick={{ fontSize: 11 }} />
                      <YAxis stroke={axis} tick={{ fontSize: 11 }} width={44} />
                      <Tooltip contentStyle={tip} labelFormatter={(v) => `iterasi ${v}`} formatter={(v: number) => [`${nf(v, 4)} psi`, "maks |δp|"]} />
                      <Bar dataKey="maxDp" fill={INK} isAnimationActive={false} />
                    </BarChart>
)}</ZoomChart>
                </div>
                <div className="card chart-card">
                  <div className="card-head"><h3>maks |δS|<Ib k="dsMax" /></h3><span className="muted">per iterasi</span></div>
                  <ZoomChart data={iters.slice(1)} height={200}>{(view, zoomed) => (
                    <BarChart data={view} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                      <CartesianGrid stroke={grid} strokeDasharray="3 3" />
                      <XAxis dataKey="iter" stroke={axis} tick={{ fontSize: 11 }} />
                      <YAxis stroke={axis} tick={{ fontSize: 11 }} width={44} />
                      <Tooltip contentStyle={tip} labelFormatter={(v) => `iterasi ${v}`} formatter={(v: number) => [sci(v), "maks |δS|"]} />
                      <Bar dataKey="maxDs" fill={BLUE} isAnimationActive={false} />
                    </BarChart>
)}</ZoomChart>
                </div>
                <div className="card chart-card">
                  <div className="card-head"><h3>Faktor koreksi<Ib k="alpha" /></h3><span className="muted">selalu 1 (tanpa redaman)</span></div>
                  <ZoomChart data={iters.slice(1)} height={200}>{(view, zoomed) => (
                    <LineChart data={view} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                      <CartesianGrid stroke={grid} strokeDasharray="3 3" />
                      <XAxis dataKey="iter" stroke={axis} tick={{ fontSize: 11 }} />
                      <YAxis domain={[0, 1]} stroke={axis} tick={{ fontSize: 11 }} width={34} />
                      <Tooltip contentStyle={tip} labelFormatter={(v) => `iterasi ${v}`} formatter={(v: number) => [nf(v, 4), "α"]} />
                      <Line dataKey="alpha" stroke={INK} strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} />
                    </LineChart>
)}</ZoomChart>
                </div>
              </div>
              <div className="card">
                <table className="sv-table">
                  <thead><tr><th>Iterasi</th><th>η<sub>r</sub> sesudah koreksi</th><th>α</th><th>maks |δ<i>p</i>| (psi)</th><th>maks |δ<i>S</i>|</th></tr></thead>
                  <tbody>
                    {iters.map((it) => (
                      <tr key={it.iter}>
                        <td>{it.iter === 0 ? "0 (awal)" : it.iter}</td>
                        <td className="mono">{sci(it.etaR)}</td>
                        <td className="mono">{it.iter === 0 ? "-" : nf(it.alpha, 4)}</td>
                        <td className="mono">{it.iter === 0 ? "-" : sci(it.maxDp)}</td>
                        <td className="mono">{it.iter === 0 ? "-" : sci(it.maxDs)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : hasIters ? (
            <div className="card sv-empty"><b>Step ini konvergen tanpa koreksi.</b><span>Residual awalnya sudah di bawah toleransi, jadi tidak ada iterasi Newton.</span></div>
          ) : (
            NoIters
          )}
        </div>
      ) : null}
    </div>
  );
}
