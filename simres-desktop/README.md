# SimRes 2D Desktop

Aplikasi desktop simulator reservoir black oil tiga fasa 2D dengan **Tauri 2 + React 18 + Rust + Three.js**.
Perhitungan dilakukan oleh paket Python `simres_py/` (di root repo) yang dipanggil Tauri lewat stdin/stdout,
jadi **aplikasi membutuhkan Python 3 dan numpy** di laptop yang menjalankannya (lihat README di root repo).

## 1. Menjalankan aplikasi

Prasyarat: Python 3 di PATH dan `pip install numpy`. Folder `simres_py/` harus tetap berada di root repo
(`app/` -> `simres-desktop/` -> root); aplikasi mencarinya otomatis, atau set env `SIMRES_PY_DIR` dan `SIMRES_PYTHON`.

Versi siap pakai ada di `app/`:

```bash
cd simres-desktop/app
./SimRes2D.exe
```

atau klik dua kali `app/run.bat`. File `WebView2Loader.dll` harus berada di folder yang
sama dengan `SimRes2D.exe`. WebView2 Runtime sudah tersedia di Windows 10/11.

Aplikasi langsung menjalankan base case 5 × 5 (sekitar 0,03 detik) dan menampilkan
hasil akhir dalam keadaan tenang. Tab **3D** adalah tampilan awal: blok reservoir
tiga dimensi dengan permukaan berwarna, dinding samping bergradasi, grid sel, dan
sumur vertikal. Tab lain menampilkan peta p, So, Sw, Sg, profil tekanan, riwayat
produksi, time step adaptif, residual, dan log Newton.

![Tampilan 3D](docs/preview-3d.png)

## 2. Well editor dan injeksi

Panel **Model** sekarang mengatur satu sumur:

- **Nama sumur**: bebas, tampil di header dan label 3D.
- **Tipe**: produser oil, injektor air, atau injektor gas.
- **Laju**: STB/hari untuk oil dan air, scf/hari untuk gas. Nilai selalu positif; arah ditentukan tipe.
- **Posisi (i, j)**: sel grid, 1-based. Bisa juga klik sel pada peta 2D untuk memindahkan sumur, lalu klik Jalankan.
- Model sumur tetap **simple flow rate**: suku sumber fasa tetap di blok sumur, tanpa BHP/Peaceman.
  - Produser oil: $q_o = -q$, $q_g = R_{so}q_o$, $q_w = 0$.
  - Injektor air: $q_w = +q$.
  - Injektor gas: $q_g = +q$ sebagai free gas.
- Warna sumur di 3D dan marker peta: merah produser oil, biru injektor air, hijau injektor gas.

Tombol **Jalankan simulasi** sekarang berada di dock bawah sidebar agar selalu terlihat.

## 2.1 Waterflood dua sumur (skenario koreksi)

Tombol **Waterflood** di bar sumur menyiapkan skenario koreksi:

- Dua sumur: produser oil di sel (4,4) dan injektor air di sel (2,2) pada grid 5×5.
- Kurva kr **Corey** (Swc 0.20, Sor 0.20, Sgc 0.02, Sorg 0.20).
- Produser 100 STB/hari, injektor air 100 STB/hari, 180 hari.
- Free gas dan air ikut terproduksi secara proporsional terhadap mobility.

Hasil uji engine: konvergen 44 step, Sw 0.2500 sampai 0.4629, So 0.4928 sampai 0.6920,
Sg 0.0443 sampai 0.0604, Np 18.000 STB. Dengan demikian front Sw/So terlihat,
bukan hanya satu blok di sumur.

Base case xlsm tetap bisa dipilih lewat tombol **Base PRD**. Sumur kedua bisa
diaktifkan manual lewat checkbox **Sumur kedua** dan diisi nama, tipe, laju, serta posisi.

## 2.2 Peaceman/BHP

Setiap sumur punya kontrol **Rate** atau **BHP**:

- **Rate**: model simple flow rate seperti sebelumnya.
- **BHP**: $q_lpha = WI\,\lambda_lpha (p_{bhp}-p_{blok})$, dengan
  $WI = 0{,}001127 \cdot 2\pi k h / (\ln(r_e/r_w)+s)$, $r_e=0{,}2\Delta x$,
  $r_w=0{,}25$ ft, dan $s=0$. Produksi dibatasi $q\le0$; injeksi $q\ge0$.
- Free gas dan air ikut terproduksi sesuai mobility di tekanan BHP.

Tombol **BHP flood** menjalankan skenario:

- Produser oil di (4,4) dengan BHP 2900 psia.
- Injektor air di (2,2) dengan BHP 3200 psia.
- Kr Corey, 5×5, 180 hari.

Hasil uji: Np 32.914 STB, Sw 0,250 sampai 0,617, So 0,358 sampai 0,709,
Sg 0,026 sampai 0,053, konvergen 44 step. Dengan BHP, laju tidak dipaksa tetap,
tetapi turun saat tekanan blok mendekati BHP.

BHP produser tunggal 2950 psia menghasilkan Np 6.282 STB dalam 180 hari;
drawdown hanya 50 psi. Turunkan BHP untuk laju yang lebih besar.

## 3. Fitur

| Bagian | Isi |
|---|---|
| Panel model | Grid 5 × 5 atau 25 × 25, nama/tipe/posisi/laju sumur, tekanan awal, waktu simulasi |
| Statistik | p blok sumur, p rata-rata, Np oil, Np gas, iterasi Newton, galat Material Balance |
| Peta & profil | Peta tekanan dan saturasi, slider waktu, profil tekanan baris sumur |
| Produksi | Tekanan blok sumur dan rata-rata, produksi kumulatif oil dan gas |
| Numerik | Δt adaptif, residual ternormalisasi, tabel step |
| 3D | Blok p/So/Sw/Sg/Δp/ΔSo, orbit manual, grid sel, sumur vertikal berwarna sesuai tipe |
| Animasi | Playback manual 0,5× sampai 4×, slider, tombol Awal/30/90/Akhir, tanpa loop |
| Sumur | Nama, tipe produser/injektor, posisi i,j, laju, klik peta untuk pindah |
| Jacobian | Matriks 75×75 untuk 5×5, heatmap log10|J|, spy, nnz, bandwidth, eta transpose/refleksi |
| Diagnostik | Tabel So/Sw/Sg awal-akhir, closure, RF, catatan penyebab Sw/Sg |
| Log | Seluruh step diterima dan ditolak beserta alasannya |

Skala warna peta dan 3D dihitung per snapshot supaya gradien di sekitar sumur tetap
terlihat walaupun tekanan berubah sedikit.

## 2.1 Animasi

- **Playback manual** dan berhenti di akhir, tanpa loop yang melompat dari 180 ke 0.
- **Spasi** untuk play/pause, **panah kiri/kanan** untuk maju atau mundur satu snapshot.
- **Transisi warna** halus pada blok 3D dan peta, tanpa partikel atau ring berdenyut.
- **Orbit otomatis** hanya jika diaktifkan; default kamera diam.
- **Counter angka** pada kartu statistik dan transisi tab yang halus.
- **Chart** Recharts memakai animasi bawaan saat tab dibuka.

## 3. Mesin simulasi Rust

Mesin hitung: paket Python `../simres_py`, dipanggil dari `src-tauri/src/pyengine.rs`. `sim.rs` (port Rust lama) tidak dipakai lagi.

- Black oil tiga fasa, unknown $p$, $S_w$, $S_g$, dengan $S_o = 1 - S_w - S_g$.
- Fully implicit backward Euler, beda hingga dua titik, upstream weighting.
- PVT dan kurva kr dari `ressim_NewClass.xlsm` (sheet PVT dan ROCK), $B_g$ dikonversi
  dari rcf/scf ke rb/scf dengan faktor 5,615.
- Stone II untuk $k_{ro}$.
- Sumur tunggal di blok tengah, laju oil tetap, gas terlarut $q_g = R_{so} q_o$.
- Batas no-flow, tanpa gravity dan kapiler.
- Jacobian numerik dengan **pewarnaan graf 27 warna**. Dua unknown dengan warna sama
  tidak pernah memengaruhi residual blok yang sama, sehingga satu evaluasi residual
  menghasilkan turunan untuk banyak kolom sekaligus (bukan 3N evaluasi).
- Solver banded LU dengan bandwidth $m = 3N_x + 2$, jadi biayanya $O(nm^2)$ bukan $O(n^3)$.
- Kontrol time step adaptif, line search, dan Material Balance per step.

### Hasil validasi

| Kasus | Hasil Rust | Hasil model Python | Waktu Rust |
|---|---|---|---|
| 5 × 5, 180 hari | p sumur 2867,744 psia, Np 18.000 STB | sama | 0,03 s |
| 25 × 25, 180 hari | p sumur 2986,283 psia, 44 step | sama | 3,2 s |

Galat Material Balance di bawah $5 \times 10^{-10}$ % dan residual ternormalisasi di bawah
$2{,}3 \times 10^{-11}$.

## 4. Struktur folder

```text
simres-desktop/
  app/
    SimRes2D.exe          # aplikasi release siap pakai
    WebView2Loader.dll
    run.bat
  src/
    App.tsx               # layout, state, pemanggilan command Tauri
    components/Heatmap.tsx
    components/Charts.tsx # Recharts
    types.ts
    styles.css
  src-tauri/
    src/sim.rs            # mesin simulasi Rust
    src/lib.rs            # command run_simulation
    src/main.rs           # entry point + DPI awareness
    tauri.conf.json
    capabilities/default.json
  package.json
  vite.config.ts
```

## 5. Build dari source

Mesin ini dibangun dengan toolchain **Rust GNU** karena Microsoft C++ Build Tools tidak
tersedia. Toolchain portable ada di `.toolchain/w64devkit` pada folder proyek, Rust ada
di `%USERPROFILE%\.rustup`.

```bash
export PATH="$PWD/../.toolchain/w64devkit/bin:$HOME/.cargo/bin:$PATH"
export LIBRARY_PATH="C:/Users/ACER/.rustup/toolchains/stable-x86_64-pc-windows-gnu/lib/rustlib/x86_64-pc-windows-gnu/lib/self-contained"
export CARGO_TARGET_X86_64_PC_WINDOWS_GNU_LINKER=x86_64-w64-mingw32-gcc
export CARGO_TARGET_DIR=D:/srt

npm install
npm run tauri build -- --no-bundle
```

Hasil build ada di `D:/srt/release/simres-desktop.exe`. Salin file itu dan
`WebView2Loader.dll` ke `app/`.

Untuk pengembangan dengan hot reload:

```bash
npm run tauri dev
```

Pada mesin dengan Visual Studio C++ Build Tools, bagian `PATH` dan `LIBRARY_PATH` GNU
bisa dilewati dan gunakan toolchain MSVC bawaan.

## 6. Catatan model

- Tabel SWOF dari xlsm hanya memiliki tiga baris, sehingga air praktis tidak bergerak.
- Free gas tidak diproduksi pada model sumur ini, hanya gas terlarut.
- Model black oil dengan fase saturated dan undersaturated per sel. Variabel ketiga sel adalah Sg (saturated) atau Rso (undersaturated, Sg = 0); sel berpindah fase otomatis saat tekanan melewati Pb atau saat gas bebas habis (primary variable switching).
- Tekanan awal dan laju dapat diubah dari panel, tetapi data PVT dan kr tetap.
