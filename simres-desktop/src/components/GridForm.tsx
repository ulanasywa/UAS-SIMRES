import React, { useState } from "react";
import type { SimParams } from "../types";
import { GRID_INFO, INFO_BY_KEY } from "../gridInfo";
import GridPreview3D from "./GridPreview3D";
import { getWells } from "../wells";
import { Field, InfoDrawer, NumInput, Stat } from "./FormKit";
import "../gridform.css";

const nf = (v: number) => (Number.isFinite(v) ? v.toLocaleString("id-ID", { maximumFractionDigits: 6 }) : "-");
const I = (k: string) => INFO_BY_KEY[k];

/* ------------------------------------------------------------------- form */
export default function GridForm({
  params,
  setParams,
}: {
  params: SimParams;
  setParams: React.Dispatch<React.SetStateAction<SimParams>>;
}) {
  const [active, setActive] = useState<string | null>(null);

  const toggle = (k: string) => setActive((a) => (a === k ? null : k));
  const go = (dir: 1 | -1) =>
    setActive((a) => {
      const i = GRID_INFO.findIndex((e) => e.key === a);
      return GRID_INFO[Math.min(GRID_INFO.length - 1, Math.max(0, i + dir))].key;
    });

  const setSize = (nx: number, ny: number) =>
    setParams((p) => ({
      ...p,
      nx,
      ny,
      wellI: Math.min(Math.max(1, p.wellI), nx),
      wellJ: Math.min(Math.max(1, p.wellJ), ny),
      well2I: Math.min(Math.max(1, p.well2I), nx),
      well2J: Math.min(Math.max(1, p.well2J), ny),
      extraWells: p.extraWells.map((w) => ({ ...w, i: Math.min(Math.max(1, w.i), nx), j: Math.min(Math.max(1, w.j), ny) })),
    }));

  const set = (key: keyof SimParams) => (v: number) => setParams((p) => ({ ...p, [key]: v }));
  const cells = params.nx * params.ny;
  const entry = active ? INFO_BY_KEY[active] : null;

  return (
    <div className={`gf${entry ? " has-info" : ""}`}>
      <GridPreview3D
        nx={params.nx}
        ny={params.ny}
        dxFt={params.dxFt}
        dyFt={params.dyFt}
        hFt={params.hFt}
        wells={getWells(params).map((w) => ({ i: w.i, j: w.j, type: w.type, name: w.name }))}
      />

      <section className="gf-section gf-summary">
        <header>
          <h3>Ringkasan</h3>
          <p>Diturunkan otomatis dari input di atas.</p>
        </header>
        <div className="gf-stats">
          <Stat info={I("cells")} active={active} onInfo={toggle} value={nf(cells)} />
          <Stat info={I("unknown")} active={active} onInfo={toggle} value={nf(cells * 3)} />
          <Stat info={I("domain")} active={active} onInfo={toggle} value={`${nf(params.nx * params.dxFt)} × ${nf(params.ny * params.dyFt)} ft`} />
        </div>
      </section>

      <div className="gf-cols">
        <section className="gf-section">
          <header>
            <h3>Ukuran grid</h3>
            <p>Jumlah sel, ukuran sel, dan tebal.</p>
          </header>
          <div className="gf-fields">
            <Field info={I("nx")} active={active} onInfo={toggle}>
              <NumInput label="Nx" value={params.nx} int step={1} stepper onChange={(v) => setSize(v, params.ny)} />
            </Field>
            <Field info={I("ny")} active={active} onInfo={toggle}>
              <NumInput label="Ny" value={params.ny} int step={1} stepper onChange={(v) => setSize(params.nx, v)} />
            </Field>
            <Field info={I("dx")} active={active} onInfo={toggle}>
              <NumInput label="Δx" value={params.dxFt} step={10} unit="ft" onChange={set("dxFt")} />
            </Field>
            <Field info={I("dy")} active={active} onInfo={toggle}>
              <NumInput label="Δy" value={params.dyFt} step={10} unit="ft" onChange={set("dyFt")} />
            </Field>
            <Field info={I("h")} active={active} onInfo={toggle} wide>
              <NumInput label="Ketebalan h" value={params.hFt} step={5} unit="ft" onChange={set("hFt")} />
            </Field>
          </div>
        </section>

        <section className="gf-section">
          <header>
            <h3>Batuan reservoir</h3>
            <p>Porositas, kompresibilitas, dan permeabilitas.</p>
          </header>
          <div className="gf-fields">
            <Field info={I("phi")} active={active} onInfo={toggle}>
              <NumInput label="Porositas referensi" value={params.phiRef} step={0.01} onChange={set("phiRef")} />
            </Field>
            <Field info={I("pref")} active={active} onInfo={toggle}>
              <NumInput label="Tekanan referensi" value={params.pRefPsia} step={100} unit="psia" onChange={set("pRefPsia")} />
            </Field>
            <Field info={I("cr")} active={active} onInfo={toggle}>
              <NumInput label="Kompresibilitas batuan" value={params.crPsiInv} step={1e-6} unit="1/psi" onChange={set("crPsiInv")} />
            </Field>
            <Field info={I("k")} active={active} onInfo={toggle}>
              <NumInput label="Permeabilitas" value={params.kMd} step={10} unit="mD" onChange={set("kMd")} />
            </Field>
            <Field info={I("pv")} active={active} onInfo={toggle} wide>
              <div className="gf-input ro" aria-label="Volume pori per sel">
                <span className="gf-val">{nf((params.dxFt * params.dyFt * params.hFt * params.phiRef) / 5.614583)}</span>
                <span className="gf-unit">rb</span>
              </div>
            </Field>
          </div>
        </section>
      </div>

      {entry ? <InfoDrawer entry={entry} entries={GRID_INFO} params={params} onClose={() => setActive(null)} onGo={go} /> : null}
    </div>
  );
}
