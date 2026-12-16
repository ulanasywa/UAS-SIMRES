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


def newton_step(model: Model, xn: np.ndarray, satn: np.ndarray, dt: float) -> NewtonOut:
    """Selesaikan R(x) = 0 untuk satu dt dengan Newton-Raphson, tebakan awal = keadaan awal langkah."""
    cfg = model.cfg
    an = model.inventory(xn, satn)  # isi sel di awal langkah

    x = xn.copy()
    sat = satn.copy()
    r = model.residual(x, sat, an, dt)
    eta = model.resid_error(r, x, sat, dt)
    logs: list[IterLog] = [IterLog(iter=0, eta_r=eta, alpha=0.0, max_dp=0.0, max_ds=0.0)]  # iter 0 = residual awal
    lin_total = 0
    k = 0

    while True:
        if eta <= cfg.tol_res:
            return _check_step_limits(model, xn, satn, x, sat, k, eta, "konvergen awal" if k == 0 else "konvergen", logs, lin_total)
        if k >= cfg.newton_max_iter:
            return NewtonOut(False, x, sat, k, eta, "batas iterasi Newton", logs, lin_iter=lin_total)
        k += 1

        j = model.jacobian(x, sat, an, dt, r)  # Langkah 4: perturbasi numerik
        orig = j.copy()
        # penskalaan baris: persamaan gas (scf/hari) jauh lebih besar daripada minyak; dx tidak berubah
        scales = j.row_abs_max()
        j.scale_rows(scales)
        rhs = -r / scales
        if cfg.linear_solver == "direct":
            if not j.factor():
                return NewtonOut(False, x, sat, k - 1, eta, "faktorisasi LU pita gagal (pivot nol)", logs, lin_iter=lin_total)
            dx = j.solve_factored(rhs)
        else:
            sol = solve_iterative(j, rhs, cfg.linear_solver, cfg.tol_linear, cfg.linear_max_iter, cfg.linear_restart)
            lin_total += sol.iters
            if not sol.converged:
                return NewtonOut(False, x, sat, k - 1, eta, f"solver iteratif tidak konvergen ({sol.rel_res:.2e})", logs, lin_iter=lin_total)
            dx = sol.x
        if not np.all(np.isfinite(dx)):
            return NewtonOut(False, x, sat, k - 1, eta, "dx tidak finite", logs, lin_iter=lin_total)

        # cek residual linear pada matriks asli (belum diskala)
        e_lin = float(np.abs(orig.matvec(dx) + r).max()) / (orig.inf_norm() * inf_norm(dx) + inf_norm(r) + 1e-30)
        if e_lin > max(cfg.tol_linear, 1e-9):
            return NewtonOut(False, x, sat, k - 1, eta, f"residual linear {e_lin:.2e}", logs, lin_iter=lin_total)

        sg_old = model.sg_of(x, sat)
        x_new, sat_new = update_state(model, x, dx, sat)  # Langkah 5 + perpindahan fasa; properti dihitung ulang di residual()
        step = x_new - x
        dsg = model.sg_of(x_new, sat_new) - sg_old
        x, sat = x_new, sat_new
        r = model.residual(x, sat, an, dt)
        eta = model.resid_error(r, x, sat, dt)
        if not np.isfinite(eta):
            return NewtonOut(False, x, sat, k, eta, "residual tidak finite", logs, lin_iter=lin_total)
        logs.append(IterLog(iter=k, eta_r=eta, alpha=1.0,
                            max_dp=inf_norm(step[0::3]),
                            max_ds=float(np.maximum(np.abs(step[1::3]), np.abs(dsg)).max())))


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
