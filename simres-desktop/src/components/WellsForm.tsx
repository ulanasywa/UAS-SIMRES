import React, { useEffect, useMemo, useRef, useState } from "react";
import type { SimParams } from "../types";
import { wellEntries } from "../wellInfo";
import { INFO_BY_KEY } from "../gridInfo";
import { Field, InfoButton, InfoDrawer, NumInput, Sym } from "./FormKit";
import WellsScene3D from "./WellsScene3D";
import WellIcon from "./WellIcon";
import { wellCss } from "../scene3d";
import {
  TYPE_LABEL, defaultRate, freeCellNear, getWells, newWell, rateUnit, setWells, type Well, type WellType,
} from "../wells";
import "../gridform.css";

const nf = (v: number) => (Number.isFinite(v) ? v.toLocaleString("id-ID", { maximumSignificantDigits: 6 }) : "-");
const TYPES: WellType[] = ["oil_producer", "water_injector", "gas_injector"];

export default function WellsForm({
  params,
  setParams,
}: {
  params: SimParams;
  setParams: React.Dispatch<React.SetStateAction<SimParams>>;
}) {
  const wells = getWells(params);
  const [sel, setSel] = useState(0);
  const [adding, setAdding] = useState(false);
  const [addType, setAddType] = useState<WellType>("oil_producer");
  const [active, setActive] = useState<string | null>(null);
  const selRef = useRef(sel);
  selRef.current = Math.min(sel, wells.length - 1);
  const entries = useMemo(() => wellEntries(() => selRef.current), []);
  const byKey = useMemo(() => Object.fromEntries(entries.map((e) => [e.key, e])), [entries]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAdding(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const si = Math.min(sel, wells.length - 1);
  const cur = wells[si];
  const toggle = (k: string) => setActive((a) => (a === k ? null : k));
  const go = (dir: 1 | -1) =>
    setActive((a) => {
      const i = entries.findIndex((e) => e.key === a);
      return entries[Math.min(entries.length - 1, Math.max(0, i + dir))].key;
    });
  const entry = active ? byKey[active] : null;
  const block = (w: Well) => (w.i - 1) + params.nx * (w.j - 1) + 1;

  const update = (idx: number, patch: Partial<Well>) =>
    setParams((p) => {
      const ws = getWells(p);
      ws[idx] = { ...ws[idx], ...patch };
      return setWells(p, ws);
    });

  const addAt = (i: number, j: number) => {
    setParams((p) => {
      const ws = getWells(p);
      return setWells(p, [...ws, newWell(addType, i, j, ws.length + 1)]);
    });
    setSel(wells.length);
    setAdding(false);
  };
  const addQuick = () => {
    const c = freeCellNear(params, wells);
    if (c) addAt(c.i, c.j);
  };
  const remove = (idx: number) => {
    if (wells.length <= 1) return;
    setParams((p) => setWells(p, getWells(p).filter((_, k) => k !== idx)));
    setSel((s) => Math.max(0, s > idx ? s - 1 : Math.min(s, wells.length - 2)));
  };
  const move = (idx: number, i: number, j: number) => update(idx, { i, j });
  const full = wells.length >= params.nx * params.ny;
  const I = (k: string) => byKey[k] ?? INFO_BY_KEY[k];

  return (
    <div className={`gf wl${entry ? " has-info" : ""}`}>
      <WellsScene3D
        nx={params.nx}
        ny={params.ny}
        dxFt={params.dxFt}
        dyFt={params.dyFt}
        hFt={params.hFt}
        wells={wells.map((w) => ({ i: w.i, j: w.j, type: w.type, name: w.name }))}
        selected={si}
        adding={adding}
        addType={addType}
        onSelect={(k) => setSel(k ?? 0)}
        onMove={move}
        onAdd={addAt}
      />

      {wells.some((w) => w.type === "water_injector") && params.relpermMode === "base" ? (
        <p className="gf-warn gf-note">
          <b>Injektor air dengan Dataset 1:</b> tabel XLSM punya K<sub>rw</sub> = 0 sampai S<sub>w</sub> = 0,9999, jadi air yang
          diinjeksikan tertahan di sel injektor sampai penuh (S<sub>o</sub> = 0), lalu simulasi berhenti. Gunakan Dataset 2 agar
          air bisa menyebar.{" "}
          <button type="button" className="gf-link" onClick={() => setParams((p) => ({ ...p, relpermMode: "corey" }))}>
            Pakai Dataset 2
          </button>
        </p>
      ) : null}

      <div className="wl-bar">
        <button type="button" className={`wl-add${adding ? " on" : ""}`} disabled={full} onClick={() => setAdding((a) => !a)}>
          {adding ? "Klik sel di 3D…" : "+ Tambah sumur"}
        </button>
        <div className="wl-types" role="radiogroup" aria-label="Tipe sumur baru">
          {TYPES.map((t) => (
            <button key={t} type="button" role="radio" aria-checked={addType === t} className={addType === t ? "on" : ""} onClick={() => setAddType(t)}>
              <i style={{ background: wellCss(t) }} />
              {TYPE_LABEL[t]}
            </button>
          ))}
        </div>
        <button type="button" className="wl-quick" disabled={full} onClick={addQuick} title="Taruh di sel kosong terdekat dari tengah">
          Taruh otomatis
        </button>
        <span className="wl-count">{wells.length} sumur</span>
      </div>

      <div className="wl-list" role="listbox" aria-label="Daftar sumur">
        {wells.map((w, idx) => (
          <div
            key={idx}
            role="option"
            aria-selected={idx === si}
            tabIndex={0}
            className={`wl-card${idx === si ? " on" : ""}`}
            onClick={() => setSel(idx)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") setSel(idx);
            }}
          >
            <WellIcon type={w.type} />
            <div className="wl-card-tx">
              <b>{w.name}</b>
              <span>
                {TYPE_LABEL[w.type]} · ({w.i}, {w.j}) · blok {nf(block(w))}
              </span>
              <span className="wl-card-sub">
                {nf(w.rate)} {rateUnit(w.type)}
              </span>
            </div>
            <button
              type="button"
              className="wl-del"
              aria-label={`Hapus ${w.name}`}
              disabled={wells.length <= 1}
              title={wells.length <= 1 ? "Minimal satu sumur" : "Hapus sumur"}
              onClick={(e) => {
                e.stopPropagation();
                remove(idx);
              }}
            >
              ×
            </button>
          </div>
        ))}
      </div>

      {cur ? (
        <section className="gf-section wl-editor">
          <div className="wl-ed-head">
            <div className="wl-avatar">
              <WellIcon type={cur.type} />
            </div>
            <div className="wl-ed-title">
              <input
                className="wl-title"
                type="text"
                aria-label="Nama sumur"
                value={cur.name}
                spellCheck={false}
                onChange={(e) => update(si, { name: e.target.value })}
              />
              <span>
                sumur {si + 1} dari {wells.length} · sel ({cur.i}, {cur.j}) · blok {nf(block(cur))}
              </span>
            </div>
          </div>

          <div className="wl-ed-body">
            <div className="wl-ed-col">
              <div className="wl-group">
                <div className="gf-label">
                  <span className="gf-name"><Sym>{I("type").symbol}</Sym></span>
                  <span className="gf-sub">{I("type").title}</span>
                  <InfoButton info={I("type")} active={active === "type"} onClick={() => toggle("type")} />
                </div>
                <div className="wl-opts wl-opts-3" role="radiogroup" aria-label="Tipe sumur">
                  {TYPES.map((t) => (
                    <button
                      key={t}
                      type="button"
                      role="radio"
                      aria-checked={cur.type === t}
                      className={`wl-opt${cur.type === t ? " on" : ""}`}
                      onClick={() => update(si, { type: t, rate: defaultRate(t) })}
                    >
                      <WellIcon type={t} />
                      <b>{TYPE_LABEL[t]}</b>
                      <span>{t === "oil_producer" ? "fluida keluar" : t === "water_injector" ? "air masuk" : "gas masuk"}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="wl-ed-col">
              <div className="gf-fields wl-fields">
                <Field info={I("i")} active={active} onInfo={toggle}>
                  <NumInput label="Posisi i" value={cur.i} int step={1} stepper onChange={(v) => update(si, { i: Math.min(v, params.nx) })} />
                </Field>
                <Field info={I("j")} active={active} onInfo={toggle}>
                  <NumInput label="Posisi j" value={cur.j} int step={1} stepper onChange={(v) => update(si, { j: Math.min(v, params.ny) })} />
                </Field>
                <Field info={I("rate")} active={active} onInfo={toggle} wide>
                  <NumInput
                    label="Laju"
                    value={cur.rate}
                    step={cur.type === "gas_injector" ? 10000 : 10}
                    unit={rateUnit(cur.type)}
                    onChange={(v) => update(si, { rate: Math.max(0, v) })}
                  />
                </Field>
              </div>

            </div>
          </div>
        </section>
      ) : null}

      {entry ? <InfoDrawer entry={entry} entries={entries} params={params} onClose={() => setActive(null)} onGo={go} /> : null}
    </div>
  );
}
