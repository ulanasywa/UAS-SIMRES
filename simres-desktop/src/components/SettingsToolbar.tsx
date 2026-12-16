import React, { useEffect, useState } from "react";
import type { SimParams, SimResult } from "../types";
import {
  ALPHA_C, PVT_SAT, REF, SGOF, SWOF, fmtNum, underRows,
  clonePvt, cloneSgof, cloneSwof, insertMid, sameRows, pvtIssues, swofIssues, sgofIssues,
  type PvtRow, type SgofRow, type SwofRow, type UnderRow,
} from "../pvtData";
import EditableTable, { type Col } from "./EditableTable";
import { NumInput, Sym } from "./FormKit";
import GridForm from "./GridForm";
import InitForm from "./InitForm";
import ConnectivityForm from "./ConnectivityForm";
import TimeForm from "./TimeForm";
import NewtonForm from "./NewtonForm";
import SolverForm from "./SolverForm";
import WellsForm from "./WellsForm";
import { KrCharts, PvtCharts } from "./PropertyCharts";
import SaturationCharts from "./SaturationCharts";

type PanelId = "grid" | "init" | "time" | "newton" | "solver" | "connect" | "wells" | "fluid" | "rock" | "sat";
export type PageId = PanelId | "result";

const nf = (v: number, d = 0) =>
  Number.isFinite(v)
    ? v.toLocaleString("id-ID", { minimumFractionDigits: d, maximumFractionDigits: d })
    : "-";

/** Kartu konstanta referensi (read-only). */
function ConstGrid({ items }: { items: { sym: string; name: string; val: string; unit?: string }[] }) {
  return (
    <div className="const-grid">
      {items.map((it) => (
        <div className="const" key={it.name}>
          <div className="const-top">
            <b className="const-sym"><Sym>{it.sym}</Sym></b>
            <span className="const-name">{it.name}</span>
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
  sat: "Grafik saturasi",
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
        const under = underRows(params.pvt, params.pb);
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
        const underCols: { label: string; unit: string; key: keyof UnderRow }[] = [
          { label: "p", unit: "psia", key: "p" },
          { label: "Bo", unit: "rb/STB", key: "bo" },
          { label: "μo", unit: "cP", key: "muo" },
          { label: "Rso", unit: "scf/STB", key: "rso" },
          { label: "Bw", unit: "rb/STB", key: "bw" },
          { label: "μw", unit: "cP", key: "muw" },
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
        const freeGas = params.sg0 > 0; // ada gas bebas awal: oil jenuh, sel mulai saturated
        const isUnder = params.p0Psia > params.pb && !freeGas; // p0 di atas Pb tanpa gas bebas: undersaturated
        return (
          <>
            <div className="pvt-title">Bubble point</div>
            <div className="pvt-pb">
              <div className="pvt-pb-in">
                <NumInput label="Tekanan bubble point Pb" value={params.pb} step={100} unit="psia" onChange={setPb} />
              </div>
              <div className={`pvt-pb-info ${isUnder ? "is-under" : "is-sat"}`}>
                <div className="pvt-pb-head">
                  <span className="pvt-pb-chip">{isUnder ? "Undersaturated" : "Saturated"}</span>
                  <div className="pvt-pb-cmp" aria-label="Kondisi awal">
                    <div>
                      <small>Kondisi awal p₀</small>
                      <b>{fmtNum(params.p0Psia)} <i>psia</i></b>
                    </div>
                    <span className="pvt-pb-op">{params.p0Psia > params.pb ? ">" : "≤"}</span>
                    <div>
                      <small>Bubble point Pb</small>
                      <b>{fmtNum(params.pb)} <i>psia</i></b>
                    </div>
                  </div>
                  <span className="pvt-pb-gap">
                    {isUnder
                      ? `${fmtNum(gap)} psia di atas Pb, tekanan harus turun sejauh itu sebelum gas keluar`
                      : freeGas && params.p0Psia > params.pb
                        ? `S_g0 = ${fmtNum(params.sg0)} > 0: gas bebas sudah ada, jadi sel mulai saturated walau p₀ di atas Pb`
                      : gap === 0
                        ? "tepat di Pb, gas siap keluar begitu tekanan turun"
                        : `${fmtNum(gap)} psia di bawah Pb, gas bebas sudah ada`}
                  </span>
                </div>
                <dl>
                  <div className={"u" + (isUnder ? " on" : "")}>
                    <dt>Undersaturated <em>p &gt; Pb</em></dt>
                    <dd>
                      Semua gas terlarut di oil, tidak ada gas bebas (S<sub>g</sub> = 0). Tekanan turun membuat oil mengembang,
                      B<sub>o</sub> = B<sub>o</sub>(Pb)·exp[−c<sub>o</sub>(p−Pb)], sedangkan R<sub>so</sub> dan μ<sub>o</sub> tetap.
                    </dd>
                  </div>
                  <div className={"s" + (!isUnder ? " on" : "")}>
                    <dt>Saturated <em>p ≤ Pb</em></dt>
                    <dd>
                      Oil jenuh dan ada gas bebas. R<sub>so</sub>, B<sub>o</sub>, μ<sub>o</sub> mengikuti tabel saturated:
                      tekanan turun, gas keluar dari larutan, S<sub>g</sub> terbentuk dan menumpuk.
                    </dd>
                  </div>
                  <div>
                    <dt>Perpindahan fasa <em>per sel</em></dt>
                    <dd>
                      Tekanan sel turun melewati Pb: sel jadi saturated. Tekanan naik sampai S<sub>g</sub> habis: gas larut lagi,
                      sel kembali undersaturated. Satu reservoir bisa campuran.
                    </dd>
                  </div>
                </dl>
              </div>
            </div>
            <p className="pvt-note">
              Satu-satunya sumber Pb: mesin, garis Pb pada grafik, dan titik awal tabel undersaturated mengambil nilai ini.
              {pbOut ? <b className="tb-bad"> Pb di luar rentang tabel saturated ({fmtNum(pvtLo)} sampai {fmtNum(pvtHi)} psia), nilai di Pb diambil dari ujung tabel.</b> : null}
            </p>

            {dataTabs}
            {dataTab === "chart" ? (
              <PvtCharts rows={params.pvt} under={under} pb={params.pb} />
            ) : (
            <>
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
              (kolom turunan, tidak diedit). Rsw tidak dipakai mesin. Rso harus naik tegas terhadap p. {pvtRange}
            </p>

            <div className="pvt-title">Undersaturated</div>
            <div className="table-wrap pvt-wrap">
              <table className="pvt-table">
                <thead>
                  <tr>
                    {underCols.map((c) => (
                      <th key={c.key}>
                        {c.label}
                        <em>{c.unit}</em>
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
            <p className="pvt-note">
              Dihitung dari tabel saturated di atas pada Pb = {fmtNum(params.pb)} psia, bukan data xlsm, dan dipakai mesin dengan rumus yang sama.
              Bo = Bo(Pb)·exp[−c<sub>o</sub>(p−Pb)] dengan c<sub>o</sub> = {fmtNum(REF.COREF)} 1/psi, Bw = Bw(Pb)·exp[−c<sub>w</sub>(p−Pb)] dengan
              c<sub>w</sub> = {fmtNum(REF.CWREF)} 1/psi, R<sub>so</sub> dan μ<sub>o</sub> tetap di nilai Pb (xlsm tidak punya data viskositas
              undersaturated). Sel yang gasnya larut kembali memakai Pb sel = tekanan saat gas habis, bukan Pb di atas.
            </p>

            <div className="pvt-title">Konstanta referensi</div>
            <ConstGrid
              items={[
                { sym: "c_o", name: "Kompresibilitas oil (COREF)", val: fmtNum(REF.COREF), unit: "1/psi" },
                { sym: "c_w", name: "Kompresibilitas air (CWREF)", val: fmtNum(REF.CWREF), unit: "1/psi" },
                { sym: "c_g", name: "Kompresibilitas gas (CGREF)", val: fmtNum(REF.CGREF), unit: "1/psi" },
                { sym: "ρ_o", name: "Densitas oil", val: fmtNum(REF.DENOIL), unit: "lb/ft³" },
                { sym: "ρ_w", name: "Densitas air", val: fmtNum(REF.DENWAT), unit: "lb/ft³" },
                { sym: "ρ_g", name: "Densitas gas", val: fmtNum(REF.DENGAS), unit: "lb/ft³" },
              ]}
            />
            </>
            )}
          </>
        );
      }

      case "sat":
        return <SaturationCharts result={result} params={runParams ?? params} />;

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
            {params.relpermMode === "corey" ? (
              <p className="pvt-note pvt-warn">
                Mode Kr saat ini <b>Corey</b>, jadi tabel di bawah tidak dipakai saat Run. Ganti ke <b>Kr XLSM</b> di
                halaman hasil agar tabel ini berlaku.
              </p>
            ) : null}
            {dataTabs}
            {dataTab === "chart" ? (
              <KrCharts swof={params.swof} sgof={params.sgof} />
            ) : (
            <>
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

            <div className="pvt-title">Konstanta referensi</div>
            <ConstGrid
              items={[
                { sym: "c_r", name: "Kompresibilitas batuan (CROCK)", val: fmtNum(REF.CROCK), unit: "1/psi" },
                { sym: "ZREF", name: "Kedalaman referensi", val: fmtNum(REF.ZREF) },
                { sym: "PREF", name: "Tekanan referensi", val: fmtNum(REF.PREF) },
                { sym: "φ", name: "Porositas ref. (input)", val: fmtNum(params.phiRef) },
                { sym: "c_r", name: "Kompresibilitas batuan (input)", val: fmtNum(params.crPsiInv), unit: "1/psi" },
                { sym: "k", name: "Permeabilitas (input)", val: fmtNum(params.kMd), unit: "mD" },
              ]}
            />
            </>
            )}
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
