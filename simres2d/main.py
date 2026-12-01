"""Simulator reservoir black oil tiga fasa 2D (fully implicit).

Dijalankan dari folder simres2d:
    python main.py --case input/case_5x5.json --out output/5x5
"""

from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path

import numpy as np

from src.config import load_case
from src.grid import build_grid
from src.physics import Model
from src.simulator import run_simulation
from src.output import save_results


def parse_args(argv=None):
    here = Path(__file__).resolve().parent
    p = argparse.ArgumentParser(description="Simulator black oil 3 fasa 2D")
    p.add_argument("--case", default=str(here / "input" / "case_5x5.json"),
                   help="berkas JSON kasus")
    p.add_argument("--out", default=None,
                   help="folder output (default output/<nama kasus>)")
    p.add_argument("--max-steps", type=int, default=None,
                   help="hentikan setelah N time step (untuk uji cepat)")
    p.add_argument("--no-plots", action="store_true", help="lewati pembuatan PNG")
    p.add_argument("--quiet", action="store_true", help="kurangi keluaran layar")
    return p.parse_args(argv)


def main(argv=None) -> int:
    args = parse_args(argv)
    case_path = Path(args.case)
    t0 = time.time()
    cfg, pvt, relperm = load_case(case_path)
    grid = build_grid(cfg)
    model = Model(cfg, grid, pvt, relperm)

    outdir = Path(args.out) if args.out else Path(__file__).resolve().parent \
        / "output" / cfg.case_name
    outdir.mkdir(parents=True, exist_ok=True)

    print("=" * 78)
    print(f"Kasus        : {cfg.case_name}")
    print(f"Grid         : {cfg.nx} x {cfg.ny} x 1  ({cfg.n_blocks} blok, "
          f"{cfg.n_unknown} unknown, {grid.n_edges} koneksi)")
    print(f"Sumur        : blok {grid.well_block + 1} (1-based), "
          f"q_o = {cfg.q_o_stbd:g} STB/hari")
    print(f"Batas        : {cfg.bc_type}")
    print(f"PVT range    : {pvt.p_min:g} - {pvt.p_max:g} psia")
    x0 = model.initial_state()
    inv0 = model.initial_inventory(x0)
    pv0 = float(np.sum(model.pore_volume(x0[0::3])))
    print(f"PV awal      : {pv0:,.0f} rb")
    print(f"OIP/WIP/GIP  : {inv0['o']:,.0f} STB / {inv0['w']:,.0f} STB / "
          f"{inv0['g']:,.3e} scf")
    print("-" * 78)

    res = run_simulation(model, max_steps=args.max_steps,
                         verbose=not args.quiet)
    paths = save_results(model, res, outdir)

    if not args.no_plots:
        from src.plotting import plot_maps, plot_history, plot_jacobian, plot_center_profile
        plot_maps(model, res, outdir)
        plot_history(model, res, outdir)
        plot_jacobian(model, res, outdir)
        plot_center_profile(model, res, outdir)

    h = res.history[-1]
    print("-" * 78)
    print(f"Selesai      : {res.message}")
    print(f"t akhir      : {res.times[-1]:.3f} hari, {len(res.times)-1} step diterima")
    print(f"Tekanan      : blok sumur {h['p_well']:.2f} psia, "
          f"rata-rata {h['p_avg']:.2f} psia")
    print(f"Produksi     : oil {h['Np_o_stb']:.1f} STB, gas {h['Np_g_scf']:.3e} scf")
    print(f"Galat MB max : oil {max(r.get('E_o_pct', 0) for r in res.history):.2e} %, "
          f"water {max(r.get('E_w_pct', 0) for r in res.history):.2e} %, "
          f"gas {max(r.get('E_g_pct', 0) for r in res.history):.2e} %")
    print(f"Output       : {outdir}")
    print(f"Waktu total  : {time.time() - t0:.1f} s")
    return 0 if res.converged else 1


if __name__ == "__main__":
    sys.exit(main())
