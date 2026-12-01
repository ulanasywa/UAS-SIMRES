"""M21: penyimpanan hasil (NPZ, CSV, ringkasan JSON)."""

from __future__ import annotations

import csv
import json
from pathlib import Path

import numpy as np

from .physics import Model
from .simulator import SimResult


def save_results(model: Model, res: SimResult, outdir: str | Path) -> dict[str, Path]:
    outdir = Path(outdir)
    outdir.mkdir(parents=True, exist_ok=True)
    paths: dict[str, Path] = {}

    shp = (model.cfg.ny, model.cfg.nx)
    arr = res.arrays()
    npz_path = outdir / "state.npz"
    np.savez_compressed(
        npz_path,
        t=arr["t"],
        p=arr["p"].reshape((-1,) + shp),
        Sw=arr["Sw"].reshape((-1,) + shp),
        Sg=arr["Sg"].reshape((-1,) + shp),
        So=arr["So"].reshape((-1,) + shp),
        meta=json.dumps({
            "nx": model.cfg.nx, "ny": model.cfg.ny, "nz": 1,
            "case": model.cfg.case_name, "units": "psia, ft, mD, cP, day",
        }),
    )
    paths["state"] = npz_path

    # history.csv
    keys = ["t_day", "dt_day", "newton_iter", "eta_r",
            "p_well", "p_avg", "p_min", "p_max",
            "qo_stbd", "qw_stbd", "qg_scfd",
            "Np_o_stb", "Np_w_stb", "Np_g_scf",
            "N_o_stb", "N_w_stb", "N_g_scf",
            "E_o_pct", "E_w_pct", "E_g_pct"]
    hist_path = outdir / "history.csv"
    with hist_path.open("w", newline="", encoding="utf-8") as fh:
        wr = csv.DictWriter(fh, fieldnames=keys, extrasaction="ignore")
        wr.writeheader()
        for row in res.history:
            wr.writerow(row)
    paths["history"] = hist_path

    # newton.csv
    if res.newton_logs:
        nkeys = ["step", "t_day", "iter", "eta_r", "e_lin", "alpha",
                 "max_dp", "max_ds"]
        npath = outdir / "newton.csv"
        with npath.open("w", newline="", encoding="utf-8") as fh:
            wr = csv.DictWriter(fh, fieldnames=nkeys, extrasaction="ignore")
            wr.writeheader()
            for row in res.newton_logs:
                wr.writerow(row)
        paths["newton"] = npath

    # steps.csv
    spath = outdir / "steps.csv"
    with spath.open("w", newline="", encoding="utf-8") as fh:
        wr = csv.writer(fh)
        wr.writerow(["step", "t_day", "dt_day", "accepted", "newton_iter",
                     "eta_r", "reason"])
        for s in res.steps:
            wr.writerow([s.step, f"{s.t_day:.8f}", f"{s.dt_day:.8f}",
                         int(s.accepted), s.newton_iter, f"{s.eta_r:.6e}",
                         s.reason])
    paths["steps"] = spath

    n_acc = sum(1 for s in res.steps if s.accepted)
    n_rej = len(res.steps) - n_acc
    iters = [s.newton_iter for s in res.steps if s.accepted]
    summary = {
        "case": model.cfg.case_name,
        "grid": f"{model.cfg.nx} x {model.cfg.ny} x 1",
        "t_end_day": model.cfg.t_end_day,
        "t_reached_day": res.times[-1],
        "accepted_steps": n_acc,
        "rejected_steps": n_rej,
        "mean_newton_iter": float(np.mean(iters)) if iters else 0.0,
        "max_newton_iter": int(max(iters)) if iters else 0,
        "max_E_o_pct": max((h.get("E_o_pct", 0.0) for h in res.history), default=0.0),
        "max_E_w_pct": max((h.get("E_w_pct", 0.0) for h in res.history), default=0.0),
        "max_E_g_pct": max((h.get("E_g_pct", 0.0) for h in res.history), default=0.0),
        "initial_inventory": res.inventory0,
        "final": res.history[-1],
        "converged": res.converged,
        "message": res.message,
    }
    jpath = outdir / "summary.json"
    jpath.write_text(json.dumps(summary, indent=2), encoding="utf-8")
    paths["summary"] = jpath
    return paths
