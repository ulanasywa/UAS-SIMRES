"""M15: Jacobian numerik perturbasi beda maju, sparse COO -> CSC."""

from __future__ import annotations

import numpy as np
from scipy.sparse import coo_matrix, csc_matrix

from .physics import Model, unpack_state


def _perturbation(model: Model, x: np.ndarray, j: int) -> float:
    """Besar dan tanda perturbasi yang feasible untuk unknown ke-j."""
    p, sw, sg = unpack_state(x)
    b = j // 3
    comp = j % 3
    if comp == 0:
        eps = max(model.cfg.perturb_dp_min_psia,
                  model.cfg.perturb_dp_rel * abs(p[b]))
        if p[b] + eps > model.pvt.p_max:
            eps = -eps
        return eps
    eps = model.cfg.perturb_ds
    s = sw[b] if comp == 1 else sg[b]
    other = sg[b] if comp == 1 else sw[b]
    if s + eps > 1.0 - other - 1e-12:
        eps = -eps
    return eps


def build_jacobian(model: Model, x: np.ndarray, xn: np.ndarray, dt: float,
                   r0: np.ndarray | None = None,
                   an: dict | None = None,
                   return_sparsity: bool = False):
    """Bangun J = dr/dx (3N x 3N) dengan beda hingga maju.

    Baris yang mungkin tidak nol untuk kolom milik blok b hanyalah residual
    blok b sendiri dan blok tetangganya (stensil lima titik).
    """
    if an is None:
        pn, swn, sgn = unpack_state(xn)
        an = model.inventory(pn, swn, sgn)
    if r0 is None:
        r0 = model.residual(x, xn, dt, an)

    n = model.n
    rows_all, cols_all, vals_all = [], [], []
    phase = np.array([0, 1, 2], dtype=np.int64)

    for b in range(n):
        heads = np.concatenate(([b], model.grid.neighbors[b]))
        rows = (3 * heads[:, None] + phase[None, :]).ravel()
        for comp in range(3):
            j = 3 * b + comp
            eps = _perturbation(model, x, j)
            xp = x.copy()
            xp[j] += eps
            rp = model.residual(xp, xn, dt, an)
            col_vals = (rp[rows] - r0[rows]) / eps
            rows_all.append(rows)
            cols_all.append(np.full(rows.size, j, dtype=np.int64))
            vals_all.append(col_vals)

    rows = np.concatenate(rows_all)
    cols = np.concatenate(cols_all)
    vals = np.concatenate(vals_all)
    J = coo_matrix((vals, (rows, cols)), shape=(3 * n, 3 * n)).tocsc()
    if return_sparsity:
        pattern = coo_matrix(
            (np.ones_like(vals), (rows, cols)), shape=(3 * n, 3 * n)
        ).tocsc()
        return J, pattern
    return J


def jacobian_structure(model: Model):
    """Pola struktur J (indeks baris/kolom) tanpa evaluasi residual."""
    n = model.n
    rows, cols = [], []
    phase = np.array([0, 1, 2], dtype=np.int64)
    for b in range(n):
        heads = np.concatenate(([b], model.grid.neighbors[b]))
        r = (3 * heads[:, None] + phase[None, :]).ravel()
        for comp in range(3):
            j = 3 * b + comp
            rows.append(r)
            cols.append(np.full(r.size, j, dtype=np.int64))
    return np.concatenate(rows), np.concatenate(cols)
