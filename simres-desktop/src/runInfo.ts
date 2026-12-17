import type { InfoEntry } from "./gridInfo";
import type { SimParams, SimProgress } from "./types";

/**
 * Panel penjelasan untuk layar "Menjalankan simulasi": tiap angka dan grafik di layar itu punya entri di sini.
 * Cuplikan Python disalin dari simres_py/ (komentar `#` sengaja ditambahkan; `# ...` = ada baris yang dilewati).
 * `npm run gen:src -- --strict` memastikan setiap baris cuplikan memang ada di file sumbernya.
 */
const f = (v: number, sig = 5) =>
  Number.isFinite(v) ? v.toLocaleString("id-ID", { maximumSignificantDigits: sig }) : "-";
const fx = (v: number, d: number) =>
  Number.isFinite(v) ? v.toLocaleString("id-ID", { minimumFractionDigits: d, maximumFractionDigits: d }) : "-";

export const RUN_INFO: InfoEntry[] = [
  {
    key: "step",
    symbol: "n",
    title: "Time step",
    what: "Satu percobaan memajukan waktu sebesar Δt. Diterima kalau Newton convergent, ditolak kalau tidak.",
    code: [
      {
        label: "simulate.py · simulate",
        lang: "py",
        src: `while t < cfg.t_end_day - 1e-12:
    step_no += 1  # nomor step
    # ...
    if not out.success:  # Newton gagal
        n_rej += 1
        dt *= cfg.f_cut
        # ...
        continue
    n_acc += 1  # Newton convergent
    x, sat = out.x, out.sat
    t += dt`,
        hl: [4, 5, 9],
      },
    ],
    how: [
      "Tiap step menyelesaikan R(x) = 0 dengan Newton iteration (backward Euler, fully implicit).",
      "Sukses: state diperbarui dan waktu maju (t += Δt). Gagal: state dibuang, Δt dipotong, step diulang.",
      "Angka diterima / ditolak = jumlah step sukses dan gagal sejauh ini.",
    ],
  },
  {
    key: "dt",
    symbol: "Δt",
    title: "Time step size",
    unit: "hari",
    what: "Panjang loncatan waktu tiap step. Makin kecil makin teliti, tapi makin lambat.",
    code: [
      {
        label: "simulate.py · simulate",
        lang: "py",
        src: `dt = min(cfg.dt_init_day, cfg.dt_max_day, cfg.t_end_day)  # step pertama
# ...
dt *= cfg.f_cut  # Newton gagal: Δt dipotong
# ...
dt = min(cfg.f_grow * dt, cfg.dt_max_day, cfg.t_end_day - t)  # sukses: Δt dibesarkan`,
        hl: [3, 5],
      },
    ],
    how: [
      "Mulai dari dt_init, lalu dikali f_grow tiap step sukses sampai batas dt_max.",
      "Kalau Newton gagal, Δt dikali f_cut dan step diulang. Kalau Δt < dt_min, simulasi berhenti.",
      "Step terakhir dipotong supaya t pas di t_end.",
    ],
  },
  {
    key: "iter",
    symbol: "k",
    title: "Newton iteration",
    what: "Satu putaran Newton-Raphson di dalam step: linearisasi R(x), solve, lalu koreksi unknown.",
    code: [
      {
        label: "newton.py · newton_step",
        lang: "py",
        src: `if k >= cfg.newton_max_iter:  # lewat batas: step ditolak
    return NewtonOut(False, x, sat, k, eta, "batas iterasi Newton", logs, lin_iter=lin_total)
k += 1  # iteration baru
j = model.jacobian(x, sat, an, dt, r)  # Jacobian numerik
# ...
dx = j.solve_factored(rhs)  # solve J·dx = −R
# ...
x_new, sat_new = update_state(model, x, dx, sat)  # x ← x + dx
# ...
r = model.residual(x, sat, an, dt)
eta = model.resid_error(r, x, sat, dt)  # cek convergence`,
        hl: [4, 6, 8, 10],
      },
      {
        label: "model.py · Model.jacobian",
        lang: "py",
        src: `eps = max(cfg.perturb_dp_rel * abs(x[col]), cfg.perturb_dp_min_psia)  # perturbasi p
xp[col] += eps
rp = self.residual(xp, sat, an, dt)
jm.set_column(rows, col, (rp[rows] - r0[rows]) / eps)  # kolom J = ΔR / ε`,
        hl: [4],
      },
    ],
    how: [
      "Jacobian J dihitung numerik: tiap unknown diganggu sedikit (ε), lalu perubahan R dicatat.",
      "Solve J·dx = −R dengan linear solver, lalu update x ← x + dx.",
      "Ulangi sampai η_r ≤ tolerance. Kalau melewati batas iteration, step ditolak.",
    ],
  },
  {
    key: "residual",
    symbol: "η_r",
    title: "Residual error",
    what: "Seberapa jauh persamaan masih belum seimbang, dalam fraksi pore volume. Dibandingkan dengan tolerance.",
    code: [
      {
        label: "model.py · Model.resid_error",
        lang: "py",
        src: `vp = self.pv(p)  # pore volume tiap sel
e = np.maximum.reduce([
    np.abs(r[0::3]) * f.bo, np.abs(r[1::3]) * f.bw, np.abs(r[2::3]) * f.bg,
])
return float(np.max(e * dt / vp)) if len(e) else 0.0  # η_r = max dt·|R|·B / Vp`,
        hl: [5],
      },
      {
        label: "newton.py · newton_step",
        lang: "py",
        src: `r = model.residual(x, sat, an, dt)
eta = model.resid_error(r, x, sat, dt)
if eta <= cfg.tol_res:  # convergent`,
        hl: [3],
      },
    ],
    how: [
      "R = flux antar sel + sumur − accumulation, untuk oil, water, dan gas di tiap sel.",
      "η_r = nilai terbesar dari Δt·|R|·B / Vp di semua sel dan phase.",
      "Convergent kalau η_r ≤ tol. Pada grafik, titik hijau di bawah garis tolerance = convergent.",
    ],
  },
  {
    key: "pavg",
    symbol: "p̄",
    title: "Average pressure",
    unit: "psia",
    what: "Rata-rata tekanan semua sel di akhir step. Menunjukkan seberapa jauh reservoir terdeplesi.",
    code: [
      {
        label: "simulate.py · simulate",
        lang: "py",
        src: `xs, ss = (out.x, out.sat) if ok else (x, sat)
# ...
"pAvg": float(xs[0::3].mean()), "nUndersat": int((~ss).sum()),`,
        hl: [3],
      },
    ],
    how: [
      "Tekanan tiap sel adalah unknown pertama tiap blok: x[0::3].",
      "p̄ = rata-rata sederhana semua sel (bukan pore-volume weighted).",
      "Produksi menurunkan p̄ dari p₀, injeksi menaikkannya.",
    ],
  },
  {
    key: "pb",
    symbol: "Pb",
    title: "Bubble point",
    unit: "psia",
    what: "Tekanan saat gas mulai keluar dari oil. Di atas Pb gas masih terlarut, di bawah Pb muncul free gas.",
    code: [
      {
        label: "newton.py · update_state",
        lang: "py",
        src: `to_under = sat & (x3 < 0.0)  # Sg < 0: free gas habis, larut lagi
to_sat = (~sat) & (x3 > rs_s)  # Rso > kelarutan: gas mulai keluar
new_sat = (sat & ~to_under) | to_sat`,
        hl: [1, 2],
      },
      {
        label: "model.py · Model.initial_undersat",
        lang: "py",
        src: `return self.cfg.p0_psia > self.cfg.pb_psia  # p₀ > Pb: mulai undersaturated`,
        hl: [1],
      },
    ],
    how: [
      "p > Pb: sel undersaturated (Sg = 0, unknown ketiga = Rso). p ≤ Pb: sel saturated, ada free gas (unknown ketiga = Sg).",
      "Phase switching terjadi per sel di tiap Newton iteration, jadi satu reservoir bisa campuran.",
      "n sel undersat = jumlah sel yang masih undersaturated.",
    ],
  },
  {
    key: "steps",
    symbol: "✓✕",
    title: "Step history",
    what: "Riwayat step terakhir. ✓ = diterima, ✕ = ditolak beserta alasannya.",
    code: [
      {
        label: "newton.py · _newton_step",
        lang: "py",
        src: `return NewtonOut(False, x, sat, k, eta, "batas iterasi Newton", logs, lin_iter=lin_total)
# ...
return NewtonOut(False, x, sat, k - 1, eta, "faktorisasi banded LU gagal (pivot nol)", logs, lin_iter=lin_total)
# ...
why = f"perubahan per langkah melebihi batas (dp {dp:.1f} psi, dSw {dsw:.3f}, dSg {dsg:.3f})"`,
        hl: [1, 3, 5],
      },
    ],
    how: [
      "Tiap baris: nomor step, waktu t, Δt, jumlah Newton iteration, dan η_r akhir.",
      "Alasan ditolak: batas iteration, linear solver gagal, atau perubahan p / Sw / Sg per step terlalu besar.",
      "Step ditolak tidak mengubah state: Δt dipotong lalu dicoba lagi.",
    ],
  },
  {
    key: "solver",
    symbol: "Ax=b",
    title: "Linear solver",
    what: "Cara menyelesaikan J·dx = −R di setiap Newton iteration.",
    code: [
      {
        label: "newton.py · newton_step",
        lang: "py",
        src: `if cfg.linear_solver == "direct":
    ok = j.factor()  # banded LU
    # ...
    dx = j.solve_factored(rhs)
else:
    # ...
    sol = solve_iterative(j, rhs, cfg.linear_solver, cfg.tol_linear, cfg.linear_max_iter, cfg.linear_restart)`,
        hl: [1, 2, 6],
      },
      {
        label: "band.py · BandMatrix.factor",
        lang: "py",
        src: `f = a[k + 1 : imax, k] / piv  # pengali eliminasi
a[k + 1 : imax, k] = f
a[k + 1 : imax, k + 1 : imax] -= np.outer(f, a[k, k + 1 : imax])  # eliminasi dalam pita`,
        hl: [3],
      },
    ],
    how: [
      "Direct: banded LU. Hasilnya pasti, tapi lambat di grid besar.",
      "GMRES / BiCGSTAB: iteratif dengan preconditioner ILU(0), lebih hemat di grid besar.",
      "Solusi dicek lagi pada matriks asli. Kalau linear residual besar, step ditolak.",
    ],
  },
  {
    key: "grid",
    symbol: "N",
    title: "Grid dan unknowns",
    what: "Jumlah sel Nx × Ny. Tiap sel punya 3 unknown (p, Sw, Sg), jadi Jacobian berukuran 3N × 3N.",
    code: [
      {
        label: "model.py · Model.initial_state",
        lang: "py",
        src: `x = np.zeros(3 * n)  # 3 unknown per sel: p, Sw, X
x[0::3] = self.cfg.p0_psia  # p
x[1::3] = self.cfg.sw0  # Sw`,
        hl: [1],
      },
      {
        label: "model.py · Model.jacobian",
        lang: "py",
        src: `dim = 3 * n  # ukuran Jacobian: 3N × 3N
m = 3 * nx + 2  # half-bandwidth`,
        hl: [1, 2],
      },
    ],
    how: [
      "Unknown tersusun x = [p, Sw, X] per sel. X = Sg (saturated) atau Rso (undersaturated).",
      "Jacobian 5-point berbentuk banded dengan half-bandwidth m = 3·Nx + 2.",
      "Waktu dan memori naik cepat terhadap N, jadi grid besar jauh lebih lama.",
    ],
  },
  {
    key: "wells",
    symbol: "WI",
    title: "Wells (Peaceman)",
    what: "Sumur berada di satu sel. Rate atau BHP-nya tetap, dan dihubungkan ke sel lewat well index (WI).",
    code: [
      {
        label: "model.py · Model.well_index",
        lang: "py",
        src: `r0 = 0.14 * math.hypot(c.dx_ft, c.dy_ft)  # radius ekuivalen Peaceman
rw = max(c.well_rw_ft, 1.0e-3)
return 2.0 * math.pi * BETA_C * c.k_md * c.h_ft / (math.log(r0 / rw) + c.well_skin)`,
        hl: [3],
      },
      {
        label: "model.py · Model.well_rates",
        lang: "py",
        src: `dp = bhp - p[w]  # BHP control: drawdown
# ...
q_o = wi * lam_o * dp  # q = WI · λ · Δp
# ...
q = -rate  # rate control: q tetap (produksi negatif)`,
        hl: [3, 5],
      },
    ],
    how: [
      "WI = 2π·β·k·h / (ln(r0/rw) + skin), dengan r0 = 0,14·√(Δx² + Δy²).",
      "Rate control: q tetap. BHP control: q = WI·λ·(BHP − p).",
      "q masuk ke residual sebagai source / sink di sel sumur.",
    ],
  },
  {
    key: "tend",
    symbol: "t",
    title: "Simulation time",
    unit: "hari",
    what: "Waktu simulasi yang sudah dilalui, dibandingkan dengan t_end yang diminta.",
    code: [
      {
        label: "simulate.py · simulate",
        lang: "py",
        src: `dt = min(dt, cfg.t_end_day - t)  # step terakhir dipotong pas di t_end
# ...
t += dt  # t maju sebesar Δt`,
        hl: [1, 3],
      },
    ],
    how: [
      "t mulai dari 0 dan bertambah Δt setiap step yang diterima.",
      "Loop berhenti saat t mencapai t_end.",
      "Persentase = t / t_end. Waktu sisa hanya perkiraan dari kecepatan komputasi sejauh ini.",
    ],
  },
];

export const RUN_BY_KEY: Record<string, InfoEntry> = Object.fromEntries(RUN_INFO.map((e) => [e.key, e]));

const wellIndex = (p: SimParams) => {
  const r0 = 0.14 * Math.hypot(p.dxFt, p.dyFt);
  return (2 * Math.PI * 0.001127 * p.kMd * p.hFt) / (Math.log(r0 / Math.max(p.wellRwFt, 1e-3)) + p.wellSkin);
};

const SOLVER_NAME = { direct: "Direct (banded LU)", gmres: "GMRES + ILU(0)", bicgstab: "BiCGSTAB + ILU(0)" } as const;

/** Nilai sekarang untuk panel "Nilai sekarang", dihitung dari parameter run dan progres terbaru. */
export function runLive(key: string, p: SimParams, g: SimProgress | null, recent: SimProgress[]): string | undefined {
  const n = p.nx * p.ny;
  switch (key) {
    case "step":
      return g ? `step #${g.step} · ${g.nAccepted} diterima · ${g.nRejected} ditolak` : "menunggu step pertama";
    case "dt":
      return g ? `Δt = ${f(g.dt, 4)} hari · naik ×${f(p.fGrow)} · potong ×${f(p.fCut)} · maks ${f(p.dtMaxDay)}` : `dt_init = ${f(p.dtInitDay)} hari`;
    case "iter":
      return g ? `iteration ${g.iter} dari maks ${p.newtonMaxIter}` : `maks ${p.newtonMaxIter} iteration per step`;
    case "residual": {
      if (!g) return `tolerance = ${p.tolRes.toExponential(1)}`;
      const last = g.eta[g.eta.length - 1];
      return `η_r = ${last.toExponential(2)} · tol = ${p.tolRes.toExponential(1)}${g.accepted ? "" : " · ditolak"}`;
    }
    case "pavg":
      return g ? `p̄ = ${fx(g.pAvg, 2)} psia · ${g.pAvg <= p.p0Psia ? "turun" : "naik"} ${fx(Math.abs(p.p0Psia - g.pAvg), 2)} psi dari p₀` : `p₀ = ${f(p.p0Psia)} psia`;
    case "pb": {
      if (!g) return `Pb = ${f(p.pb)} psia · p₀ = ${f(p.p0Psia)} psia`;
      // fasa ditentukan per sel (bukan dari p̄), jadi yang ditampilkan jumlah sel dari mesin
      const phase = g.nUndersat === 0 ? "semua sel saturated" : g.nUndersat >= n ? "semua sel undersaturated" : `${g.nUndersat} undersaturated · ${n - g.nUndersat} saturated`;
      return `p̄ ${fx(g.pAvg, 1)} psia · Pb ${fx(p.pb, 1)} psia · ${phase}`;
    }
    case "steps": {
      const rej = recent.filter((r) => !r.accepted);
      if (!rej.length) return recent.length ? "semua step terakhir diterima" : undefined;
      return `${rej.length} ditolak dari ${recent.length} terakhir · terakhir: ${rej[rej.length - 1].reason}`;
    }
    case "solver":
      return SOLVER_NAME[p.linearSolver];
    case "grid":
      return `${n} sel · ${3 * n} unknown · Jacobian ${3 * n} × ${3 * n} · m = ${3 * p.nx + 2}`;
    case "wells":
      return `WI = ${f(wellIndex(p))} rb·cP/(d·psi) · rw = ${f(p.wellRwFt)} ft · skin = ${f(p.wellSkin)}`;
    case "tend":
      return g ? `t = ${fx(g.t, 2)} dari ${f(p.tEndDay)} hari (${fx((100 * g.t) / p.tEndDay, 1)}%)` : `t_end = ${f(p.tEndDay)} hari`;
    default:
      return undefined;
  }
}
