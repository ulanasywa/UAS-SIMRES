import { Ib } from "./InfoHost";
import { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, Tooltip, XAxis, YAxis } from "recharts";
import ZoomChart from "./ZoomChart";
import type { SimParams, SimResult } from "../types";

const grid = "#e3e6eb";
const axis = "#5b6371";

const nf = (v: number, d = 0) =>
  Number.isFinite(v) ? v.toLocaleString("id-ID", { minimumFractionDigits: d, maximumFractionDigits: d }) : "-";
/** ms bila di bawah satu detik, selain itu detik. */
const ms = (v: number) => (!Number.isFinite(v) ? "-" : v >= 1000 ? `${nf(v / 1000, 2)} s` : v >= 100 ? `${nf(v, 0)} ms` : `${nf(v, 1)} ms`);
const pct = (v: number) => (v >= 10 ? nf(v, 0) : nf(v, 1)) + "%";

type GroupId = "linear" | "jacobian" | "newton" | "record";

/** Kelompok tampilan; `keys` = tahap di mesin yang dijumlahkan. Urut = urutan tumpukan pada grafik per step. */
const GROUPS: { id: GroupId; dark?: boolean; label: string; note: string; color: string; keys: string[] }[] = [
  { id: "linear", dark: true, label: "Linear solver", note: "Menyelesaikan J·dx = −R (faktorisasi dan substitusi, atau iterasi Krylov) beserta pemeriksaan galatnya", color: "#2563eb", keys: ["factor", "solve", "check"] },
  { id: "jacobian", dark: true, label: "Membangun Jacobian", note: "Perturbasi numerik tiap unknown, dihitung ulang tiap iterasi Newton", color: "#111827", keys: ["jacobian"] },
  { id: "newton", label: "Residual dan update Newton", note: "Menghitung R(x) (PVT, Kr, fluks, sumur) dan memperbarui p, Sw, Sg/Rso beserta perpindahan fasa", color: "#8fb4f6", keys: ["residual", "update"] },
  { id: "record", label: "Pencatatan hasil", note: "Log residual, riwayat, neraca materi, progres ke tampilan, dan inisialisasi", color: "#aab2bf", keys: ["log", "record", "progress", "other"] },
];

/** Tooltip per step: judul + total, lalu tiap tahap (urut sama dengan tumpukan) dengan angka dan porsinya. */
function CostTip({ active, payload }: { active?: boolean; payload?: { payload: Record<string, number | boolean> }[] }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  const total = GROUPS.reduce((a, g) => a + (Number(row[g.id]) || 0), 0);
  return (
    <div className="cc-tip">
      <div className="cc-tip-h">
        <b>Step {String(row.step)}</b>
        {row.rejected ? <em>ditolak</em> : null}
        <span>{ms(total)}</span>
      </div>
      {[...GROUPS].reverse().map((g) => {
        const v = Number(row[g.id]) || 0;
        const share = total > 0 ? (100 * v) / total : 0;
        return (
          <div className="cc-tip-r" key={g.id}>
            <i style={{ background: g.color }} />
            <span>{g.label}</span>
            <b>{ms(v)}</b>
            <u><s style={{ width: `${share}%`, background: g.color }} /></u>
          </div>
        );
      })}
    </div>
  );
}

/** Halaman CPU Time: ke mana waktu hitung simulasi pergi (dari pengukuran di mesin Python). */
export default function ComputeCost({ result, params }: { result: SimResult; params: SimParams }) {
  const prof = result.profile;
  const hasProf = !!prof && Number.isFinite(prof.total) && result.steps.some((s) => s.timing);

  const rows = useMemo(() => {
    if (!prof) return [];
    const total = prof.total || 1;
    return GROUPS.map((g) => {
      const v = g.keys.reduce((a, k) => a + (prof[k] ?? 0), 0);
      return { ...g, ms: v, pct: (100 * v) / total };
    });
  }, [prof]);

  const perStep = useMemo(
    () =>
      result.steps.map((s) => {
        const t = s.timing ?? {};
        const row: Record<string, number | boolean> = { step: s.step, rejected: !s.accepted };
        for (const g of GROUPS) {
          row[g.id] = g.keys.reduce((a, k) => a + (t[k] ?? 0), 0);
        }
        return row;
      }),
    [result.steps],
  );

  if (!hasProf) {
    return (
      <div className="sv-pane">
        <div className="card">
          <div className="note-inline">Hasil ini belum memuat pengukuran waktu. Jalankan ulang simulasi (tombol ▶) dengan mesin terbaru.</div>
        </div>
      </div>
    );
  }

  const top = [...rows].sort((a, b) => b.ms - a.ms)[0];
  const sorted = [...rows].sort((a, b) => b.ms - a.ms);
  const nSteps = result.steps.length;
  const newtonIters = result.steps.reduce((a, s) => a + s.newtonIter, 0);
  const solver = params.linearSolver === "direct" ? "Direct (banded LU)" : params.linearSolver === "gmres" ? "GMRES + ILU(0)" : "BiCGSTAB + ILU(0)";
  const newtonMs = prof!.newton ?? 0;

  return (
    <div className="sv-pane">
      <div className="sv-stats">
        <div><span>Waktu hitung total</span><b>{ms(prof!.total)}</b></div>
        <div><span>Per step</span><b>{ms(prof!.total / Math.max(1, nSteps))}</b></div>
        <div><span>Per iterasi Newton</span><b>{ms(newtonMs / Math.max(1, newtonIters))}</b></div>
        <div><span>Tahap terbesar</span><b>{top.label} · {pct(top.pct)}</b></div>
      </div>

      <div className="card chart-card">
        <div className="card-head">
          <h3>Ke mana waktu komputasi pergi<Ib k="cpu" /></h3>
          <span className="muted">{solver} · {nf(nSteps)} step · {nf(newtonIters)} iterasi Newton</span>
        </div>
        <div className="cc-stack" role="img" aria-label="Pembagian waktu komputasi, total 100%">
          {sorted.filter((r) => r.pct > 0).map((r) => (
            <div key={r.id} className="cc-seg" style={{ flexGrow: r.ms, background: r.color }} title={`${r.label}: ${ms(r.ms)} (${pct(r.pct)})`}>
              {r.pct >= 6 ? <span style={{ color: r.dark ? "#fff" : "#111" }}>{pct(r.pct)}</span> : null}
            </div>
          ))}
        </div>
        <div className="cc-axis"><span>0%</span><span>25%</span><span>50%</span><span>75%</span><span>100%</span></div>
        <div className="cc-rows">
          {sorted.map((r) => (
            <div className="cc-row" key={r.id}>
              <div className="cc-name">
                <i style={{ background: r.color }} />
                <div><b>{r.label}</b><small>{r.note}</small></div>
              </div>
              <div className="cc-val"><b>{ms(r.ms)}</b></div>
              <div className="cc-pct">{pct(r.pct)}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="card chart-card">
        <div className="card-head">
          <h3>Waktu komputasi tiap step<Ib k="cpu" /></h3>
        </div>
        <div className="cc-legend">
          {GROUPS.map((g) => <span key={g.id}><i style={{ background: g.color }} />{g.label}</span>)}
        </div>
        <ZoomChart data={perStep} height={280}>{(view) => (
          <BarChart data={view} margin={{ top: 8, right: 16, left: 4, bottom: 18 }} barCategoryGap={view.length > 60 ? 0 : "18%"}>
            <CartesianGrid stroke={grid} strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="step" stroke={axis} tick={{ fontSize: 11 }} interval="preserveStartEnd" minTickGap={14}
              label={{ value: "step", position: "insideBottom", offset: -10, fontSize: 11, fill: axis }} />
            <YAxis stroke={axis} tick={{ fontSize: 11 }} width={46} tickFormatter={(v) => nf(Number(v), 0)}
              label={{ value: "ms", angle: -90, position: "insideLeft", offset: 12, fill: axis, fontSize: 11 }} />
            <Tooltip content={<CostTip />} cursor={{ fill: "rgba(37,99,235,.07)", stroke: "rgba(37,99,235,.28)", strokeWidth: 1, radius: 4 }}
              animationDuration={120} offset={14} wrapperStyle={{ outline: "none", zIndex: 5 }} />
            {GROUPS.map((g) => (
              <Bar key={g.id} dataKey={g.id} stackId="t" fill={g.color} isAnimationActive={false} />
            ))}
          </BarChart>
        )}</ZoomChart>
      </div>
    </div>
  );
}
