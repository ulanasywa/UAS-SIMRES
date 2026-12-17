# simres_py

Mesin hitung aplikasi desktop (black oil 3 fasa 2D, fully implicit, low order, Jacobian numerik berwarna, banded LU, Newton adaptif).
Fisika dan workflow mengikuti notebook `Simulator_Reservoir_BlackOil_Mini` (bukan lagi port apa adanya dari `sim.rs`).
Folder `simres2d/` (model Python asli, satu sumur) tidak diubah.

| Modul | Isi (padanan di sim.rs) |
|---|---|
| `tables.py` | konstanta PVT/Kr xlsm, `interp`, `Tables` + validasi tabel kustom |
| `params.py` | `SimParams` (menerima JSON camelCase dari UI), struct hasil |
| `band.py` | `BandMatrix`: banded LU tanpa pivoting, equilibrasi baris |
| `model.py` | `Grid`, `Model`: pv, relperm tabel/Corey, sumur rate/BHP, residual, Jacobian 27 warna |
| `newton.py` | `newton_step`: Newton murni, MaxResidErr tak berdimensi, batas dp/dS per langkah waktu |
| `simulate.py` | validasi, loop waktu adaptif, Material Balance, ringkasan, tampilan Jacobian |

## Pakai

```bash
pip install -r simres_py/requirements.txt
python -m simres_py                                   # kasus bawaan 5x5
python -m simres_py --set nx=10 --set ny=10 --set tEndDay=60 --out hasil/
python -m simres_py --params kasus.json
```

```python
from simres_py import simulate, SimParams
r = simulate(SimParams(well_type="water_injector", well_rate=100, t_end_day=30))
print(r.summary.final_p_well, r.to_dict()["summary"]["finalPWell"])
```

## Tes

```bash
python -m pytest simres_py -q
```

Mencakup base case 5x5 (Np = 18000 STB, p sumur 2835,30 psia, 48 langkah diterima), validasi input, tabel kustom,
injektor, Corey + Stone II, Peaceman, volume pori linear, dua sumur, kontrol BHP, solver iteratif.

## Catatan

- Hasil dihitung dengan urutan operasi yang sama dengan Rust, jadi selisih hanya di orde pembulatan float.
- `SimParams.from_dict` membaca `wellBhpPsia` dan juga nama `wellBhp` yang dipakai `types.ts`.
- Faktorisasi memakai matriks padat n x n yang dioperasikan per baris dengan numpy. Cocok sampai sekitar
  25x25 (1875 unknown); grid yang jauh lebih besar akan lambat dan boros memori dibanding Rust.
