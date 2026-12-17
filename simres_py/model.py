"""Grid dan Model: properti sel, relperm, sumur, residual, dan Jacobian numerik berwarna.

Padanan struct `Grid` dan `Model` di sim.rs. Variabel unknown per sel disusun berurutan
x = [p0, Sw0, X0, p1, Sw1, X1, ...], sel (i, j) bernomor i + nx*j.

Variabel ketiga X bergantung pada fasa sel (primary variable switching, array `sat` bertipe bool):
  - saturated   (sat = True):  X = Sg, properti oil dari tabel saturated terhadap p;
  - undersaturated (sat = False): X = Rso (scf/STB), Sg = 0, Bo(p) = Bo(Pb_sel) exp[-c_o (p - Pb_sel)],
    Pb_sel = tekanan tempat tabel saturated memberi Rso = X, mu_o = mu_o(Pb_sel).
Kedua formulasi bernilai sama di batas (Sg = 0, Rso = Rso(p)), jadi sel bisa berpindah fasa tanpa lompatan.
"""
from __future__ import annotations

import math
from typing import Optional

import numpy as np

from .band import BandMatrix
from .params import SimParams, extra_well_cfgs
from .tables import ALPHA_C, BETA_C, TINY, Props, Tables, interp

Inventory = tuple[np.ndarray, np.ndarray, np.ndarray]


# Parameter Corey (sama dengan RelPerm di notebook): Swc, Sorw, Sorg, Sgc, titik ujung kr, eksponen.
COREY = dict(swc=0.20, sorw=0.20, sorg=0.10, sgc=0.05, krw0=0.5, kro0=1.0, krg0=0.8,
             nw=2.0, no=2.0, ng=2.0, nog=2.0)


def _stone2(krow, krw, krog, krg, kcw):
    """Stone II: kro = kcw [ (krow/kcw + krw)(krog/kcw + krg) - (krw + krg) ], dipotong ke [0, kcw]."""
    kcw = max(kcw, 1.0e-12)
    kro = kcw * ((krow / kcw + krw) * (krog / kcw + krg) - (krw + krg))
    return np.clip(kro, 0.0, kcw), np.clip(krw, 0.0, 1.0), np.clip(krg, 0.0, 1.0)


def _clamp(v: int, lo: int, hi: int) -> int:
    return max(lo, min(hi, v))


class Grid:
    """Konektivitas, transmisibilitas, dan indeks sumur (Grid::new)."""

    def __init__(self, cfg: SimParams):
        nx, ny = cfg.nx, cfg.ny
        n = nx * ny
        ea: list[int] = []
        eb: list[int] = []
        trans: list[float] = []

        # koneksi arah x: sel kiri dan sel kanan
        for j in range(ny):
            for i in range(1, nx):
                ea.append((i - 1) + nx * j)
                eb.append(i + nx * j)
                trans.append(BETA_C * cfg.k_md * (cfg.dy_ft * cfg.h_ft) / cfg.dx_ft)
        # koneksi arah y: sel bawah dan sel atas
        for j in range(1, ny):
            for i in range(nx):
                ea.append(i + nx * (j - 1))
                eb.append(i + nx * j)
                trans.append(BETA_C * cfg.k_md * (cfg.dx_ft * cfg.h_ft) / cfg.dy_ft)

        neighbors: list[list[int]] = [[] for _ in range(n)]
        for a, b in zip(ea, eb):
            neighbors[a].append(b)
            neighbors[b].append(a)
        for v in neighbors:
            v.sort()  # urutkan agar pola deterministik

        self.nx = nx
        self.ny = ny
        self.n = n
        self.lx = nx * cfg.dx_ft  # panjang domain (ft), hanya ringkasan
        self.ly = ny * cfg.dy_ft
        self.ea = np.array(ea, dtype=np.intp)
        self.eb = np.array(eb, dtype=np.intp)
        self.trans = np.array(trans, dtype=float)
        self.neighbors = neighbors
        self.well = (_clamp(cfg.well_i, 1, nx) - 1) + nx * (_clamp(cfg.well_j, 1, ny) - 1)
        # sumur ke-3 dst: (blok, tipe, laju, kontrol, BHP)
        self.extra = [
            ((_clamp(w["i"], 1, nx) - 1) + nx * (_clamp(w["j"], 1, ny) - 1), w["type"], w["rate"], w["control"], w["bhp_psia"])
            for w in extra_well_cfgs(cfg)
        ]
        self.well2: Optional[int] = (
            (_clamp(cfg.well2_i, 1, nx) - 1) + nx * (_clamp(cfg.well2_j, 1, ny) - 1)
            if cfg.well2_enabled
            else None
        )


def _seq_sum(a: np.ndarray) -> float:
    """Jumlah berurutan dari kiri ke kanan, seperti `iter().sum()` di Rust (bukan pairwise)."""
    return float(np.cumsum(a)[-1]) if len(a) else 0.0


class Model:
    def __init__(self, cfg: SimParams, tables: Tables):
        self.cfg = cfg
        self.tables = tables
        self.grid = Grid(cfg)
        self.vb = cfg.dx_ft * cfg.dy_ft * cfg.h_ft
        # interleaved edge update, dipakai residual() agar urutan penjumlahan sama dengan Rust
        self._edge_idx = np.stack([self.grid.ea, self.grid.eb], axis=1).ravel()
        # baris Jacobian yang terpengaruh bila unknown blok b diganggu: blok b dan tetangganya
        self._rows_of_block = []
        for b in range(self.grid.n):
            heads = [b] + self.grid.neighbors[b]
            self._rows_of_block.append(
                np.array([3 * h + ph for h in heads for ph in range(3)], dtype=np.intp)
            )

    # ------------------------------------------------------------ sifat batuan
    def pv(self, p):
        """Volume pori (rb): Vp(p) = Vb * phi_ref * [1 + cf (p - p_ref)] / alpha_c (kompresibilitas linear)."""
        cfg = self.cfg
        phi = cfg.phi_ref * (1.0 + cfg.cr_psi_inv * (p - cfg.p_ref_psia))
        return self.vb * phi / ALPHA_C

    def relperm(self, sw, sg):
        if self.cfg.relperm_mode == "corey":
            return self.relperm_corey(sw, sg)
        return self.relperm_table(sw, sg)

    def relperm_table(self, sw, sg):
        """Tabel SWOF/SGOF digabung dengan Stone II (kro_cw = krow pada Sw terkecil tabel)."""
        t = self.tables
        krow = interp(t.sw, t.krow, sw)
        krw = interp(t.sw, t.krw, sw)
        krog = interp(t.sg, t.krog, sg)
        krg = interp(t.sg, t.krg, sg)
        return _stone2(krow, krw, krog, krg, float(t.krow[0]))

    @staticmethod
    def relperm_corey(sw, sg):
        """Corey (parameter notebook, lihat COREY) dan minyak tiga fasa Stone II."""
        c = COREY
        frac = lambda num, den: np.clip(num / den, 0.0, 1.0)  # noqa: E731
        sw = np.asarray(sw, dtype=float)
        sg = np.asarray(sg, dtype=float)
        krw = c["krw0"] * frac(sw - c["swc"], 1.0 - c["swc"] - c["sorw"]) ** c["nw"]
        krow = c["kro0"] * frac(1.0 - sw - c["sorw"], 1.0 - c["swc"] - c["sorw"]) ** c["no"]
        krg = c["krg0"] * frac(sg - c["sgc"], 1.0 - c["swc"] - c["sorg"] - c["sgc"]) ** c["ng"]
        krog = c["kro0"] * frac(1.0 - sg - c["swc"] - c["sorg"], 1.0 - c["swc"] - c["sorg"]) ** c["nog"]
        return _stone2(krow, krw, krog, krg, c["kro0"])

    # ------------------------------------------------------ fasa sel dan properti
    @staticmethod
    def sg_of(x: np.ndarray, sat: np.ndarray) -> np.ndarray:
        """Saturasi gas bebas tiap sel: X bila saturated, 0 bila undersaturated."""
        return np.where(sat, x[2::3], 0.0)

    def rs_of(self, x: np.ndarray, sat: np.ndarray) -> np.ndarray:
        """Rso tiap sel (scf/STB): X bila undersaturated, Rso(p) tabel bila saturated."""
        return np.where(sat, self.tables.rs_sat(x[0::3]), x[2::3])

    def fluid(self, x: np.ndarray, sat: np.ndarray):
        """(p, Sw, Sg, Props) tiap sel, dengan properti oil dan air sesuai fasa sel."""
        cfg = self.cfg
        t = self.tables
        p, sw = x[0::3], x[1::3]
        sg = np.where(sat, x[2::3], 0.0)
        f = t.props(p)

        # air: Bw mengikuti tabel sampai Pb, di atas Pb mengembang menurut c_w
        pb = cfg.pb_psia
        bw = np.where(p > pb, float(t.props(pb).bw) * np.exp(-cfg.cw_psi_inv * (p - pb)), f.bw)

        if sat.all():
            return p, sw, sg, f._replace(bw=bw)

        # oil undersaturated: Pb_sel dari Rso terlarut (X), Bo mengembang menurut c_o, mu_o tetap di Pb_sel
        pbc = t.p_of_rs(x[2::3])
        bo_u = interp(t.p, t.bo, pbc) * np.exp(-cfg.co_psi_inv * (p - pbc))
        muo_u = interp(t.p, t.muo, pbc)
        return p, sw, sg, Props(
            bo=np.where(sat, f.bo, bo_u), bw=bw, bg=f.bg,
            muo=np.where(sat, f.muo, muo_u), muw=f.muw, mug=f.mug,
            rso=np.where(sat, f.rso, x[2::3]),
        )

    # ---------------------------------------------------------- inventaris, awal
    def inventory(self, x: np.ndarray, sat: np.ndarray) -> Inventory:
        """Oil (STB), air (STB), dan gas total (scf, bebas + terlarut) tiap sel."""
        p, sw, sg, f = self.fluid(x, sat)
        so = 1.0 - sw - sg
        pv = self.pv(p)
        ao = pv * so / f.bo
        aw = pv * sw / f.bw
        ag = pv * (sg / f.bg + f.rso * so / f.bo)
        return ao, aw, ag

    def initial_undersat(self) -> bool:
        """p0 > Pb: oil belum jenuh gas, semua sel mulai undersaturated dan Sg0 diabaikan. p0 <= Pb: saturated dengan Sg0."""
        return self.cfg.p0_psia > self.cfg.pb_psia

    def initial_state(self) -> tuple[np.ndarray, np.ndarray]:
        n = self.grid.n
        x = np.zeros(3 * n)
        x[0::3] = self.cfg.p0_psia
        x[1::3] = self.cfg.sw0
        if self.initial_undersat():
            sat = np.zeros(n, dtype=bool)
            x[2::3] = float(self.tables.rs_sat(self.cfg.pb_psia))  # gas terlarut penuh di Pb
        else:
            sat = np.ones(n, dtype=bool)
            x[2::3] = self.cfg.sg0
        return x, sat

    # -------------------------------------------------------------------- sumur
    def well_index(self) -> float:
        """Indeks sumur Peaceman: WI = 2 pi beta_c k h / (ln(r0/rw) + s), r0 = 0,14 sqrt(dx^2 + dy^2)."""
        c = self.cfg
        r0 = 0.14 * math.hypot(c.dx_ft, c.dy_ft)
        rw = max(c.well_rw_ft, 1.0e-3)
        return 2.0 * math.pi * BETA_C * c.k_md * c.h_ft / (math.log(r0 / rw) + c.well_skin)

    def well_rates(self, x: np.ndarray, sat: np.ndarray) -> Inventory:
        """Laju sumur per blok. Produksi bertanda negatif, injeksi positif (simple flowrate / BHP)."""
        c = self.cfg
        n = self.grid.n
        p, sw, sg, f = self.fluid(x, sat)
        kro_v, krw_v, krg_v = self.relperm(sw, sg)
        krg_v = np.where(sat, krg_v, 0.0)  # tanpa gas bebas di sel undersaturated
        qo = np.zeros(n)
        qw = np.zeros(n)
        qg = np.zeros(n)

        wells = [(self.grid.well, c.well_type, c.well_rate, c.well_control, c.well_bhp_psia)]
        if self.grid.well2 is not None:
            wells.append((self.grid.well2, c.well2_type, c.well2_rate, c.well2_control, c.well2_bhp_psia))
        wells.extend(self.grid.extra)

        for w, wtype, rate, control, bhp in wells:
            fl = Props(*(float(v[w]) for v in f))
            kro, krw, krg = float(kro_v[w]), float(krw_v[w]), float(krg_v[w])
            lam_o = kro / (fl.muo * fl.bo)
            lam_w = krw / (fl.muw * fl.bw)
            lam_g = krg / (fl.mug * fl.bg)
            if control == "bhp":
                dp = bhp - p[w]
                wi = self.well_index()
                if wtype == "water_injector":
                    qw[w] += max(wi * lam_w * dp, 0.0)
                elif wtype == "gas_injector":
                    qg[w] += max(wi * lam_g * dp, 0.0)
                else:
                    # produsen BHP: q = WI M (p - pwf), qg = gas bebas + Rso qo (tanda negatif = keluar)
                    q_o = wi * lam_o * dp
                    qo[w] += q_o
                    qw[w] += wi * lam_w * dp
                    qg[w] += wi * lam_g * dp + fl.rso * q_o
            else:
                rate = max(rate, 0.0)
                if wtype == "water_injector":
                    qw[w] += rate
                elif wtype == "gas_injector":
                    qg[w] += rate
                else:
                    # produsen laju minyak: air dan gas bebas mengikuti rasio mobilitas, gas total + Rso qo
                    q = -rate
                    qo[w] += q
                    if lam_o > TINY:
                        qw[w] += q * lam_w / lam_o
                        qg[w] += q * lam_g / lam_o
                    qg[w] += fl.rso * q
        return qo, qw, qg

    # ------------------------------------------------------------ persamaan sistem
    def residual(self, x: np.ndarray, sat: np.ndarray, an: Inventory, dt: float) -> np.ndarray:
        """Residual 3N: fluks antarsel (upstream) + sumur - akumulasi (backward Euler)."""
        n = self.grid.n
        p, sw, sg, f = self.fluid(x, sat)

        so = 1.0 - sw - sg
        pv = self.pv(p)
        kro, krw, krg = self.relperm(sw, sg)
        krg = np.where(sat, krg, 0.0)  # tanpa gas bebas di sel undersaturated
        ao = pv * so / f.bo
        aw = pv * sw / f.bw
        ag = pv * (sg / f.bg + f.rso * so / f.bo)
        lam_o = kro / (f.muo * f.bo)
        lam_w = krw / (f.muw * f.bw)
        lam_g = krg / (f.mug * f.bg)
        rso = f.rso

        r = np.zeros(3 * n)
        ea, eb = self.grid.ea, self.grid.eb
        if len(ea):
            dp = p[ea] - p[eb]
            up = np.where(dp >= 0.0, ea, eb)  # sel hulu (dp = 0: sel pertama, sama dengan notebook)
            t = self.grid.trans
            fo = t * lam_o[up] * dp
            fw = t * lam_w[up] * dp
            fg = t * lam_g[up] * dp + rso[up] * fo
            # np.add.at menerapkan pembaruan berurutan; indeks diselingi (a, b) per koneksi
            # supaya urutan penjumlahan tiap sel sama dengan loop `for e` di Rust.
            for comp, flux in ((0, fo), (1, fw), (2, fg)):
                vals = np.stack([-flux, flux], axis=1).ravel()
                np.add.at(r, 3 * self._edge_idx + comp, vals)

        qo_v, qw_v, qg_v = self.well_rates(x, sat)
        r[0::3] += qo_v - (ao - an[0]) / dt
        r[1::3] += qw_v - (aw - an[1]) / dt
        r[2::3] += qg_v - (ag - an[2]) / dt
        return r

    def resid_error(self, r: np.ndarray, x: np.ndarray, sat: np.ndarray, dt: float) -> float:
        """Galat residual tak berdimensi (MaxResidErr): max dt |R_p| B_p / Vp di semua sel dan fasa."""
        p, _, _, f = self.fluid(x, sat)
        vp = self.pv(p)
        e = np.maximum.reduce([
            np.abs(r[0::3]) * f.bo, np.abs(r[1::3]) * f.bw, np.abs(r[2::3]) * f.bg,
        ])
        return float(np.max(e * dt / vp)) if len(e) else 0.0

    def resid_cells(self, r: np.ndarray, x: np.ndarray, sat: np.ndarray, dt: float) -> np.ndarray:
        """Residual tak berdimensi dt |R| B / Vp per sel dan fasa, bentuk (n, 3) = [oil, air, gas]. Maks seluruhnya = resid_error."""
        p, _, _, f = self.fluid(x, sat)
        vp = self.pv(p)
        return np.stack([
            np.abs(r[0::3]) * f.bo * dt / vp, np.abs(r[1::3]) * f.bw * dt / vp, np.abs(r[2::3]) * f.bg * dt / vp,
        ], axis=1)

    # ------------------------------------------------------------------- Jacobian
    def jacobian(self, x: np.ndarray, sat: np.ndarray, an: Inventory, dt: float, r0: np.ndarray) -> BandMatrix:
        """Jacobian numerik dengan pewarnaan graf.

        Perturbasi maju per unknown, nilai sama dengan notebook (dp = 1e-4 max(|p|, 1) psi, dS = 1e-6);
        unknown Rso sel undersaturated (skala ratusan scf/STB) diganggu secara relatif seperti tekanan;
        pewarnaan hanya mempercepat, tiap kolom tetap memakai perturbasi dan baris miliknya sendiri.

        Dua unknown tidak boleh diwarnai sama bila bloknya sama atau bertetangga, karena keduanya
        memengaruhi residual blok yang sama. Blok diberi warna (i mod 3, j mod 3) sehingga blok
        sewarna berjarak minimal 3, lalu tiap fasa (p, Sw, Sg) memakai warna terpisah: 27 warna.
        Satu evaluasi residual terganggu menghitung semua kolom sewarna sekaligus.
        """
        cfg = self.cfg
        n = self.grid.n
        nx = self.grid.nx
        dim = 3 * n
        m = 3 * nx + 2
        jm = BandMatrix.zeros(dim, m)

        cols_by_color: list[list[int]] = [[] for _ in range(27)]
        for b in range(n):
            ci = b % nx
            cj = b // nx
            block_color = (ci % 3) + 3 * (cj % 3)
            for comp in range(3):
                cols_by_color[3 * block_color + comp].append(3 * b + comp)

        for cols in cols_by_color:
            if not cols:
                continue
            xp = x.copy()
            eps_list = []
            for col in cols:
                # beda maju (Workflow 4a): dp = fd_dp * max(|p|, p_min), dS = fd_ds
                if col % 3 == 0:
                    eps = max(cfg.perturb_dp_rel * abs(x[col]), cfg.perturb_dp_min_psia)
                elif col % 3 == 2 and not sat[col // 3]:
                    eps = cfg.perturb_dp_rel * max(abs(x[col]), 1.0)
                else:
                    eps = cfg.perturb_ds
                xp[col] += eps
                eps_list.append(eps)
            rp = self.residual(xp, sat, an, dt)
            for col, eps in zip(cols, eps_list):
                rows = self._rows_of_block[col // 3]
                jm.set_column(rows, col, (rp[rows] - r0[rows]) / eps)
        return jm
