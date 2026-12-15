# UAS SIMRES: simulator reservoir black oil 3 fasa 2D

| Folder | Isi |
|---|---|
| `simres_py/` | Mesin hitung (Python, numpy). Fisika dan workflow mengikuti notebook `Simulator_Reservoir_BlackOil_Mini`, low order |
| `simres-desktop/` | Aplikasi desktop (Tauri 2 + React). Memanggil `simres_py` lewat `python -m simres_py --stdio` |
| `simres2d/` | Model Python terpisah (satu sumur) beserta benchmark; dasar `LAPORAN_MODEL_SIMULASI.md` |

## Menjalankan di laptop lain (Windows)

1. Pasang **Python 3** (centang "Add to PATH") lalu `pip install -r simres_py/requirements.txt` (hanya numpy dan pytest).
2. Clone repo ini dan **jaga susunan foldernya** (`simres_py/` sejajar dengan `simres-desktop/`).
3. Jalankan `simres-desktop/app/SimRes2D.exe` (atau `run.bat`). WebView2 sudah ada di Windows 10/11.

Jika Python atau `simres_py` tidak ditemukan, set env `SIMRES_PYTHON` (path python.exe) dan `SIMRES_PY_DIR` (folder yang memuat `simres_py`).

Tanpa app, mesinnya bisa dipakai langsung:

```bash
python -m simres_py                 # kasus bawaan 5x5
python -m simres_py --set nx=10 --set ny=10 --set tEndDay=60 --out hasil/
python -m pytest simres_py -q       # 32 tes
```

## Build ulang aplikasi (opsional)

Butuh Node.js 18+, Rust (stable, toolchain MSVC) dan Visual Studio Build Tools.

```bash
cd simres-desktop
npm install
npm run tauri dev                   # mode pengembangan (hot reload)
npx tauri build --no-bundle         # hasil: src-tauri/target/release/simres-desktop.exe
```

Salin hasilnya ke `app/SimRes2D.exe` bila ingin memperbarui versi siap pakai. `dist/` adalah hasil `npm run build`.
