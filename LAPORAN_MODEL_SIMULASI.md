# Model Simulasi Reservoir Black Oil 3 Fasa 2D

Model ini dibangun dari PRD TM6110 Kelompok 5 dan data resmi `ressim_NewClass.xlsm`
(sheet PVT, ROCK, REF). Seluruh properti fluida dan permeabilitas relatif memakai
angka dari berkas tersebut, bukan data buatan.

```stats
Blok 5x5: 25
Unknown: 75
Koneksi: 40
Step diterima: 44
Newton rata-rata: 2 iterasi
```

## 1. Ruang lingkup model

| Aspek | Ketentuan | Implementasi |
|---|---|---|
| Fluida | Black oil tiga fasa (oil, water, gas) | $p$, $S_w$, $S_g$; $S_o = 1 - S_w - S_g$ |
| Grid | 2D satu lapisan, 5x5 atau 25x25 | 25 blok (75 unknown) dan 625 blok (1875 unknown) |
| Sumur | Satu produser di blok tengah | Blok 13 (5x5) dan blok 313 (25x25), $q_o = -100$ STB/hari |
| Batas | No-flow semua sisi | Tidak ada flux melewati muka luar |
| Fisika | Tanpa gravity dan kapiler | $p_o = p_w = p_g = p$ dan $\Delta\Phi = \Delta p$ |
| Skema | Fully implicit orde rendah | Beda hingga dua titik, upstream weighting, backward Euler |
| Nonlinear | Newton-Raphson | Jacobian perturbasi numerik, line search, sparse LU |
| Konvergensi | $\eta_r \le 10^{-7}$ | Tercapai $2{,}3 \times 10^{-11}$ |

## 2. Data input utama

| Parameter | Nilai | Satuan |
|---|---|---|
| $\Delta x = \Delta y$ | 200 | ft |
| $h$ | 50 | ft |
| $\phi_{ref}$ | 0,20 | - |
| $c_r$ | $3 \times 10^{-6}$ | psi$^{-1}$ |
| $k_x = k_y$ | 100 | mD |
| $p_0$ | 3000 | psia |
| $S_{w0}$, $S_{g0}$, $S_{o0}$ | 0,25 / 0,05 / 0,70 | - |
| $q_o$ | -100 | STB/hari |
| $\Delta t_0$, $\Delta t_{min}$, $\Delta t_{max}$ | 0,1 / $10^{-4}$ / 5 | hari |
| $t_{akhir}$ | 180 | hari |

PVT memakai 10 titik dari 14,7 sampai 9014,7 psia. $B_g$ pada file xlsm
bersatuan rcf/scf, sehingga dikonversi ke rb/scf dengan $1/5{,}615$ sebelum
dipakai pada suku akumulasi. Permeabilitas relatif air-minyak dari SWOF dan
gas-minyak dari SGOF digabung dengan Stone II:

$$
k_{ro} = k_{rocw}\left[\left(\frac{k_{row}}{k_{rocw}} + k_{rw}\right)
\left(\frac{k_{rog}}{k_{rocw}} + k_{rg}\right) - k_{rw} - k_{rg}\right].
$$

## 3. Persamaan yang diselesaikan

Transmissibility dan flux fasa:

$$
\begin{aligned}
T_{ij} &= 0{,}001127\,\frac{k_h A_{ij}}{d_{ij}}, \qquad
k_h = \frac{2k_i k_j}{k_i + k_j}, \\
F_{\alpha,j\to i} &= T_{ij}\,\lambda_{\alpha,u}\,(p_j - p_i), \qquad
\lambda_\alpha = \frac{k_{r\alpha}}{\mu_\alpha B_\alpha}, \\
F_{g,diss} &= R_{so,u}\,F_o.
\end{aligned}
$$

Inventori komponen dan residual fully implicit:

$$
\begin{aligned}
A_{o,i} &= \frac{V_{p,i} S_{o,i}}{B_o}, \qquad
A_{w,i} = \frac{V_{p,i} S_{w,i}}{B_w}, \qquad
A_{g,i} = V_{p,i}\left(\frac{S_{g,i}}{B_g} + \frac{R_{so} S_{o,i}}{B_o}\right), \\
r_{\alpha,i} &= \sum_j F_{\alpha,j\to i}^{n+1} + q_{\alpha,i}^{n+1}
- \frac{A_{\alpha,i}^{n+1} - A_{\alpha,i}^{n}}{\Delta t}.
\end{aligned}
$$

Sumur di blok 13: $q_{o,13} = -100$ STB/hari, $q_{w,13} = 0$, dan
$q_{g,13} = R_{so,13} q_{o,13}$ (hanya gas terlarut yang ikut keluar).

Newton-Raphson:

$$
J\,\delta\mathbf{x} = -\mathbf{r}, \qquad
\mathbf{x}^{k+1} = \mathbf{x}^{k} + \alpha\,\delta\mathbf{x},
\qquad
J_{ab} \approx \frac{r_a(\mathbf{x} + \epsilon_b\mathbf{e}_b) - r_a(\mathbf{x})}{\epsilon_b}.
$$

## 4. Alur numerik satu time step

```steps
### Evaluasi state dan properti
Hitung $V_p(p)$, $B_\alpha$, $\mu_\alpha$, $k_{r\alpha}$, dan $R_{so}$ pada iterasi ke-$k$ (level $n+1$).

### Hitung flux antarblok
Pilih blok hulu dari tanda $\Delta p$, lalu hitung $F_o$, $F_w$, dan $F_g$ termasuk gas terlarut.

### Susun residual 75 elemen
Gabungkan flux masuk, suku sumber sumur, dan perubahan inventori dibagi $\Delta t$.

### Cek konvergensi
Bandingkan $\eta_r = \|\mathbf{D}_r^{-1}\mathbf{r}\|_\infty$ dengan $10^{-7}$; periksa saturasi fisik dan domain PVT.

### Bangun Jacobian dan selesaikan
Perturbasi tiap unknown, susun sparse COO menjadi CSC, lalu selesaikan $J\delta x = -r$ dengan sparse LU.

### Update dengan line search
Batasi $|\alpha\delta p| \le 200$ psi dan $|\alpha\delta S| \le 0{,}1$; kurangi $\alpha$ sampai trial fisik dan residual turun.

### Terima atau potong time step
Jika konvergen, majukan $t$ dan simpan hasil; jika gagal, kembalikan state dan $\Delta t \leftarrow 0{,}5\Delta t$.
```

## 5. Hasil base case 5 x 5

| Besaran | Nilai |
|---|---|
| OIP awal | 797.562 STB |
| WIP awal | 429.967 STB |
| GIP awal (bebas + terlarut) | $8{,}201 \times 10^{8}$ scf |
| PV awal | 1.780.944 rb |
| Step diterima / ditolak | 44 / 0 |
| Tekanan blok sumur, 180 hari | 2.867,74 psia |
| Tekanan rata-rata, 180 hari | 2.871,97 psia |
| Produksi oil kumulatif | 18.000 STB |
| Produksi gas kumulatif | $1{,}626 \times 10^{7}$ scf |
| Galat Material Balance maksimum | oil $4{,}8 \times 10^{-10}$ %, gas $2{,}2 \times 10^{-9}$ % |

![Peta tekanan 5x5](simres2d/output/base_case_5x5_noflow/map_p.png)

Penurunan tekanan sekitar 132 psi. Karena reservoir tertutup dan kompresibilitas
kecil, penurunan tekanan hampir merata; gradien lokal hanya beberapa psi di
sekitar sumur. Gas bebas terbentuk dari penurunan $R_{so}$ dan menumpuk di blok
sumur karena sumur hanya memproduksikan gas terlarut.

![Riwayat tekanan](simres2d/output/base_case_5x5_noflow/pressure_history.png)

![Laju dan kumulatif](simres2d/output/base_case_5x5_noflow/rates_cumulative.png)

## 6. Hasil uji grid 25 x 25

| Besaran | Nilai |
|---|---|
| OIP awal | 19.939.055 STB |
| Step diterima / ditolak | 44 / 0 |
| Tekanan blok sumur, 180 hari | 2.986,28 psia |
| Tekanan rata-rata, 180 hari | 2.994,58 psia |
| Produksi oil kumulatif | 18.000 STB |
| Galat Material Balance maksimum | di bawah $7 \times 10^{-13}$ % |

Dengan laju yang sama tetapi volume reservoir 25 kali lebih besar, penurunan
tekanan hanya sekitar 13 psi dan pola penurunan berbentuk radial di sekitar sumur.

![Peta tekanan 25x25](simres2d/output/base_case_25x25_noflow/map_p.png)

## 7. Benchmark

| Benchmark | Kriteria lulus | Hasil |
|---|---|---|
| B1 Theis dan Thiem | galat relatif < 2 % | galat maksimum 0,499 % pada 16 titik uji {ok:LULUS} |
| B2 Simetri Jacobian | pola simetris dan $\eta_P \le 10^{-5}$ | 0 entri pola asimetris, $\eta_P = 0$ {ok:LULUS} |
| B3 Konvergensi residual | $\eta_r \le 10^{-7}$ dan galat MB $\le 0{,}01$ % | $\eta_r$ maksimum $2{,}3 \times 10^{-11}$ {ok:LULUS} |

![Benchmark B1](simres2d/output/benchmark/benchmark_B1.png)

> [!note]
> Data Theis/Thiem dari asisten belum tersedia, sehingga B1 memakai kasus
> verifikasi radial dengan parameter yang ditulis eksplisit di `benchmark.py`.
> Galat relatif tidak bergantung pada skala laju; ganti parameter bila data
> acuan sudah diberikan.

## 8. Catatan penting

- **Air praktis immobile** karena tabel SWOF dari xlsm hanya punya tiga baris dan $k_{rw} = 0$ sampai $S_w \approx 1$. Ini konsekuensi data, bukan kesalahan solver.
- **Free gas tidak diproduksi** pada model sumur ini; hanya gas terlarut yang keluar bersama oil, sesuai PRD.
- **Black oil saturated dan undersaturated**: $R_{sw} = 0$. Sel saturated memakai $S_g$ sebagai variabel ketiga dan tabel PVT jenuh terhadap $p$. Sel undersaturated ($p > P_b$, $S_g = 0$) memakai $R_{so}$ sebagai variabel ketiga, dengan $B_o(p) = B_o(P_{b,sel})\,e^{-c_o (p - P_{b,sel})}$, $\mu_o = \mu_o(P_{b,sel})$, dan $P_{b,sel}$ dari balikan tabel $R_{so}(p)$. Perpindahan fase per sel (primary variable switching): saturated ke undersaturated bila $S_g < 0$ setelah update Newton, undersaturated ke saturated bila $R_{so} > R_{so}^{sat}(p)$. Kedua formulasi berhimpit di batas fase ($S_g = 0$, $R_{so} = R_{so}^{sat}(p)$), sehingga Material Balance tidak melompat. Bila $p_0 > P_b$, semua sel mulai undersaturated dan $S_{g0}$ diabaikan.
- **Tanpa gravity dan kapiler**, sehingga tekanan ketiga fasa identik.

## 9. Cara menjalankan

```bash
cd simres2d
python -m pip install -r requirements.txt
python main.py --case input/case_5x5.json --out output/base_case_5x5_noflow
python main.py --case input/case_25x25.json --out output/base_case_25x25_noflow
python benchmark.py
python -m pytest -q
```

Kode lengkap, kontrak fungsi M1 sampai M23, dan penjelasan tiap modul ada di
`simres2d/README.md`. Hasil numerik ada di `simres2d/output/`: `state.npz`,
`history.csv`, `newton.csv`, `steps.csv`, `summary.json`, dan PNG 300 dpi.

## 10. Versi desktop

Model dibungkus menjadi aplikasi desktop **Tauri 2 + React** di `simres-desktop/`. Sejak
versi ini, perhitungan dilakukan oleh paket Python `simres_py/`: command `run_simulation`
di Tauri (`pyengine.rs`) menjalankan `python -m simres_py --stdio` (JSON masuk lewat stdin,
JSON hasil lewat stdout). `sim.rs` tidak lagi dipakai. Dengan begitu fitur baru (lebih dari
dua sumur, solver linear GMRES dan BiCGSTAB) cukup ditambahkan di Python.

Aplikasi punya panel parameter, peta p dan saturasi, grafik produksi, riwayat residual,
log Newton, dan tampilan 3D (Three.js). Petunjuk build dan kontrol animasi ada di
`simres-desktop/README.md`.

![Tampilan 3D](simres-desktop/docs/preview-3d.png)

## 11. Fisika dan workflow mesin desktop (`simres_py`)

Mesin desktop mengikuti notebook acuan **Simulator_Reservoir_BlackOil_Mini** dan tetap
**low order**: ruang dua titik, waktu Backward Euler orde 1, mobilitas upwind, tanpa gravity
dan kapiler. Beda dengan model `simres2d` pada bagian 1 sampai 9:

| Aspek | Mesin desktop (`simres_py`) |
|---|---|
| Konstanta | $\beta_c = 0{,}001127$, $\alpha_c = 5{,}614583$ ft$^3$/bbl |
| Volume pori | $V_p = V_b\,\phi_{ref}\,[1 + c_f(p - p_{ref})]/\alpha_c$ (linear) |
| Indeks sumur | Peaceman, $r_0 = 0{,}14\sqrt{\Delta x^2 + \Delta y^2}$ |
| Sumur laju minyak | air dan gas bebas mengikuti rasio mobilitas, gas total $= q_oM_g/M_o + R_{so}q_o$ |
| Kr mode Corey | parameter notebook, minyak tiga fasa Stone II dipotong ke $[0, k_{rocw}]$ |
| Upwind | sel hulu dari $\Delta p \ge 0$ |
| Jacobian | perturbasi maju, $\delta_p = 10^{-4}\max(|p|,1)$ psi, $\delta_S = 10^{-6}$ |
| Newton | murni, tanpa line search; $p \ge 14{,}7$ psia, $S$ dipotong ke $[0,1]$ |
| Konvergensi | $\max\,\Delta t\,|R_p|\,B_p/V_p \le 10^{-6}$ (MaxResidErr), maks 12 iterasi |
| Batas per langkah waktu | $\Delta p \le 300$ psi, $\Delta S_w, \Delta S_g \le 0{,}1$; terlampaui maka $\Delta t \leftarrow 0{,}5\Delta t$ |
| Pertumbuhan $\Delta t$ | $\times 1{,}3$ setelah langkah berhasil |

Data PVT dan kr bawaan tetap dari `ressim_NewClass.xlsm`. Pada kasus uji dengan data
notebook (BHP dan laju), hasil `simres_py` identik dengan notebook: jumlah langkah sama dan
selisih tekanan di bawah $10^{-4}$ psi.

Hasil base case 5 x 5 (satu produser laju 100 STB/hari, 180 hari):

| Besaran | Nilai |
|---|---|
| OIP / WIP awal | 797.621 / 429.999 STB |
| GIP awal | $8{,}201 \times 10^{8}$ scf |
| Step diterima / ditolak | 48 / 0 |
| Newton rata-rata / maksimum | 1,73 / 2 iterasi |
| Tekanan blok sumur, 180 hari | 2.835,30 psia |
| Tekanan rata-rata, 180 hari | 2.841,06 psia |
| Produksi oil kumulatif | 18.000 STB |
| Produksi gas kumulatif | $2{,}249 \times 10^{7}$ scf |

Produksi gas lebih besar daripada model `simres2d` ($1{,}626 \times 10^{7}$ scf) karena sumur laju
sekarang ikut memproduksi gas bebas, tidak hanya gas terlarut. Kasus ini memakai Kr tabel xlsm.
