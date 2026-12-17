"""Newton dan time stepping: satu langkah waktu fully implicit (Workflow langkah 3 sampai 6).

Sama dengan `newton_step` dan `update_state` di notebook Simulator_Reservoir_BlackOil_Mini:
Newton murni (tanpa line search), update dengan pengaman fisis, konvergen bila galat residual tak
berdimensi <= MaxResidErr, lalu perubahan p, Sw, Sg selama langkah dibatasi (konstrain 3).

Perpindahan fasa sel (primary variable switching) terjadi di `update_state`: sel saturated yang Sg-nya
menjadi negatif (gas habis larut kembali) pindah ke undersaturated, sel undersaturated yang Rso-nya melebihi
kelarutan Rso(p) (p turun melewati bubble point sel) pindah ke saturated dengan Sg = 0. Keduanya berhimpit di
batas fasa, jadi residual tidak melompat; Newton melanjutkan dengan variabel ketiga yang baru.
"""
from __future__ import annotations

import time
from dataclasses import dataclass, field

import numpy as np

from .linear import solve_iterative
from .model import Model
from .params import IterLog

P_FLOOR = 14.7  # psia, tekanan minimal (pengaman update)


@dataclass
class NewtonOut:
    success: bool
    x: np.ndarray
    sat: np.ndarray
    n_iter: int
    eta: float
    reason: str
    logs: list[IterLog] = field(default_factory=list)
    lin_iter: int = 0
    # waktu dinding (ms) per tahap selama langkah ini: residual, jacobian, factor, solve, check, update, log, total
    timing: dict[str, float] = field(default_factory=dict)


def inf_norm(v: np.ndarray) -> float:
    return float(np.abs(v).max()) if len(v) else 0.0


def update_state(model: Model, x: np.ndarray, dx: np.ndarray, sat: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Langkah 5: x <- x + dx dengan pengaman fisis dan perpindahan fasa sel.

    p >= 14,7 psia, Sw dan Sg dipotong ke [0, 1], Sw + Sg <= 1 (diskalakan). Variabel ketiga:
    saturated = Sg, undersaturated = Rso (dalam rentang tabel). Mengembalikan (x baru, sat baru).
    """
    t = model.tables
    y = x + dx
    p = np.maximum(y[0::3], P_FLOOR)
    sw = np.clip(y[1::3], 0.0, 1.0)
    x3 = y[2::3]
    rs_s = t.rs_sat(p)

    to_under = sat & (x3 < 0.0)  # Sg negatif: gas bebas habis, sisanya larut
    to_sat = (~sat) & (x3 > rs_s)  # Rso melebihi kelarutan: gas mulai keluar
    new_sat = (sat & ~to_under) | to_sat
    x3 = np.where(to_under, rs_s, np.where(to_sat, 0.0, x3))
    x3 = np.where(new_sat, np.clip(x3, 0.0, 1.0), np.clip(x3, t.rso[0], t.rso[-1]))

    tot = sw + np.where(new_sat, x3, 0.0)
    scale = np.where(new_sat & (tot > 1.0), tot, 1.0)
    out = np.empty_like(y)
    out[0::3] = p
    out[1::3] = sw / scale
    out[2::3] = np.where(new_sat, x3 / scale, x3)
    return out, new_sat


TIMING_KEYS = ("residual", "jacobian", "factor", "solve", "check", "update", "log")


WORST_PER_PHASE = 10  # sel terbesar per fasa yang dicatat (gabungan tiga fasa, tanpa duplikat)


def _worst(e: np.ndarray, tol: float) -> tuple[list[list[float]], int]:
    """Sel dengan residual terbesar dari matriks (n, 3) = [oil, air, gas], dan jumlah sel di atas toleransi."""
    m = e.max(axis=1)
    n_over = int((m > tol).sum())
    keep: set[int] = set()
    kk = min(WORST_PER_PHASE, e.shape[0])
    for ph in range(3):
        keep.update(int(i) for i in np.argpartition(e[:, ph], -kk)[-kk:])
    rows = [[float(i)] + [float("%.4g" % v) for v in e[i]] for i in sorted(keep, key=lambda i: -m[i])]
    return rows, n_over


def newton_step(model: Model, xn: np.ndarray, satn: np.ndarray, dt: float, record_cells: bool = False, record_worst: bool = False) -> NewtonOut:
    """Selesaikan R(x) = 0 untuk satu dt dengan Newton-Raphson, tebakan awal = keadaan awal langkah.

    Waktu tiap tahap dicatat di `NewtonOut.timing` (ms) untuk halaman Biaya komputasi; tidak mengubah hasil.
    """
    tm = {k: 0.0 for k in TIMING_KEYS}
    t0 = time.perf_counter()
    out = _newton_step(model, xn, satn, dt, record_cells, record_worst, tm)
    tm["total"] = time.perf_counter() - t0
    out.timing = {k: round(v * 1000.0, 4) for k, v in tm.items()}
    return out


def _newton_step(model: Model, xn: np.ndarray, satn: np.ndarray, dt: float, record_cells: bool, record_worst: bool, tm: dict[str, float]) -> NewtonOut:
    pc = time.perf_counter
    cfg = model.cfg
    an = model.inventory(xn, satn)  # isi sel di awal langkah

    x = xn.copy()
    sat = satn.copy()
    t0 = pc()
    r = model.residual(x, sat, an, dt)
    eta = model.resid_error(r, x, sat, dt)
    tm["residual"] += pc() - t0

    # catatan residual per sel: semua sel (grid kecil) atau hanya yang terbesar (grid besar); 4 angka signifikan
    # cukup untuk tabel dan menjaga ukuran JSON
    def snap() -> dict:
        if not (record_cells or record_worst):
            return {}
        t1 = pc()
        e = model.resid_cells(r, x, sat, dt)
        d: dict = {"n_over": int((e.max(axis=1) > cfg.tol_res).sum())}
        if record_cells:
            d["cells"] = np.array(["%.4g" % q for q in e.ravel()], dtype=float).tolist()
        else:
            d["worst"], _ = _worst(e, cfg.tol_res)
        tm["log"] += pc() - t1
        return d

    logs: list[IterLog] = [IterLog(iter=0, eta_r=eta, alpha=0.0, max_dp=0.0, max_ds=0.0, **snap())]  # iter 0 = residual awal
    lin_total = 0
    k = 0

    while True:
        if eta <= cfg.tol_res:
            return _check_step_limits(model, xn, satn, x, sat, k, eta, "konvergen awal" if k == 0 else "konvergen", logs, lin_total)
        if k >= cfg.newton_max_iter:
            return NewtonOut(False, x, sat, k, eta, "batas iterasi Newton", logs, lin_iter=lin_total)
        k += 1

        t0 = pc()
        j = model.jacobian(x, sat, an, dt, r)  # Langkah 4: perturbasi numerik
        tm["jacobian"] += pc() - t0
        t0 = pc()
        orig = j.copy()
        tm["check"] += pc() - t0
        # penskalaan baris: persamaan gas (scf/hari) jauh lebih besar daripada minyak; dx tidak berubah
        t0 = pc()
        scales = j.row_abs_max()
        j.scale_rows(scales)
        rhs = -r / scales
        if cfg.linear_solver == "direct":
            ok = j.factor()
            tm["factor"] += pc() - t0
            if not ok:
                return NewtonOut(False, x, sat, k - 1, eta, "faktorisasi banded LU gagal (pivot nol)", logs, lin_iter=lin_total)
            t0 = pc()
            dx = j.solve_factored(rhs)
            tm["solve"] += pc() - t0
        else:
            tm["factor"] += pc() - t0
            t0 = pc()
            sol = solve_iterative(j, rhs, cfg.linear_solver, cfg.tol_linear, cfg.linear_max_iter, cfg.linear_restart)
            tm["solve"] += pc() - t0
            lin_total += sol.iters
            if not sol.converged:
                return NewtonOut(False, x, sat, k - 1, eta, f"solver iteratif tidak konvergen ({sol.rel_res:.2e})", logs, lin_iter=lin_total)
            dx = sol.x
        if not np.all(np.isfinite(dx)):
            return NewtonOut(False, x, sat, k - 1, eta, "dx tidak finite", logs, lin_iter=lin_total)

        # cek residual linear pada matriks asli (belum diskala)
        t0 = pc()
        e_lin = float(np.abs(orig.matvec(dx) + r).max()) / (orig.inf_norm() * inf_norm(dx) + inf_norm(r) + 1e-30)
        tm["check"] += pc() - t0
        if e_lin > max(cfg.tol_linear, 1e-9):
            return NewtonOut(False, x, sat, k - 1, eta, f"residual linear {e_lin:.2e}", logs, lin_iter=lin_total)

        t0 = pc()
        sg_old = model.sg_of(x, sat)
        x_new, sat_new = update_state(model, x, dx, sat)  # Langkah 5 + perpindahan fasa; properti dihitung ulang di residual()
        step = x_new - x
        dsg = model.sg_of(x_new, sat_new) - sg_old
        x, sat = x_new, sat_new
        tm["update"] += pc() - t0
        t0 = pc()
        r = model.residual(x, sat, an, dt)
        eta = model.resid_error(r, x, sat, dt)
        tm["residual"] += pc() - t0
        if not np.isfinite(eta):
            return NewtonOut(False, x, sat, k, eta, "residual tidak finite", logs, lin_iter=lin_total)
        logs.append(IterLog(iter=k, eta_r=eta, alpha=1.0,
                            max_dp=inf_norm(step[0::3]),
                            max_ds=float(np.maximum(np.abs(step[1::3]), np.abs(dsg)).max()), **snap()))


def _check_step_limits(model, xn, satn, x, sat, k, eta, reason, logs, lin_total) -> NewtonOut:
    """Langkah 6, konstrain 3: perubahan p, Sw, Sg sejak awal langkah tidak boleh melebihi batas."""
    cfg = model.cfg
    dp = inf_norm(x[0::3] - xn[0::3])
    dsw = inf_norm(x[1::3] - xn[1::3])
    dsg = inf_norm(model.sg_of(x, sat) - model.sg_of(xn, satn))
    if dp > cfg.dp_max_iter_psia or dsw > cfg.ds_max_iter or dsg > cfg.ds_max_iter:
        why = f"perubahan per langkah melebihi batas (dp {dp:.1f} psi, dSw {dsw:.3f}, dSg {dsg:.3f})"
        return NewtonOut(False, x, sat, k, eta, why, logs, lin_iter=lin_total)
    return NewtonOut(True, x, sat, k, eta, reason, logs, lin_iter=lin_total)
