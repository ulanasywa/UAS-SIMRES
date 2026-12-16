import React, { useState } from "react";
import type { SimParams, SimResult } from "../types";
import { INIT_BY_KEY, INIT_INFO } from "../initInfo";
import PoreIllustration from "./PoreIllustration";
import { Field, InfoDrawer, NumInput, Stat, Sym } from "./FormKit";
import "../gridform.css";

const nf = (v: number, d = 0) =>
  Number.isFinite(v) ? v.toLocaleString("id-ID", { minimumFractionDigits: d, maximumFractionDigits: d }) : "-";
const I = (k: string) => INIT_BY_KEY[k];

export default function InitForm({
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
      const i = INIT_INFO.findIndex((e) => e.key === a);
      return INIT_INFO[Math.min(INIT_INFO.length - 1, Math.max(0, i + dir))].key;
    });
  const set = (key: keyof SimParams) => (v: number) => setParams((p) => ({ ...p, [key]: v }));
  const entry = active ? INIT_BY_KEY[active] : null;

  const so0 = 1 - params.sw0 - params.sg0;
  const s = result?.summary;
  const rf = result ? (100 * result.summary.finalNpOStb) / result.summary.oipStb : NaN;
  const dash = "–";

  return (
    <div className={`gf gf-init${entry ? " has-info" : ""}`}>
      <section className="gf-section">
        <header>
          <h3>Kondisi awal</h3>
          <p>Seragam di semua sel saat t = 0.</p>
        </header>
        <div className="gf-fields gf-fields-4">
          <Field info={I("p0")} active={active} onInfo={toggle}>
            <NumInput label="Tekanan awal p₀" value={params.p0Psia} step={100} unit="psia" onChange={set("p0Psia")} />
          </Field>
          <Field info={I("sw0")} active={active} onInfo={toggle}>
            <NumInput label="Saturasi air awal" value={params.sw0} step={0.01} onChange={set("sw0")} />
          </Field>
          <Field info={I("sg0")} active={active} onInfo={toggle}>
            <NumInput label="Saturasi gas awal" value={params.sg0} step={0.01} onChange={set("sg0")} />
          </Field>
          <Field info={I("so0")} active={active} onInfo={toggle}>
            <div className="gf-input ro" aria-label="Saturasi oil awal">
              <span className={`gf-val${so0 < 0 ? " bad" : ""}`}>{nf(so0, 4)}</span>
            </div>
          </Field>
        </div>
        {so0 < 0 ? <p className="gf-warn">
            <Sym>S_w0 + S_g0 melebihi 1, sehingga S_o0 negatif dan simulasi akan ditolak.</Sym>
          </p> : null}
      </section>

      <section className="gf-section">
        <header>
          <h3>Fluida di tempat</h3>
          <p>{result ? "Dari hasil simulasi terakhir." : "Muncul setelah simulasi dijalankan."}</p>
        </header>
        <div className="gf-stats">
          <Stat info={I("oip")} active={active} onInfo={toggle} value={s ? `${nf(s.oipStb)} STB` : dash} />
          <Stat info={I("wip")} active={active} onInfo={toggle} value={s ? `${nf(s.wipStb)} STB` : dash} />
          <Stat info={I("gip")} active={active} onInfo={toggle} value={s ? `${nf(s.gipScf / 1e8, 3)} × 10⁸ scf` : dash} />
          <Stat info={I("pv0")} active={active} onInfo={toggle} value={s ? `${nf(s.pv0Rb)} rb` : dash} />
          <Stat info={I("rf")} active={active} onInfo={toggle} value={s ? `${nf(rf, 2)} %` : dash} />
        </div>
      </section>

      <section className="gf-section">
        <header>
          <h3>Isi pori batuan</h3>
          <p>Fluida di ruang antar butir saat t = 0.</p>
        </header>
        <PoreIllustration sw0={params.sw0} sg0={params.sg0} />
      </section>

      {entry ? (
        <InfoDrawer entry={entry} entries={INIT_INFO} params={params} result={result} onClose={() => setActive(null)} onGo={go} />
      ) : null}
    </div>
  );
}
