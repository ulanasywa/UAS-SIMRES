"""Benchmark B1-B3 (Bab 4 PRD).

B1 : difusivitas tekanan satu fasa vs solusi Theis (transien) dan Thiem (steady).
B2 : simetri Jacobian untuk sumur di tengah (pola + refleksi cermin).
B3 : konvergensi residual, iterasi Newton, step ditolak, neraca massa.

Catatan B1: data kasus acuan dari asisten belum tersedia. Skrip ini memakai
kasus verifikasi sintetis yang identik secara numerik (k, h, mu, phi, ct, q
ditulis eksplisit di bawah); galat relatif tidak bergantung pada skala q.
"""

from __future__ import annotations

import argparse
import csv
import json
from pathlib import Path

import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from scipy.sparse import coo_matrix

from src.config import load_case
from src.diffusivity import (solve_radial_transient, solve_radial_steady,
                             theis_drawdown, thiem_drawdown)
from src.grid import build_grid
from src.physics import Model
from src.jacobian import build_jacobian, jacobian_structure

HERE = Path(__file__).resolve().parent


# ----------------------------------------------------------------------------
def benchmark_b1(outdir: Path) -> dict:
    k, h, phi, mu, ct, B = 100.0, 50.0, 0.20, 0.6, 1.0e-5, 1.0
    q, rw, p0 = 1000.0, 0.25, 3000.0
    re_theis = 1.0e5
    times = np.array([1.0, 10.0, 100.0])
    radii = np.array([100.0, 250.0, 500.0, 1000.0])

    rg, p_t = solve_radial_transient(k, phi, mu, ct, B, q, rw, re_theis,
                                     h, p0, times, n=500)
    rows = []
    for ti, tt in enumerate(times):
        for r in radii:
            i = int(np.argmin(np.abs(rg.rc - r)))
            dp_sim = p0 - p_t[ti, i]
            dp_ref = float(theis_drawdown(r, tt, q, k, h, mu, phi, ct, B))
            err = 100.0 * abs(dp_sim - dp_ref) / abs(dp_ref)
            rows.append({"benchmark": "Theis", "t_day": tt, "r_ft": r,
                         "dp_sim_psi": dp_sim, "dp_ref_psi": dp_ref,
                         "error_pct": err})

    re_thiem, p_outer, q2 = 2000.0, 3000.0, 100.0
    rg2, p_s = solve_radial_steady(k, mu, B, q2, rw, re_thiem, h, p_outer, n=500)
    for r in radii:
        i = int(np.argmin(np.abs(rg2.rc - r)))
        dp_sim = p_outer - p_s[i]
        dp_ref = float(thiem_drawdown(r, re_thiem, q2, k, h, mu, B))
        err = 100.0 * abs(dp_sim - dp_ref) / abs(dp_ref)
        rows.append({"benchmark": "Thiem", "t_day": np.nan, "r_ft": r,
                     "dp_sim_psi": dp_sim, "dp_ref_psi": dp_ref,
                     "error_pct": err})

    csv_path = outdir / "benchmark_B1.csv"
    with csv_path.open("w", newline="", encoding="utf-8") as fh:
        wr = csv.DictWriter(fh, fieldnames=list(rows[0].keys()))
        wr.writeheader()
        for row in rows:
            wr.writerow(row)

    fig, axes = plt.subplots(1, 2, figsize=(11, 4), dpi=150)
    for ti, tt in enumerate(times):
        rr = np.geomspace(50, 2000, 200)
        axes[0].plot(rr, theis_drawdown(rr, tt, q, k, h, mu, phi, ct, B), "-",
                     lw=1.2, label=f"Theis t={tt:g} hari")
        sel = [row for row in rows if row["benchmark"] == "Theis"
               and row["t_day"] == tt]
        axes[0].plot([row["r_ft"] for row in sel],
                     [row["dp_sim_psi"] for row in sel], "o", ms=4,
                     color=axes[0].lines[-1].get_color())
    axes[0].set_xscale("log")
    axes[0].set_xlabel("Jarak r (ft)")
    axes[0].set_ylabel("Drawdown (psi)")
    axes[0].set_title("B1 Theis: garis = analitik, titik = simulator")
    axes[0].grid(alpha=0.3, which="both")
    axes[0].legend(fontsize=7)

    rr = np.geomspace(50, re_thiem * 0.95, 200)
    axes[1].plot(rr, thiem_drawdown(rr, re_thiem, q2, k, h, mu, B), "-",
                 color="tab:red", label="Thiem steady")
    sel = [row for row in rows if row["benchmark"] == "Thiem"]
    axes[1].plot([row["r_ft"] for row in sel],
                 [row["dp_sim_psi"] for row in sel], "s", ms=5,
                 color="tab:red")
    axes[1].set_xscale("log")
    axes[1].set_xlabel("Jarak r (ft)")
    axes[1].set_ylabel("Drawdown (psi)")
    axes[1].set_title("B1 Thiem: steady state")
    axes[1].grid(alpha=0.3, which="both")
    axes[1].legend(fontsize=8)
    fig.savefig(outdir / "benchmark_B1.png", dpi=300, bbox_inches="tight")
    plt.close(fig)

    err_max = max(row["error_pct"] for row in rows)
    return {"max_error_pct": err_max, "pass": bool(err_max < 2.0),
            "n_points": len(rows),
            "data": "kasus verifikasi sintetis (data asisten belum tersedia)"}


# ----------------------------------------------------------------------------
def benchmark_b2(case_path: Path, outdir: Path) -> dict:
    cfg, pvt, rp = load_case(case_path)
    grid = build_grid(cfg)
    model = Model(cfg, grid, pvt, rp)
    x = model.initial_state()
    J = build_jacobian(model, x, x, cfg.dt_init_day)
    Jd = J.toarray()
    n = 3 * cfg.n_blocks

    # pola struktur
    rows, cols = jacobian_structure(model)
    pat = coo_matrix((np.ones(rows.size), (rows, cols)), shape=(n, n)).tocsr()
    pattern_asym = int((pat != pat.T).nnz)

    # refleksi cermin terhadap sumur tengah
    perm = np.zeros(cfg.n_blocks, dtype=int)
    for j in range(cfg.ny):
        for i in range(cfg.nx):
            b = i + cfg.nx * j
            perm[b] = (cfg.nx - 1 - i) + cfg.nx * (cfg.ny - 1 - j)
    pu = np.empty(n, dtype=int)
    for b in range(cfg.n_blocks):
        for c in range(3):
            pu[3 * b + c] = 3 * perm[b] + c
    Q = np.zeros((n, n))
    Q[pu, np.arange(n)] = 1.0
    Jref = Q @ Jd @ Q.T

    norm_J = np.linalg.norm(Jd)
    eta_P = float(np.linalg.norm(Jd - Jref) / max(norm_J, 1e-30))
    eta_T = float(np.linalg.norm(Jd - Jd.T) / max(norm_J, 1e-30))

    fig, ax = plt.subplots(figsize=(6, 6), dpi=150)
    ax.spy(J, markersize=1.2)
    ax.set_title(f"B2 pola Jacobian {J.shape[0]}x{J.shape[1]}, "
                 f"asimetri pola = {pattern_asym}")
    fig.savefig(outdir / "benchmark_B2_jacobian.png", dpi=300,
                bbox_inches="tight")
    plt.close(fig)

    return {
        "n_unknown": n,
        "pattern_asym_entries": pattern_asym,
        "pattern_symmetric": pattern_asym == 0,
        "eta_P_reflection": eta_P,
        "eta_P_pass": bool(eta_P <= 1e-5),
        "eta_T_transpose": eta_T,
        "eta_T_note": "diagnostik; Jacobian multifasa umumnya nonsimetris",
        "pass": bool(pattern_asym == 0 and eta_P <= 1e-5),
    }


# ----------------------------------------------------------------------------
def benchmark_b3(outdir: Path, hist_path: Path | None = None) -> dict:
    import csv as _csv
    if hist_path is not None and Path(hist_path).exists():
        rows = list(_csv.DictReader(Path(hist_path).open(encoding="utf-8")))
        eta = np.array([float(r["eta_r"]) for r in rows[1:] if r.get("eta_r")])
        it = np.array([float(r["newton_iter"]) for r in rows[1:] if r.get("newton_iter")])
        eo = max((float(r.get("E_o_pct") or 0) for r in rows), default=0.0)
        ew = max((float(r.get("E_w_pct") or 0) for r in rows), default=0.0)
        eg = max((float(r.get("E_g_pct") or 0) for r in rows), default=0.0)
        nrej = None
    else:
        return {"pass": None, "note": "history.csv tidak ditemukan"}

    return {
        "max_eta_r": float(np.max(eta)) if eta.size else None,
        "mean_newton_iter": float(np.mean(it)) if it.size else None,
        "max_newton_iter": int(np.max(it)) if it.size else None,
        "max_E_o_pct": eo, "max_E_w_pct": ew, "max_E_g_pct": eg,
        "pass": bool(eta.size and np.max(eta) <= 1e-7
                     and max(eo, ew, eg) <= 0.01),
    }


# ----------------------------------------------------------------------------
def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--case", default=str(HERE / "input" / "case_5x5.json"))
    ap.add_argument("--out", default=str(HERE / "output" / "benchmark"))
    ap.add_argument("--history", default=None)
    args = ap.parse_args(argv)

    outdir = Path(args.out)
    outdir.mkdir(parents=True, exist_ok=True)

    print("Menjalankan B1 (Theis / Thiem) ...")
    b1 = benchmark_b1(outdir)
    print("Menjalankan B2 (simetri Jacobian) ...")
    b2 = benchmark_b2(Path(args.case), outdir)
    print("Membaca B3 (riwayat residual) ...")
    hist = args.history or str(HERE / "output" / "base_case_5x5_noflow"
                               / "history.csv")
    b3 = benchmark_b3(outdir, Path(hist))

    summary = {"B1": b1, "B2": b2, "B3": b3}
    (outdir / "benchmark_summary.json").write_text(
        json.dumps(summary, indent=2), encoding="utf-8")

    print("\n=== Ringkasan Benchmark ===")
    print(f"B1 galat maksimum      : {b1['max_error_pct']:.3f} %  "
          f"-> {'LULUS' if b1['pass'] else 'BELUM LULUS'} (<2%)")
    print(f"B2 pola simetris       : {b2['pattern_asym_entries']} entri asimetris, "
          f"eta_P = {b2['eta_P_reflection']:.2e}  "
          f"-> {'LULUS' if b2['pass'] else 'BELUM LULUS'}")
    if b3.get("pass") is not None:
        print(f"B3 eta_r maksimum      : {b3['max_eta_r']:.2e}, "
              f"galat MB maks = {max(b3['max_E_o_pct'], b3['max_E_w_pct'], b3['max_E_g_pct']):.2e} %"
              f"  -> {'LULUS' if b3['pass'] else 'BELUM LULUS'}")
    else:
        print(f"B3                     : {b3.get('note')}")
    print(f"Hasil di {outdir}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
