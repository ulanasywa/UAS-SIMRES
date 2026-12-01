"""M19-M21: kontrol time step adaptif, perakitan riwayat, neraca massa."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import List

import numpy as np

from .newton import NewtonResult, newton_step
from .physics import Model, unpack_state


@dataclass
class StepLog:
    step: int
    t_day: float
    dt_day: float
    accepted: bool
    newton_iter: int
    eta_r: float
    reason: str
    max_dp: float = 0.0
    max_ds: float = 0.0


@dataclass
class SimResult:
    times: List[float] = field(default_factory=list)
    p: List[np.ndarray] = field(default_factory=list)
    sw: List[np.ndarray] = field(default_factory=list)
    sg: List[np.ndarray] = field(default_factory=list)
    history: List[dict] = field(default_factory=list)
    steps: List[StepLog] = field(default_factory=list)
    newton_logs: List[dict] = field(default_factory=list)
    inventory0: dict = field(default_factory=dict)
    jacobian0: object | None = None
    jacobian_state0: np.ndarray | None = None
    converged: bool = True
    message: str = ""

    def arrays(self) -> dict[str, np.ndarray]:
        return {
            "t": np.asarray(self.times),
            "p": np.asarray(self.p),
            "Sw": np.asarray(self.sw),
            "Sg": np.asarray(self.sg),
            "So": 1.0 - np.asarray(self.sw) - np.asarray(self.sg),
        }


def run_simulation(model: Model, max_steps: int | None = None,
                   keep_jacobian: bool = True,
                   verbose: bool = True) -> SimResult:
    cfg = model.cfg
    res = SimResult()

    x = model.initial_state()
    t = 0.0
    dt = min(cfg.dt_init_day, cfg.dt_max_day, cfg.t_end_day)
    res.inventory0 = model.initial_inventory(x)
    n0 = res.inventory0
    cum = {"o": 0.0, "w": 0.0, "g": 0.0}

    def snapshot(t_now: float, x_now: np.ndarray) -> None:
        p, sw, sg = unpack_state(x_now)
        res.times.append(t_now)
        res.p.append(p.copy())
        res.sw.append(sw.copy())
        res.sg.append(sg.copy())
        qo, qw, qg = model.rates_components(x_now)
        inv = model.inventory(p, sw, sg)
        n_o = float(np.sum(inv["o"]))
        n_w = float(np.sum(inv["w"]))
        n_g = float(np.sum(inv["g"]))
        res.history.append({
            "t_day": t_now,
            "p_well": float(p[model.well]),
            "p_avg": float(np.mean(p)),
            "p_min": float(np.min(p)),
            "p_max": float(np.max(p)),
            "qo_stbd": qo,
            "qw_stbd": qw,
            "qg_scfd": qg,
            "Np_o_stb": -cum["o"],
            "Np_w_stb": -cum["w"],
            "Np_g_scf": -cum["g"],
            "N_o_stb": n_o,
            "N_w_stb": n_w,
            "N_g_scf": n_g,
        })

    snapshot(0.0, x)

    step_no = 0
    while t < cfg.t_end_day - 1e-12:
        step_no += 1
        if max_steps is not None and step_no > max_steps:
            res.message = f"Dihentikan oleh max_steps={max_steps}."
            break

        dt = min(dt, cfg.t_end_day - t)
        nres: NewtonResult = newton_step(model, x, dt,
                                         keep_jacobian=keep_jacobian and
                                         res.jacobian0 is None)

        if keep_jacobian and res.jacobian0 is None and nres.jacobian is not None:
            res.jacobian0 = nres.jacobian
            res.jacobian_state0 = x.copy()

        if not nres.success:
            res.steps.append(StepLog(step_no, t, dt, False, nres.n_iter,
                                     nres.eta_r, nres.reason))
            if verbose:
                print(f"  [tolak] t={t:8.3f} dt={dt:.5f} "
                      f"iter={nres.n_iter} eta={nres.eta_r:.2e} ({nres.reason})")
            dt *= cfg.f_cut
            if dt < cfg.dt_min_day:
                res.converged = False
                res.message = (f"Gagal pada t={t:.4f} hari: dt < dt_min "
                               f"({nres.reason}).")
                break
            continue

        x = nres.x
        t_new = t + dt
        qo, qw, qg = model.rates_components(x)
        cum["o"] += qo * dt
        cum["w"] += qw * dt
        cum["g"] += qg * dt
        t = t_new

        inv = model.inventory(*unpack_state(x))
        n_o = float(np.sum(inv["o"]))
        n_w = float(np.sum(inv["w"]))
        n_g = float(np.sum(inv["g"]))
        e_o = 100.0 * abs(n_o - n0["o"] - cum["o"]) / max(abs(n0["o"]),
                                                         abs(cum["o"]), 1.0)
        e_w = 100.0 * abs(n_w - n0["w"] - cum["w"]) / max(abs(n0["w"]),
                                                         abs(cum["w"]), 1.0)
        e_g = 100.0 * abs(n_g - n0["g"] - cum["g"]) / max(abs(n0["g"]),
                                                         abs(cum["g"]), 1.0)

        res.steps.append(StepLog(step_no, t, dt, True, nres.n_iter,
                                 nres.eta_r, nres.reason))
        for lg in nres.logs:
            res.newton_logs.append({
                "step": step_no, "t_day": t, "iter": lg.iter,
                "eta_r": lg.eta_r, "e_lin": lg.e_lin, "alpha": lg.alpha,
                "max_dp": lg.max_dp, "max_ds": lg.max_ds,
            })

        snapshot(t, x)
        res.history[-1].update({
            "dt_day": dt,
            "newton_iter": nres.n_iter,
            "eta_r": nres.eta_r,
            "E_o_pct": e_o,
            "E_w_pct": e_w,
            "E_g_pct": e_g,
        })

        if verbose:
            print(f"  [ok]    t={t:8.3f} dt={dt:7.4f} iter={nres.n_iter} "
                  f"eta={nres.eta_r:.2e} p_w={res.history[-1]['p_well']:.2f} "
                  f"E=({e_o:.2e},{e_w:.2e},{e_g:.2e})%")

        dt = min(cfg.f_grow * dt, cfg.dt_max_day, cfg.t_end_day - t)
        if dt < cfg.dt_min_day and t < cfg.t_end_day - 1e-12:
            dt = cfg.dt_min_day

    if not res.message:
        if t >= cfg.t_end_day - 1e-9:
            res.message = f"Selesai t = {t:.3f} hari."
        else:
            res.message = f"Berhenti pada t = {t:.3f} hari."
    return res
