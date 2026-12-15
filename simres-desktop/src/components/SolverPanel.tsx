import React, { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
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

type Sub = "residual" | "convergence" | "retries" | "grid" | "newton";
const SUBS: { id: Sub; label: string }[] = [
  { id: "residual", label: "Residual" },
  { id: "convergence", label: "Convergence" },
  { id: "retries", label: "Retries" },
  { id: "grid", label: "Grid connections" },
  { id: "newton", label: "Newton corrections" },
];

const Eq = ({ children }: { children: React.ReactNode }) => <div className="sv-eq">{children}</div>;

export default function SolverPanel({ result, params }: { result: SimResult; params: SimParams }) {
  const [sub, setSub] = useState<Sub>("residual");
  const steps = result.steps;
  const hasIters = steps.some((s) => (s.iters?.length ?? 0) > 0);
  // default: step diterima terakhir yang paling banyak iterasinya
  const defaultStep = useMemo(() => {
    const acc = steps.filter((s) => s.accepted);
    if (!acc.length) return steps[steps.length - 1]?.step ?? 1;
    return acc.reduce((m, s) => (s.newtonIter >= m.newtonIter ? s : m), acc[0]).step;
  }, [steps]);
  const [stepNo, setStepNo] = useState<number | null>(null);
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
      <nav className="tabs sv-tabs" role="tablist" aria-label="Solver">
        {SUBS.map((s) => (
          <button key={s.id} role="tab" aria-selected={sub === s.id} className={sub === s.id ? "active" : ""} onClick={() => setSub(s.id)} type="button">
            {s.label}
          </button>
        ))}
      </nav>

      {sub === "residual" ? (
        <div className="sv-pane" key="residual">
          <div className="sv-row">
            <p className="sv-lead">
              Residual ternormalisasi max Δt·|R|·B / V<sub>p</sub>: seberapa jauh persamaan kekekalan oil, air, dan gas di semua blok dari nol.
              Newton berhenti bila η<sub>r</sub> ≤ {sci(params.tolRes)}.
            </p>
            {stepPicker}
          </div>
          <div className="two-col">
            <div className="card chart-card">
              <div className="card-head">
                <h3>Tiap iterasi Newton</h3>
                <span className="muted">step #{cur?.step}, skala log</span>
              </div>
              {hasIters ? (
                <ResponsiveContainer width="100%" height={250}>
                  <LineChart data={iters} margin={{ top: 8, right: 16, left: 4, bottom: 0 }}>
                    <CartesianGrid stroke={grid} strokeDasharray="3 3" />
                    <XAxis dataKey="iter" type="number" domain={[0, "dataMax"]} allowDecimals={false} stroke={axis} tick={{ fontSize: 11 }} label={{ value: "iterasi", position: "insideBottom", offset: -2, fontSize: 11, fill: axis }} />
                    <YAxis scale="log" domain={["auto", "auto"]} stroke={axis} tick={{ fontSize: 11 }} width={62} tickFormatter={(v) => Number(v).toExponential(0)} allowDataOverflow />
                    <Tooltip contentStyle={tip} labelFormatter={(v) => `iterasi ${v}`} formatter={(v: number) => [sci(v), "η r"]} />
                    <ReferenceLine y={params.tolRes} stroke={BAD} strokeDasharray="5 4" label={{ value: "tol", position: "right", fill: BAD, fontSize: 11 }} />
                    <Line type="linear" dataKey="eta" stroke={INK} strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                NoIters
              )}
            </div>
            <div className="card chart-card">
              <div className="card-head">
                <h3>Residual akhir tiap step</h3>
                <span className="muted">merah = ditolak</span>
              </div>
              <ResponsiveContainer width="100%" height={250}>
                <LineChart data={steps.map((s) => ({ step: s.step, ok: s.accepted ? pos(s.etaR) : null, bad: s.accepted ? null : pos(s.etaR) }))} margin={{ top: 8, right: 16, left: 4, bottom: 0 }}>
                  <CartesianGrid stroke={grid} strokeDasharray="3 3" />
                  <XAxis dataKey="step" stroke={axis} tick={{ fontSize: 11 }} />
                  <YAxis scale="log" domain={["auto", "auto"]} stroke={axis} tick={{ fontSize: 11 }} width={62} tickFormatter={(v) => Number(v).toExponential(0)} allowDataOverflow />
                  <Tooltip contentStyle={tip} labelFormatter={(v) => `step ${v}`} formatter={(v: number, k) => [sci(v), k === "bad" ? "ditolak" : "diterima"]} />
                  <ReferenceLine y={params.tolRes} stroke={BAD} strokeDasharray="5 4" />
                  <Line type="monotone" dataKey="ok" stroke={INK} strokeWidth={2} dot={{ r: 2 }} connectNulls isAnimationActive={false} />
                  <Line dataKey="bad" stroke={BAD} strokeWidth={0} dot={{ r: 4, fill: BAD }} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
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
                <h3>Iterasi Newton per step</h3>
                <span className="muted">batas {params.newtonMaxIter}</span>
              </div>
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={steps} margin={{ top: 8, right: 16, left: 4, bottom: 0 }}>
                  <CartesianGrid stroke={grid} strokeDasharray="3 3" />
                  <XAxis dataKey="step" stroke={axis} tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} stroke={axis} tick={{ fontSize: 11 }} width={34} />
                  <Tooltip contentStyle={tip} labelFormatter={(v) => `step ${v}`} formatter={(v: number) => [v, "iterasi"]} />
                  <Bar dataKey="newtonIter" isAnimationActive={false}>
                    {steps.map((s) => (
                      <Cell key={s.step} fill={s.accepted ? INK : BAD} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="card chart-card">
              <div className="card-head">
                <h3>Galat neraca massa</h3>
                <span className="muted">% terhadap inventaris, skala log</span>
              </div>
              <ResponsiveContainer width="100%" height={240}>
                <LineChart data={result.history.slice(1).map((h) => ({ t: h.tDay, o: pos(h.eOPct), w: pos(h.eWPct), g: pos(h.eGPct) }))} margin={{ top: 8, right: 16, left: 4, bottom: 0 }}>
                  <CartesianGrid stroke={grid} strokeDasharray="3 3" />
                  <XAxis dataKey="t" stroke={axis} tick={{ fontSize: 11 }} tickFormatter={(v) => nf(Number(v), 0)} />
                  <YAxis scale="log" domain={["auto", "auto"]} stroke={axis} tick={{ fontSize: 11 }} width={62} tickFormatter={(v) => Number(v).toExponential(0)} allowDataOverflow />
                  <Tooltip contentStyle={tip} labelFormatter={(v) => `t = ${nf(Number(v), 2)} hari`} formatter={(v: number, k) => [sci(v) + " %", k === "o" ? "oil" : k === "w" ? "air" : "gas"]} />
                  <Line dataKey="o" stroke={INK} strokeWidth={2} dot={false} isAnimationActive={false} />
                  <Line dataKey="w" stroke={BLUE} strokeWidth={2} dot={false} isAnimationActive={false} />
                  <Line dataKey="g" stroke={BAD} strokeWidth={2} dot={false} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
              <div className="sv-legend"><span><i style={{ background: INK }} />oil</span><span><i style={{ background: BLUE }} />air</span><span><i style={{ background: BAD }} />gas</span></div>
            </div>
          </div>
          <div className="card">
            <div className="card-head">
              <h3>Kriteria konvergensi</h3>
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
                <h3>Δt tiap step</h3>
                <span className="muted">hari, skala log, merah = ditolak</span>
              </div>
              <ResponsiveContainer width="100%" height={240}>
                <LineChart data={steps.map((s) => ({ step: s.step, ok: s.accepted ? pos(s.dtDay) : null, bad: s.accepted ? null : pos(s.dtDay) }))} margin={{ top: 8, right: 16, left: 4, bottom: 0 }}>
                  <CartesianGrid stroke={grid} strokeDasharray="3 3" />
                  <XAxis dataKey="step" stroke={axis} tick={{ fontSize: 11 }} />
                  <YAxis scale="log" domain={["auto", "auto"]} stroke={axis} tick={{ fontSize: 11 }} width={50} tickFormatter={(v) => nf(Number(v), Number(v) < 1 ? 3 : 1)} />
                  <Tooltip contentStyle={tip} labelFormatter={(v) => `step ${v}`} formatter={(v: number, k) => [`${nf(v, 4)} hari`, k === "bad" ? "ditolak" : "diterima"]} />
                  <ReferenceLine y={params.dtMaxDay} stroke={axis} strokeDasharray="5 4" label={{ value: "Δt maks", position: "insideTopRight", fill: axis, fontSize: 11 }} />
                  <Line type="stepAfter" dataKey="ok" stroke={INK} strokeWidth={2} dot={{ r: 2 }} connectNulls isAnimationActive={false} />
                  <Line dataKey="bad" stroke={BAD} strokeWidth={0} dot={{ r: 4, fill: BAD }} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <div className="card">
              <div className="card-head"><h3>Aturan Δt</h3></div>
              <Eq>Δt<sub>n+1</sub> = min(f<sub>grow</sub> · Δt<sub>n</sub>, Δt<sub>maks</sub>) <span>bila Newton konvergen</span></Eq>
              <Eq>Δt ← f<sub>cut</sub> · Δt <span>bila gagal, lalu step diulang dari state awal</span></Eq>
              <Eq>Δt &lt; Δt<sub>min</sub> <span>simulasi berhenti dengan galat</span></Eq>
              <p className="sv-note">Fully implicit tidak punya batas CFL; Δt hanya dipotong kalau Newton tidak konvergen.</p>
            </div>
          </div>
          <div className="card">
            <div className="card-head"><h3>Step yang diulang</h3><span className="muted">{rejected.length ? `${rejected.length} step` : "tidak ada"}</span></div>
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
                  <div className="card-head"><h3>maks |δp|</h3><span className="muted">psi per iterasi</span></div>
                  <ResponsiveContainer width="100%" height={200}>
                    <BarChart data={iters.slice(1)} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                      <CartesianGrid stroke={grid} strokeDasharray="3 3" />
                      <XAxis dataKey="iter" stroke={axis} tick={{ fontSize: 11 }} />
                      <YAxis stroke={axis} tick={{ fontSize: 11 }} width={44} />
                      <Tooltip contentStyle={tip} labelFormatter={(v) => `iterasi ${v}`} formatter={(v: number) => [`${nf(v, 4)} psi`, "maks |δp|"]} />
                      <Bar dataKey="maxDp" fill={INK} isAnimationActive={false} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="card chart-card">
                  <div className="card-head"><h3>maks |δS|</h3><span className="muted">per iterasi</span></div>
                  <ResponsiveContainer width="100%" height={200}>
                    <BarChart data={iters.slice(1)} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                      <CartesianGrid stroke={grid} strokeDasharray="3 3" />
                      <XAxis dataKey="iter" stroke={axis} tick={{ fontSize: 11 }} />
                      <YAxis stroke={axis} tick={{ fontSize: 11 }} width={44} />
                      <Tooltip contentStyle={tip} labelFormatter={(v) => `iterasi ${v}`} formatter={(v: number) => [sci(v), "maks |δS|"]} />
                      <Bar dataKey="maxDs" fill={BLUE} isAnimationActive={false} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="card chart-card">
                  <div className="card-head"><h3>Faktor koreksi</h3><span className="muted">selalu 1 (tanpa redaman)</span></div>
                  <ResponsiveContainer width="100%" height={200}>
                    <LineChart data={iters.slice(1)} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                      <CartesianGrid stroke={grid} strokeDasharray="3 3" />
                      <XAxis dataKey="iter" stroke={axis} tick={{ fontSize: 11 }} />
                      <YAxis domain={[0, 1]} stroke={axis} tick={{ fontSize: 11 }} width={34} />
                      <Tooltip contentStyle={tip} labelFormatter={(v) => `iterasi ${v}`} formatter={(v: number) => [nf(v, 4), "α"]} />
                      <Line dataKey="alpha" stroke={INK} strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} />
                    </LineChart>
                  </ResponsiveContainer>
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
