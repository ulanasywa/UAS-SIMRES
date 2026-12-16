import React, { useState } from "react";
import type { SimParams, SimResult } from "../types";
import { SOLVER_BY_KEY, SOLVER_INFO } from "../solverInfo";
import { Field, InfoButton, InfoDrawer, NumInput, Seg } from "./FormKit";
import "../gridform.css";

const I = (k: string) => SOLVER_BY_KEY[k];
// Field preconditioner dan restart GMRES disembunyikan, jadi dilewati juga di navigasi panel info.
const HIDDEN = new Set(["precond", "restart"]);
const NAV_INFO = SOLVER_INFO.filter((e) => !HIDDEN.has(e.key));

export default function SolverForm({
  params,
  setParams,
  result,
}: {
  params: SimParams;
  setParams: React.Dispatch<React.SetStateAction<SimParams>>;
  result: SimResult | null;
}) {
  const [active, setActive] = useState<string | null>(null);
  const toggle = (k: string) => setActive((a) => (a === k ? null : k));
  const go = (dir: 1 | -1) =>
    setActive((a) => {
      const i = NAV_INFO.findIndex((e) => e.key === a);
      return NAV_INFO[Math.min(NAV_INFO.length - 1, Math.max(0, i + dir))].key;
    });
  const set = (key: keyof SimParams) => (v: number) => setParams((p) => ({ ...p, [key]: v }));
  const entry = active ? SOLVER_BY_KEY[active] : null;

  const iterative = params.linearSolver !== "direct";
  const method = params.linearSolver === "bicgstab" ? "bicgstab" : "gmres";

  const pick = (kind: "direct" | "iterative") =>
    setParams((p) => ({ ...p, linearSolver: kind === "direct" ? "direct" : p.linearSolver === "direct" ? "gmres" : p.linearSolver }));

  const card = (kind: "direct" | "iterative", title: string, sub: string, info: string) => {
    const on = (kind === "direct") === !iterative;
    return (
      <div
        key={kind}
        role="radio"
        aria-checked={on}
        tabIndex={0}
        className={`sv-card${on ? " on" : ""}`}
        onClick={() => pick(kind)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            pick(kind);
          }
        }}
      >
        <span className="sv-radio" aria-hidden="true" />
        <div className="sv-card-tx">
          <b>{title}</b>
          <span>{sub}</span>
        </div>
        <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
          <InfoButton info={I(info)} active={active === info} onClick={() => toggle(info)} />
        </span>
      </div>
    );
  };

  return (
    <div className={`gf${entry ? " has-info" : ""}`}>
      <section className="gf-section">
        <header>
          <h3>Tipe solver</h3>
          <p>Cara menyelesaikan sistem linear di tiap iterasi Newton.</p>
        </header>
        <div className="sv-cards" role="radiogroup" aria-label="Tipe solver linear">
          {card("direct", "Direct Solver", "LU pita (banded) · eksak, sekali jalan", "direct")}
          {card("iterative", "Iterative Solver", "GMRES atau BiCGSTAB · preconditioner ILU(0)", "iterative")}
        </div>
      </section>

      <div className="gf-cols sv-one">
        <section className="gf-section">
          <header>
            <h3>{iterative ? "Metode iteratif" : "Metode"}</h3>
            <p>{iterative ? "Algoritma Krylov dan batas iterasinya." : "LU pita tidak punya parameter selain toleransi."}</p>
          </header>
          <div className="gf-fields">
            {iterative ? (
              <Field info={I("method")} active={active} onInfo={toggle} wide>
                <Seg
                  label="Metode iteratif"
                  value={method}
                  options={[
                    { value: "gmres", label: "GMRES" },
                    { value: "bicgstab", label: "BiCGSTAB" },
                  ]}
                  onChange={(m) => setParams((p) => ({ ...p, linearSolver: m }))}
                />
              </Field>
            ) : null}
            <Field info={I("tol")} active={active} onInfo={toggle} wide={!iterative}>
              <NumInput label="Toleransi solver linear" value={params.tolLinear} step={1e-10} onChange={set("tolLinear")} />
            </Field>
            {iterative ? (
              <Field info={I("maxIter")} active={active} onInfo={toggle}>
                <NumInput label="Iterasi maksimum" value={params.linearMaxIter} int step={10} stepper onChange={set("linearMaxIter")} />
              </Field>
            ) : null}
          </div>
        </section>
      </div>

      {entry ? (
        <InfoDrawer entry={entry} entries={NAV_INFO} params={params} result={result} onClose={() => setActive(null)} onGo={go} />
      ) : null}
    </div>
  );
}
