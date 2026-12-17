"""Simulasi penuh: validasi input, loop waktu adaptif, Material Balance, dan ringkasan.

Padanan `simulate`, `make_hist`, `make_summary`, dan `build_jacobian_view` di sim.rs.
"""
from __future__ import annotations

import time
from collections.abc import Callable
from typing import Optional

import numpy as np

from .model import Model, _seq_sum
from .newton import newton_step
from .params import HistRow, JacobianOut, SimError, SimParams, SimResult, StepRow, Summary, extra_well_cfgs
from .tables import Tables

_WELL_TYPES = ("oil_producer", "water_injector", "gas_injector")
CELL_LOG_MAX_CELLS = 900  # catat residual per sel untuk grid sampai 30 x 30 (25 x 25 = 625 sel)
WORST_LOG_BUDGET = 400_000  # anggaran bilangan untuk catatan sel terbesar (grid yang melewati batas di atas)
CELL_LOG_BUDGET = 1_200_000  # total bilangan yang dicatat sepanjang run (4 angka signifikan, sekitar 10 MB JSON)


def _validate(cfg: SimParams, tables: Tables) -> None:
    pmin, pmax = tables.p_min, tables.p_max
    if cfg.nx < 1 or cfg.ny < 1:
        raise SimError("nx dan ny harus >= 1")
    if cfg.sw0 < 0.0 or cfg.sg0 < 0.0 or cfg.sw0 + cfg.sg0 >= 1.0:
        raise SimError("Saturasi awal tidak valid")
    if cfg.p0_psia < pmin or cfg.p0_psia > pmax:
        raise SimError("p0 di luar domain PVT")
    if cfg.pb_psia <= 0.0:
        raise SimError("Bubble point Pb harus positif")
    if cfg.co_psi_inv < 0.0 or cfg.cw_psi_inv < 0.0:
        raise SimError("Kompresibilitas c_o dan c_w tidak boleh negatif")
    if cfg.linear_solver not in ("direct", "gmres", "bicgstab"):
        raise SimError("Solver linear harus direct, gmres, atau bicgstab")
    if cfg.tol_linear <= 0.0 or cfg.linear_max_iter < 1 or cfg.linear_restart < 1:
        raise SimError("Toleransi, iterasi maks, dan restart solver linear harus positif")
    if cfg.t_end_day <= 0.0 or cfg.dt_init_day <= 0.0 or cfg.dt_max_day <= 0.0:
        raise SimError("t_end dan dt harus positif")
    if cfg.well_i < 1 or cfg.well_i > cfg.nx or cfg.well_j < 1 or cfg.well_j > cfg.ny:
        raise SimError("Posisi sumur di luar grid")
    if cfg.well_rate < 0.0:
        raise SimError("Laju sumur tidak boleh negatif")
    if cfg.well_type not in _WELL_TYPES:
        raise SimError("Tipe sumur tidak dikenal")
    if cfg.well_control not in ("rate", "bhp"):
        raise SimError("Kontrol sumur harus rate atau bhp")
    if cfg.well_control == "bhp" and (cfg.well_bhp_psia < pmin or cfg.well_bhp_psia > pmax):
        raise SimError("BHP sumur di luar domain PVT")
    if cfg.well_rw_ft <= 0.0:
        raise SimError("rw sumur harus positif")
    if cfg.well2_enabled:
        if cfg.well2_i < 1 or cfg.well2_i > cfg.nx or cfg.well2_j < 1 or cfg.well2_j > cfg.ny:
            raise SimError("Posisi sumur kedua di luar grid")
        if cfg.well2_rate < 0.0:
            raise SimError("Laju sumur kedua tidak boleh negatif")
        if cfg.well2_type not in _WELL_TYPES:
            raise SimError("Tipe sumur kedua tidak dikenal")
        if cfg.well2_control not in ("rate", "bhp"):
            raise SimError("Kontrol sumur kedua harus rate atau bhp")
        if cfg.well2_control == "bhp" and (cfg.well2_bhp_psia < pmin or cfg.well2_bhp_psia > pmax):
            raise SimError("BHP sumur kedua di luar domain PVT")
        if cfg.well2_i == cfg.well_i and cfg.well2_j == cfg.well_j:
            raise SimError("Sumur kedua tidak boleh di blok yang sama")
    taken = {(cfg.well_i, cfg.well_j)} | ({(cfg.well2_i, cfg.well2_j)} if cfg.well2_enabled else set())
    for k, w in enumerate(extra_well_cfgs(cfg), start=3):
        if w["i"] < 1 or w["i"] > cfg.nx or w["j"] < 1 or w["j"] > cfg.ny:
            raise SimError(f"Posisi sumur ke-{k} di luar grid")
        if w["rate"] < 0.0:
            raise SimError(f"Laju sumur ke-{k} tidak boleh negatif")
        if w["type"] not in _WELL_TYPES:
            raise SimError(f"Tipe sumur ke-{k} tidak dikenal")
        if w["control"] not in ("rate", "bhp"):
            raise SimError(f"Kontrol sumur ke-{k} harus rate atau bhp")
        if w["control"] == "bhp" and (w["bhp_psia"] < pmin or w["bhp_psia"] > pmax):
            raise SimError(f"BHP sumur ke-{k} di luar domain PVT")
        if (w["i"], w["j"]) in taken:
            raise SimError(f"Sumur ke-{k} berada di blok yang sudah dipakai sumur lain")
        taken.add((w["i"], w["j"]))


def _make_hist(model: Model, x: np.ndarray, sat: np.ndarray, t: float, dt: float, iters: int, eta: float,
               e_o: float, e_w: float, e_g: float, cum_o: float) -> HistRow:
    n = model.grid.n
    p = x[0::3]
    qo_v, qw_v, qg_v = model.well_rates(x, sat)
    return HistRow(
        t_day=t, dt_day=dt, newton_iter=iters, eta_r=eta,
        p_well=float(p[model.grid.well]), p_avg=_seq_sum(p) / n,
        p_min=float(p.min()), p_max=float(p.max()),
        qo_stbd=_seq_sum(qo_v), qw_stbd=_seq_sum(qw_v), qg_scfd=_seq_sum(qg_v),
        np_o_stb=-cum_o, np_w_stb=0.0, np_g_scf=0.0,
        e_o_pct=e_o, e_w_pct=e_w, e_g_pct=e_g, n_undersat=int(np.count_nonzero(~sat)),
    )


def _make_summary(history: list[HistRow], steps: list[StepRow], pv0: float,
                  n0_o: float, n0_w: float, n0_g: float) -> Summary:
    iters = [s.newton_iter for s in steps if s.accepted]
    accepted = sum(1 for s in steps if s.accepted)
    rejected = len(steps) - accepted
    mean_it = sum(iters) / len(iters) if iters else 0.0
    total_lin = sum(s.linear_iter for s in steps if s.accepted)
    mean_lin = total_lin / sum(iters) if sum(iters) else 0.0
    max_it = max(iters) if iters else 0
    body = history[1:]
    last = history[-1] if history else None
    return Summary(
        oip_stb=n0_o, wip_stb=n0_w, gip_scf=n0_g, pv0_rb=pv0,
        accepted_steps=accepted, rejected_steps=rejected,
        mean_newton_iter=mean_it, max_newton_iter=max_it,
        max_e_o_pct=max((h.e_o_pct for h in body), default=0.0),
        max_e_w_pct=max((h.e_w_pct for h in body), default=0.0),
        max_e_g_pct=max((h.e_g_pct for h in body), default=0.0),
        max_eta_r=max((h.eta_r for h in body), default=0.0),
        final_p_well=last.p_well if last else 0.0,
        final_p_avg=last.p_avg if last else 0.0,
        final_np_o_stb=last.np_o_stb if last else 0.0,
        final_np_g_scf=last.np_g_scf if last else 0.0,
        total_linear_iter=total_lin, mean_linear_iter=mean_lin,
    )


def _build_jacobian_view(model: Model, x: np.ndarray, sat: np.ndarray, dt: float) -> Optional[JacobianOut]:
    """Jacobian untuk heatmap UI, dikirim sebagai entri tak nol (sparse) agar grid 25 x 25 tetap ringan."""
    nb = model.grid.n
    dim = 3 * nb
    an = model.inventory(x, sat)
    dtj = max(dt, 1.0e-6)
    r = model.residual(x, sat, an, dtj)
    j = model.jacobian(x, sat, an, dtj, r)

    v = j.a.copy()
    nnz = int(np.count_nonzero(np.abs(v) > 1.0e-30))
    max_abs = float(np.abs(v).max())

    nx, ny = model.grid.nx, model.grid.ny
    perm = np.zeros(dim, dtype=np.intp)  # blok dipetakan ke cerminannya (rotasi 180 derajat)
    for jj in range(ny):
        for ii in range(nx):
            b = ii + nx * jj
            br = (nx - 1 - ii) + nx * (ny - 1 - jj)
            for c in range(3):
                perm[3 * b + c] = 3 * br + c

    norm = max(float(np.sqrt((v * v).sum())), 1.0e-300)
    asym = float(np.sqrt(((v - v.T) ** 2).sum()))
    ref = float(np.sqrt(((v - v[np.ix_(perm, perm)]) ** 2).sum()))
    ri, ci = np.nonzero(np.abs(v) > 1.0e-30)
    return JacobianOut(
        n=dim, bandwidth=3 * nx + 2, nnz=nnz, max_abs=max_abs,
        eta_t=asym / norm, eta_p=ref / norm,
        rows=ri.tolist(), cols=ci.tolist(), vals=v[ri, ci].tolist(),
    )


def _profile(steps: list[StepRow], extra: dict[str, float], total_ms: float) -> dict[str, float]:
    """Jumlah waktu per tahap seluruh run (ms). `other` = sisa (inisialisasi, membangun tampilan Jacobian, dan lain-lain)."""
    keys = ("residual", "jacobian", "factor", "solve", "check", "update", "log")
    prof = {k: round(sum(s.timing.get(k, 0.0) for s in steps), 3) for k in keys}
    prof["newton"] = round(sum(s.timing.get("total", 0.0) for s in steps), 3)
    prof.update({k: round(v * 1000.0, 3) for k, v in extra.items()})
    used = prof["newton"] + prof.get("record", 0.0) + prof.get("progress", 0.0)
    prof["other"] = round(max(0.0, total_ms - used), 3)
    prof["total"] = round(total_ms, 3)
    return prof


def simulate(cfg: SimParams, progress: Callable[[dict], None] | None = None) -> SimResult:
    """Jalankan simulasi. Melempar `SimError` untuk input tidak valid (padanan Err di Rust).

    `progress` (opsional) dipanggil sekali per percobaan langkah waktu, diterima maupun ditolak, dengan dict
    {step, t, dt, tEnd, accepted, nAccepted, nRejected, iter, eta (galat residual tiap iterasi Newton),
    reason, pAvg, nUndersat, p (tekanan tiap blok)}. Dipakai app desktop untuk menampilkan jalannya iterasi; tidak mengubah hasil.
    """
    start = time.perf_counter()
    elapsed = lambda: int((time.perf_counter() - start) * 1000)  # noqa: E731

    tables = Tables.from_cfg(cfg)
    _validate(cfg, tables)
    model = Model(cfg, tables)
    n = model.grid.n

    x, sat = model.initial_state()
    ao0, aw0, ag0 = model.inventory(x, sat)
    n0_o, n0_w, n0_g = _seq_sum(ao0), _seq_sum(aw0), _seq_sum(ag0)
    pv0 = _seq_sum(model.pv(x[0::3]))

    times = [0.0]
    snaps_p = list(x[0::3])
    snaps_sw = list(x[1::3])
    snaps_sg = list(model.sg_of(x, sat))
    history: list[HistRow] = []
    steps: list[StepRow] = []
    cum_o = cum_w = cum_g = 0.0

    t = 0.0
    dt = min(cfg.dt_init_day, cfg.dt_max_day, cfg.t_end_day)
    converged = True

    h0 = _make_hist(model, x, sat, 0.0, 0.0, 0, 0.0, 0.0, 0.0, 0.0, 0.0)
    h0.np_o_stb = h0.np_w_stb = h0.np_g_scf = 0.0
    history.append(h0)

    stop_msg = ""
    step_no = 0
    # residual per sel dan fasa dicatat selama anggaran bilangan masih ada (grid kecil, hasil tidak membengkak)
    cell_budget = CELL_LOG_BUDGET if n <= CELL_LOG_MAX_CELLS else 0
    worst_budget = WORST_LOG_BUDGET
    n_acc = n_rej = 0
    t_record = t_progress = 0.0  # detik: mencatat hasil per step, dan memanggil callback progres
    while t < cfg.t_end_day - 1e-12:
        step_no += 1
        dt = min(dt, cfg.t_end_day - t)
        # grid kecil: semua sel; kalau anggaran itu tidak berlaku atau habis: hanya sel terbesar, selama anggaran ada
        out = newton_step(model, x, sat, dt, record_cells=cell_budget > 0, record_worst=cell_budget <= 0 and worst_budget > 0)
        if cell_budget > 0:
            cell_budget -= 3 * n * len(out.logs)
        elif worst_budget > 0:
            worst_budget -= sum(4 * len(lg.worst or []) for lg in out.logs)

        if progress is not None:
            t_pg = time.perf_counter()
            ok = out.success
            xs, ss = (out.x, out.sat) if ok else (x, sat)
            progress({
                "step": step_no, "t": t + (dt if ok else 0.0), "dt": dt, "tEnd": cfg.t_end_day, "accepted": ok,
                "nAccepted": n_acc + (1 if ok else 0), "nRejected": n_rej + (0 if ok else 1),
                "iter": out.n_iter, "eta": [float(lg.eta_r) for lg in out.logs], "reason": out.reason,
                "pAvg": float(xs[0::3].mean()), "nUndersat": int((~ss).sum()),
                # tekanan tiap blok (psia, 3 desimal) agar tampilan bisa menggambar medan tekanan selama run
                "p": [round(float(v), 3) for v in xs[0::3]],
            })
            t_progress += time.perf_counter() - t_pg

        if not out.success:
            n_rej += 1
            steps.append(StepRow(step=step_no, t_day=t, dt_day=dt, accepted=False,
                                 newton_iter=out.n_iter, eta_r=out.eta, reason=out.reason,
                                 linear_iter=out.lin_iter, timing=out.timing, iters=out.logs))
            dt *= cfg.f_cut
            if dt < cfg.dt_min_day:
                message = f"Gagal pada t = {t:.4f} hari: dt < dt_min ({out.reason})"
                p_lo = float(model.tables.p[0])
                so_all = 1.0 - x[1::3] - model.sg_of(x, sat)
                kro_all = model.relperm(x[1::3], model.sg_of(x, sat))[0]
                w = model.grid.well
                if cfg.well_type == "oil_producer" and (float(kro_all[w]) < 0.02 or float(x[0::3].min()) <= 1.02 * p_lo):
                    message += (
                        f". Laju oil sumur tidak bisa dipenuhi: oil hampir tidak bergerak di blok sumur "
                        f"(So = {float(so_all[w]):.2f}, Kro = {float(kro_all[w]):.4f}), sehingga tekanan sel sumur "
                        f"terus turun menuju batas bawah tabel PVT ({p_lo:g} psia). "
                        "Kecilkan laju produksi, atau naikkan So awal (kurangi Sg0)."
                    )
                summary = _make_summary(history, steps, pv0, n0_o, n0_w, n0_g)
                return SimResult(
                    nx=cfg.nx, ny=cfg.ny, times=times, p=snaps_p, sw=snaps_sw, sg=snaps_sg,
                    history=history, steps=steps, summary=summary, jacobian=None,
                    message=message, converged=False, elapsed_ms=elapsed(),
                    profile=_profile(steps, {"record": t_record, "progress": t_progress}, (time.perf_counter() - start) * 1000.0),
                )
            continue

        t_rec0 = time.perf_counter()
        n_acc += 1
        x, sat = out.x, out.sat
        t += dt
        p_now, sw_now, sg_now = x[0::3].copy(), x[1::3].copy(), model.sg_of(x, sat)
        qo_v, qw_v, qg_v = model.well_rates(x, sat)
        qo, qw, qg = _seq_sum(qo_v), _seq_sum(qw_v), _seq_sum(qg_v)
        cum_o += qo * dt
        cum_w += qw * dt
        cum_g += qg * dt
        ao, aw, ag = model.inventory(x, sat)
        n_o, n_w, n_g = _seq_sum(ao), _seq_sum(aw), _seq_sum(ag)
        # galat Material Balance: inventaris sekarang vs awal + kumulatif sumur
        e_o = 100.0 * abs(n_o - n0_o - cum_o) / max(abs(n0_o), abs(cum_o), 1.0)
        e_w = 100.0 * abs(n_w - n0_w - cum_w) / max(abs(n0_w), abs(cum_w), 1.0)
        e_g = 100.0 * abs(n_g - n0_g - cum_g) / max(abs(n0_g), abs(cum_g), 1.0)

        times.append(t)
        snaps_p.extend(p_now)
        snaps_sw.extend(sw_now)
        snaps_sg.extend(sg_now)

        h = _make_hist(model, x, sat, t, dt, out.n_iter, out.eta, e_o, e_w, e_g, cum_o)
        h.np_o_stb, h.np_w_stb, h.np_g_scf = -cum_o, -cum_w, -cum_g
        h.qo_stbd, h.qw_stbd, h.qg_scfd = qo, qw, qg
        history.append(h)
        steps.append(StepRow(step=step_no, t_day=t, dt_day=dt, accepted=True,
                             newton_iter=out.n_iter, eta_r=out.eta, reason=out.reason,
                             linear_iter=out.lin_iter, timing=out.timing, iters=out.logs))
        t_record += time.perf_counter() - t_rec0

        # sel penuh air (So = 0): persamaan oil sel itu tidak punya turunan lagi, Jacobian singular.
        # Terjadi bila air tidak bisa keluar dari sel, mis. tabel Kr dengan Krw = 0 sampai Sw hampir 1.
        so_now = 1.0 - sw_now - sg_now
        if so_now.min() <= 1.0e-9 and t < cfg.t_end_day - 1e-12:
            b = int(np.argmin(so_now))
            stop_msg = (
                f"Berhenti pada t = {t:.3f} hari: sel ({b % cfg.nx + 1}, {b // cfg.nx + 1}) penuh air (So = 0) sehingga "
                "simulasi tidak bisa dilanjutkan. Air tidak bisa keluar dari sel itu: periksa tabel Kr "
                "(Krw = 0 sampai Sw hampir 1 membuat air tertahan di sel injektor), atau gunakan Kr Corey."
            )
            converged = False
            break

        dt = min(cfg.f_grow * dt, cfg.dt_max_day, cfg.t_end_day - t)
        if dt < cfg.dt_min_day and t < cfg.t_end_day - 1e-12:
            dt = cfg.dt_min_day

    message = stop_msg or (f"Selesai t = {t:.3f} hari" if t >= cfg.t_end_day - 1e-9 else f"Berhenti pada t = {t:.3f} hari")
    summary = _make_summary(history, steps, pv0, n0_o, n0_w, n0_g)
    jdt = history[-1].dt_day if history else 1.0
    jac = _build_jacobian_view(model, x, sat, jdt)
    return SimResult(
        nx=cfg.nx, ny=cfg.ny, times=times, p=snaps_p, sw=snaps_sw, sg=snaps_sg,
        history=history, steps=steps, summary=summary, jacobian=jac,
        message=message, converged=converged, elapsed_ms=elapsed(),
        profile=_profile(steps, {"record": t_record, "progress": t_progress}, (time.perf_counter() - start) * 1000.0),
    )
