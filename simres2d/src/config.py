"""M1, M5, M7: pembacaan input, validasi, tabel PVT dan permeabilitas relatif.

Set satuan lapangan yang dipakai konsisten:
  panjang ft, tekanan psia, permeabilitas mD, viskositas cP, waktu hari,
  volume reservoir rb, volume standar STB (oil/water) dan scf (gas).
"""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path
import json

import numpy as np


class InputError(ValueError):
    """Data input tidak lengkap atau tidak fisika."""


# ----------------------------------------------------------------------------
# Tabel PVT
# ----------------------------------------------------------------------------
class PVTTable:
    """Tabel black oil jenuh (saturated): Bo, Bw, Bg, mu, Rso fungsi tekanan.

    Bg pada file input ditulis dalam rcf/scf (sesuai sheet PVT xlsm) dan
    dikonversi ke rb/scf dengan alpha_c = 5.615 ft3/rb agar konsisten dengan
    suku akumulasi Vp*Sg/Bg.
    """

    FT3_PER_RB = 5.615

    def __init__(self, path: str | Path):
        path = Path(path)
        if not path.exists():
            raise InputError(f"File PVT tidak ditemukan: {path}")
        data = np.genfromtxt(path, delimiter=",", names=True, dtype=float)
        required = ["p_psia", "Bo_rb_stb", "muo_cp", "Rso_scf_stb",
                    "Bg_rcf_scf", "mug_cp", "Bw_rb_stb", "muw_cp"]
        missing = [k for k in required if k not in data.dtype.names]
        if missing:
            raise InputError(f"Kolom PVT hilang: {missing}")

        self.p = np.asarray(data["p_psia"], dtype=float)
        self.Bo = np.asarray(data["Bo_rb_stb"], dtype=float)
        self.Bw = np.asarray(data["Bw_rb_stb"], dtype=float)
        # rcf/scf -> rb/scf
        self.Bg = np.asarray(data["Bg_rcf_scf"], dtype=float) / self.FT3_PER_RB
        self.muo = np.asarray(data["muo_cp"], dtype=float)
        self.muw = np.asarray(data["muw_cp"], dtype=float)
        self.mug = np.asarray(data["mug_cp"], dtype=float)
        self.Rso = np.asarray(data["Rso_scf_stb"], dtype=float)
        self.Rsw = np.zeros_like(self.p)

        self._validate()

    def _validate(self) -> None:
        if self.p.size < 2:
            raise InputError("Tabel PVT minimal dua baris.")
        if np.any(np.diff(self.p) <= 0):
            raise InputError("Tekanan tabel PVT harus naik ketat.")
        for name in ("Bo", "Bw", "Bg", "muo", "muw", "mug"):
            arr = getattr(self, name)
            if np.any(arr <= 0) or not np.all(np.isfinite(arr)):
                raise InputError(f"Properti PVT {name} harus positif dan finite.")
        if np.any(np.diff(self.Bg) >= 0):
            raise InputError("Bg harus turun terhadap tekanan.")
        if np.any(self.Rso < 0):
            raise InputError("Rso tidak boleh negatif.")

    @property
    def p_min(self) -> float:
        return float(self.p[0])

    @property
    def p_max(self) -> float:
        return float(self.p[-1])

    def eval(self, p: np.ndarray) -> dict[str, np.ndarray]:
        """Interpolasi linear per segmen, tanpa ekstrapolasi."""
        p = np.asarray(p, dtype=float)
        if np.any(p < self.p_min - 1e-9) or np.any(p > self.p_max + 1e-9):
            raise InputError(
                f"Tekanan di luar domain tabel PVT [{self.p_min}, {self.p_max}] psia."
            )
        pc = np.clip(p, self.p_min, self.p_max)
        out = {
            "Bo": np.interp(pc, self.p, self.Bo),
            "Bw": np.interp(pc, self.p, self.Bw),
            "Bg": np.interp(pc, self.p, self.Bg),
            "muo": np.interp(pc, self.p, self.muo),
            "muw": np.interp(pc, self.p, self.muw),
            "mug": np.interp(pc, self.p, self.mug),
            "Rso": np.interp(pc, self.p, self.Rso),
        }
        return out

    def eval_scalar(self, p: float) -> dict[str, float]:
        return {k: float(v[0]) for k, v in self.eval(np.array([p], dtype=float)).items()}


# ----------------------------------------------------------------------------
# Permeabilitas relatif tiga fasa (Stone II)
# ----------------------------------------------------------------------------
class RelPermTables:
    """Tabel dua fasa SWOF dan SGOF, digabung dengan model Stone II."""

    def __init__(self, swof_path: str | Path, sgof_path: str | Path,
                 model: str = "stone2"):
        swof_path, sgof_path = Path(swof_path), Path(sgof_path)
        if not swof_path.exists():
            raise InputError(f"File SWOF tidak ditemukan: {swof_path}")
        if not sgof_path.exists():
            raise InputError(f"File SGOF tidak ditemukan: {sgof_path}")

        sw = np.genfromtxt(swof_path, delimiter=",", names=True, dtype=float)
        sg = np.genfromtxt(sgof_path, delimiter=",", names=True, dtype=float)

        self.Sw = np.asarray(sw["Sw"], dtype=float)
        self.krow = np.asarray(sw["krow"], dtype=float)
        self.krw = np.asarray(sw["krw"], dtype=float)
        self.Sg = np.asarray(sg["Sg"], dtype=float)
        self.krog = np.asarray(sg["krog"], dtype=float)
        self.krg = np.asarray(sg["krg"], dtype=float)
        self.model = model

        if np.any(np.diff(self.Sw) <= 0) or np.any(np.diff(self.Sg) <= 0):
            raise InputError("Sumbu saturasi SWOF/SGOF harus naik ketat.")
        for name, arr in (("krow", self.krow), ("krw", self.krw),
                          ("krog", self.krog), ("krg", self.krg)):
            if np.any(arr < 0) or np.any(arr > 1):
                raise InputError(f"{name} harus berada pada [0, 1].")

        # krocw = krow pada Sw = Swc (di sini Swc = 0)
        krocw = float(self.krow[0])
        if krocw <= 0:
            raise InputError("krow pada Sw = Swc harus > 0 untuk Stone II.")
        self.krocw = krocw

    def _clip(self, s: np.ndarray, lo: float, hi: float) -> np.ndarray:
        return np.clip(s, lo, hi)

    def eval(self, Sw: np.ndarray, Sg: np.ndarray) -> dict[str, np.ndarray]:
        Sw = np.asarray(Sw, dtype=float)
        Sg = np.asarray(Sg, dtype=float)
        swc = self._clip(Sw, 0.0, 1.0)
        sgc = self._clip(Sg, 0.0, 1.0)

        krow = np.interp(swc, self.Sw, self.krow)
        krw = np.interp(swc, self.Sw, self.krw)
        krog = np.interp(sgc, self.Sg, self.krog)
        krg = np.interp(sgc, self.Sg, self.krg)

        if self.model == "stone2":
            a = krow / self.krocw + krw
            b = krog / self.krocw + krg
            kro = self.krocw * (a * b - krw - krg)
        elif self.model == "stone1":
            kro = self.krow * krog / self.krocw
        else:
            raise InputError(f"Model relperm tidak dikenal: {self.model}")

        return {
            "krw": np.clip(krw, 0.0, 1.0),
            "krg": np.clip(krg, 0.0, 1.0),
            "kro": np.clip(kro, 0.0, 1.0),
        }


# ----------------------------------------------------------------------------
# Konfigurasi kasus
# ----------------------------------------------------------------------------
@dataclass
class Config:
    case_name: str
    nx: int
    ny: int
    dx_ft: float
    dy_ft: float
    h_ft: float
    phi_ref: float
    p_ref_psia: float
    cr_psi_inv: float
    kx_md: float
    ky_md: float
    p0_psia: float
    sw0: float
    sg0: float
    bc_type: str
    p_bc_psia: float
    sw_bc: float
    sg_bc: float
    well_i: int
    well_j: int
    q_o_stbd: float
    dt_init_day: float
    dt_min_day: float
    dt_max_day: float
    t_end_day: float
    f_grow: float
    f_cut: float
    newton_max_iter: int
    tol_res: float
    tol_dp_psia: float
    tol_ds: float
    dp_max_iter_psia: float
    ds_max_iter: float
    perturb_dp_rel: float
    perturb_dp_min_psia: float
    perturb_ds: float
    tol_linear: float
    tol_mb_pct: float
    relperm_model: str
    pvt_file: str
    swof_file: str
    sgof_file: str
    case_dir: Path = field(default_factory=Path)

    @property
    def so0(self) -> float:
        return 1.0 - self.sw0 - self.sg0

    @property
    def n_blocks(self) -> int:
        return self.nx * self.ny

    @property
    def n_unknown(self) -> int:
        return 3 * self.n_blocks

    @property
    def well_block(self) -> int:
        return (self.well_i - 1) + self.nx * (self.well_j - 1)


def load_case(path: str | Path) -> tuple[Config, PVTTable, RelPermTables]:
    path = Path(path)
    if not path.exists():
        raise InputError(f"File kasus tidak ditemukan: {path}")
    raw = json.loads(path.read_text(encoding="utf-8"))

    cfg = Config(**raw)
    cfg.case_dir = path.parent

    # Validasi dasar
    if cfg.nx < 1 or cfg.ny < 1:
        raise InputError("nx dan ny harus >= 1.")
    if not (1 <= cfg.well_i <= cfg.nx and 1 <= cfg.well_j <= cfg.ny):
        raise InputError("Posisi sumur di luar grid.")
    if abs(cfg.sw0 + cfg.sg0 + cfg.so0 - 1.0) > 1e-10:
        raise InputError("Saturasi awal harus memenuhi Sw + Sg + So = 1.")
    if min(cfg.sw0, cfg.sg0, cfg.so0) < 0:
        raise InputError("Saturasi awal harus >= 0.")
    if not (0.0 < cfg.phi_ref <= 1.0):
        raise InputError("Porositas harus pada (0, 1].")
    for name in ("dx_ft", "dy_ft", "h_ft", "kx_md", "ky_md",
                 "dt_init_day", "dt_max_day", "t_end_day"):
        if getattr(cfg, name) <= 0:
            raise InputError(f"{name} harus positif.")
    if cfg.dt_min_day <= 0 or cfg.dt_min_day > cfg.dt_init_day:
        raise InputError("dt_min harus > 0 dan <= dt_init.")
    if cfg.bc_type not in ("no_flow", "constant_pressure"):
        raise InputError("bc_type hanya 'no_flow' atau 'constant_pressure'.")

    pvt = PVTTable(cfg.case_dir / cfg.pvt_file)
    relperm = RelPermTables(cfg.case_dir / cfg.swof_file,
                            cfg.case_dir / cfg.sgof_file,
                            model=cfg.relperm_model)

    if not (pvt.p_min <= cfg.p0_psia <= pvt.p_max):
        raise InputError("p0 di luar domain tabel PVT.")
    if not (pvt.p_min <= cfg.p_bc_psia <= pvt.p_max):
        raise InputError("p_bc di luar domain tabel PVT.")

    return cfg, pvt, relperm
