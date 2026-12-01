"""M2, M3, M8: grid 2D satu lapisan, konektivitas lima titik, transmissibility."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from .config import Config, InputError


@dataclass
class Grid:
    nx: int
    ny: int
    dx: float
    dy: float
    h: float
    n: int
    # edge arrays: edge k menghubungkan a[k] -> b[k] (a < b)
    e_a: np.ndarray
    e_b: np.ndarray
    e_area: np.ndarray      # ft2
    e_dist: np.ndarray      # ft
    e_dir: np.ndarray       # 0 = x, 1 = y
    trans: np.ndarray       # rb.cP/(hari.psi)
    neighbors: list[np.ndarray]
    well_block: int

    @property
    def n_edges(self) -> int:
        return int(self.e_a.size)

    def reshape(self, arr: np.ndarray) -> np.ndarray:
        """Vektor blok (b = i + nx*j) -> matriks (ny, nx)."""
        return np.asarray(arr).reshape(self.ny, self.nx)

    def index(self, i: int, j: int) -> int:
        """Indeks 0-based blok (i, j)."""
        return (i - 1) + self.nx * (j - 1)


def build_grid(cfg: Config) -> Grid:
    nx, ny = cfg.nx, cfg.ny
    n = nx * ny
    if cfg.h_ft <= 0:
        raise InputError("Ketebalan reservoir harus positif.")

    a_list, b_list, area_list, dist_list, dir_list = [], [], [], [], []

    # Koneksi arah x (barat-timur)
    for j in range(1, ny + 1):
        for i in range(1, nx):
            a = (i - 1) + nx * (j - 1)
            b = i + nx * (j - 1)
            a_list.append(a)
            b_list.append(b)
            area_list.append(cfg.dy_ft * cfg.h_ft)
            dist_list.append(cfg.dx_ft)
            dir_list.append(0)
    # Koneksi arah y (selatan-utara)
    for j in range(1, ny):
        for i in range(1, nx + 1):
            a = (i - 1) + nx * (j - 1)
            b = (i - 1) + nx * j
            a_list.append(a)
            b_list.append(b)
            area_list.append(cfg.dx_ft * cfg.h_ft)
            dist_list.append(cfg.dy_ft)
            dir_list.append(1)

    e_a = np.asarray(a_list, dtype=np.int64)
    e_b = np.asarray(b_list, dtype=np.int64)
    e_area = np.asarray(area_list, dtype=float)
    e_dist = np.asarray(dist_list, dtype=float)
    e_dir = np.asarray(dir_list, dtype=np.int64)

    k_dir = np.where(e_dir == 0, cfg.kx_md, cfg.ky_md)
    # Untuk grid homogen, permeabilitas harmonik antarblok = k blok.
    trans = 0.001127 * k_dir * e_area / e_dist

    neighbors: list[list[int]] = [[] for _ in range(n)]
    for a, b in zip(e_a, e_b):
        neighbors[a].append(int(b))
        neighbors[b].append(int(a))
    neighbors_arr = [np.asarray(sorted(v), dtype=np.int64) for v in neighbors]

    return Grid(nx, ny, cfg.dx_ft, cfg.dy_ft, cfg.h_ft, n,
                e_a, e_b, e_area, e_dist, e_dir, trans,
                neighbors_arr, cfg.well_block)


def check_edge_count(grid: Grid, cfg: Config) -> None:
    expected = (cfg.nx - 1) * cfg.ny + cfg.nx * (cfg.ny - 1)
    if grid.n_edges != expected:
        raise InputError(f"Jumlah edge {grid.n_edges} != {expected}.")
