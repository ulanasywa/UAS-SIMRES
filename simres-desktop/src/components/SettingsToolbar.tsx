import React, { useEffect, useState } from "react";
import type { SimParams, SimResult } from "../types";
import {
  ALPHA_C, PB_SHEET_PVT, PVT_SAT, REF, SGOF, SWOF, fmtNum, underRows,
  clonePvt, cloneSgof, cloneSwof, insertMid, sameRows, pvtIssues, swofIssues, sgofIssues,
  type PvtRow, type SgofRow, type SwofRow, type UnderRow,
} from "../pvtData";
import EditableTable, { type Col } from "./EditableTable";
import GridForm from "./GridForm";
import InitForm from "./InitForm";
import ConnectivityForm from "./ConnectivityForm";
import TimeForm from "./TimeForm";
import NewtonForm from "./NewtonForm";
import SolverForm from "./SolverForm";
import WellsForm from "./WellsForm";
import { KrCharts, PvtCharts } from "./PropertyCharts";

type PanelId = "grid" | "init" | "time" | "newton" | "solver" | "connect" | "wells" | "fluid" | "rock";
export type PageId = PanelId | "result";

const nf = (v: number, d = 0) =>
  Number.isFinite(v)
    ? v.toLocaleString("id-ID", { minimumFractionDigits: d, maximumFractionDigits: d })
    : "-";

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
};

const ORDER: PanelId[] = ["grid", "init", "time", "newton", "solver", "connect", "wells"];
const DATA_ORDER: PanelId[] = ["fluid", "rock"];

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
}: {
  params: SimParams;
  setParams: React.Dispatch<React.SetStateAction<SimParams>>;
  result: SimResult | null;
  running: boolean;
  onRun: () => void;
  live: boolean;
  page: PageId;
  onPage: (p: PageId) => void;
}) {
  const scrollRef = React.useRef<HTMLElement>(null);
  // tabel undersaturated: null = dihitung dari tabel saturated; array = diedit user
  const [underEdit, setUnderEdit] = useState<UnderRow[] | null>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo(0, 0);
  }, [page]);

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
        const under = underEdit ?? underRows(params.pvt);
        const setPvt = (rows: PvtRow[]) => setParams((p) => ({ ...p, pvt: rows }));
        const pvtCol = (
          label: string,
          unit: string | undefined,
          key: keyof PvtRow,
        ): Col<PvtRow> => ({
          label,
          unit,
          get: (r) => r[key],
          set: (r, v) => ({ ...r, [key]: v }),
        });
        const satCols: Col<PvtRow>[] = [
          pvtCol("p", "psia", "p"),
          pvtCol("Bo", "rb/STB", "bo"),
          pvtCol("μo", "cP", "muo"),
          pvtCol("Rso", "scf/STB", "rso"),
          pvtCol("Bg", "rcf/scf", "bgRcf"),
          { label: "Bg", unit: "rb/scf", get: (r) => r.bgRcf / ALPHA_C },
          pvtCol("μg", "cP", "mug"),
          pvtCol("Bw", "rb/STB", "bw"),
          pvtCol("μw", "cP", "muw"),
          pvtCol("Rsw", "scf/STB", "rsw"),
        ];
        const underCol = (label: string, unit: string | undefined, key: keyof UnderRow): Col<UnderRow> => ({
          label,
          unit,
          get: (r) => r[key],
          set: (r, v) => ({ ...r, [key]: v }),
        });
        const underCols: Col<UnderRow>[] = [
          underCol("p", "psia", "p"),
          underCol("Bo", "rb/STB", "bo"),
          underCol("Rso", "scf/STB", "rso"),
          underCol("Bw", "rb/STB", "bw"),
          underCol("μw", "cP", "muw"),
        ];
        const pvtErr = pvtIssues(params.pvt);
        const pvtRange =
          params.pvt.length >= 2 && pvtErr.length === 0
            ? `Rentang tekanan tabel: ${fmtNum(params.pvt[0].p)} sampai ${fmtNum(params.pvt[params.pvt.length - 1].p)} psia. p₀ harus berada di dalam rentang ini.`
            : null;
        return (
          <>
            <div className="pvt-title">Grafik</div>
            <PvtCharts rows={params.pvt} under={under} pb={REF.PB} />

            <div className="pvt-title">Saturated</div>
            <EditableTable
              cols={satCols}
              rows={params.pvt}
              onChange={setPvt}
              onAdd={() => setPvt(insertMid(params.pvt))}
              onReset={() => setPvt(clonePvt())}
              isDefault={sameRows(params.pvt, PVT_SAT)}
              issues={pvtErr}
            />
            <p className="pvt-note">
              Default: sheet PVT <i>ressim_NewClass.xlsm</i>. Tabel ini yang dipakai mesin saat Run; Bg rb/scf = Bg rcf/scf ÷ {ALPHA_C}
              (kolom turunan, tidak diedit). Rsw tidak dipakai mesin. Pb sel B1 sheet PVT = {fmtNum(PB_SHEET_PVT)} psia,
              Pb sheet REF = {fmtNum(REF.PB)} psia. {pvtRange}
            </p>

            <div className="pvt-title">Undersaturated</div>
            <EditableTable
              cols={underCols}
              rows={under}
              onChange={setUnderEdit}
              onAdd={() => setUnderEdit(insertMid(under))}
              onReset={() => setUnderEdit(null)}
              isDefault={underEdit === null}
            />
            <p className="pvt-note pvt-warn">
              {underEdit === null ? "Dihitung dari tabel saturated di atas" : "Diisi manual"}, bukan data xlsm, dan tidak dipakai mesin
              (PRD: model saturated saja). Pb = {fmtNum(REF.PB)} psia (sheet REF). Bo = Bo(Pb)·exp[−c<sub>o</sub>(p−Pb)] dengan
              c<sub>o</sub> = {fmtNum(REF.COREF)} 1/psi, Bw = Bw(Pb)·exp[−c<sub>w</sub>(p−Pb)] dengan c<sub>w</sub> = {fmtNum(REF.CWREF)} 1/psi,
              Rso tetap di Rso(Pb). μo tidak dihitung karena xlsm tidak punya data viskositas undersaturated.
            </p>

            <div className="kv tb-kv">
              <span>c_o (COREF)</span><b>{fmtNum(REF.COREF)} 1/psi</b>
              <span>c_w (CWREF)</span><b>{fmtNum(REF.CWREF)} 1/psi</b>
              <span>c_g (CGREF)</span><b>{fmtNum(REF.CGREF)} 1/psi</b>
              <span>Densitas oil</span><b>{fmtNum(REF.DENOIL)} lb/ft³</b>
              <span>Densitas air</span><b>{fmtNum(REF.DENWAT)} lb/ft³</b>
              <span>Densitas gas</span><b>{fmtNum(REF.DENGAS)} lb/ft³</b>
            </div>
          </>
        );
      }

      case "rock": {
        const setSwof = (rows: SwofRow[]) => setParams((p) => ({ ...p, swof: rows }));
        const setSgof = (rows: SgofRow[]) => setParams((p) => ({ ...p, sgof: rows }));
        const swCol = (label: string, key: keyof SwofRow): Col<SwofRow> => ({
          label, get: (r) => r[key], set: (r, v) => ({ ...r, [key]: v }),
        });
        const sgCol = (label: string, key: keyof SgofRow): Col<SgofRow> => ({
          label, get: (r) => r[key], set: (r, v) => ({ ...r, [key]: v }),
        });
        return (
          <>
            <div className="pvt-title">Grafik</div>
            <KrCharts swof={params.swof} sgof={params.sgof} />

            {params.relpermMode === "corey" ? (
              <p className="pvt-note pvt-warn">
                Mode Kr saat ini <b>Corey</b>, jadi tabel di bawah tidak dipakai saat Run. Ganti ke <b>Kr XLSM</b> di
                halaman hasil agar tabel ini berlaku.
              </p>
            ) : null}
            <div className="pvt-title">Oil-water</div>
            <EditableTable
              cols={[swCol("Sw", "sw"), swCol("Krow", "krow"), swCol("Krw", "krw"), swCol("Pcow", "pcow")]}
              rows={params.swof}
              onChange={setSwof}
              onAdd={() => setSwof(insertMid(params.swof))}
              onReset={() => setSwof(cloneSwof())}
              isDefault={sameRows(params.swof, SWOF)}
              issues={swofIssues(params.swof)}
            />
            <div className="pvt-title">Gas-oil</div>
            <EditableTable
              cols={[sgCol("Sg", "sg"), sgCol("Krog", "krog"), sgCol("Krg", "krg"), sgCol("Pcog", "pcog")]}
              rows={params.sgof}
              onChange={setSgof}
              onAdd={() => setSgof(insertMid(params.sgof))}
              onReset={() => setSgof(cloneSgof())}
              isDefault={sameRows(params.sgof, SGOF)}
              issues={sgofIssues(params.sgof)}
            />
            <p className="pvt-note">
              Default: sheet ROCK <i>ressim_NewClass.xlsm</i>. Kr tiga fasa memakai Stone II. Pcow dan Pcog tidak dipakai
              mesin (tekanan kapiler diabaikan). Kolom Sw atau Sg harus naik tegas, Kr di antara 0 dan 1.
            </p>

            <div className="kv tb-kv">
              <span>c_r (CROCK)</span><b>{fmtNum(REF.CROCK)} 1/psi</b>
              <span>ZREF</span><b>{fmtNum(REF.ZREF)}</b>
              <span>PREF</span><b>{fmtNum(REF.PREF)}</b>
              <span>Porositas ref. φ (input)</span><b>{fmtNum(params.phiRef)}</b>
              <span>c_r (input)</span><b>{fmtNum(params.crPsiInv)} 1/psi</b>
              <span>k (input)</span><b>{fmtNum(params.kMd)} mD</b>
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
          <div className="tb-sep" />
          {ORDER.map(navBtn)}
          <div className="tb-sep" />
          {DATA_ORDER.map(navBtn)}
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
            <div className="page-grid">{renderPanel()}</div>
          </div>
        </section>
      ) : null}
    </>
  );
}
