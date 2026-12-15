import React, { useState } from "react";
import type { SimParams, SimResult } from "../types";
import { NEWTON_BY_KEY, NEWTON_INFO } from "../newtonInfo";
import { Field, InfoDrawer, NumInput, Stat } from "./FormKit";
import "../gridform.css";

const nf = (v: number, d = 0) =>
  Number.isFinite(v) ? v.toLocaleString("id-ID", { minimumFractionDigits: d, maximumFractionDigits: d }) : "-";
const I = (k: string) => NEWTON_BY_KEY[k];

export default function NewtonForm({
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
      const i = NEWTON_INFO.findIndex((e) => e.key === a);
      return NEWTON_INFO[Math.min(NEWTON_INFO.length - 1, Math.max(0, i + dir))].key;
    });
  const set = (key: keyof SimParams) => (v: number) => setParams((p) => ({ ...p, [key]: v }));
  const entry = active ? NEWTON_BY_KEY[active] : null;
  const s = result?.summary;
  const dash = "–";

  return (
    <div className={`gf${entry ? " has-info" : ""}`}>
      <div className="gf-cols">
        <section className="gf-section">
          <header>
            <h3>Konvergensi</h3>
            <p>Kapan satu langkah waktu dianggap selesai.</p>
          </header>
          <div className="gf-fields">
            <Field info={I("maxIter")} active={active} onInfo={toggle} wide>
              <NumInput label="Iterasi maksimum" value={params.newtonMaxIter} int step={1} stepper onChange={set("newtonMaxIter")} />
            </Field>
            <Field info={I("tolRes")} active={active} onInfo={toggle} wide>
              <NumInput label="MaxResidErr (galat residual)" value={params.tolRes} step={1e-6} onChange={set("tolRes")} />
            </Field>
          </div>
        </section>

        <section className="gf-section">
          <header>
            <h3>Batas langkah dan perturbasi</h3>
            <p>Pembatas ukuran langkah dan turunan numerik Jacobian.</p>
          </header>
          <div className="gf-fields">
            <Field info={I("dpMax")} active={active} onInfo={toggle}>
              <NumInput label="Batas Δp per langkah waktu" value={params.dpMaxIterPsia} step={50} unit="psi" onChange={set("dpMaxIterPsia")} />
            </Field>
            <Field info={I("dsMax")} active={active} onInfo={toggle}>
              <NumInput label="Batas ΔSw, ΔSg per langkah waktu" value={params.dsMaxIter} step={0.05} onChange={set("dsMaxIter")} />
            </Field>
            <Field info={I("pertP")} active={active} onInfo={toggle}>
              <NumInput label="Perturbasi p (relatif)" value={params.perturbDpRel} step={1e-5} onChange={set("perturbDpRel")} />
            </Field>
            <Field info={I("pertPMin")} active={active} onInfo={toggle}>
              <NumInput label="Perturbasi p (minimum)" value={params.perturbDpMinPsia} step={0.5} unit="psi" onChange={set("perturbDpMinPsia")} />
            </Field>
            <Field info={I("pertS")} active={active} onInfo={toggle} wide>
              <NumInput label="Perturbasi S" value={params.perturbDs} step={1e-6} onChange={set("perturbDs")} />
            </Field>
          </div>
        </section>
      </div>

      <section className="gf-section gf-summary">
        <header>
          <h3>Hasil run</h3>
          <p>{result ? "Dari simulasi terakhir." : "Muncul setelah simulasi dijalankan."}</p>
        </header>
        <div className="gf-stats">
          <Stat info={I("meanNewton")} active={active} onInfo={toggle} value={s ? nf(s.meanNewtonIter, 2) : dash} />
          <Stat info={I("maxNewton")} active={active} onInfo={toggle} value={s ? nf(s.maxNewtonIter) : dash} />
          <Stat info={I("maxEta")} active={active} onInfo={toggle} value={s ? s.maxEtaR.toExponential(2) : dash} />
        </div>
      </section>

      {entry ? (
        <InfoDrawer entry={entry} entries={NEWTON_INFO} params={params} result={result} onClose={() => setActive(null)} onGo={go} />
      ) : null}
    </div>
  );
}
