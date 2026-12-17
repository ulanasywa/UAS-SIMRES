import { useState } from "react";
import type { SimParams, SimResult } from "../types";
import { TimeStepChart } from "./Charts";
import NumericIcon, { type NumericIconKind } from "./NumericIcons";
import SolverPanel from "./SolverPanel";
import ComputeCost from "./ComputeCost";
import { Ib, InfoProvider, pickInfo, useInfoHost } from "./InfoHost";
import { RESULT_INFO } from "../resultInfo";
import { RUN_INFO } from "../runInfo";
import { NEWTON_INFO } from "../newtonInfo";
import { TIME_INFO } from "../timeInfo";

const NUM_INFO = [
  ...pickInfo(RUN_INFO, ["residual", "iter", "dt"]),
  ...pickInfo(NEWTON_INFO, ["tolRes", "dpMax", "dsMax"]),
  ...pickInfo(TIME_INFO, ["fGrow", "fCut"]),
  ...pickInfo(RESULT_INFO, ["mb", "alpha", "log", "cpu"]),
];

type View = NumericIconKind;

const nf = (v: number, d = 0) =>
  Number.isFinite(v) ? v.toLocaleString("id-ID", { minimumFractionDigits: d, maximumFractionDigits: d }) : "-";
const sci = (v: number) => (Number.isFinite(v) ? v.toExponential(2).replace(".", ",") : "-");

const VIEWS: { id: View; label: string; hint: string }[] = [
  { id: "numeric", label: "Numerik", hint: "Konvergensi Newton: residual, kriteria, dan koreksi tiap iterasi" },
  { id: "solver", label: "Solver", hint: "Koneksi grid dan struktur sistem yang diselesaikan" },
  { id: "cost", label: "CPU Time", hint: "Waktu komputasi dipakai untuk apa saja: Jacobian, linear solver, residual, dan lainnya" },
  { id: "log", label: "Log step", hint: "Seluruh langkah waktu dan langkah yang diulang" },
];

type Filter = "all" | "ok" | "bad";

/** Log seluruh langkah: filter status, dt dengan batang relatif (skala log), pil iterasi, dan baris ditolak ditandai merah. */
function StepLog({ steps, accepted, rejected }: { steps: SimResult["steps"]; accepted: number; rejected: number }) {
  const [filter, setFilter] = useState<Filter>("all");
  const rows = filter === "all" ? steps : steps.filter((s) => (filter === "ok" ? s.accepted : !s.accepted));
  const dts = steps.map((s) => s.dtDay).filter((v) => v > 0);
  const lo = dts.length ? Math.log10(Math.min(...dts)) : 0;
  const hi = dts.length ? Math.log10(Math.max(...dts)) : 1;
  const bar = (v: number) => (hi - lo < 1e-9 || v <= 0 ? 100 : 10 + (90 * (Math.log10(v) - lo)) / (hi - lo));
  const FILTERS: { id: Filter; label: string; n: number }[] = [
    { id: "all", label: "Semua", n: steps.length },
    { id: "ok", label: "Diterima", n: accepted },
    { id: "bad", label: "Ditolak", n: rejected },
  ];
  return (
    <div className="card lg-card">
      <div className="card-head">
        <h3>Log seluruh time step<Ib k="log" /></h3>
        <div className="lg-seg" role="tablist" aria-label="Filter status step">
          {FILTERS.map((f) => (
            <button key={f.id} type="button" role="tab" aria-selected={filter === f.id} className={filter === f.id ? "active" : ""} onClick={() => setFilter(f.id)}>
              {f.id === "ok" ? <i className="ok" /> : f.id === "bad" ? <i className="bad" /> : null}
              {f.label}<em>{nf(f.n)}</em>
            </button>
          ))}
        </div>
      </div>
      <div className="lg-wrap">
        <table className="lg-table">
          <thead>
            <tr><th className="l">Step</th><th>t (hari)</th><th>dt (hari)</th><th>Iterasi</th><th>η<sub className="sym-sub">r</sub></th><th className="l">Status</th><th className="l">Alasan</th></tr>
          </thead>
          <tbody>
            {rows.map((s) => (
              <tr key={s.step} className={s.accepted ? "" : "bad"}>
                <td className="l lg-step">{s.step}</td>
                <td>{nf(s.tDay, 2)}</td>
                <td className="lg-dt"><span>{nf(s.dtDay, 4)}</span><u style={{ width: `${bar(s.dtDay)}%` }} /></td>
                <td><span className={"lg-it " + (s.newtonIter >= 5 ? "hi" : s.newtonIter >= 3 ? "mid" : "lo")}>{s.newtonIter}</span></td>
                <td className="mono">{sci(s.etaR)}</td>
                <td className="l">{s.accepted ? <span className="lg-tag good"><i />diterima</span> : <span className="lg-tag bad"><i />ditolak</span>}</td>
                <td className="l lg-why">{s.reason}</td>
              </tr>
            ))}
            {rows.length === 0 ? <tr><td colSpan={7} className="lg-empty">Tidak ada step dengan status ini.</td></tr> : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/**
 * Halaman Numerik & solver: empat tampilan lewat switcher berikon.
 * Numerik = Newton (ringkasan, residual, konvergensi, koreksi); Solver = koneksi grid; CPU Time = pembagian waktu hitung;
 * Log step = semua langkah dan yang diulang.
 */
export default function NumericPage({ result, params }: { result: SimResult | null; params: SimParams }) {
  const [view, setView] = useState<View>("numeric");
  const { I, drawer, mark } = useInfoHost(NUM_INFO, params, result);

  if (!result) {
    return <div className="sat-page"><div className="card"><div className="note-inline">Belum ada hasil. Jalankan simulasi dulu.</div></div></div>;
  }

  return (
    <div className="sat-page">
      {mark}
      {drawer}
      <InfoProvider value={I}>
      <div className="num-switch prop-switch" role="tablist" aria-label="Tampilan numerik">
        {VIEWS.map((v) => (
          <button key={v.id} type="button" role="tab" aria-selected={view === v.id} className={view === v.id ? "active" : ""} onClick={() => setView(v.id)} title={v.hint}>
            <NumericIcon kind={v.id} />
            <span>{v.label}</span>
          </button>
        ))}
      </div>

      {view === "numeric" ? (
        <SolverPanel key="nv-numeric" result={result} params={params} subs={["residual", "convergence", "newton"]} />
      ) : null}

      {view === "cost" ? <ComputeCost key="nv-cost" result={result} params={params} /> : null}

      {view === "solver" ? <SolverPanel key="nv-solver" result={result} params={params} subs={["grid"]} /> : null}

      {view === "log" ? (
        <SolverPanel key="nv-log" result={result} params={params} subs={["retries"]}
          lead={{ label: "Semua langkah", icon: "log", node: (
            <>
            <TimeStepChart history={result.history} />
            <StepLog steps={result.steps} accepted={result.summary.acceptedSteps} rejected={result.summary.rejectedSteps} />
            </>
          ) }} />
      ) : null}
      </InfoProvider>
    </div>
  );
}
