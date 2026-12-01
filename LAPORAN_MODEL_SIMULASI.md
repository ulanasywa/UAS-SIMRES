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
| Galat neraca massa maksimum | oil $4{,}8 \times 10^{-10}$ %, gas $2{,}2 \times 10^{-9}$ % |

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
| Galat neraca massa maksimum | di bawah $7 \times 10^{-13}$ % |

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
- **Black oil jenuh**: $R_{so}$ dipakai, $R_{sw} = 0$, tanpa phase switching.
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

Model yang sama sudah dibungkus menjadi aplikasi desktop **Tauri 2 + React + Rust** di
`simres-desktop/`. Mesin simulasi diport penuh ke Rust (tanpa Python saat runtime),
dengan Jacobian berwarna 27 warna dan solver LU pita. Hasil 5 x 5 dan 25 x 25 identik
dengan model Python, sedangkan waktu run 25 x 25 turun dari sekitar 88 detik menjadi
3,2 detik.

Aplikasi siap pakai ada di `simres-desktop/app/SimRes2D.exe`, dengan panel parameter,
peta p dan saturasi, grafik produksi, riwayat residual, dan log Newton. Tampilan 3D
memakai Three.js: blok reservoir dengan permukaan p/So/Sw/Sg berwarna, dinding samping
bergradasi, grid sel, dan sumur vertikal. Playback waktu bersifat manual, berhenti di
akhir tanpa loop, dan warna blok serta peta bertransisi halus.

![Tampilan 3D](simres-desktop/docs/preview-3d.png)

Petunjuk build dan kontrol animasi ada di `simres-desktop/README.md`.
