# SimRes2D: Simulator Black Oil Tiga Fasa 2D

Model simulasi reservoir untuk proyek TM6110 Simulasi Reservoir Lanjut (Kelompok 5).
Model black oil tiga fasa (oil, water, gas), grid 2D satu lapisan, sumur tunggal di
blok tengah, batas no-flow, skema **fully implicit** (backward Euler), diskretisasi
beda hingga dua titik, upstream weighting, dan Newton-Raphson dengan Jacobian
perturbasi numerik. Solver linear memakai sparse LU langsung (`scipy.sparse.linalg.splu`).

## 1. Cara menjalankan

```bash
cd simres2d
python -m pip install -r requirements.txt

# run utama 5 x 5, 180 hari
python main.py --case input/case_5x5.json --out output/base_case_5x5_noflow

# run uji 25 x 25
python main.py --case input/case_25x25.json --out output/base_case_25x25_noflow

# benchmark B1 (Theis/Thiem), B2 (simetri Jacobian), B3 (residual)
python benchmark.py

# unit test
python -m pytest -q
```

Opsi tambahan: `--max-steps N` untuk run cepat, `--no-plots` untuk melewati PNG,
`--quiet` untuk mengurangi log layar.

## 2. Struktur folder

```text
simres2d/
  main.py                 # CLI: baca kasus, run, simpan hasil, plot
  benchmark.py            # B1 Theis/Thiem, B2 simetri Jacobian, B3 residual
  input/
    case_5x5.json         # model utama (25 blok, 75 unknown)
    case_25x25.json       # model uji (625 blok, 1875 unknown)
    pvt.csv               # tabel PVT dari sheet PVT ressim_NewClass.xlsm
    swof.csv, sgof.csv    # tabel kr dari sheet ROCK
  src/
    config.py             # M1, M5, M7: input, validasi, PVT, relperm
    grid.py               # M2, M3, M8: grid, konektivitas, transmissibility
    physics.py            # M4, M9-M11, M13-M14: PV, flux, sumur, residual
    jacobian.py           # M15: Jacobian numerik sparse
    newton.py             # M16-M18: Newton, line search, sparse LU
    simulator.py          # M19-M20: time step adaptif, neraca massa
    output.py             # M21: NPZ, CSV, ringkasan JSON
    plotting.py           # M22: peta p/S, riwayat p, laju, dt, Jacobian
    diffusivity.py        # M12: difusivitas tekanan 1 fasa + radial Theis/Thiem
  tests/test_model.py     # M23: 16 unit test
  output/                 # hasil run
```

## 3. Data input dan satuan

Semua nilai diambil dari PRD Kelompok 5 dan `ressim_NewClass.xlsm` (sheet PVT, ROCK, REF).
Tidak ada data PVT atau kr yang dibuat-buat.

| Besaran | Nilai | Satuan | Sumber |
|---|---|---|---|
| Grid | 5 x 5 x 1 (utama), 25 x 25 x 1 (uji) | blok | PRD 1.9 |
| dx = dy | 200 | ft | PRD 1.9 |
| h | 50 | ft | PRD 1.9 |
| phi_ref | 0,20 | - | PRD 1.9 |
| cr | 3e-6 | psi^-1 | xlsm REF (CROCK) |
| kx = ky | 100 | mD | PRD 1.9 |
| p0 | 3000 | psia | PRD 1.9 |
| Sw0, Sg0, So0 | 0,25 / 0,05 / 0,70 | - | PRD 1.9 |
| Sumur | blok 13 (5 x 5), blok 313 (25 x 25) | - | PRD 1.1 |
| q_o | -100 (produksi) | STB/hari | PRD 1.9 |
| Batas | no-flow | - | PRD 1.1 |
| dt0, dt_min, dt_max | 0,1 / 1e-4 / 5 | hari | PRD 1.9 |
| t_end | 180 | hari | PRD 1.9 |
| epsilon_r | 1e-7 | - | PRD 1.9 |

Tabel PVT memakai 10 titik tekanan 14,7 sampai 9014,7 psia. Kolom `Bg_rcf_scf`
dikonversi ke `rb/scf` dengan faktor 5,615 ft3/rb agar konsisten dengan suku
akumulasi $V_p S_g / B_g$.

Permeabilitas relatif: SWOF untuk sistem minyak-air, SGOF untuk gas-minyak,
digabung dengan Stone II:

$$
\begin{aligned}
k_{ro} &= k_{rocw}\left[\left(\frac{k_{row}}{k_{rocw}} + k_{rw}\right)
\left(\frac{k_{rog}}{k_{rocw}} + k_{rg}\right) - k_{rw} - k_{rg}\right], \\
k_{rocw} &= k_{row}(S_w = 0) = 1.
\end{aligned}
$$

## 4. Formulasi model

Unknown tiap blok: $p$, $S_w$, $S_g$, dengan $S_o = 1 - S_w - S_g$. Gravity dan
tekanan kapiler diabaikan, sehingga $p_o = p_w = p_g = p$.

Transmissibility dan flux antarblok:

$$
\begin{aligned}
T_{ij} &= 0{,}001127\,\frac{k_h A_{ij}}{d_{ij}}, \qquad
k_h = \frac{2k_i k_j}{k_i + k_j}, \\
F_{\alpha,j\to i} &= T_{ij}\,\lambda_{\alpha,u}\,(p_j - p_i), \qquad
\lambda_{\alpha} = \frac{k_{r\alpha}}{\mu_\alpha B_\alpha}.
\end{aligned}
$$

Suku gas terlarut memakai upstream yang sama dengan oil:
$F_{g,diss} = R_{so,u} F_o$.

Volume pori dan inventori:

$$
\begin{aligned}
V_{p,i}(p) &= \frac{\Delta x\,\Delta y\,h\,\phi_{ref}
e^{c_r(p - p_{ref})}}{5{,}615}, \\
A_{o,i} &= \frac{V_{p,i} S_{o,i}}{B_o}, \qquad
A_{w,i} = \frac{V_{p,i} S_{w,i}}{B_w}, \\
A_{g,i} &= V_{p,i}\left(\frac{S_{g,i}}{B_g} +
\frac{R_{so} S_{o,i}}{B_o}\right).
\end{aligned}
$$

Residual fully implicit tiap komponen:

$$
\begin{aligned}
r_{o,i} &= \sum_j F_{o,j\to i} + q_{o,i}
- \frac{A_{o,i}^{n+1} - A_{o,i}^{n}}{\Delta t}, \\
r_{w,i} &= \sum_j F_{w,j\to i} + q_{w,i}
- \frac{A_{w,i}^{n+1} - A_{w,i}^{n}}{\Delta t}, \\
r_{g,i} &= \sum_j \left(F_{g,j\to i} + R_{so,u}F_{o,j\to i}\right) + q_{g,i}
- \frac{A_{g,i}^{n+1} - A_{g,i}^{n}}{\Delta t}.
\end{aligned}
$$

Sumur: $q_{o,13} = -100$ STB/hari, $q_{w,13} = 0$, dan
$q_{g,13} = R_{so,13}\,q_{o,13}$ (hanya gas terlarut yang ikut terproduksi).
Tanda positif = injeksi, negatif = produksi.

Newton-Raphson dengan Jacobian beda maju:

$$
\begin{aligned}
J_{ab} &\approx \frac{r_a(\mathbf{x} + \epsilon_b \mathbf{e}_b) - r_a(\mathbf{x})}{\epsilon_b}, \\
\epsilon_p &= \max(10^{-3},\,10^{-6}|p|) \ \text{psi}, \qquad
\epsilon_S = 10^{-6}, \\
J\,\delta\mathbf{x} &= -\mathbf{r}, \qquad
\mathbf{x}^{k+1} = \mathbf{x}^{k} + \alpha\,\delta\mathbf{x}.
\end{aligned}
$$

Residual ternormalisasi:

$$
\eta_r = \left\| \mathbf{D}_r^{-1}\mathbf{r} \right\|_\infty,
\qquad d_{\alpha,i} = \max\left(\frac{|A_{\alpha,i}^{n}|}{\Delta t},\,1\right),
$$

dengan syarat $\eta_r \le 10^{-7}$, semua saturasi pada $[0,1]$, dan
$p$ di dalam domain tabel PVT. Bila Newton gagal, $\Delta t$ dipotong 0,5 dan
state dikembalikan ke level $n$.

## 5. Hasil run

### 5.1 Base case 5 x 5

| Besaran | Nilai |
|---|---|
| OIP awal | 797.562 STB |
| WIP awal | 429.967 STB |
| GIP awal (bebas + terlarut) | 8,201e8 scf |
| PV awal | 1.780.944 rb |
| Step diterima / ditolak | 44 / 0 |
| Iterasi Newton rata-rata | 2 |
| Tekanan blok sumur, t = 180 hari | 2.867,74 psia |
| Tekanan rata-rata, t = 180 hari | 2.871,97 psia |
| Produksi oil kumulatif | 18.000 STB |
| Produksi gas kumulatif | 1,626e7 scf |
| Galat neraca massa maksimum | oil 4,8e-10 %, water 1,7e-12 %, gas 2,2e-9 % |
| $\eta_r$ maksimum | 2,3e-11 |

Penurunan tekanan sekitar 132 psi dari 3000 psia. Karena batas no-flow dan
kompresibilitas batuan/fluida kecil, penurunan tekanan hampir seragam; gradien
lokal hanya beberapa psi di sekitar sumur.

### 5.2 Uji grid 25 x 25

| Besaran | Nilai |
|---|---|
| OIP awal | 19.939.055 STB |
| Step diterima / ditolak | 44 / 0 |
| Tekanan blok sumur, t = 180 hari | 2.986,28 psia |
| Tekanan rata-rata, t = 180 hari | 2.994,58 psia |
| Produksi oil kumulatif | 18.000 STB |
| Galat neraca massa maksimum | di bawah 7e-13 % |

Dengan laju sumur yang sama tetapi volume reservoir 25 kali lebih besar,
penurunan tekanan jauh lebih kecil dan pola penurunan berbentuk radial di
sekitar sumur.

## 6. Benchmark

| Benchmark | Kriteria | Hasil | Status |
|---|---|---|---|
| B1 Theis/Thiem | galat relatif < 2 % | galat maksimum 0,499 % (16 titik uji) | LULUS |
| B2 simetri Jacobian | pola simetris, $\eta_P \le 10^{-5}$ | 0 entri pola asimetris, $\eta_P = 0$ | LULUS |
| B3 konvergensi | $\eta_r \le 10^{-7}$, galat MB $\le$ 0,01 % | $\eta_r$ maks 2,3e-11, MB maks 2,2e-9 % | LULUS |

B1 memakai kasus verifikasi radial dengan data yang ditulis eksplisit di
`benchmark.py` (k = 100 mD, h = 50 ft, phi = 0,20, mu = 0,6 cP, ct = 1e-5 psi^-1,
q = 1000 STB/hari untuk Theis dan 100 STB/hari untuk Thiem). Data acuan dari
asisten belum tersedia; ganti parameter di fungsi `benchmark_b1` bila datanya
sudah diberikan. Galat relatif tidak bergantung pada skala laju.

## 7. Catatan dan keterbatasan

1. Tabel SWOF dari `ressim_NewClass.xlsm` hanya memiliki tiga baris dan
   $k_{rw} = 0$ sampai $S_w \approx 1$. Akibatnya air praktis tidak bergerak
   pada base case; ini konsekuensi data, bukan bug. Ganti `swof.csv` bila data
   kr air yang lebih lengkap tersedia.
2. Model mengasumsikan black oil jenuh (saturated). $R_{so}$ dipakai, $R_{sw} = 0$,
   dan tidak ada phase switching.
3. Sumur memakai model laju tetap sebagai suku sumber, tanpa Peaceman/BHP.
   Free gas tidak diproduksi; hanya gas terlarut yang keluar bersama oil.
4. Gravity dan tekanan kapiler diabaikan sesuai PRD.
5. Output: `state.npz`, `history.csv`, `newton.csv`, `steps.csv`, `summary.json`,
   dan PNG 300 dpi di folder `output/`.
