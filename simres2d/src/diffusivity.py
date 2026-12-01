"""M12: difusivitas tekanan satu fasa fully implicit (benchmark B1).

Dua solver:
  * 2D Cartesian (dipakai pada model utama / uji kondisi diam).
  * 1D radial silindris untuk perbandingan dengan solusi Theis dan Thiem.
"""

from __future__ import annotations

import numpy as np
from scipy.sparse import coo_matrix, csc_matrix, diags
from scipy.sparse.linalg import splu

from .config import Config
from .grid import Grid

GAMMA = 0.006328  # ft2.cP/(hari.mD.psi)


def diffusivity(k_md: float, phi: float, mu_cp: float, ct_psi: float) -> float:
    """eta [ft2/hari]."""
    return GAMMA * k_md / (phi * mu_cp * ct_psi)


# ----------------------------------------------------------------------------
# 2D Cartesian
# ----------------------------------------------------------------------------
def solve_diffusivity_2d(cfg: Config, grid: Grid, p0: float, ct: float,
                         mu: float, B: float, q_sc: np.ndarray,
                         dt: float, pn: np.ndarray) -> np.ndarray:
    """Satu langkah backward Euler untuk persamaan difusivitas 2D."""
    n = grid.n
    phi = cfg.phi_ref
    pv = cfg.dx_ft * cfg.dy_ft * cfg.h_ft * phi / 5.615
    C = pv * ct / B
    L = grid.trans / (mu * B)

    diag = np.zeros(n)
    rhs = C / dt * pn + q_sc
    rows, cols, vals = [], [], []
    for k in range(grid.n_edges):
        i, j = grid.e_a[k], grid.e_b[k]
        diag[i] += L[k]
        diag[j] += L[k]
        rows += [i, j]
        cols += [j, i]
        vals += [-L[k], -L[k]]

    if cfg.bc_type == "constant_pressure":
        k_dir = 0.5 * (cfg.kx_md + cfg.ky_md)
        faces = []
        for j in range(cfg.ny):
            for i in range(cfg.nx):
                b = i + cfg.nx * j
                if i == 0 or i == cfg.nx - 1:
                    faces.append((b, cfg.dy_ft * cfg.h_ft, cfg.dx_ft / 2))
                if j == 0 or j == cfg.ny - 1:
                    faces.append((b, cfg.dx_ft * cfg.h_ft, cfg.dy_ft / 2))
        for b, area, dist in faces:
            lb = 0.001127 * k_dir * area / dist / (mu * B)
            diag[b] += lb
            rhs[b] += lb * cfg.p_bc_psia

    rows.extend(range(n))
    cols.extend(range(n))
    vals.extend((C / dt + diag).tolist())
    A = coo_matrix((np.asarray(vals), (np.asarray(rows), np.asarray(cols))),
                   shape=(n, n)).tocsc()
    return splu(A).solve(rhs)


# ----------------------------------------------------------------------------
# 1D radial (untuk Theis / Thiem)
# ----------------------------------------------------------------------------
class RadialGrid:
    def __init__(self, rw: float, re: float, n: int, h_ft: float):
        self.rw, self.re, self.h = rw, re, h_ft
        self.rf = np.geomspace(rw, re, n + 1)      # muka sel
        self.rc = 0.5 * (self.rf[:-1] + self.rf[1:])  # pusat sel
        self.n = n
        self.volume = np.pi * (self.rf[1:] ** 2 - self.rf[:-1] ** 2) * h_ft / 5.615
        self.area = 2.0 * np.pi * self.rf[1:-1] * h_ft
        self.dist = np.diff(self.rc)
        self.T = 0.001127 * self.area / self.dist  # dikali k/(mu B) nanti

    def matrix(self, k: float, mu: float, B: float, ct: float,
               dt: float | None, outer_p: float | None):
        """Matriks storage+konduktansi; dt=None untuk steady state."""
        L = self.T * k / (mu * B)
        C = self.volume * ct / B
        diag = np.zeros(self.n)
        diag[:-1] += L
        diag[1:] += L
        rows = [np.arange(self.n - 1), np.arange(1, self.n), np.arange(self.n)]
        cols = [np.arange(1, self.n), np.arange(self.n - 1), np.arange(self.n)]
        vals = [-L, -L, diag]
        rhs_bc = np.zeros(self.n)

        if outer_p is not None:
            lb = 0.001127 * k * (2.0 * np.pi * self.re * self.h) \
                / (self.rc[-1] - self.re) / (mu * B)
            lb = abs(lb)
            diag[-1] += lb
            vals[2] = diag
            rhs_bc[-1] += lb * outer_p

        if dt is not None:
            vals[2] = diag + C / dt
        A = coo_matrix((np.concatenate(vals),
                        (np.concatenate(rows), np.concatenate(cols))),
                       shape=(self.n, self.n)).tocsc()
        return A, C, rhs_bc


def solve_radial_transient(k: float, phi: float, mu: float, ct: float,
                           B: float, q_stbd: float, rw: float, re: float,
                           h_ft: float, p0: float, times: np.ndarray,
                           n: int = 500) -> tuple[RadialGrid, np.ndarray]:
    """Tekanan pada radius sel untuk setiap waktu (hari)."""
    rg = RadialGrid(rw, re, n, h_ft)
    C = rg.volume * phi * ct / B
    L = rg.T * k / (mu * B)
    diag = np.zeros(n)
    diag[:-1] += L
    diag[1:] += L
    rows = np.concatenate([np.arange(n - 1), np.arange(1, n), np.arange(n)])
    cols = np.concatenate([np.arange(1, n), np.arange(n - 1), np.arange(n)])
    off = np.concatenate([-L, -L])

    src = np.zeros(n)
    src[0] = q_stbd  # q > 0 produksi -> tanda negatif pada RHS

    p = np.full(n, p0)
    out = np.zeros((len(times), n))
    t = 0.0
    for it, tt in enumerate(times):
        while t < tt - 1e-12:
            dt = min(tt - t, 0.012 * max(tt, 1e-6))
            A = coo_matrix((np.concatenate([off, diag + C / dt]),
                            (rows, cols)), shape=(n, n)).tocsc()
            lu = splu(A)
            p = lu.solve(C / dt * p - src)
            t += dt
        out[it] = p
    return rg, out


def solve_radial_steady(k: float, mu: float, B: float, q_stbd: float,
                        rw: float, re: float, h_ft: float,
                        p_outer: float, n: int = 500) -> tuple[RadialGrid, np.ndarray]:
    rg = RadialGrid(rw, re, n, h_ft)
    L = rg.T * k / (mu * B)
    diag = np.zeros(n)
    diag[:-1] += L
    diag[1:] += L
    rows = np.concatenate([np.arange(n - 1), np.arange(1, n), np.arange(n)])
    cols = np.concatenate([np.arange(1, n), np.arange(n - 1), np.arange(n)])
    # muka luar: tekanan tetap p_outer (jarak rc[-1] ke re)
    lb = abs(0.001127 * k * (2 * np.pi * re * h_ft) / (rg.rc[-1] - re) / (mu * B))
    diag[-1] += lb
    vals = np.concatenate([-L, -L, diag])
    A = coo_matrix((vals, (rows, cols)), shape=(n, n)).tocsc()
    src = np.zeros(n)
    src[0] = q_stbd
    rhs = -src
    rhs[-1] += lb * p_outer
    p = splu(A).solve(rhs)
    return rg, p


# ----------------------------------------------------------------------------
# Solusi analitik
# ----------------------------------------------------------------------------
def theis_drawdown(r, t_day, q_stbd, k, h, mu, phi, ct, B=1.0):
    from scipy.special import exp1
    x = 948.0 * phi * mu * ct * np.asarray(r) ** 2 / (k * 24.0 * t_day)
    return 70.6 * q_stbd * B * mu / (k * h) * exp1(x)


def thiem_drawdown(r, re, q_stbd, k, h, mu, B=1.0):
    return 141.2 * q_stbd * B * mu / (k * h) * np.log(re / np.asarray(r))
