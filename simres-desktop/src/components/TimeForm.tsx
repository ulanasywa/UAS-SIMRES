import React, { useState } from "react";
import type { SimParams, SimResult } from "../types";
import { TIME_BY_KEY, TIME_INFO, timeSchedule } from "../timeInfo";
import { Field, InfoDrawer, NumInput, Stat } from "./FormKit";
import "../gridform.css";

const nf = (v: number, d = 0) =>
  Number.isFinite(v) ? v.toLocaleString("id-ID", { minimumFractionDigits: d, maximumFractionDigits: d }) : "-";
const I = (k: string) => TIME_BY_KEY[k];

export default function TimeForm({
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
      const i = TIME_INFO.findIndex((e) => e.key === a);
      return TIME_INFO[Math.min(TIME_INFO.length - 1, Math.max(0, i + dir))].key;
    });
  const set = (key: keyof SimParams) => (v: number) => setParams((p) => ({ ...p, [key]: v }));
  const entry = active ? TIME_BY_KEY[active] : null;
  const sc = timeSchedule(params);
  const dash = "–";

  return (
    <div className={`gf${entry ? " has-info" : ""}`}>
      <div className="gf-cols">
        <section className="gf-section">
          <header>
            <h3>Langkah waktu</h3>
            <p>Ukuran Δt awal, terkecil, dan terbesar.</p>
          </header>
          <div className="gf-fields">
            <Field info={I("dtInit")} active={active} onInfo={toggle} wide>
              <NumInput label="Δt awal" value={params.dtInitDay} step={0.1} unit="hari" onChange={set("dtInitDay")} />
            </Field>
            <Field info={I("dtMin")} active={active} onInfo={toggle}>
              <NumInput label="Δt minimum" value={params.dtMinDay} step={0.0001} unit="hari" onChange={set("dtMinDay")} />
            </Field>
            <Field info={I("dtMax")} active={active} onInfo={toggle}>
              <NumInput label="Δt maksimum" value={params.dtMaxDay} step={1} unit="hari" onChange={set("dtMaxDay")} />
            </Field>
          </div>
        </section>

        <section className="gf-section">
          <header>
            <h3>Waktu dan adaptasi</h3>
            <p>Lama simulasi dan cara Δt naik atau turun.</p>
          </header>
          <div className="gf-fields">
            <Field info={I("tEnd")} active={active} onInfo={toggle} wide>
              <NumInput label="Waktu simulasi" value={params.tEndDay} step={10} unit="hari" onChange={set("tEndDay")} />
            </Field>
            <Field info={I("fGrow")} active={active} onInfo={toggle}>
              <NumInput label="Faktor naik Δt" value={params.fGrow} step={0.1} onChange={set("fGrow")} />
            </Field>
            <Field info={I("fCut")} active={active} onInfo={toggle}>
              <NumInput label="Faktor potong Δt" value={params.fCut} step={0.1} onChange={set("fCut")} />
            </Field>
          </div>
        </section>
      </div>

      <section className="gf-section gf-summary">
        <header>
          <h3>Perkiraan jadwal</h3>
          <p>Dihitung dari input di atas, tanpa perlu menjalankan simulasi.</p>
        </header>
        <div className="gf-stats">
          <Stat info={I("estSteps")} active={active} onInfo={toggle} value={sc ? `≈ ${nf(sc.steps)}` : dash} />
          <Stat info={I("estReach")} active={active} onInfo={toggle} value={sc ? (sc.reachT == null ? "tidak tercapai" : `${nf(sc.reachT, 1)} hari`) : dash} />
          <Stat info={I("estMean")} active={active} onInfo={toggle} value={sc ? `${nf(sc.meanDt, 2)} hari` : dash} />
        </div>
      </section>

      {entry ? (
        <InfoDrawer entry={entry} entries={TIME_INFO} params={params} result={result} onClose={() => setActive(null)} onGo={go} />
      ) : null}
    </div>
  );
}
