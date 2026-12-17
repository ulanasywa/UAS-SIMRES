"""Banded matrix dengan half-bandwidth m (padanan struct `BandMatrix` di sim.rs).

Jacobian grid lima titik hanya terisi di dalam band |i - j| <= m, dengan m = 3*Nx + 2. Penyimpanan
di sini berupa array padat n x n supaya operasi per baris bisa divektorkan dengan numpy, tetapi
algoritmanya tetap banded LU tanpa pivoting, persis seperti di Rust:
 - elemen di luar band tidak pernah ditulis atau dibaca (selalu nol),
 - faktorisasi O(n * m^2), bukan O(n^3).
"""
from __future__ import annotations

import numpy as np


class BandMatrix:
    def __init__(self, n: int, m: int):
        self.n = n
        self.m = m
        self.a = np.zeros((n, n), dtype=float)

    @staticmethod
    def zeros(n: int, m: int) -> "BandMatrix":
        return BandMatrix(n, m)

    def copy(self) -> "BandMatrix":
        c = BandMatrix.__new__(BandMatrix)
        c.n, c.m, c.a = self.n, self.m, self.a.copy()
        return c

    def get(self, i: int, j: int) -> float:
        if j + self.m < i or j > i + self.m:
            return 0.0
        return float(self.a[i, j])

    def set(self, i: int, j: int, v: float) -> None:
        if j + self.m >= i and j <= i + self.m:
            self.a[i, j] = v

    def set_column(self, rows: np.ndarray, col: int, values: np.ndarray) -> None:
        """Isi beberapa baris sekaligus pada satu kolom; baris di luar band diabaikan."""
        keep = (col + self.m >= rows) & (col <= rows + self.m)
        self.a[rows[keep], col] = values[keep]

    def row_abs_max(self) -> np.ndarray:
        s = np.abs(self.a).max(axis=1)
        s[s == 0.0] = 1.0
        return s

    def scale_rows(self, s: np.ndarray) -> None:
        self.a /= s[:, None]

    def factor(self) -> bool:
        """banded LU di tempat (L unit di bawah diagonal). False bila pivot nol atau tidak finite."""
        a, n, m = self.a, self.n, self.m
        for k in range(n):
            piv = a[k, k]
            if not np.isfinite(piv) or abs(piv) < 1e-14:
                return False
            imax = min(k + m + 1, n)
            if imax > k + 1:
                f = a[k + 1 : imax, k] / piv
                a[k + 1 : imax, k] = f
                a[k + 1 : imax, k + 1 : imax] -= np.outer(f, a[k, k + 1 : imax])
        return True

    def solve_factored(self, b: np.ndarray) -> np.ndarray:
        """Substitusi maju lalu mundur. Mengembalikan vektor NaN bila diagonal U hampir nol."""
        a, n, m = self.a, self.n, self.m
        y = np.array(b, dtype=float)
        for i in range(n):
            lo = max(0, i - m)
            if lo < i:
                y[i] -= a[i, lo:i] @ y[lo:i]
        x = np.zeros(n)
        for i in range(n - 1, -1, -1):
            hi = min(i + m + 1, n)
            s = a[i, i + 1 : hi] @ x[i + 1 : hi] if i + 1 < hi else 0.0
            d = a[i, i]
            if abs(d) < 1e-300:
                return np.full(n, np.nan)
            x[i] = (y[i] - s) / d
        return x

    def matvec(self, x: np.ndarray) -> np.ndarray:
        return self.a @ x

    def inf_norm(self) -> float:
        """Norma-tak-hingga: jumlah |a_ij| terbesar per baris."""
        return float(np.abs(self.a).sum(axis=1).max()) if self.n else 0.0
