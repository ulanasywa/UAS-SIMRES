"""M16-M18: Newton-Raphson, line search, solver linear sparse LU."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import List

import numpy as np
from scipy.sparse.linalg import splu

from .jacobian import build_jacobian
from .physics import Model, unpack_state


@dataclass
class IterLog:
    iter: int
    eta_r: float
    e_lin: float
    alpha: float
    max_dp: float
    max_ds: float


@dataclass
class NewtonResult:
    success: bool
    x: np.ndarray
    n_iter: int
    eta_r: float
    reason: str
    logs: List[IterLog] = field(default_factory=list)
    jacobian: object | None = None


def linear_solve(J, r: np.ndarray) -> tuple[np.ndarray, float]:
    """Selesaikan J dx = -r dengan sparse LU langsung, cek residual linear."""
    lu = splu(J.tocsc())
    dx = lu.solve(-r)
    res = J @ dx + r
    denom = np.linalg.norm(J.toarray(), np.inf) * np.linalg.norm(dx, np.inf) \
        + np.linalg.norm(r, np.inf) + 1e-30
    e_lin = float(np.linalg.norm(res, np.inf) / denom)
    return dx, e_lin


def newton_step(model: Model, xn: np.ndarray, dt: float,
                keep_jacobian: bool = False,
                collect_logs: bool = True) -> NewtonResult:
    cfg = model.cfg
    pn, swn, sgn = unpack_state(xn)
    an = model.inventory(pn, swn, sgn)
    scale = model.residual_scale(an, dt)

    x = xn.copy()
    r = model.residual(x, xn, dt, an)
    eta = float(np.max(np.abs(r / scale)))
    logs: List[IterLog] = []
    J = None

    if eta <= cfg.tol_res:
        return NewtonResult(True, x, 0, eta, "konvergen awal", logs,
                            jacobian=J)

    for k in range(1, cfg.newton_max_iter + 1):
        J = build_jacobian(model, x, xn, dt, r0=r, an=an)
        try:
            dx, e_lin = linear_solve(J, r)
        except Exception as exc:  # faktorisasi gagal
            return NewtonResult(False, x, k - 1, eta,
                                f"solver linear gagal: {exc}", logs,
                                jacobian=J)
        if not np.all(np.isfinite(dx)):
            return NewtonResult(False, x, k - 1, eta,
                                "dx tidak finite (solver linear)", logs,
                                jacobian=J)
        if e_lin > max(cfg.tol_linear, 1e-9):
            return NewtonResult(False, x, k - 1, eta,
                                f"residual linear {e_lin:.2e}", logs,
                                jacobian=J)

        dp = dx[0::3]
        ds = np.maximum(np.abs(dx[1::3]), np.abs(dx[2::3]))
        max_dp = float(np.max(np.abs(dp)))
        max_ds = float(np.max(ds))
        alpha = 1.0
        if max_dp > cfg.dp_max_iter_psia:
            alpha = min(alpha, cfg.dp_max_iter_psia / max_dp)
        if max_ds > cfg.ds_max_iter:
            alpha = min(alpha, cfg.ds_max_iter / max_ds)
        alpha = max(alpha, 1e-6)

        accepted = False
        best = None
        for _ in range(18):
            trial = x + alpha * dx
            if model.physical(trial):
                rt = model.residual(trial, xn, dt, an)
                etat = float(np.max(np.abs(rt / scale)))
                if np.isfinite(etat):
                    best = (alpha, trial, rt, etat)
                    if etat <= eta * (1.0 - 1e-10) or etat <= cfg.tol_res:
                        accepted = True
                        break
            alpha *= 0.5

        if not accepted:
            if best is None:
                return NewtonResult(False, x, k, eta,
                                    "line search: state tidak fisik", logs,
                                    jacobian=J)
            alpha, trial, rt, etat = best
            # terima langkah perbaikan terbaik walau penurunan kecil
            if etat <= eta * (1.0 + 1e-12):
                accepted = True

        if not accepted:
            return NewtonResult(False, x, k, eta,
                                "line search gagal menurunkan residual", logs,
                                jacobian=J)

        alpha, trial, rt, etat = best
        x, r, eta = trial, rt, etat
        if collect_logs:
            logs.append(IterLog(k, eta, e_lin, alpha,
                                float(alpha * max_dp), float(alpha * max_ds)))

        if eta <= cfg.tol_res and alpha * max_dp <= cfg.tol_dp_psia \
                and alpha * max_ds <= cfg.tol_ds:
            return NewtonResult(True, x, k, eta, "konvergen", logs,
                                jacobian=J if keep_jacobian else None)

    return NewtonResult(False, x, cfg.newton_max_iter, eta,
                        "batas iterasi Newton", logs,
                        jacobian=J if keep_jacobian else None)
