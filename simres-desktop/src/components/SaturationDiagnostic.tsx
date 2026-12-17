import { Ib } from "./InfoHost";
import type { SimParams, SimResult } from "../types";
import { Sym } from "./FormKit";
import { LegendIcon } from "./LegendIcons";

const nf = (v: number, d = 4) =>
  Number.isFinite(v)
    ? v.toLocaleString("id-ID", { minimumFractionDigits: d, maximumFractionDigits: d })
    : "-";
const sci = (v: number) => (Number.isFinite(v) ? v.toExponential(2) : "-");

function avg(a: number[]) {
  return a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
}

export default function SaturationDiagnostic({
  result,
  lastParams,
}: {
  result: SimResult;
  lastParams: SimParams;
}) {
  const n = result.nx * result.ny;
  const nt = result.times.length;
  const pick = (arr: number[], idx: number) => arr.slice(idx * n, (idx + 1) * n);
  const soOf = (sw: number[], sg: number[]) => sw.map((v, i) => 1 - v - sg[i]);

  const sw0 = pick(result.sw, 0);
  const sg0 = pick(result.sg, 0);
  const so0 = soOf(sw0, sg0);
  const sw1 = pick(result.sw, nt - 1);
  const sg1 = pick(result.sg, nt - 1);
  const so1 = soOf(sw1, sg1);

  const COLORS = { So: "#f47230", Sw: "#257de0", Sg: "#00b894" } as const;
  const NAMES = { So: "Saturasi oil", Sw: "Saturasi air", Sg: "Saturasi gas" } as const;
  const KINDS = { So: "so", Sw: "sw", Sg: "sg" } as const;
  const rows = [
    { name: "So" as const, a: so0, b: so1 },
    { name: "Sw" as const, a: sw0, b: sw1 },
    { name: "Sg" as const, a: sg0, b: sg1 },
  ].map((r) => {
    const a = avg(r.a);
    const b = avg(r.b);
    return { ...r, avgA: a, avgB: b, delta: b - a, pct: a !== 0 ? (100 * (b - a)) / a : 0, lo: Math.min(...r.b), hi: Math.max(...r.b) };
  });
  const sign = (v: number) => (Math.abs(v) < 5e-5 ? "" : v > 0 ? "+" : "−");
  const arrow = (v: number) => (Math.abs(v) < 5e-5 ? "→" : v > 0 ? "▲" : "▼");
  const bars = [
    { label: "Awal", v: { So: avg(so0), Sw: avg(sw0), Sg: avg(sg0) } },
    { label: "Akhir", v: { So: avg(so1), Sw: avg(sw1), Sg: avg(sg1) } },
  ];

  // tekanan: rata-rata awal dan akhir, rentang akhir, dan skala sumbu dari seluruh snapshot
  const p0s = pick(result.p, 0);
  const p1s = pick(result.p, nt - 1);
  let pLo = Infinity;
  let pHi = -Infinity;
  for (const v of result.p) {
    if (v < pLo) pLo = v;
    if (v > pHi) pHi = v;
  }
  if (!(pHi > pLo)) pHi = pLo + 1;
  const pa = avg(p0s);
  const pb = avg(p1s);
  const pd = pb - pa;
  const pPct = pa !== 0 ? (100 * pd) / pa : 0;
  const pMin = Math.min(...p1s);
  const pMax = Math.max(...p1s);
  const pos = (v: number) => `${(100 * (v - pLo)) / (pHi - pLo)}%`;
  const pSign = Math.abs(pd) < 0.05 ? "" : pd > 0 ? "+" : "−";
  const pArrow = Math.abs(pd) < 0.05 ? "→" : pd > 0 ? "▲" : "▼";
  const pbIn = lastParams.pb >= pLo && lastParams.pb <= pHi;

  const rf = (100 * result.summary.finalNpOStb) / result.summary.oipStb;
  const inj = lastParams.wellType !== "oil_producer";
  const waterflood =
    lastParams.well2Enabled &&
    lastParams.well2Type === "water_injector" &&
    lastParams.relpermMode === "corey";

  return (
    <div className="card">
      <div className="card-head">
        <h3>Diagnostik saturasi dan tekanan<Ib k="phase" /></h3>
        <span className="muted">
          t = {nf(result.times[nt - 1], 1)} hari · RF {nf(rf, 2)}% OIP
        </span>
      </div>
      <div className="diag-grid">
        {rows.map((r) => (
          <div key={r.name} className="diag-card" style={{ ["--ph" as string]: COLORS[r.name] }}>
            <div className="diag-card-h">
              <LegendIcon kind={KINDS[r.name]} color={COLORS[r.name]} />
              <b><Sym>{r.name}</Sym></b>
              <span>{NAMES[r.name]}</span>
            </div>
            <div className="diag-big">{nf(r.avgB)}</div>
            <small className="diag-cap">rata-rata akhir</small>
            <div className="diag-delta">
              <em className={r.delta > 5e-5 ? "up" : r.delta < -5e-5 ? "down" : ""}>
                {arrow(r.delta)} {sign(r.delta)}{nf(Math.abs(r.delta))} ({sign(r.pct)}{nf(Math.abs(r.pct), 2)}%)
              </em>
              <span>dari {nf(r.avgA)} di awal</span>
            </div>
            <div className="diag-range" aria-label={`Rentang akhir ${nf(r.lo)} sampai ${nf(r.hi)}`}>
              <div className="diag-track">
                <i className="band" style={{ left: `${r.lo * 100}%`, width: `max(4px, ${(r.hi - r.lo) * 100}%)` }} />
                <i className="mark start" style={{ left: `${r.avgA * 100}%` }} title={`Awal ${nf(r.avgA)}`} />
                <i className="mark end" style={{ left: `${r.avgB * 100}%` }} title={`Akhir ${nf(r.avgB)}`} />
              </div>
              <div className="diag-ticks"><span>0</span><span>0,5</span><span>1</span></div>
            </div>
            <dl className="diag-mm">
              <div><dt>Minimum akhir</dt><dd>{nf(r.lo)}</dd></div>
              <div><dt>Maksimum akhir</dt><dd>{nf(r.hi)}</dd></div>
            </dl>
          </div>
        ))}
        <div className="diag-card" style={{ ["--ph" as string]: "#6d4aff" }}>
          <div className="diag-card-h">
            <LegendIcon kind="pres" color="#6d4aff" />
            <b>p</b>
            <span>Tekanan</span>
          </div>
          <div className="diag-big">{nf(pb, 1)}</div>
          <small className="diag-cap">rata-rata akhir · psia</small>
          <div className="diag-delta">
            <em className={pd > 0.05 ? "up" : pd < -0.05 ? "down" : ""}>
              {pArrow} {pSign}{nf(Math.abs(pd), 1)} ({pSign}{nf(Math.abs(pPct), 2)}%)
            </em>
            <span>dari {nf(pa, 1)} di awal</span>
          </div>
          <div className="diag-range" aria-label={`Rentang akhir ${nf(pMin, 1)} sampai ${nf(pMax, 1)} psia`}>
            <div className="diag-track">
              <i className="band" style={{ left: pos(pMin), width: `max(4px, calc(${pos(pMax)} - ${pos(pMin)}))` }} />
              {pbIn ? <i className="mark pbl" style={{ left: pos(lastParams.pb) }} title={`Pb ${nf(lastParams.pb, 1)} psia`} /> : null}
              <i className="mark start" style={{ left: pos(pa) }} title={`Awal ${nf(pa, 1)}`} />
              <i className="mark end" style={{ left: pos(pb) }} title={`Akhir ${nf(pb, 1)}`} />
            </div>
            <div className="diag-ticks"><span>{nf(pLo, 0)}</span>{pbIn ? <span className="pb-t" style={{ left: pos(lastParams.pb) }}>Pb {nf(lastParams.pb, 0)}</span> : null}<span>{nf(pHi, 0)}</span></div>
          </div>
          <dl className="diag-mm">
            <div><dt>Minimum akhir</dt><dd>{nf(pMin, 1)}</dd></div>
            <div><dt>Maksimum akhir</dt><dd>{nf(pMax, 1)}</dd></div>
          </dl>
        </div>
      </div>

      <div className="diag-comp">
        <div className="diag-comp-h">
          <b>Komposisi pori rata-rata</b>
          <span className="diag-legend">
            {(["So", "Sw", "Sg"] as const).map((k) => (
              <span key={k}><i style={{ background: COLORS[k] }} /><Sym>{k}</Sym></span>
            ))}
          </span>
        </div>
        {bars.map((br) => (
          <div key={br.label} className="diag-bar-row">
            <span>{br.label}</span>
            <div className="diag-bar">
              {(["So", "Sw", "Sg"] as const).map((k) => (
                <i key={k} style={{ flex: Math.max(0, br.v[k]), background: COLORS[k] }} title={`${k} ${nf(br.v[k])}`}>
                  {br.v[k] >= 0.07 ? `${nf(100 * br.v[k], 1)}%` : ""}
                </i>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="diag-meta">
        <span>Tipe sumur: {lastParams.wellType === "water_injector" ? "Injektor air" : lastParams.wellType === "gas_injector" ? "Injektor gas" : "Produser oil"}</span>
        <span>Sw+Sg maksimum: {nf(Math.max(...sw1.map((v, i) => v + sg1[i])))}</span>
      </div>
      <div className="note-inline">
        <Sym>{waterflood
          ? `Waterflood dua sumur: air diinjeksikan di sel (${lastParams.well2I},${lastParams.well2J}) dan oil diproduksi di sel (${lastParams.wellI},${lastParams.wellJ}). Sw naik di sekitar injektor, So turun, dan front bergerak.`
          : inj
            ? lastParams.wellType === "water_injector"
              ? "Air diinjeksikan di blok sumur, sehingga Sw naik di sekitar injektor. Karena krw = 0 pada SWOF xlsm, air tidak menyebar jauh."
              : "Gas diinjeksikan di blok sumur, sehingga Sg naik di sekitar injektor. Free gas bergerak sesuai krg."
            : `Sw hampir konstan karena krw = 0 pada SWOF xlsm, jadi air immobile. Sg naik karena gas keluar dari larutan dan free gas tidak diproduksi. So = 1 - Sw - Sg. Perubahan kecil karena RF baru ${nf(rf, 2)}% OIP.`}</Sym>
      </div>
    </div>
  );
}
