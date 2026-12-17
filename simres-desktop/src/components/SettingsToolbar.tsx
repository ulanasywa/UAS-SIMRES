import React, { useEffect, useMemo, useState } from "react";
import type { SimParams, SimResult } from "../types";
import {
  ALPHA_C, PVT_SAT, REF, SGOF, SWOF, fmtNum, underRows,
  clonePvt, cloneSgof, cloneSwof, insertMid, sameRows, pvtIssues, swofIssues, sgofIssues,
  type PvtRow, type SgofRow, type SwofRow, type UnderRow,
} from "../pvtData";
import EditableTable, { type Col } from "./EditableTable";
import { NumInput, Sym } from "./FormKit";
import { InfoProvider, useInfoHost } from "./InfoHost";
import { PVT_INFO } from "../pvtInfo";
import { ROCK_INFO } from "../rockInfo";
import GridForm from "./GridForm";
import InitForm from "./InitForm";
import ConnectivityForm from "./ConnectivityForm";
import TimeForm from "./TimeForm";
import NewtonForm from "./NewtonForm";
import SolverForm from "./SolverForm";
import WellsForm from "./WellsForm";
import { KrCharts, PvtCharts } from "./PropertyCharts";
import SaturationCharts from "./SaturationCharts";
import NumericPage from "./NumericPage";
import ValidationPage from "./ValidationPage";

type PanelId = "grid" | "init" | "time" | "newton" | "solver" | "connect" | "wells" | "fluid" | "rock" | "sat" | "numeric" | "theis" | "thiem";
export type PageId = PanelId | "result";

const nf = (v: number, d = 0) =>
  Number.isFinite(v)
    ? v.toLocaleString("id-ID", { minimumFractionDigits: d, maximumFractionDigits: d })
    : "-";

/** Kartu konstanta referensi (read-only). */
function ConstGrid({ items, I }: { items: { sym: string; name: string; val: string; unit?: string; info?: string }[]; I?: (k: string) => React.ReactNode }) {
  return (
    <div className="const-grid">
      {items.map((it) => (
        <div className="const" key={it.name}>
          <div className="const-top">
            <b className="const-sym"><Sym>{it.sym}</Sym></b>
            <span className="const-name">{it.name}</span>
            {it.info && I ? I(it.info) : null}
          </div>
          <div className="const-val">
            {it.val}
            {it.unit ? <i>{it.unit}</i> : null}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Konstanta fluida yang bisa diganti; semua dalam satu baris. Yang bertanda "unused" hanya disimpan, belum dipakai mesin. */
function ConstEditGrid({ items, params, setParams, I }: {
  items: { sym: string; name: string; tip: string; key: keyof SimParams; step: number; unit: string; unused?: boolean; info?: string }[];
  I?: (k: string) => React.ReactNode;
  params: SimParams;
  setParams: React.Dispatch<React.SetStateAction<SimParams>>;
}) {
  return (
    <div className="const-grid const-edit">
      {items.map((it) => (
        <div className={"const" + (it.unused ? " const-unused" : "")} key={it.key} title={it.tip}>
          <div className="const-top">
            <b className="const-sym"><Sym>{it.sym}</Sym></b>
            <span className="const-name">{it.name}</span>
            {it.info && I ? I(it.info) : null}
          </div>
          <div className="const-val">
            <NumInput label={it.name} value={params[it.key] as number} step={it.step} unit={it.unit}
              onChange={(v) => setParams((p) => ({ ...p, [it.key]: v }))} />
          </div>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ icons */
const svgProps = {
  viewBox: "0 0 24 24",
  width: 22,
  height: 22,
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.7,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

const ICONS: Record<PageId, React.ReactNode> = {
  result: (
    <svg {...svgProps}>
      <rect x="3.5" y="3.5" width="7.5" height="9" rx="1.2" />
      <rect x="13" y="3.5" width="7.5" height="5" rx="1.2" />
      <rect x="13" y="11" width="7.5" height="9.5" rx="1.2" />
      <rect x="3.5" y="15" width="7.5" height="5.5" rx="1.2" />
    </svg>
  ),
  grid: (
    <svg {...svgProps}>
      <rect x="3.5" y="3.5" width="17" height="17" rx="1.5" />
      <path d="M9.2 3.5v17M14.8 3.5v17M3.5 9.2h17M3.5 14.8h17" />
    </svg>
  ),
  init: (
    <svg {...svgProps}>
      <path d="M4.5 17a8 8 0 1 1 15 0" />
      <path d="M12 14l3.8-4.6" />
      <circle cx="12" cy="14.4" r="1.2" />
      <path d="M4 20.5h16" />
    </svg>
  ),
  time: (
    <svg {...svgProps}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.2V12l3.2 2" />
    </svg>
  ),
  newton: (
    <svg {...svgProps}>
      <path d="M3.5 19.5C8.5 19.5 10.5 9 20.5 5" />
      <path d="M7 21.5L17.5 2.8" />
      <circle cx="12.2" cy="12.2" r="1.4" fill="currentColor" stroke="none" />
    </svg>
  ),
  solver: (
    <svg {...svgProps}>
      <path d="M8.5 4H5v16h3.5M15.5 4H19v16h-3.5" />
      <circle cx="9.8" cy="9" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="14.2" cy="9" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="9.8" cy="15" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="14.2" cy="15" r="0.9" fill="currentColor" stroke="none" />
    </svg>
  ),
  fluid: (
    <svg {...svgProps}>
      <path d="M9.5 3h5M10.2 3v6.2L4.9 18.3A1.7 1.7 0 0 0 6.4 21h11.2a1.7 1.7 0 0 0 1.5-2.7l-5.3-9.1V3" />
      <path d="M7.4 15.2h9.2" />
    </svg>
  ),
  rock: (
    <svg {...svgProps}>
      <path d="M12 3.2l9 4.8-9 4.8-9-4.8 9-4.8Z" />
      <path d="M3 12.2l9 4.8 9-4.8" />
      <path d="M3 16.4l9 4.8 9-4.8" />
    </svg>
  ),
  wells: (
    <svg {...svgProps}>
      <path d="M12 3v13" />
      <path d="M7.5 7.5L12 3l4.5 4.5" />
      <path d="M12 16v5" />
      <path d="M5.5 21h13" />
    </svg>
  ),
  sat: (
    <svg {...svgProps}>
      <path d="M4 4v16h16" />
      <path d="M7.5 16c2.4 0 2.6-8.5 5.5-8.5 2.4 0 2 5.5 6 5.5" />
      <path d="M17.5 4.2c1.3 1.6 2 2.7 2 3.6a2 2 0 1 1-4 0c0-.9.7-2 2-3.6Z" />
    </svg>
  ),
  numeric: (
    <svg {...svgProps}>
      <path d="M4 4v16h16" />
      <path d="M7.5 7c1.4 7.2 4.6 9.2 11.5 9.6" />
      <circle cx="7.5" cy="7" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="11.6" cy="13.6" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="19" cy="16.6" r="1.1" fill="currentColor" stroke="none" />
    </svg>
  ),
  theis: (
    <svg {...svgProps}>
      <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
      <path d="M8.4 8.4a5.1 5.1 0 0 0 0 7.2M15.6 8.4a5.1 5.1 0 0 1 0 7.2" />
      <path d="M5.6 5.6a9.1 9.1 0 0 0 0 12.8M18.4 5.6a9.1 9.1 0 0 1 0 12.8" />
    </svg>
  ),
  thiem: (
    <svg {...svgProps}>
      <ellipse cx="12" cy="6.2" rx="8" ry="2.6" />
      <path d="M4 6.2c0 6 5.6 7 8 13 2.4-6 8-7 8-13" />
    </svg>
  ),
  connect: (
    <svg {...svgProps}>
      <circle cx="5.5" cy="6" r="2.4" />
      <circle cx="18.5" cy="6" r="2.4" />
      <circle cx="12" cy="18.5" r="2.4" />
      <path d="M7.9 6h8.2M6.8 8.1l4 8.4M17.2 8.1l-4 8.4" />
    </svg>
  ),
};

const TITLES: Record<PageId, string> = {
  theis: "Validasi Theis",
  thiem: "Validasi Thiem",
  result: "Hasil simulasi",
  grid: "Grid",
  init: "Initial condition",
  time: "Time step",
  newton: "Newton iteration",
  solver: "Linear solver",
  connect: "Connectivity",
  wells: "Sumur",
  fluid: "Fluid properties",
  rock: "Rock properties",
  sat: "Grafik saturasi",
  numeric: "Numerik & solver",
};

const ORDER: PanelId[] = ["grid", "init", "time", "newton", "solver", "connect", "wells"];
const DATA_ORDER: PanelId[] = ["fluid", "rock"];
const VALID_ORDER: PanelId[] = ["theis", "thiem"];

/* ----------------------------------------------------------------- fields */
function NumField({
  value,
  onChange,
  int = false,
}: {
  value: number;
  onChange: (v: number) => void;
  int?: boolean;
}) {
  const [text, setText] = useState(String(value));
  const [focus, setFocus] = useState(false);

  useEffect(() => {
    if (!focus) setText(String(value));
  }, [value, focus]);

  return (
    <input
      className="field"
      type="text"
      inputMode="decimal"
      spellCheck={false}
      value={text}
      onFocus={() => setFocus(true)}
      onBlur={() => setFocus(false)}
      onChange={(e) => {
        const raw = e.target.value;
        setText(raw);
        if (raw.trim() === "") return;
        const v = Number(raw);
        if (Number.isFinite(v)) onChange(int ? Math.max(1, Math.round(v)) : v);
      }}
    />
  );
}

function Row({
  label,
  unit,
  children,
}: {
  label: string;
  unit?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="tb-row">
      <span className="tb-label">
        {label}
        {unit ? <em>{unit}</em> : null}
      </span>
      {children}
    </label>
  );
}

/* -------------------------------------------------------------- component */
export default function SettingsToolbar({
  params,
  setParams,
  result,
  running,
  onRun,
  live,
  page,
  onPage,
  runParams,
}: {
  params: SimParams;
  setParams: React.Dispatch<React.SetStateAction<SimParams>>;
  result: SimResult | null;
  running: boolean;
  onRun: () => void;
  live: boolean;
  page: PageId;
  onPage: (p: PageId) => void;
  /** Parameter run terakhir (posisi sumur yang sesuai hasil); bila kosong memakai params. */
  runParams?: SimParams;
}) {
  const scrollRef = React.useRef<HTMLElement>(null);
  const [dataTab, setDataTab] = useState<"chart" | "table">("chart");
  useEffect(() => {
    scrollRef.current?.scrollTo(0, 0);
  }, [page]);
  // tombol "i" dan panel penjelasan untuk halaman PVT dan Rock
  const infoEntries = useMemo(() => (page === "fluid" ? PVT_INFO : page === "rock" ? ROCK_INFO : []), [page]);
  const host = useInfoHost(infoEntries, params, result);
  const I = host.I;

  const num = (key: keyof SimParams, int = false) => (
    <NumField
      value={params[key] as number}
      int={int}
      onChange={(v) => setParams((p) => ({ ...p, [key]: v }))}
    />
  );

  const cells = params.nx * params.ny;
  const so0 = 1 - params.sw0 - params.sg0;
  const connections = (params.nx - 1) * params.ny + params.nx * (params.ny - 1);
  const blockOf = (i: number, j: number) => i - 1 + params.nx * (j - 1) + 1;

  const dataTabs = (
    <div className="pg-tabs" role="tablist" aria-label="Tampilan">
      {([["chart", "Grafik"], ["table", "Tabel"]] as const).map(([id, label]) => (
        <button key={id} type="button" role="tab" aria-selected={dataTab === id} className={dataTab === id ? "on" : ""} onClick={() => setDataTab(id)}>
          {label}
        </button>
      ))}
    </div>
  );

  const renderPanel = () => {
    switch (page) {
      case "grid":
        return <GridForm params={params} setParams={setParams} />;

      case "init":
        return <InitForm params={params} setParams={setParams} result={result} />;

      case "time":
        return <TimeForm params={params} setParams={setParams} result={result} />;

      case "newton":
        return <NewtonForm params={params} setParams={setParams} result={result} />;

      case "solver":
        return <SolverForm params={params} setParams={setParams} result={result} />;

      case "connect":
        return <ConnectivityForm params={params} />;

      case "wells":
        return <WellsForm params={params} setParams={setParams} />;

      case "fluid": {
        const under = underRows(params.pvt, params.pb, params.coPsiInv, params.cwPsiInv);
        const setPvt = (rows: PvtRow[]) => setParams((p) => ({ ...p, pvt: rows }));
        const PVT_KEY: Partial<Record<keyof PvtRow, string>> = { p: "interp", bo: "bo", muo: "muo", rso: "rso", bgRcf: "bg", mug: "mug", bw: "bw", muw: "muw", rsw: "rsw" };
        const pvtCol = (
          label: string,
          unit: string | undefined,
          key: keyof PvtRow,
        ): Col<PvtRow> => ({
          label,
          unit,
          info: PVT_KEY[key],
          get: (r) => r[key],
          set: (r, v) => ({ ...r, [key]: v }),
        });
        const satCols: Col<PvtRow>[] = [
          pvtCol("p", "psia", "p"),
          pvtCol("Bo", "rb/STB", "bo"),
          pvtCol("μo", "cP", "muo"),
          pvtCol("Rso", "scf/STB", "rso"),
          pvtCol("Bg", "rcf/scf", "bgRcf"),
          { label: "Bg", unit: "rb/scf", info: "bg", get: (r) => r.bgRcf / ALPHA_C },
          pvtCol("μg", "cP", "mug"),
          pvtCol("Bw", "rb/STB", "bw"),
          pvtCol("μw", "cP", "muw"),
          pvtCol("Rsw", "scf/STB", "rsw"),
        ];
        const underCols: { label: string; unit: string; key: keyof UnderRow; info: string }[] = [
          { label: "p", unit: "psia", key: "p", info: "interp" },
          { label: "Bo", unit: "rb/STB", key: "bo", info: "bo" },
          { label: "μo", unit: "cP", key: "muo", info: "muo" },
          { label: "Rso", unit: "scf/STB", key: "rso", info: "rso" },
          { label: "Bw", unit: "rb/STB", key: "bw", info: "bw" },
          { label: "μw", unit: "cP", key: "muw", info: "muw" },
        ];
        const gap = Math.abs(params.p0Psia - params.pb);
        const pvtErr = pvtIssues(params.pvt);
        const pvtRange =
          params.pvt.length >= 2 && pvtErr.length === 0
            ? `Rentang tekanan tabel: ${fmtNum(params.pvt[0].p)} sampai ${fmtNum(params.pvt[params.pvt.length - 1].p)} psia. p₀ harus berada di dalam rentang ini.`
            : null;
        const pvtLo = params.pvt[0]?.p;
        const pvtHi = params.pvt[params.pvt.length - 1]?.p;
        const pbOut = params.pvt.length >= 2 && pvtErr.length === 0 && (params.pb < pvtLo || params.pb > pvtHi);
        const setPb = (v: number) => setParams((p) => ({ ...p, pb: v }));
        // skala indikator posisi p₀ terhadap Pb: 0 sampai sedikit di atas nilai terbesar
        const gaugeMax = Math.max(100, Math.ceil((Math.max(params.p0Psia, params.pb) * 1.15) / 500) * 500);
        const gaugePct = (v: number) => Math.min(100, Math.max(0, (v / gaugeMax) * 100));
        const gaugePb = gaugePct(params.pb);
        const gaugeP0 = gaugePct(params.p0Psia);
        const isUnder = params.p0Psia > params.pb; // p0 di atas Pb: undersaturated (Sg0 diabaikan); selain itu saturated
        return (
          <>
            <div className="pvt-title">Bubble point{I("pb")}</div>
            <div className="pvt-pb">
              <div className={`pvt-pb-info ${isUnder ? "is-under" : "is-sat"}`}>
                <div className="pvt-pb-head">
                  <span className="pvt-pb-chip">{isUnder ? "Undersaturated" : "Saturated"}</span>
                  <div className="pvt-pb-cmp" aria-label="Kondisi awal">
                    <div>
                      <small>Kondisi awal p₀</small>
                      <b>{fmtNum(params.p0Psia)} <i>psia</i></b>
                    </div>
                    <span className="pvt-pb-op">{params.p0Psia > params.pb ? ">" : "≤"}</span>
                    <div className="pvt-pb-edit">
                      <small>Bubble point Pb</small>
                      <NumInput label="Tekanan bubble point Pb" value={params.pb} step={100} unit="psia" onChange={setPb} />
                    </div>
                  </div>
                  <div className="pvt-pb-gauge">
                    <div className="pvt-gauge-track" role="img" aria-label={`p₀ ${fmtNum(params.p0Psia)} psia terhadap Pb ${fmtNum(params.pb)} psia`}>
                      <i className="sat" style={{ width: `${gaugePb}%` }} />
                      <i className="und" style={{ width: `${100 - gaugePb}%` }} />
                      <span className="mk pb" style={{ left: `${gaugePb}%` }}><em>Pb</em></span>
                      <span className="mk p0" style={{ left: `${gaugeP0}%` }}><em>p₀</em></span>
                    </div>
                    <div className="pvt-gauge-scale"><span>0</span><span>{fmtNum(gaugeMax)} psia</span></div>
                    <span className="pvt-pb-gap"><Sym>{isUnder
                        ? `${fmtNum(gap)} psia di atas Pb, tekanan harus turun sejauh itu sebelum gas keluar`
                        : gap === 0
                          ? "tepat di Pb, gas siap keluar begitu tekanan turun"
                          : `${fmtNum(gap)} psia di bawah Pb, free gas sudah ada`}</Sym></span>
                  </div>
                </div>
                <dl>
                  <div className={"u" + (isUnder ? " on" : "")}>
                    <dt>Undersaturated <em>p &gt; Pb</em></dt>
                    <dd>
                      Semua gas terlarut di oil, tidak ada free gas (S<sub>g</sub> = 0). Tekanan turun membuat oil mengembang,
                      B<sub>o</sub> = B<sub>o</sub>(Pb)·exp[−c<sub>o</sub>(p−Pb)], sedangkan R<sub>so</sub> dan μ<sub>o</sub> tetap.
                    </dd>
                  </div>
                  <div className={"s" + (!isUnder ? " on" : "")}>
                    <dt>Saturated <em>p ≤ Pb</em></dt>
                    <dd>
                      Oil jenuh dan ada free gas. R<sub>so</sub>, B<sub>o</sub>, μ<sub>o</sub> mengikuti tabel saturated:
                      tekanan turun, gas keluar dari larutan, S<sub>g</sub> terbentuk dan menumpuk.
                    </dd>
                  </div>
                </dl>
              </div>
            </div>
            {pbOut ? (
              <p className="pvt-note">
                <b className="tb-bad">Pb di luar rentang tabel saturated ({fmtNum(pvtLo)} sampai {fmtNum(pvtHi)} psia), nilai di Pb diambil dari ujung tabel.</b>
              </p>
            ) : null}

            {dataTabs}
            {dataTab === "chart" ? (
              <PvtCharts rows={params.pvt} under={under} pb={params.pb} />
            ) : (
            <>
            <div className="pvt-title">Saturated</div>
            <EditableTable
              renderInfo={I}
              cols={satCols}
              rows={params.pvt}
              onChange={setPvt}
              onAdd={() => setPvt(insertMid(params.pvt))}
              onReset={() => setPvt(clonePvt())}
              isDefault={sameRows(params.pvt, PVT_SAT)}
              issues={pvtErr}
            />

            <div className="pvt-title">Undersaturated</div>
            <div className="table-wrap pvt-wrap">
              <table className="pvt-table">
                <thead>
                  <tr>
                    {underCols.map((c) => (
                      <th key={c.key}>
                        {c.label}
                        <em>{c.unit}</em>
                        {I(c.info)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {under.map((r, i) => (
                    <tr key={i}>
                      {underCols.map((c) => (
                        <td key={c.key} className="mono">{fmtNum(r[c.key])}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="pvt-title">Konstanta referensi</div>
            <ConstEditGrid
              items={[
                { sym: "c_o", name: "Kompresibilitas oil", tip: "COREF, dipakai mesin untuk Bo di atas Pb", key: "coPsiInv", info: "co", step: 1e-6, unit: "1/psi" },
                { sym: "c_w", name: "Kompresibilitas air", tip: "CWREF, dipakai mesin untuk Bw di atas Pb", key: "cwPsiInv", info: "cw", step: 1e-6, unit: "1/psi" },
                { sym: "c_g", name: "Kompresibilitas gas", tip: "CGREF, belum dipakai mesin", key: "cgPsiInv", info: "cg", step: 1e-4, unit: "1/psi", unused: true },
                { sym: "ρ_o", name: "Densitas oil", tip: "belum dipakai mesin", key: "denOilLbFt3", info: "rho", step: 1, unit: "lb/ft³", unused: true },
                { sym: "ρ_w", name: "Densitas air", tip: "belum dipakai mesin", key: "denWatLbFt3", info: "rho", step: 1, unit: "lb/ft³", unused: true },
                { sym: "ρ_g", name: "Densitas gas", tip: "belum dipakai mesin", key: "denGasLbFt3", info: "rho", step: 0.01, unit: "lb/ft³", unused: true },
              ]}
              params={params}
              setParams={setParams}
              I={I}
            />
            </>
            )}
          </>
        );
      }

      case "sat":
        return <SaturationCharts result={result} params={runParams ?? params} />;

      case "numeric":
        return <NumericPage result={result} params={runParams ?? params} />;

      case "theis":
      case "thiem":
        return <ValidationPage key={page} kind={page} locked={running} main={params} />;

      case "rock": {
        const setSwof = (rows: SwofRow[]) => setParams((p) => ({ ...p, swof: rows }));
        const setSgof = (rows: SgofRow[]) => setParams((p) => ({ ...p, sgof: rows }));
        const SW_KEY: Partial<Record<keyof SwofRow, string>> = { krow: "krow", krw: "krw", pcow: "pc" };
        const SG_KEY: Partial<Record<keyof SgofRow, string>> = { krog: "krog", krg: "krg", pcog: "pc" };
        const swCol = (label: string, key: keyof SwofRow): Col<SwofRow> => ({
          label, info: SW_KEY[key], get: (r) => r[key], set: (r, v) => ({ ...r, [key]: v }),
        });
        const sgCol = (label: string, key: keyof SgofRow): Col<SgofRow> => ({
          label, info: SG_KEY[key], get: (r) => r[key], set: (r, v) => ({ ...r, [key]: v }),
        });
        return (
          <>
            {dataTabs}
            {dataTab === "chart" ? (
              <KrCharts swof={params.swof} sgof={params.sgof} mode={params.relpermMode} />
            ) : (
            <>
            <div className="pvt-title">Oil-water{I("krw")}</div>
            <EditableTable
              renderInfo={I}
              cols={[swCol("Sw", "sw"), swCol("Krow", "krow"), swCol("Krw", "krw"), swCol("Pcow", "pcow")]}
              rows={params.swof}
              onChange={setSwof}
              onAdd={() => setSwof(insertMid(params.swof))}
              onReset={() => setSwof(cloneSwof())}
              isDefault={sameRows(params.swof, SWOF)}
              issues={swofIssues(params.swof)}
            />
            <div className="pvt-title">Gas-oil{I("krog")}</div>
            <EditableTable
              renderInfo={I}
              cols={[sgCol("Sg", "sg"), sgCol("Krog", "krog"), sgCol("Krg", "krg"), sgCol("Pcog", "pcog")]}
              rows={params.sgof}
              onChange={setSgof}
              onAdd={() => setSgof(insertMid(params.sgof))}
              onReset={() => setSgof(cloneSgof())}
              isDefault={sameRows(params.sgof, SGOF)}
              issues={sgofIssues(params.sgof)}
            />
            <p className="pvt-note">
              Default: sheet ROCK <i>ressim_NewClass.xlsm</i>. Kr tiga fasa memakai Stone II{I("stone2")}{I("upwind")}. Pcow dan Pcog tidak dipakai
              mesin (tekanan kapiler diabaikan). Kolom Sw atau Sg harus naik tegas, Kr di antara 0 dan 1.
            </p>

            <div className="pvt-title">Konstanta referensi</div>
            <ConstGrid
              items={[
                { sym: "c_r", name: "Kompresibilitas batuan (CROCK)", val: fmtNum(REF.CROCK), unit: "1/psi", info: "cr" },
                { sym: "ZREF", name: "Kedalaman referensi", val: fmtNum(REF.ZREF), info: "zref" },
                { sym: "PREF", name: "Tekanan referensi", val: fmtNum(REF.PREF), info: "pref" },
                { sym: "φ", name: "Porositas ref. (input)", val: fmtNum(params.phiRef), info: "phi" },
                { sym: "c_r", name: "Kompresibilitas batuan (input)", val: fmtNum(params.crPsiInv), unit: "1/psi", info: "cr" },
                { sym: "k", name: "Permeabilitas (input)", val: fmtNum(params.kMd), unit: "mD", info: "k" },
              ]}
              I={I}
            />
            </>
            )}
            <div className="kr-mode">
              <span className="kr-mode-t">Mode Kr{I("mode")}</span>
              <div className="prop-switch kr-switch" role="tablist" aria-label="Mode permeabilitas relatif">
                <button type="button" role="tab" aria-selected={params.relpermMode === "base"} className={params.relpermMode === "base" ? "active" : ""}
                  onClick={() => setParams((p) => ({ ...p, relpermMode: "base" }))}>Dataset 1</button>
                <button type="button" role="tab" aria-selected={params.relpermMode === "corey"} className={params.relpermMode === "corey" ? "active" : ""}
                  onClick={() => setParams((p) => ({ ...p, relpermMode: "corey" }))}>Dataset 2</button>
              </div>
              <span className="kr-mode-h">
                {params.relpermMode === "corey"
                  ? "Dataset 2: kurva dari rumus (Corey), tabel di atas tidak dipakai saat Run."
                  : "Dataset 1: kurva dari tabel (XLSM) di atas, dipakai saat Run."}
              </span>
            </div>
          </>
        );
      }

      default:
        return null;
    }
  };

  const navBtn = (id: PageId) => (
    <button
      key={id}
      type="button"
      className={"tb-btn" + (page === id ? " active" : "")}
      data-tip={TITLES[id]}
      aria-label={TITLES[id]}
      aria-pressed={page === id}
      onClick={() => onPage(id)}
    >
      {ICONS[id]}
    </button>
  );

  return (
    <>
      <nav className="toolbar" aria-label="Menu halaman">
        <div className="tb-brand" data-tip="SimRes 2D">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8">
            <path d="M12 3c3.5 4.2 6 7.2 6 10a6 6 0 1 1-12 0c0-2.8 2.5-5.8 6-10Z" />
            <path d="M9 13.5c0 1.9 1.3 3.2 3 3.4" />
          </svg>
        </div>

        <div className="tb-icons">
          {navBtn("result")}
          {navBtn("sat")}
          {navBtn("numeric")}
          <div className="tb-sep" />
          {ORDER.map(navBtn)}
          <div className="tb-sep" />
          {DATA_ORDER.map(navBtn)}
          <div className="tb-sep" />
          {VALID_ORDER.map(navBtn)}
        </div>

        <div className="tb-bottom">
          <span className={"dot " + (live ? "live" : "ok")} />
          <button
            type="button"
            className="tb-run"
            data-tip={running ? "Menjalankan" : "Jalankan simulasi"}
            aria-label="Jalankan simulasi"
            onClick={onRun}
            disabled={running}
          >
            {running ? (
              <span className="spinner" />
            ) : (
              <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
            )}
          </button>
        </div>
      </nav>

      {page !== "result" ? (
        <section className="page" ref={scrollRef}>
          <div className="page-inner">
            <header className="page-head">
              <span className="drawer-icon">{ICONS[page]}</span>
              <h1>{TITLES[page]}</h1>
            </header>
            <InfoProvider value={I}><div className="page-grid">{renderPanel()}</div></InfoProvider>
            {host.mark}
            {host.drawer}
          </div>
        </section>
      ) : null}
    </>
  );
}
