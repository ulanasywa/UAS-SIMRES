import type { ReactNode } from "react";
import type { SimParams, SimResult } from "../types";
import { getWells, rateUnit, TYPE_LABEL } from "../wells";
import { useAnimatedNumber } from "../useAnimatedNumber";
import { LegendIcon } from "./LegendIcons";
import NumericIcon from "./NumericIcons";

const nf = (v: number, d = 0) =>
  Number.isFinite(v) ? v.toLocaleString("id-ID", { minimumFractionDigits: d, maximumFractionDigits: d }) : "-";

/** Angka berhitung naik saat hasil baru tampil. */
function Num({ value, digits = 0, duration = 850 }: { value: number; digits?: number; duration?: number }) {
  const v = useAnimatedNumber(value, duration);
  return <>{nf(v, digits)}</>;
}

interface Kpi {
  key: string;
  label: string;
  icon: ReactNode;
  value: number;
  digits: number;
  unit: string;
  sub: ReactNode;
  tone?: "ok" | "bad";
  /** kunci penjelasan (tombol "i") */
  info: string;
}

export interface SnapshotStats {
  label: string;
  unit: string;
  digits: number;
  tDay: number;
  well: { value: number; cell: string };
  avg: { value: number; count: number };
  min: { value: number; cell: string };
  max: { value: number; cell: string };
}

/**
 * Kepala halaman Hasil: judul dan status run, sumur, KPI run (tekanan, produksi, iterasi Newton),
 * dan statistik snapshot (sumur, rata-rata, terendah, tertinggi) mengikuti besaran dan waktu pada tab 3D.
 */
export default function ResultHero({
  result,
  params,
  domainX,
  domainY,
  playing,
  snapshot,
  info,
}: {
  result: SimResult;
  params: SimParams;
  domainX: number;
  domainY: number;
  playing: boolean;
  snapshot: SnapshotStats;
  /** membuat tombol "i" untuk kunci penjelasan */
  info?: (key: string) => ReactNode;
}) {
  const s = result.summary;
  const last = result.history[result.history.length - 1];
  const wells = getWells(params);
  const ok = result.converged;
  const type = params.wellType;
  const p0 = params.p0Psia;
  const drop = (p: number) => p0 - p;
  // recovery factor (% dari fluida di tempat awal)
  const rf = (cum: number, inPlace: number) => (inPlace > 0 ? nf((100 * cum) / inPlace, 2) : "-");
  const rfLine = (cum: number, inPlace: number, what: string) => (
    <span className="rh-rf">RF <b>{rf(cum, inPlace)}%</b> dari {what}{info ? info("rf") : null}</span>
  );

  const kpis: Kpi[] = [
    {
      key: "pw", info: "pw", label: "Tekanan sumur", icon: <LegendIcon kind="well" color="#111" />,
      value: s.finalPWell, digits: 1, unit: "psia",
      sub: <>turun <b>{nf(drop(s.finalPWell), 1)}</b> psi dari p₀</>,
    },
    {
      key: "pa", info: "pa", label: "Tekanan rata-rata", icon: <LegendIcon kind="avg" color="#111" />,
      value: s.finalPAvg, digits: 1, unit: "psia",
      sub: <>seluruh blok, di akhir</>,
    },
    type === "water_injector"
      ? {
          key: "o1", info: "inj", label: "Injeksi air", icon: <LegendIcon kind="sw" color="#257de0" />,
          value: -last.npWStb, digits: 0, unit: "STB", sub: <>total yang diinjeksikan</>,
        }
      : type === "gas_injector"
        ? {
            key: "o1", info: "inj", label: "Injeksi gas", icon: <LegendIcon kind="sg" color="#00b894" />,
            value: -last.npGScf / 1e6, digits: 2, unit: "MMscf", sub: <>total yang diinjeksikan</>,
          }
        : {
            key: "o1", info: "npo", label: "Oil terproduksi", icon: <LegendIcon kind="so" color="#f47230" />,
            value: last.npOStb, digits: 0, unit: "STB",
            sub: <>laju tetap <b>{nf(params.wellRate)}</b> STB/hari{rfLine(last.npOStb, s.oipStb, "OIP")}</>,
          },
    type === "oil_producer"
      ? {
          key: "o2", info: "npg", label: "Gas terproduksi", icon: <LegendIcon kind="gor" color="#00b894" />,
          value: last.npGScf / 1e6, digits: 2, unit: "MMscf", sub: <>gas terlarut dari oil{rfLine(last.npGScf, s.gipScf, "GIP")}</>,
        }
      : {
          key: "o2", info: "npo", label: "Oil terproduksi", icon: <LegendIcon kind="so" color="#f47230" />,
          value: last.npOStb, digits: 0, unit: "STB", sub: <>sumur tidak memproduksi{rfLine(last.npOStb, s.oipStb, "OIP")}</>,
        },
    {
      key: "it", info: "it", label: "Iterasi Newton", icon: <NumericIcon kind="newton" />,
      value: s.meanNewtonIter, digits: 1, unit: "per langkah",
      sub: <><b>{nf(s.rejectedSteps)}</b> langkah waktu ditolak</>,
      tone: s.rejectedSteps === 0 ? "ok" : "bad",
    },
  ];

  return (
    <section className="rh" aria-label="Ringkasan hasil simulasi">
      <div className="rh-top">
        <div className="rh-title">
          <span className="rh-eyebrow">Hasil simulasi</span>
          <h1>Base case {result.nx} × {result.ny}</h1>
          <div className="rh-tags">
            <span>Fully implicit</span>
            <span>Backward Euler</span>
            <span>Newton-Raphson</span>
            <span>{nf(domainX)} × {nf(domainY)} ft</span>
          </div>
        </div>
        <div className={"rh-status " + (ok ? "ok" : "bad")} role="status">
          <span className="rh-status-ico" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
              {ok ? <path d="M5 12.5l4.5 4.5L19 7.5" /> : <path d="M12 6.5v7M12 17.4v.2" />}
            </svg>
          </span>
          <div className="rh-status-tx">
            <b>{ok ? "Konvergen" : "Belum konvergen"}{info ? info("conv") : null}</b>
            <span>{result.message}</span>
            <div className="rh-status-meta">
              <em title="Langkah waktu yang diterima">
                <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2.5 13.5h11M4 13.5V8M8 13.5V4M12 13.5V10" /></svg>
                <b>{nf(s.acceptedSteps)}</b> step
              </em>
              <em title="Lama perhitungan">
                <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="8" cy="8" r="5.8" /><path d="M8 4.6V8l2.2 1.4" /></svg>
                <b>{nf(result.elapsedMs / 1000, 2)}</b> s
              </em>
            </div>
          </div>
        </div>
      </div>

      <ul className="rh-wells" aria-label="Sumur">
        {wells.map((w, k) => (
          <li key={k}>
            <i className={`ro-dot t-${w.type}`} />
            <b>{w.name}</b>
            <span>{TYPE_LABEL[w.type]}</span>
            <em>{nf(w.rate, 0)} {rateUnit(w.type)} · ({w.i}, {w.j})</em>
          </li>
        ))}
      </ul>

      <div className="rh-kpis">
        {kpis.map((k, n) => (
          <div key={k.key} className="rh-kpi" style={{ animationDelay: `${n * 60}ms` }}>
            <div className="rh-kpi-h"><span className="rh-ico">{k.icon}</span><small>{k.label}</small>{info ? info(k.info) : null}</div>
            <div className="rh-kpi-v">
              <Num value={k.value} digits={k.digits} />
              <span>{k.unit}</span>
            </div>
            <div className={"rh-kpi-sub" + (k.tone ? ` ${k.tone}` : "")}>{k.sub}</div>
          </div>
        ))}
      </div>
    </section>
  );
}
