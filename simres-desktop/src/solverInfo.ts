import type { InfoEntry } from "./gridInfo";

/**
 * Panel penjelasan halaman Linear solver: kode asli simres_py/newton.py, band.py, linear.py, model.py, dan
 * simulate.py (komentar `#` sengaja ditambahkan).
 */
const f = (v: number, sig = 6) =>
  Number.isFinite(v) ? v.toLocaleString("id-ID", { maximumSignificantDigits: sig }) : "-";
const NEED_RUN = "Jalankan simulasi (tombol ▶) untuk mengisi angka ini.";
const NA = "Tidak ada iterasi linear: Direct Solver memfaktorkan matriks sekali jalan.";

export const SOLVER_INFO: InfoEntry[] = [
  {
    key: "direct",
    symbol: "Direct",
    title: "Direct Solver",
    what: "Menyelesaikan sistem linear J·dx = −R secara eksak dengan faktorisasi banded LU, sekali jalan.",
    code: [
      {
        label: "newton.py · newton_step",
        lang: "py",
        src: `if cfg.linear_solver == "direct":
    if not j.factor():
        return NewtonOut(False, x, sat, k - 1, eta, "faktorisasi banded LU gagal (pivot nol)", logs, lin_iter=lin_total)
    dx = j.solve_factored(rhs)`,
        hl: [2, 4],
      },
      {
        label: "band.py · BandMatrix.factor",
        lang: "py",
        src: `for k in range(n):
    piv = a[k, k]
    if not np.isfinite(piv) or abs(piv) < 1e-14:
        return False
    imax = min(k + m + 1, n)`,
        hl: [3, 5],
      },
    ],
    how: [
      "Matriks Jacobian disimpan sebagai banded matrix dengan bandwidth m, jadi eliminasi hanya menyentuh elemen di dalam band.",
      "Hasilnya selalu jawaban yang sama untuk input yang sama, tanpa iterasi dan tanpa toleransi konvergensi.",
      "Gagal hanya bila pivot nol; lalu langkah waktu ditolak dan Δt dipotong.",
      "Biaya naik cepat bersama bandwidth, jadi grid yang sangat besar terasa lambat.",
    ],
    live: (p) => `bandwidth m = ${f(3 * p.nx + 2)}, sistem ${f(3 * p.nx * p.ny)} × ${f(3 * p.nx * p.ny)}`,
  },
  {
    key: "iterative",
    symbol: "Iter",
    title: "Iterative Solver",
    what: "Mendekati jawaban lewat iterasi Krylov dengan preconditioner, berhenti saat residual cukup kecil.",
    code: [
      {
        label: "newton.py · newton_step",
        lang: "py",
        src: `sol = solve_iterative(j, rhs, cfg.linear_solver, cfg.tol_linear, cfg.linear_max_iter, cfg.linear_restart)
lin_total += sol.iters
if not sol.converged:
    return NewtonOut(False, x, sat, k - 1, eta, f"solver iteratif tidak konvergen ({sol.rel_res:.2e})", logs, lin_iter=lin_total)
dx = sol.x`,
        hl: [1, 2, 3, 5],
      },
    ],
    how: [
      "Solver iteratif memperbaiki tebakan jawaban langkah demi langkah dan berhenti saat residual relatif ≤ toleransi.",
      "Setiap iterasi hanya butuh perkalian matriks-vektor dan penerapan preconditioner, tanpa memfaktorkan matriks penuh.",
      "Kalau tidak konvergen dalam iterasi maksimum, langkah Newton gagal dan Δt dipotong.",
      "Jawabannya hampir sama dengan Direct Solver; selisihnya sebatas toleransi.",
    ],
    live: (p) =>
      p.linearSolver === "direct"
        ? "Belum dipilih: sedang memakai Direct Solver"
        : `${p.linearSolver === "gmres" ? "GMRES" : "BiCGSTAB"}, toleransi ${p.tolLinear.toExponential(1)}`,
  },
  {
    key: "method",
    symbol: "Metode",
    title: "Metode iteratif",
    what: "GMRES meminimalkan residual di ruang Krylov dan stabil; BiCGSTAB lebih ringan memori tetapi bisa tersendat.",
    code: [
      {
        label: "linear.py · solve_iterative",
        lang: "py",
        src: `pre = ilu0(a)
if method == "bicgstab":
    return bicgstab(a, b, pre, tol, max_iter)
return gmres(a, b, pre, tol, max_iter, restart)`,
        hl: [2, 4],
      },
      {
        label: "linear.py · gmres",
        lang: "py",
        src: `z = pre.solve_factored(v[k])
w = a.matvec(z)
h[k + 1, k] = _norm(w)`,
        hl: [1, 2],
      },
      {
        label: "linear.py · bicgstab",
        lang: "py",
        src: `p = r + beta * (p - omega * v)
alpha = rho_new / denom
omega = (t @ s) / tt`,
        hl: [1],
      },
    ],
    how: [
      "GMRES menyimpan basis ortogonal (v) dan memilih koreksi yang meminimalkan residual, jadi residualnya turun mulus.",
      "BiCGSTAB memakai dua perkalian matriks per iterasi tanpa menyimpan basis; ringan, tetapi kadang berfluktuasi.",
      "Keduanya memakai preconditioner di sisi kanan, sehingga residual yang diuji adalah residual sebenarnya.",
    ],
    live: (p) => (p.linearSolver === "bicgstab" ? "BiCGSTAB" : p.linearSolver === "gmres" ? "GMRES" : "GMRES atau BiCGSTAB (belum aktif)"),
  },
  {
    key: "tol",
    symbol: "ε_lin",
    title: "Toleransi solver linear",
    what: "Untuk iteratif: residual relatif ‖b − Ax‖/‖b‖ yang dicapai. Untuk keduanya: batas cek residual linear setelah solve.",
    code: [
      {
        label: "linear.py · gmres",
        lang: "py",
        src: `if beta / bn <= tol:
    break
# ...
rel = _norm(b - a.matvec(x)) / bn`,
        hl: [1, 4],
      },
      {
        label: "newton.py · newton_step",
        lang: "py",
        src: `if e_lin > max(cfg.tol_linear, 1e-9):`,
        hl: [1],
      },
    ],
    how: [
      "Iterasi berhenti ketika residual relatif sudah di bawah toleransi.",
      "Setelah itu Newton memeriksa residual linear pada matriks asli; di atas max(toleransi, 1e-9) langkah ditolak.",
      "Toleransi 1e-10 sangat ketat; 1e-6 sampai 1e-8 biasanya cukup untuk iteratif.",
    ],
    live: (p) => `residual relatif ≤ ${p.tolLinear.toExponential(1)}`,
  },
  {
    key: "maxIter",
    symbol: "N_maks",
    title: "Iterasi maksimum",
    what: "Batas total iterasi solver iteratif untuk satu sistem linear.",
    code: [
      {
        label: "linear.py · gmres",
        lang: "py",
        src: `while total < max_iter:`,
        hl: [1],
      },
      {
        label: "linear.py · bicgstab",
        lang: "py",
        src: `for it in range(1, max_iter + 1):`,
        hl: [1],
      },
    ],
    how: [
      "GMRES menghitung total iterasi lintas restart; BiCGSTAB menghitung iterasinya sendiri.",
      "Bila batas tercapai tanpa memenuhi toleransi, solver melaporkan tidak konvergen.",
    ],
    live: (p) => `maks ${f(p.linearMaxIter)} iterasi per sistem`,
  },
  {
    key: "restart",
    symbol: "m",
    title: "Restart GMRES",
    what: "Jumlah vektor basis sebelum GMRES mengulang dari tebakan terbaru. Hanya untuk GMRES.",
    code: [
      {
        label: "linear.py · gmres",
        lang: "py",
        src: `restart = max(1, min(restart, n))
# ...
for k in range(restart):`,
        hl: [1, 3],
      },
    ],
    how: [
      "Memori dan biaya GMRES naik dengan jumlah basis, jadi basis dibatasi sampai restart lalu diulang.",
      "Restart kecil hemat memori tetapi bisa tersendat; restart besar lebih kuat.",
      "Nilai tidak pernah lebih besar dari ukuran sistem.",
    ],
    live: (p) => `restart setiap ${f(p.linearRestart)} iterasi`,
  },
  {
    key: "precond",
    symbol: "M",
    title: "Preconditioner ILU(0) blok 3×3",
    what: "Pendekatan murah terhadap Jacobian yang membuat iterasi cepat konvergen. Tetap, tidak bisa diubah.",
    code: [
      {
        label: "linear.py · BlockILU",
        lang: "py",
        src: `class BlockILU:
    # ...
    pat = np.abs(blk).sum(axis=(1, 3)) != 0.0
    # ...
    self.dinv[k] = np.linalg.inv(self._blk(k, k))
    # ...
    lik = self._blk(i, k) @ self.dinv[k]`,
        hl: [3, 5, 7],
      },
    ],
    how: [
      "Matriks dipandang sebagai blok 3×3 per sel (p, Sw, Sg); pola blok mengikuti sel dan tetangganya.",
      "Faktorisasi LU tidak lengkap hanya menyimpan blok yang ada di pola (tanpa fill-in); blok diagonal dibalik penuh.",
      "ILU skalar biasa gagal di sini karena diagonal saturasi lemah, jadi dipakai versi blok.",
    ],
    live: () => "ILU(0) blok 3×3, dibangun ulang tiap iterasi Newton",
  },
  {
    key: "jacobian",
    symbol: "J",
    title: "Jacobian numerik",
    what: "Turunan residual terhadap p, Sw, dan Sg dihitung dengan selisih terhingga, dipercepat pewarnaan graf.",
    code: [
      {
        label: "model.py · Model.jacobian",
        lang: "py",
        src: `block_color = (ci % 3) + 3 * (cj % 3)
cols_by_color[3 * block_color + comp].append(3 * b + comp)
# ...
rp = self.residual(xp, an, dt)`,
        hl: [1, 3],
      },
    ],
    how: [
      "Blok sewarna berjarak minimal 3 sel, jadi gangguan mereka tidak bertumpuk pada residual yang sama.",
      "Seluruh kolom sewarna dihitung dari satu evaluasi residual, jadi hanya 27 evaluasi per Jacobian, berapa pun ukuran grid.",
    ],
    live: () => "27 evaluasi residual per Jacobian",
  },
  {
    key: "band",
    symbol: "m",
    title: "Bandwidth",
    what: "Jarak terjauh elemen tidak nol dari diagonal: 3·Nx + 2.",
    code: [{ label: "model.py · Model.jacobian", lang: "py", src: `m = 3 * nx + 2`, hl: [1] }],
    how: [
      "Sel hanya terhubung ke tetangga kiri-kanan dan atas-bawah; jarak nomor terjauhnya sekitar Nx sel, atau 3·Nx unknown.",
      "Karena itu Jacobian cukup disimpan dan difaktorkan di dalam band ini.",
    ],
    live: (p) => `m = ${f(3 * p.nx + 2)}`,
  },
  {
    key: "size",
    symbol: "3N",
    title: "Ukuran sistem",
    what: "Jacobian berukuran 3N × 3N: tiga unknown (p, Sw, Sg) untuk tiap sel.",
    code: [{ label: "model.py · Model.jacobian", lang: "py", src: `dim = 3 * n`, hl: [1] }],
    how: [
      "N = Nx·Ny adalah jumlah sel; tiap sel menyumbang tiga persamaan dan tiga unknown.",
      "Satu sistem linear sebesar ini diselesaikan di setiap iterasi Newton.",
    ],
    live: (p) => `${f(3 * p.nx * p.ny)} × ${f(3 * p.nx * p.ny)}`,
  },
  {
    key: "nnz",
    symbol: "nnz",
    title: "Elemen tidak nol Jacobian",
    what: "Banyaknya elemen Jacobian yang tidak nol pada langkah terakhir. Menunjukkan seberapa jarang matriksnya.",
    code: [
      {
        label: "simulate.py · _build_jacobian_view",
        lang: "py",
        src: `nnz = int(np.count_nonzero(np.abs(v) > 1.0e-30))`,
        hl: [1],
      },
    ],
    how: [
      "Dihitung dari matriks penuh dengan ambang 1e-30.",
      "Hanya tersedia untuk sistem sampai 300 unknown, karena tampilannya berupa heatmap.",
    ],
    live: (_p, r) => (r?.jacobian ? `nnz = ${f(r.jacobian.nnz)}` : NEED_RUN),
  },
  {
    key: "bandwidth",
    symbol: "bw",
    title: "Bandwidth terukur",
    what: "Bandwidth yang dilaporkan bersama tampilan Jacobian.",
    code: [
      {
        label: "simulate.py · _build_jacobian_view",
        lang: "py",
        src: `n=dim, bandwidth=3 * nx + 2, nnz=nnz, max_abs=max_abs,`,
        hl: [1],
      },
    ],
    how: ["Sama dengan bandwidth m = 3·Nx + 2.", "Hanya tersedia untuk sistem sampai 300 unknown."],
    live: (_p, r) => (r?.jacobian ? `bandwidth = ${f(r.jacobian.bandwidth)}` : NEED_RUN),
  },
  {
    key: "linIter",
    symbol: "iter",
    title: "Iterasi linear rata-rata",
    unit: "per iterasi Newton",
    what: "Rata-rata iterasi solver iteratif untuk tiap iterasi Newton. Nol untuk Direct Solver.",
    code: [
      {
        label: "simulate.py · _make_summary",
        lang: "py",
        src: `total_lin = sum(s.linear_iter for s in steps if s.accepted)
mean_lin = total_lin / sum(iters) if sum(iters) else 0.0`,
        hl: [2],
      },
    ],
    how: [
      "Iterasi linear tiap langkah yang diterima dijumlahkan, lalu dibagi total iterasi Newton.",
      "Angka kecil berarti preconditioner bekerja baik. Naik tajam berarti sistem makin sulit.",
    ],
    live: (_p, r) =>
      r?.summary.meanLinearIter ? `${f(r.summary.meanLinearIter, 3)} iterasi linear per iterasi Newton` : r ? NA : NEED_RUN,
  },
];

export const SOLVER_BY_KEY: Record<string, InfoEntry> = Object.fromEntries(SOLVER_INFO.map((e) => [e.key, e]));
