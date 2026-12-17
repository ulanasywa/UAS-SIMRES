"""Parameter input dan struct hasil (padanan bagian "Parameter dan hasil" di sim.rs).

Nama atribut snake_case seperti di Rust. `SimParams.from_dict` menerima JSON camelCase yang sama
dengan yang dikirim UI (`dxFt`, `wellBhpPsia`, ...) maupun snake_case.
"""
from __future__ import annotations

import re
from dataclasses import asdict, dataclass, field, fields
from typing import Any, Optional

from .tables import SimError  # noqa: F401  (diekspor ulang lewat paket)


def _to_snake(name: str) -> str:
    return re.sub(r"(?<=[a-z0-9])(?=[A-Z])", "_", name).lower()


def _to_camel(name: str) -> str:
    head, *rest = name.split("_")
    return head + "".join(w.capitalize() for w in rest)


# Nama lain yang dipakai UI TypeScript untuk field yang sama (types.ts: wellBhp, well2Bhp).
_ALIASES = {"well_bhp": "well_bhp_psia", "well2_bhp": "well2_bhp_psia", "pb": "pb_psia"}


@dataclass
class SimParams:
    nx: int = 5
    ny: int = 5
    dx_ft: float = 200.0
    dy_ft: float = 200.0
    h_ft: float = 50.0
    phi_ref: float = 0.20
    p_ref_psia: float = 3000.0
    cr_psi_inv: float = 3.0e-6
    k_md: float = 100.0
    p0_psia: float = 3000.0
    sw0: float = 0.25
    sg0: float = 0.05
    # bubble point (psia) dan kompresibilitas oil/air undersaturated (1/psi), default sheet REF xlsm.
    # p0 > Pb: semua sel mulai undersaturated (Rso = Rso(Pb)), sg0 diabaikan karena gas bebas tidak stabil di atas Pb.
    # p0 <= Pb: semua sel mulai saturated dengan sg0. Sel berpindah fasa sendiri saat p melewati Pb.
    pb_psia: float = 4014.5
    co_psi_inv: float = 1.47e-5
    cw_psi_inv: float = 3.0e-6
    q_o_stbd: float = -100.0
    well_i: int = 3
    well_j: int = 3
    well_name: str = "Sumur-1"
    well_type: str = "oil_producer"
    well_rate: float = 100.0
    well_control: str = "rate"
    well_bhp_psia: float = 2900.0
    well_rw_ft: float = 0.25
    well_skin: float = 0.0
    well2_enabled: bool = False
    well2_i: int = 2
    well2_j: int = 2
    well2_name: str = "Injektor-1"
    well2_type: str = "water_injector"
    well2_rate: float = 100.0
    well2_control: str = "rate"
    well2_bhp_psia: float = 3100.0
    # sumur ke-3 dan seterusnya: daftar dict {i, j, type, rate, control, bhpPsia, name}
    extra_wells: list = field(default_factory=list)
    relperm_mode: str = "base"
    dt_init_day: float = 0.1
    dt_min_day: float = 1.0e-4
    dt_max_day: float = 5.0
    t_end_day: float = 180.0
    f_grow: float = 1.3
    f_cut: float = 0.5
    # Newton (Workflow langkah 5 dan 6): MaxNewton, MaxResidErr, batas perubahan p/Sw/Sg per LANGKAH WAKTU
    newton_max_iter: int = 12
    tol_res: float = 1.0e-6
    dp_max_iter_psia: float = 300.0
    ds_max_iter: float = 0.1
    perturb_dp_rel: float = 1.0e-4
    perturb_dp_min_psia: float = 1.0
    perturb_ds: float = 1.0e-6
    tol_linear: float = 1.0e-10
    # solver linear: "direct" (banded LU) | "gmres" | "bicgstab" (iteratif, preconditioner ILU(0))
    linear_solver: str = "direct"
    linear_max_iter: int = 200
    linear_restart: int = 30
    # tabel opsional (None = data bawaan xlsm); tiap baris dict camelCase/snake_case
    pvt: Optional[list] = None
    swof: Optional[list] = None
    sgof: Optional[list] = None

    @classmethod
    def from_dict(cls, d: dict[str, Any]) -> "SimParams":
        names = {f.name for f in fields(cls)}
        kw: dict[str, Any] = {}
        unknown = []
        for k, v in d.items():
            sk = _to_snake(k)
            sk = _ALIASES.get(sk, sk)
            if sk in names:
                kw[sk] = v
            else:
                unknown.append(k)
        # properti yang tidak dikenal diabaikan, seperti serde di Rust
        return cls(**kw)

    def to_dict(self) -> dict[str, Any]:
        return {_to_camel(k): v for k, v in asdict(self).items()}


def extra_well_cfgs(cfg: "SimParams") -> list[dict[str, Any]]:
    """Normalisasi `extra_wells` (kunci camelCase atau snake_case) menjadi dict bernama tetap."""
    out = []
    for k, w in enumerate(cfg.extra_wells or []):
        g = lambda *keys, d=None: next((w[x] for x in keys if x in w), d)  # noqa: E731
        out.append(dict(
            i=int(g("i")), j=int(g("j")),
            type=g("type", "wellType", d="oil_producer"),
            rate=float(g("rate", d=100.0)),
            control=g("control", d="rate"),
            bhp_psia=float(g("bhpPsia", "bhp_psia", d=2900.0)),
            name=g("name", d=f"Sumur-{k + 3}"),
        ))
    return out


@dataclass
class HistRow:
    t_day: float
    dt_day: float
    newton_iter: int
    eta_r: float
    p_well: float
    p_avg: float
    p_min: float
    p_max: float
    qo_stbd: float
    qw_stbd: float
    qg_scfd: float
    np_o_stb: float
    np_w_stb: float
    np_g_scf: float
    e_o_pct: float
    e_w_pct: float
    e_g_pct: float
    n_undersat: int = 0  # jumlah sel undersaturated (tanpa gas bebas) pada waktu ini


@dataclass
class StepRow:
    step: int
    t_day: float
    dt_day: float
    accepted: bool
    newton_iter: int
    eta_r: float
    reason: str
    linear_iter: int = 0
    # waktu dinding per tahap (ms): residual, jacobian, factor, solve, check, update, log, total; kosong bila tidak diukur
    timing: dict[str, float] = field(default_factory=dict)
    # log per iterasi Newton (iter 0 = residual awal step); dipakai UI untuk grafik residual dan koreksi Newton
    iters: list["IterLog"] = field(default_factory=list)


@dataclass
class Summary:
    oip_stb: float
    wip_stb: float
    gip_scf: float
    pv0_rb: float
    accepted_steps: int
    rejected_steps: int
    mean_newton_iter: float
    max_newton_iter: int
    max_e_o_pct: float
    max_e_w_pct: float
    max_e_g_pct: float
    max_eta_r: float
    final_p_well: float
    final_p_avg: float
    final_np_o_stb: float
    final_np_g_scf: float
    total_linear_iter: int = 0
    mean_linear_iter: float = 0.0

    @property
    def rf_oil_pct(self) -> float:
        """Recovery factor oil akhir (%): Np akhir / OIP awal."""
        return 100.0 * self.final_np_o_stb / self.oip_stb if self.oip_stb else 0.0


@dataclass
class JacobianOut:
    n: int
    bandwidth: int
    nnz: int
    max_abs: float
    eta_t: float
    eta_p: float
    # entri tak nol saja (format COO): baris, kolom, nilai. Grid 25 x 25 punya 1875 unknown, bentuk padat 3,5 juta bilangan.
    rows: list[int]
    cols: list[int]
    vals: list[float]


@dataclass
class IterLog:
    iter: int
    eta_r: float
    alpha: float
    max_dp: float
    max_ds: float
    # residual tak berdimensi dt|R|B/Vp per sel dan fasa, urut [oil, air, gas] tiap sel; None bila tidak dicatat
    cells: list[float] | None = None
    # sel dengan residual terbesar (untuk grid yang terlalu besar bagi `cells`): [indeks sel, oil, air, gas],
    # urut dari yang terbesar; memuat pemuncak tiap fasa sehingga maksimum per fasa selalu lengkap
    worst: list[list[float]] | None = None
    # jumlah sel yang residual maksimumnya masih di atas toleransi pada iterasi ini
    n_over: int = 0


@dataclass
class SimResult:
    nx: int
    ny: int
    times: list[float]
    p: list[float]  # len(times) * nx * ny, snapshot berurutan
    sw: list[float]
    sg: list[float]
    history: list[HistRow]
    steps: list[StepRow]
    summary: Summary
    jacobian: Optional[JacobianOut]
    message: str
    converged: bool
    elapsed_ms: int = 0
    # total waktu (ms) per tahap selama run: residual, jacobian, factor, solve, check, update, log, record, progress, other, total
    profile: dict[str, float] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        """Bentuk JSON camelCase yang sama dengan `SimResult` Rust (bisa dibaca UI)."""

        def conv(o):
            if isinstance(o, dict):
                return {_to_camel(k): conv(v) for k, v in o.items()}
            if isinstance(o, list):
                return [conv(v) for v in o]
            return o

        return conv(asdict(self))
