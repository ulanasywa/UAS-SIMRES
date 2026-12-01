import type { SimParams, SimResult } from "../types";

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

  const rows = [
    { name: "So", a: so0, b: so1 },
    { name: "Sw", a: sw0, b: sw1 },
    { name: "Sg", a: sg0, b: sg1 },
  ];

  let closure = 0;
  for (let t = 0; t < nt; t++) {
    const sw = pick(result.sw, t);
    const sg = pick(result.sg, t);
    for (let i = 0; i < n; i++) {
      closure = Math.max(closure, Math.abs(sw[i] + sg[i] + (1 - sw[i] - sg[i]) - 1));
    }
  }
  const rf = (100 * result.summary.finalNpOStb) / result.summary.oipStb;
  const inj = lastParams.wellType !== "oil_producer";
  const waterflood =
    lastParams.well2Enabled &&
    lastParams.well2Type === "water_injector" &&
    lastParams.relpermMode === "corey";

  return (
    <div className="card">
      <div className="card-head">
        <h3>Diagnostik saturasi</h3>
        <span className="muted">
          t = {nf(result.times[nt - 1], 1)} hari · RF {nf(rf, 2)}% OIP
        </span>
      </div>
      <div className="table-wrap">
        <table className="diag-table">
          <thead>
            <tr>
              <th>Fasa</th>
              <th>Awal rata-rata</th>
              <th>Akhir rata-rata</th>
              <th>Minimum akhir</th>
              <th>Maksimum akhir</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.name}>
                <td><b>{r.name}</b></td>
                <td>{nf(avg(r.a))}</td>
                <td>{nf(avg(r.b))}</td>
                <td>{nf(Math.min(...r.b))}</td>
                <td>{nf(Math.max(...r.b))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="diag-meta">
        <span>Closure $S_o+S_w+S_g=1$: galat maksimum {sci(closure)}</span>
        <span>So minimum: {nf(Math.min(...so1))}</span>
        <span>Sw+Sg maksimum: {nf(Math.max(...sw1.map((v, i) => v + sg1[i])))}</span>
        <span>Tipe sumur: {lastParams.wellType === "water_injector" ? "Injektor air" : lastParams.wellType === "gas_injector" ? "Injektor gas" : "Produser oil"}</span>
      </div>
      <div className="note-inline">
        {waterflood
          ? `Waterflood dua sumur: air diinjeksikan di sel (${lastParams.well2I},${lastParams.well2J}) dan oil diproduksi di sel (${lastParams.wellI},${lastParams.wellJ}). Sw naik di sekitar injektor, So turun, dan front bergerak.`
          : inj
            ? lastParams.wellType === "water_injector"
              ? "Air diinjeksikan di blok sumur, sehingga Sw naik di sekitar injektor. Karena krw = 0 pada SWOF xlsm, air tidak menyebar jauh."
              : "Gas diinjeksikan di blok sumur, sehingga Sg naik di sekitar injektor. Free gas bergerak sesuai krg."
            : `Sw hampir konstan karena krw = 0 pada SWOF xlsm, jadi air immobile. Sg naik karena gas keluar dari larutan dan free gas tidak diproduksi. So = 1 - Sw - Sg. Perubahan kecil karena RF baru ${nf(rf, 2)}% OIP.`}
      </div>
    </div>
  );
}
