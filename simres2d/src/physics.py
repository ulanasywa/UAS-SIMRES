"""M4, M9-M11, M13-M14: properti batuan, flux antarblok, sumur, residual 3 fasa.

Semua properti dan flux dievaluasi pada level waktu n+1 (fully implicit).
Gravity dan tekanan kapiler diabaikan: p_o = p_w = p_g = p, delta Phi = delta p.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from .config import Config, PVTTable, RelPermTables
from .grid import Grid

ALPHA_C = 5.615        # ft3/rb
BETA_C = 0.001127      # rb.cP/(hari.psi.mD.ft)


# ----------------------------------------------------------------------------
# State helpers
# ----------------------------------------------------------------------------
def pack_state(p, sw, sg) -> np.ndarray:
    n = np.size(p)
    x = np.empty(3 * n, dtype=float)
    x[0::3] = p
    x[1::3] = sw
    x[2::3] = sg
    return x


def unpack_state(x) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    x = np.asarray(x, dtype=float)
    return x[0::3].copy(), x[1::3].copy(), x[2::3].copy()


def oil_saturation(sw, sg) -> np.ndarray:
    return 1.0 - sw - sg


# ----------------------------------------------------------------------------
# Model
# ----------------------------------------------------------------------------
@dataclass
class Model:
    cfg: Config
    grid: Grid
    pvt: PVTTable
    relperm: RelPermTables

    def __post_init__(self) -> None:
        self.n = self.grid.n
        self.vb = self.cfg.dx_ft * self.cfg.dy_ft * self.cfg.h_ft
        self.well = self.grid.well_block
        self._build_boundary()

    # -- M4 ------------------------------------------------------------------
    def pore_volume(self, p: np.ndarray) -> np.ndarray:
        p = np.asarray(p, dtype=float)
        phi = self.cfg.phi_ref * np.exp(self.cfg.cr_psi_inv * (p - self.cfg.p_ref_psia))
        return self.vb * phi / ALPHA_C

    # -- M5/M6 ---------------------------------------------------------------
    def fluid(self, p: np.ndarray) -> dict[str, np.ndarray]:
        return self.pvt.eval(p)

    # -- M7 ------------------------------------------------------------------
    def relperm_eval(self, sw: np.ndarray, sg: np.ndarray) -> dict[str, np.ndarray]:
        return self.relperm.eval(sw, sg)

    # -- M3 boundary ---------------------------------------------------------
    def _build_boundary(self) -> None:
        self.bc_cells = np.empty(0, dtype=np.int64)
        self.bc_area = np.empty(0, dtype=float)
        self.bc_dist = np.empty(0, dtype=float)
        self.bc_trans = np.empty(0, dtype=float)
        if self.cfg.bc_type != "constant_pressure":
            self.bc_lam_o = self.bc_lam_w = self.bc_lam_g = 0.0
            self.bc_rso = 0.0
            return

        cells, areas, dists = [], [], []
        cells += [g for g in range(self.n) if g % self.cfg.nx == 0]
        areas += [self.cfg.dy_ft * self.cfg.h_ft] * len(cells)
        dists += [self.cfg.dx_ft / 2.0] * len(cells)
        east = [g for g in range(self.n) if g % self.cfg.nx == self.cfg.nx - 1]
        cells += east
        areas += [self.cfg.dy_ft * self.cfg.h_ft] * len(east)
        dists += [self.cfg.dx_ft / 2.0] * len(east)
        south = list(range(self.cfg.nx))
        cells += south
        areas += [self.cfg.dx_ft * self.cfg.h_ft] * len(south)
        dists += [self.cfg.dy_ft / 2.0] * len(south)
        north = [g for g in range(self.n - self.cfg.nx, self.n)]
        cells += north
        areas += [self.cfg.dx_ft * self.cfg.h_ft] * len(north)
        dists += [self.cfg.dy_ft / 2.0] * len(north)

        self.bc_cells = np.asarray(cells, dtype=np.int64)
        self.bc_area = np.asarray(areas, dtype=float)
        self.bc_dist = np.asarray(dists, dtype=float)
        k = 0.5 * (self.cfg.kx_md + self.cfg.ky_md)
        self.bc_trans = BETA_C * k * self.bc_area / self.bc_dist

        fluid = self.pvt.eval_scalar(self.cfg.p_bc_psia)
        kr = self.relperm.eval(np.array([self.cfg.sw_bc]),
                               np.array([self.cfg.sg_bc]))
        self.bc_lam_o = float(kr["kro"][0] / (fluid["muo"] * fluid["Bo"]))
        self.bc_lam_w = float(kr["krw"][0] / (fluid["muw"] * fluid["Bw"]))
        self.bc_lam_g = float(kr["krg"][0] / (fluid["mug"] * fluid["Bg"]))
        self.bc_rso = float(fluid["Rso"])

    # -- M11 -----------------------------------------------------------------
    def initial_state(self) -> np.ndarray:
        n = self.n
        p = np.full(n, self.cfg.p0_psia)
        sw = np.full(n, self.cfg.sw0)
        sg = np.full(n, self.cfg.sg0)
        return pack_state(p, sw, sg)

    def inventory(self, p, sw, sg) -> dict[str, np.ndarray]:
        """A_o, A_w [STB]; A_g [scf] (gas bebas + gas terlarut)."""
        so = oil_saturation(sw, sg)
        pv = self.pore_volume(p)
        fl = self.fluid(p)
        ao = pv * so / fl["Bo"]
        aw = pv * sw / fl["Bw"]
        ag = pv * (sg / fl["Bg"] + fl["Rso"] * so / fl["Bo"])
        return {"o": ao, "w": aw, "g": ag, "pv": pv, **fl}

    def initial_inventory(self, x0: np.ndarray) -> dict[str, float]:
        p, sw, sg = unpack_state(x0)
        inv = self.inventory(p, sw, sg)
        return {k: float(np.sum(inv[k])) for k in ("o", "w", "g")}

    # -- M10 -----------------------------------------------------------------
    def well_rates(self, p) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
        qo = np.zeros(self.n)
        qw = np.zeros(self.n)
        qg = np.zeros(self.n)
        rso_w = self.pvt.eval_scalar(float(p[self.well]))["Rso"]
        qo[self.well] = self.cfg.q_o_stbd
        qw[self.well] = 0.0
        qg[self.well] = rso_w * self.cfg.q_o_stbd
        return qo, qw, qg

    # -- M9 ------------------------------------------------------------------
    def face_fluxes(self, p, sw, sg) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
        fl = self.fluid(p)
        kr = self.relperm_eval(sw, sg)
        lam_o = kr["kro"] / (fl["muo"] * fl["Bo"])
        lam_w = kr["krw"] / (fl["muw"] * fl["Bw"])
        lam_g = kr["krg"] / (fl["mug"] * fl["Bg"])

        a, b = self.grid.e_a, self.grid.e_b
        dp = p[a] - p[b]
        up = np.where(dp > 0.0, a, b)
        t = self.grid.trans

        fo = t * lam_o[up] * dp
        fw = t * lam_w[up] * dp
        fg_free = t * lam_g[up] * dp
        fg = fg_free + fl["Rso"][up] * fo
        return fo, fw, fg

    def boundary_fluxes(self, p, sw, sg) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
        """Flux dari ghost cell tekanan konstan menuju sel batas (positif masuk)."""
        if self.bc_cells.size == 0:
            z = np.zeros(0)
            return z, z, z
        pc = p[self.bc_cells]
        dp = self.cfg.p_bc_psia - pc
        fo = self.bc_trans * self.bc_lam_o * dp
        fw = self.bc_trans * self.bc_lam_w * dp
        fg = self.bc_trans * self.bc_lam_g * dp + self.bc_rso * fo
        return fo, fw, fg

    # -- M13/M14 -------------------------------------------------------------
    def residual(self, x: np.ndarray, xn: np.ndarray, dt: float,
                 an: dict | None = None) -> np.ndarray:
        p, sw, sg = unpack_state(x)
        if an is None:
            pn, swn, sgn = unpack_state(xn)
            an = self.inventory(pn, swn, sgn)

        inv = self.inventory(p, sw, sg)
        qo, qw, qg = self.well_rates(p)

        fo, fw, fg = self.face_fluxes(p, sw, sg)
        a, b = self.grid.e_a, self.grid.e_b

        n = self.n
        r_o = np.zeros(n)
        r_w = np.zeros(n)
        r_g = np.zeros(n)

        # Flux a->b mengurangi inventori a, menambah inventori b.
        np.add.at(r_o, a, -fo)
        np.add.at(r_o, b, fo)
        np.add.at(r_w, a, -fw)
        np.add.at(r_w, b, fw)
        np.add.at(r_g, a, -fg)
        np.add.at(r_g, b, fg)

        # Batas tekanan konstan (bila dipakai)
        if self.bc_cells.size:
            bfo, bfw, bfg = self.boundary_fluxes(p, sw, sg)
            np.add.at(r_o, self.bc_cells, bfo)
            np.add.at(r_w, self.bc_cells, bfw)
            np.add.at(r_g, self.bc_cells, bfg)

        r_o += qo - (inv["o"] - an["o"]) / dt
        r_w += qw - (inv["w"] - an["w"]) / dt
        r_g += qg - (inv["g"] - an["g"]) / dt

        r = np.empty(3 * n)
        r[0::3] = r_o
        r[1::3] = r_w
        r[2::3] = r_g
        return r

    # -- M17 -----------------------------------------------------------------
    def residual_scale(self, an: dict, dt: float) -> np.ndarray:
        """d_{alpha,i} = max(|A^n|/dt, floor); floor 1 STB/hari atau 1 scf/hari."""
        d = np.empty(3 * self.n)
        d[0::3] = np.maximum(np.abs(an["o"]) / dt, 1.0)
        d[1::3] = np.maximum(np.abs(an["w"]) / dt, 1.0)
        d[2::3] = np.maximum(np.abs(an["g"]) / dt, 1.0)
        return d

    # -- util ----------------------------------------------------------------
    def physical(self, x: np.ndarray, tol: float = 1e-10) -> bool:
        p, sw, sg = unpack_state(x)
        so = 1.0 - sw - sg
        ok = (
            np.all(np.isfinite(x))
            and np.all(sw >= -tol) and np.all(sg >= -tol) and np.all(so >= -tol)
            and np.all(sw <= 1.0 + tol) and np.all(sg <= 1.0 + tol)
            and np.all(p >= self.pvt.p_min) and np.all(p <= self.pvt.p_max)
        )
        return bool(ok)

    def rates_components(self, x: np.ndarray) -> tuple[float, float, float]:
        """Laju komponen total reservoir (oil STB/hari, water STB/hari, gas scf/hari)."""
        p, sw, sg = unpack_state(x)
        qo, qw, qg = self.well_rates(p)
        return float(np.sum(qo)), float(np.sum(qw)), float(np.sum(qg))
