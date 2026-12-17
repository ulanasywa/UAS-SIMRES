"""Solver linear iteratif untuk Jacobian banded: GMRES(restart) dan BiCGSTAB, preconditioner ILU(0) blok 3x3.

Dipakai `newton_step` bila `cfg.linear_solver` bukan "direct". Preconditioner dipasang di sisi
kanan, jadi residual yang diuji terhadap toleransi adalah residual sebenarnya ||b - A x|| / ||b||.
Solver langsung (banded LU) tetap di `band.py`.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Optional

import numpy as np

from .band import BandMatrix


@dataclass
class LinearResult:
    x: np.ndarray
    converged: bool
    iters: int
    rel_res: float


class BlockILU:
    """ILU(0) berbasis blok 3x3 (satu blok per sel: p, Sw, Sg).

    Pola dipertahankan di tingkat blok (sel dan tetangganya); di dalam blok semua elemen boleh terisi,
    dan blok diagonal dibalik penuh. ILU skalar biasa gagal di sini karena diagonal saturasi lemah.
    `solve_factored` menerapkan M^-1.
    """

    def __init__(self, a: BandMatrix):
        n = a.n
        nb = n // 3
        self.nb = nb
        self.a = a.a.copy()
        blk = self.a.reshape(nb, 3, nb, 3)
        pat = np.abs(blk).sum(axis=(1, 3)) != 0.0
        self.lower = [np.nonzero(pat[i, :i])[0] for i in range(nb)]
        self.upper = [i + 1 + np.nonzero(pat[i, i + 1 :])[0] for i in range(nb)]
        self.pat = pat
        self.dinv = np.zeros((nb, 3, 3))
        self.ok = self._factor()

    def _blk(self, i: int, j: int) -> np.ndarray:
        return self.a[3 * i : 3 * i + 3, 3 * j : 3 * j + 3]

    def _factor(self) -> bool:
        for k in range(self.nb):
            try:
                self.dinv[k] = np.linalg.inv(self._blk(k, k))
            except np.linalg.LinAlgError:
                return False
            if not np.all(np.isfinite(self.dinv[k])):
                return False
            for i in self.upper[k]:  # baris i > k yang punya blok (i, k)
                if not self.pat[i, k]:
                    continue
                lik = self._blk(i, k) @ self.dinv[k]
                self.a[3 * i : 3 * i + 3, 3 * k : 3 * k + 3] = lik
                for j in self.upper[k]:
                    if self.pat[i, j]:
                        self.a[3 * i : 3 * i + 3, 3 * j : 3 * j + 3] -= lik @ self._blk(k, j)
        return True

    def solve_factored(self, b: np.ndarray) -> np.ndarray:
        nb = self.nb
        y = np.array(b, dtype=float).reshape(nb, 3)
        for i in range(nb):  # L y = b
            for k in self.lower[i]:
                y[i] -= self._blk(i, k) @ y[k]
        x = np.zeros((nb, 3))
        for i in range(nb - 1, -1, -1):  # U x = y
            t = y[i].copy()
            for j in self.upper[i]:
                t -= self._blk(i, j) @ x[j]
            x[i] = self.dinv[i] @ t
        return x.reshape(-1)


def ilu0(a: BandMatrix) -> Optional[BlockILU]:
    """Preconditioner ILU(0) blok 3x3. Mengembalikan None bila blok diagonal singular."""
    p = BlockILU(a)
    return p if p.ok else None


def _norm(v: np.ndarray) -> float:
    return float(np.sqrt(v @ v))


def gmres(a: BandMatrix, b: np.ndarray, pre: BlockILU, tol: float, max_iter: int, restart: int) -> LinearResult:
    n = len(b)
    bn = _norm(b)
    x = np.zeros(n)
    if bn == 0.0:
        return LinearResult(x, True, 0, 0.0)
    total = 0
    restart = max(1, min(restart, n))
    while total < max_iter:
        r = b - a.matvec(x)
        beta = _norm(r)
        if beta / bn <= tol:
            break
        v = np.zeros((restart + 1, n))
        h = np.zeros((restart + 1, restart))
        cs = np.zeros(restart)
        sn = np.zeros(restart)
        g = np.zeros(restart + 1)
        g[0] = beta
        v[0] = r / beta
        used = 0
        for k in range(restart):
            z = pre.solve_factored(v[k])
            w = a.matvec(z)
            for i in range(k + 1):  # Gram-Schmidt termodifikasi
                h[i, k] = w @ v[i]
                w -= h[i, k] * v[i]
            h[k + 1, k] = _norm(w)
            if h[k + 1, k] > 1e-300:
                v[k + 1] = w / h[k + 1, k]
            for i in range(k):  # terapkan rotasi Givens sebelumnya
                t = cs[i] * h[i, k] + sn[i] * h[i + 1, k]
                h[i + 1, k] = -sn[i] * h[i, k] + cs[i] * h[i + 1, k]
                h[i, k] = t
            d = float(np.hypot(h[k, k], h[k + 1, k]))
            cs[k], sn[k] = (1.0, 0.0) if d == 0.0 else (h[k, k] / d, h[k + 1, k] / d)
            h[k, k] = cs[k] * h[k, k] + sn[k] * h[k + 1, k]
            h[k + 1, k] = 0.0
            g[k + 1] = -sn[k] * g[k]
            g[k] = cs[k] * g[k]
            total += 1
            used = k + 1
            if abs(g[k + 1]) / bn <= tol or total >= max_iter:
                break
        y = np.zeros(used)
        for i in range(used - 1, -1, -1):
            y[i] = (g[i] - h[i, i + 1 : used] @ y[i + 1 : used]) / h[i, i]
        x = x + pre.solve_factored(v[:used].T @ y)
        if not np.all(np.isfinite(x)):
            return LinearResult(x, False, total, float("nan"))
    rel = _norm(b - a.matvec(x)) / bn
    return LinearResult(x, bool(rel <= tol), total, rel)


def bicgstab(a: BandMatrix, b: np.ndarray, pre: BlockILU, tol: float, max_iter: int) -> LinearResult:
    n = len(b)
    bn = _norm(b)
    x = np.zeros(n)
    if bn == 0.0:
        return LinearResult(x, True, 0, 0.0)
    r = b.copy()
    r0 = r.copy()
    rho = alpha = omega = 1.0
    v = np.zeros(n)
    p = np.zeros(n)
    it = 0
    for it in range(1, max_iter + 1):
        rho_new = r0 @ r
        if abs(rho_new) < 1e-300 or omega == 0.0:
            break  # breakdown
        beta = (rho_new / rho) * (alpha / omega)
        p = r + beta * (p - omega * v)
        ph = pre.solve_factored(p)
        v = a.matvec(ph)
        denom = r0 @ v
        if abs(denom) < 1e-300:
            break
        alpha = rho_new / denom
        s = r - alpha * v
        if _norm(s) / bn <= tol:
            x = x + alpha * ph
            break
        sh = pre.solve_factored(s)
        t = a.matvec(sh)
        tt = t @ t
        if tt == 0.0:
            break
        omega = (t @ s) / tt
        x = x + alpha * ph + omega * sh
        r = s - omega * t
        rho = rho_new
        if _norm(r) / bn <= tol:
            break
        if not np.all(np.isfinite(x)):
            return LinearResult(x, False, it, float("nan"))
    rel = _norm(b - a.matvec(x)) / bn
    return LinearResult(x, bool(np.isfinite(rel) and rel <= tol), it, rel)


def solve_iterative(a: BandMatrix, b: np.ndarray, method: str, tol: float, max_iter: int, restart: int) -> LinearResult:
    """Selesaikan A x = b secara iteratif. `a` adalah banded matrix yang BELUM difaktorkan."""
    pre = ilu0(a)
    if pre is None:
        return LinearResult(np.zeros(len(b)), False, 0, float("inf"))
    if method == "bicgstab":
        return bicgstab(a, b, pre, tol, max_iter)
    return gmres(a, b, pre, tol, max_iter, restart)
