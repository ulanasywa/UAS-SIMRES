"""Properti fluida dan batuan: konstanta xlsm, interpolasi linear, dan tabel yang bisa diganti.

Padanan bagian "Properti fluida dan batuan" dan "Tabel PVT dan kr" di sim.rs.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import NamedTuple, Sequence

import numpy as np

ALPHA_C = 5.614583  # ft3/bbl (sama dengan notebook Simulator_Reservoir_BlackOil_Mini)
BETA_C = 0.001127  # rb.cP/(hari.psi.mD.ft)
TINY = 1.0e-14

# --- data bawaan, disalin dari ressim_NewClass.xlsm (sheet PVT dan ROCK) ----------------
PVT_P = [14.7, 264.7, 514.7, 1014.7, 2014.7, 2514.7, 3014.7, 4014.7, 5014.7, 9014.7]
PVT_BO = [1.062, 1.15, 1.207, 1.295, 1.435, 1.5, 1.565, 1.695, 1.827, 2.353]
PVT_MUO = [1.04, 0.975, 0.91, 0.83, 0.695, 0.641, 0.594, 0.51, 0.449, 0.203]
PVT_RSO = [1.0, 90.5, 180.0, 371.0, 636.0, 775.0, 930.0, 1270.0, 1600.0, 2984.0]
PVT_BG_RCF = [
    0.9358295, 0.0679021, 0.0352285, 0.0179511, 0.0090626, 0.0072658, 0.0060642,
    0.00455376, 0.003644, 0.00216739,
]
PVT_BG = [v / ALPHA_C for v in PVT_BG_RCF]  # rb/scf
PVT_MUG = [0.008, 0.0096, 0.0112, 0.014, 0.0189, 0.0208, 0.0228, 0.0268, 0.0329, 0.047]
PVT_BW = [
    1.04473539, 1.043962905, 1.04319042, 1.04164545, 1.03855551, 1.03701054,
    1.03546557, 1.03237563, 1.02928569, 1.01692593,
]
MUW = 0.31
CO_REF = 1.47e-5  # kompresibilitas oil undersaturated (1/psi), sheet REF xlsm (COREF)
CW_REF = 3.0e-6  # kompresibilitas air (1/psi), sheet REF xlsm (CWREF)
PB_REF = 4014.5  # bubble point bawaan (psia), sheet REF xlsm (PB)

SWOF_SW = [0.0, 0.9999, 1.0]
SWOF_KROW = [1.0, 1.0, 0.0]
SWOF_KRW = [0.0, 0.0, 1.0]

SGOF_SG = [0.0, 0.001, 0.02, 0.05, 0.12, 0.2, 0.25, 0.3, 0.4, 0.45, 0.5, 0.6, 0.7, 0.85, 1.0]
SGOF_KROG = [1.0, 1.0, 0.997, 0.98, 0.7, 0.35, 0.2, 0.09, 0.021, 0.01, 0.001, 0.0001, 0.0, 0.0, 0.0]
SGOF_KRG = [0.0, 0.0, 0.0, 0.005, 0.025, 0.075, 0.125, 0.19, 0.41, 0.6, 0.72, 0.87, 0.94, 0.98, 1.0]


class SimError(ValueError):
    """Padanan Err(String) di Rust: input atau konfigurasi tidak valid."""


class _Loc:
    """Posisi x di dalam tabel xs: dihitung sekali, lalu dipakai ulang untuk banyak kolom ys."""

    __slots__ = ("lo", "hi", "t", "below", "above")

    def __init__(self, xs: np.ndarray, x) -> None:
        x = np.asarray(x, dtype=float)
        n = len(xs)
        lo = np.minimum(np.maximum(np.searchsorted(xs, x, side="right") - 1, 0), n - 2)
        hi = lo + 1
        self.lo = lo
        self.hi = hi
        self.t = (x - xs[lo]) / (xs[hi] - xs[lo])
        self.below = x <= xs[0]
        self.above = x >= xs[-1]


def _apply(ys: np.ndarray, loc: "_Loc"):
    y = ys[loc.lo] + loc.t * (ys[loc.hi] - ys[loc.lo])
    y = np.where(loc.below, ys[0], y)
    return np.where(loc.above, ys[-1], y)


def interp(xs: np.ndarray, ys: np.ndarray, x):
    """Interpolasi linear dengan penjepit di ujung (sama dengan `interp` di sim.rs).

    Menerima skalar maupun array. Rumus `y_lo + t * (y_hi - y_lo)` dipertahankan agar
    selisih numeriknya sama dengan Rust, bukan `np.interp`.
    """
    return _apply(ys, _Loc(xs, x))


class Props(NamedTuple):
    bo: np.ndarray
    bw: np.ndarray
    bg: np.ndarray
    muo: np.ndarray
    muw: np.ndarray
    mug: np.ndarray
    rso: np.ndarray


def _check_axis(name: str, xs: np.ndarray) -> None:
    if len(xs) < 2:
        raise SimError(f"Tabel {name} butuh minimal 2 baris")
    if not np.all(np.isfinite(xs)):
        raise SimError(f"Tabel {name} berisi nilai bukan angka")
    if np.any(np.diff(xs) <= 0):
        raise SimError(f"Kolom pertama tabel {name} harus naik tegas (tanpa duplikat)")


def _check_positive(name: str, col: str, v: np.ndarray) -> None:
    if np.any(~np.isfinite(v)) or np.any(v <= 0.0):
        raise SimError(f"{col} pada tabel {name} harus positif")


def _check_kr(name: str, col: str, v: np.ndarray) -> None:
    if np.any(~np.isfinite(v)) or np.any(v < 0.0) or np.any(v > 1.0):
        raise SimError(f"{col} pada tabel {name} harus di antara 0 dan 1")


def _col(rows: Sequence, key: str, snake: str | None = None) -> np.ndarray:
    """Ambil kolom dari daftar dict (camelCase atau snake_case) atau objek beratribut."""
    out = []
    for r in rows:
        if isinstance(r, dict):
            out.append(float(r[key] if key in r else r[snake or key]))
        else:
            out.append(float(getattr(r, snake or key)))
    return np.array(out, dtype=float)


@dataclass
class Tables:
    """Tabel PVT dan Kr yang dipakai satu kali run (padanan struct `Tables` di sim.rs)."""

    p: np.ndarray
    bo: np.ndarray
    muo: np.ndarray
    rso: np.ndarray
    bg: np.ndarray  # rb/scf
    mug: np.ndarray
    bw: np.ndarray
    muw: np.ndarray
    sw: np.ndarray
    krow: np.ndarray
    krw: np.ndarray
    sg: np.ndarray
    krog: np.ndarray
    krg: np.ndarray

    @staticmethod
    def default() -> "Tables":
        a = lambda v: np.array(v, dtype=float)  # noqa: E731
        return Tables(
            p=a(PVT_P), bo=a(PVT_BO), muo=a(PVT_MUO), rso=a(PVT_RSO), bg=a(PVT_BG),
            mug=a(PVT_MUG), bw=a(PVT_BW), muw=np.full(len(PVT_P), MUW),
            sw=a(SWOF_SW), krow=a(SWOF_KROW), krw=a(SWOF_KRW),
            sg=a(SGOF_SG), krog=a(SGOF_KROG), krg=a(SGOF_KRG),
        )

    @staticmethod
    def from_cfg(cfg) -> "Tables":
        """Tabel bawaan, ditimpa tabel dari `cfg.pvt/swof/sgof` bila ada, dengan validasi yang sama dengan Rust."""
        t = Tables.default()
        if cfg.pvt is not None:
            rows = cfg.pvt
            t.p = _col(rows, "p")
            t.bo = _col(rows, "bo")
            t.muo = _col(rows, "muo")
            t.rso = _col(rows, "rso")
            t.bg = _col(rows, "bgRcf", "bg_rcf") / ALPHA_C
            t.mug = _col(rows, "mug")
            t.bw = _col(rows, "bw")
            t.muw = _col(rows, "muw")
            _check_axis("PVT", t.p)
            if t.p[0] <= 0.0:
                raise SimError("Tekanan pada tabel PVT harus positif")
            for col, v in (("Bo", t.bo), ("μo", t.muo), ("Bg", t.bg), ("μg", t.mug), ("Bw", t.bw), ("μw", t.muw)):
                _check_positive("PVT", col, v)
            if np.any(~np.isfinite(t.rso)) or np.any(t.rso < 0.0):
                raise SimError("Rso pada tabel PVT tidak boleh negatif")
            if np.any(np.diff(t.rso) <= 0.0):
                raise SimError("Rso pada tabel PVT harus naik tegas terhadap tekanan (dipakai untuk fasa undersaturated)")
        if cfg.swof is not None:
            rows = cfg.swof
            t.sw, t.krow, t.krw = _col(rows, "sw"), _col(rows, "krow"), _col(rows, "krw")
            _check_axis("Oil-water", t.sw)
            _check_kr("Oil-water", "Krow", t.krow)
            _check_kr("Oil-water", "Krw", t.krw)
        if cfg.sgof is not None:
            rows = cfg.sgof
            t.sg, t.krog, t.krg = _col(rows, "sg"), _col(rows, "krog"), _col(rows, "krg")
            _check_axis("Gas-oil", t.sg)
            _check_kr("Gas-oil", "Krog", t.krog)
            _check_kr("Gas-oil", "Krg", t.krg)
        return t

    @property
    def p_min(self) -> float:
        return float(self.p[0])

    @property
    def p_max(self) -> float:
        return float(self.p[-1])

    def rs_sat(self, p):
        """Kelarutan gas jenuh Rso(p) dari tabel saturated (scf/STB)."""
        return interp(self.p, self.rso, p)

    def p_of_rs(self, rs):
        """Kebalikan Rso(p): tekanan bubble point sel undersaturated yang gasnya terlarut sebesar rs."""
        return interp(self.rso, self.p, rs)

    def props(self, p) -> Props:
        loc = _Loc(self.p, p)  # satu pencarian posisi untuk ketujuh kolom
        return Props(
            bo=_apply(self.bo, loc),
            bw=_apply(self.bw, loc),
            bg=_apply(self.bg, loc),
            muo=_apply(self.muo, loc),
            muw=_apply(self.muw, loc),
            mug=_apply(self.mug, loc),
            rso=_apply(self.rso, loc),
        )
