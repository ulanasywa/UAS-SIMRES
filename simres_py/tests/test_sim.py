"""Padanan tes di sim.rs (modul `tests`), ditambah tes khusus port Python."""
from __future__ import annotations

import numpy as np
import pytest

from simres_py import SimError, SimParams, simulate
from simres_py.band import BandMatrix
from simres_py.model import Grid
from simres_py.tables import (
    ALPHA_C, MUW, PVT_BG_RCF, PVT_BO, PVT_BW, PVT_MUG, PVT_MUO, PVT_P, PVT_RSO, Tables, interp,
)


def last_state(out):
    n = out.nx * out.ny
    k = (len(out.times) - 1) * n
    sw = np.array(out.sw[k:k + n])
    sg = np.array(out.sg[k:k + n])
    return sw, sg, 1.0 - sw - sg


def pvt_rows(muo_mult=1.0):
    return [
        dict(p=PVT_P[i], bo=PVT_BO[i], muo=PVT_MUO[i] * muo_mult, rso=PVT_RSO[i],
             bgRcf=PVT_BG_RCF[i], mug=PVT_MUG[i], bw=PVT_BW[i], muw=MUW)
        for i in range(len(PVT_P))
    ]


# ---------------------------------------------------------------- tabel dan grid
def test_pvt_nodes():
    f = Tables.default().props(3014.7)
    assert abs(f.bo - 1.565) < 1e-12
    assert abs(f.rso - 930.0) < 1e-9
    assert abs(f.bg - 0.0060642 / ALPHA_C) < 1e-15


def test_interp_clamps_and_matches_numpy():
    xs = np.array([0.0, 1.0, 3.0])
    ys = np.array([10.0, 20.0, 0.0])
    assert interp(xs, ys, -5.0) == 10.0 and interp(xs, ys, 9.0) == 0.0
    x = np.linspace(-1, 4, 41)
    assert np.allclose(interp(xs, ys, x), np.interp(x, xs, ys), atol=1e-12)


def test_grid_counts():
    g = Grid(SimParams())
    assert g.n == 25
    assert len(g.ea) == 40
    assert g.well == 12


def test_transmissibility():
    g = Grid(SimParams())
    assert np.allclose(g.trans, 5.635, atol=1e-10)


def test_custom_tables_change_result_and_validate():
    base = simulate(SimParams(t_end_day=5.0))
    same = simulate(SimParams(t_end_day=5.0, pvt=pvt_rows()))
    assert abs(same.summary.final_p_well - base.summary.final_p_well) < 1e-9

    visc = simulate(SimParams(t_end_day=5.0, pvt=pvt_rows(2.0)))
    assert abs(visc.summary.final_p_well - base.summary.final_p_well) > 1e-6

    rows = pvt_rows()
    rows[3]["p"] = rows[2]["p"]  # tekanan tidak naik tegas
    with pytest.raises(SimError):
        simulate(SimParams(pvt=rows))

    bad = [dict(sw=0.0, krow=1.0, krw=0.0), dict(sw=1.0, krow=0.0, krw=1.5)]  # Kr > 1
    with pytest.raises(SimError):
        simulate(SimParams(swof=bad))


def test_validation_errors():
    for kw in (dict(sw0=0.7, sg0=0.4), dict(p0_psia=10.0), dict(well_i=9), dict(well_type="x"),
               dict(well_control="bhp", well_bhp_psia=20000.0),
               dict(well2_enabled=True, well2_i=3, well2_j=3)):
        with pytest.raises(SimError):
            simulate(SimParams(**kw))


# ----------------------------------------------------------------- simulasi dasar
def test_run_5x5():
    out = simulate(SimParams())
    assert out.converged
    assert abs(out.summary.final_np_o_stb - 18000.0) < 1e-6
    assert abs(out.summary.final_p_well - 2835.30) < 0.1
    assert out.summary.accepted_steps == 48
    assert out.summary.max_e_o_pct < 1e-3  # MaxResidErr notebook = 1e-6 (tak berdimensi)


def test_water_injector_runs():
    out = simulate(SimParams(well_type="water_injector", well_rate=100.0, t_end_day=30.0))
    assert out.converged
    assert abs(out.summary.final_np_o_stb) < 1e-9
    h = out.history[-1]
    assert h.np_w_stb < 0.0, "water injection harus negatif di np_w"
    assert h.p_well > 3000.0, "injeksi harus menaikkan tekanan"


def test_gas_injector_runs():
    out = simulate(SimParams(well_type="gas_injector", well_rate=100_000.0, t_end_day=30.0))
    assert out.converged
    h = out.history[-1]
    assert h.np_g_scf < 0.0, "gas injection harus negatif di np_g"
    assert h.p_well > 3000.0


def test_well_corner_moves():
    out = simulate(SimParams(well_i=1, well_j=1, t_end_day=20.0))
    assert out.converged
    h = out.history[-1]
    assert h.p_well < h.p_avg


def test_water_injector_180d():
    assert simulate(SimParams(well_type="water_injector", well_rate=100.0, t_end_day=180.0)).converged


def test_gas_injector_180d():
    assert simulate(SimParams(well_type="gas_injector", well_rate=100_000.0, t_end_day=180.0)).converged


def test_corey_corrected_5x5():
    out = simulate(SimParams(relperm_mode="corey", t_end_day=180.0))
    assert out.converged
    sw, sg, so = last_state(out)
    assert np.all(sw >= 0) and np.all(sg >= 0) and np.all(so >= 0)


def test_waterflood_two_wells():
    out = simulate(SimParams(
        relperm_mode="corey", well_i=4, well_j=4, well_type="oil_producer", well_rate=100.0,
        well2_enabled=True, well2_i=2, well2_j=2, well2_type="water_injector", well2_rate=100.0,
        t_end_day=180.0,
    ))
    assert out.converged


def test_bhp_producer_5x5():
    out = simulate(SimParams(relperm_mode="corey", well_control="bhp", well_bhp_psia=2950.0, t_end_day=180.0))
    assert out.converged
    assert out.summary.final_p_well > 2950.0


def test_bhp_waterflood_5x5():
    out = simulate(SimParams(
        relperm_mode="corey", well_i=4, well_j=4, well_control="bhp", well_bhp_psia=2900.0,
        well2_enabled=True, well2_i=2, well2_j=2, well2_type="water_injector",
        well2_control="bhp", well2_bhp_psia=3200.0, t_end_day=180.0,
    ))
    assert out.converged


# ------------------------------------------------------------- khusus port Python
def test_band_lu_matches_numpy_solve():
    rng = np.random.default_rng(0)
    n, m = 40, 5
    a = np.zeros((n, n))
    for i in range(n):
        for j in range(max(0, i - m), min(n, i + m + 1)):
            a[i, j] = rng.normal()
        a[i, i] += 12.0  # dominan diagonal: aman tanpa pivoting
    b = rng.normal(size=n)
    bm = BandMatrix.zeros(n, m)
    bm.a[:] = a
    assert bm.factor()
    assert np.allclose(bm.solve_factored(b), np.linalg.solve(a, b), atol=1e-10)
    assert not BandMatrix.zeros(3, 1).factor()  # pivot nol ditolak


def test_ui_json_names_map_to_params():
    p = SimParams.from_dict({"dxFt": 150, "wellBhpPsia": 2700, "well2BhpPsia": 3300, "wellBhp": 2800,
                             "tEndDay": 10, "unknownField": 1})
    assert p.dx_ft == 150 and p.t_end_day == 10
    assert p.well2_bhp_psia == 3300
    # alias nama TypeScript (wellBhp) ikut dibaca; urutan kunci menentukan siapa yang menang
    assert p.well_bhp_psia in (2700, 2800)


def test_result_to_dict_is_camel_case():
    d = simulate(SimParams(t_end_day=1.0)).to_dict()
    assert {"nx", "ny", "times", "p", "sw", "sg", "history", "steps", "summary", "jacobian"} <= set(d)
    assert "finalPWell" in d["summary"] and "tDay" in d["history"][0]
    j = d["jacobian"]
    assert j["n"] == 75 and len(j["rows"]) == len(j["cols"]) == len(j["vals"]) == j["nnz"]


# ------------------------------------------------------------ solver iteratif
from simres_py.linear import bicgstab, gmres, ilu0  # noqa: E402


def _banded_system(n_cells=12, seed=1):
    """Sistem banded 3 komponen per sel, tidak simetris, dominan blok-diagonal."""
    rng = np.random.default_rng(seed)
    n = 3 * n_cells
    m = 5
    a = np.zeros((n, n))
    for i in range(n):
        for j in range(max(0, i - m), min(n, i + m + 1)):
            a[i, j] = rng.normal() * 0.3
    for c in range(n_cells):
        a[3 * c : 3 * c + 3, 3 * c : 3 * c + 3] += rng.normal(size=(3, 3)) + 4 * np.eye(3)
    bm = BandMatrix.zeros(n, m)
    bm.a[:] = a
    return bm, a, rng.normal(size=n)


@pytest.mark.parametrize("method", ["gmres", "bicgstab"])
def test_iterative_solvers_solve_banded_system(method):
    bm, a, b = _banded_system()
    pre = ilu0(bm)
    assert pre is not None
    res = gmres(bm, b, pre, 1e-10, 200, 30) if method == "gmres" else bicgstab(bm, b, pre, 1e-10, 200)
    assert res.converged and res.rel_res <= 1e-10
    assert np.allclose(res.x, np.linalg.solve(a, b), atol=1e-8)


@pytest.mark.parametrize("method", ["gmres", "bicgstab"])
def test_iterative_matches_direct_5x5(method):
    d = simulate(SimParams())
    it = simulate(SimParams(linear_solver=method))
    assert it.converged and it.summary.rejected_steps == 0
    assert it.summary.accepted_steps == d.summary.accepted_steps == 48
    assert abs(it.summary.final_p_well - d.summary.final_p_well) < 1e-6
    assert it.summary.total_linear_iter > 0 and it.summary.mean_linear_iter > 0
    assert d.summary.total_linear_iter == 0  # solver langsung tidak punya iterasi linear


@pytest.mark.parametrize("method", ["gmres", "bicgstab"])
def test_iterative_matches_direct_waterflood_rect(method):
    kw = dict(nx=8, ny=6, dx_ft=150.0, dy_ft=250.0, relperm_mode="corey", well_i=7, well_j=5,
              well2_enabled=True, well2_i=2, well2_j=2, well2_type="water_injector", t_end_day=40.0)
    d = simulate(SimParams(**kw))
    it = simulate(SimParams(linear_solver=method, **kw))
    assert it.converged
    n = it.nx * it.ny
    k = (len(it.times) - 1) * n
    assert len(it.times) == len(d.times)
    assert np.abs(np.array(it.p[k:k + n]) - np.array(d.p[k:k + n])).max() < 1e-3
    assert np.abs(np.array(it.sw[k:k + n]) - np.array(d.sw[k:k + n])).max() < 1e-6


def test_iterative_solver_validation():
    for kw in (dict(linear_solver="cg"), dict(linear_max_iter=0), dict(linear_restart=0), dict(tol_linear=0.0)):
        with pytest.raises(SimError):
            simulate(SimParams(**kw))


# ---------------------------------------------------------------- banyak sumur
def test_extra_wells_five_spot_waterflood():
    """Satu produser di tengah, empat injektor air di sudut (five-spot), semuanya mengisi batas sumur."""
    inj = lambda i, j: dict(i=i, j=j, type="water_injector", rate=25.0)  # noqa: E731
    cfg = SimParams(
        relperm_mode="corey", well_i=3, well_j=3, well_rate=100.0,
        well2_enabled=True, well2_i=1, well2_j=1, well2_type="water_injector", well2_rate=25.0,
        extra_wells=[inj(5, 1), inj(1, 5), inj(5, 5)], t_end_day=60.0,
    )
    out = simulate(cfg)
    assert out.converged
    h = out.history[-1]
    # 4 x 25 = 100 STB/hari air diinjeksi, 100 STB/hari oil diproduksi
    # air bersih masuk < 6000 karena produser Corey ikut memproduksi sedikit air
    assert -100.0 * 60.0 < h.np_w_stb < -0.9 * 100.0 * 60.0
    assert abs(h.np_o_stb - 100.0 * 60.0) < 1e-6
    assert out.summary.max_e_o_pct < 1e-3 and out.summary.max_e_w_pct < 1e-3


def test_extra_wells_accept_camel_case_and_validate():
    cfg = SimParams.from_dict({"extraWells": [dict(i=5, j=5, type="gas_injector", rate=1e5, bhpPsia=3100)], "tEndDay": 5})
    assert simulate(cfg).converged
    for bad in (dict(i=9, j=1), dict(i=3, j=3), dict(i=1, j=1, type="x"), dict(i=1, j=1, rate=-1.0),
                dict(i=1, j=1, control="bhp", bhpPsia=99999)):
        with pytest.raises(SimError):
            simulate(SimParams(extra_wells=[{**dict(type="oil_producer", rate=10.0), **bad}]))


# ------------------------------------------- kesamaan dengan notebook Simulator_Reservoir_BlackOil_Mini
def test_notebook_constants_and_pore_volume():
    from simres_py.model import Model
    assert ALPHA_C == 5.614583
    m = Model(SimParams(p_ref_psia=3000.0, cr_psi_inv=4e-6), Tables.default())
    vb = 200.0 * 200.0 * 50.0
    assert abs(float(m.pv(3000.0)) - vb * 0.2 / 5.614583) < 1e-9
    assert abs(float(m.pv(2000.0)) - vb * 0.2 * (1 - 4e-6 * 1000.0) / 5.614583) < 1e-9  # linear, bukan exp


def test_peaceman_well_index_notebook():
    import math
    from simres_py.model import Model
    m = Model(SimParams(dx_ft=500.0, dy_ft=500.0, h_ft=40.0, well_rw_ft=0.35), Tables.default())
    r0 = 0.14 * math.hypot(500.0, 500.0)
    assert abs(m.well_index() - 2 * math.pi * 0.001127 * 100.0 * 40.0 / math.log(r0 / 0.35)) < 1e-12


def test_corey_stone2_limits():
    from simres_py.model import COREY, Model
    sw = np.linspace(COREY["swc"], 1 - COREY["sorw"], 21)
    kro, _, _ = Model.relperm_corey(sw, np.zeros_like(sw))
    krow = COREY["kro0"] * np.clip((1 - sw - COREY["sorw"]) / (1 - COREY["swc"] - COREY["sorw"]), 0, 1) ** 2
    assert np.allclose(kro, krow, atol=1e-12)  # tanpa gas: kro = krow
    sg = np.linspace(0.0, 1 - COREY["swc"] - COREY["sorg"], 21)
    kro, _, _ = Model.relperm_corey(np.full_like(sg, COREY["swc"]), sg)
    krog = COREY["kro0"] * np.clip((1 - sg - COREY["swc"] - COREY["sorg"]) / (1 - COREY["swc"] - COREY["sorg"]), 0, 1) ** 2
    assert np.allclose(kro, krog, atol=1e-12)  # air konat: kro = krog


def test_uniform_state_without_wells_is_equilibrium():
    out = simulate(SimParams(well_rate=0.0, t_end_day=10.0))
    n = out.nx * out.ny
    assert np.abs(np.array(out.p) - out.p[0]).max() < 1e-9
    assert np.abs(np.array(out.sw) - out.sw[0]).max() < 1e-12 and len(out.p) == len(out.times) * n


# ------------------------------------------------- saturated, undersaturated, dan perpindahan fasa
def _n_under(out):
    return [h.n_undersat for h in out.history]


def test_phase_properties_are_continuous_at_bubble_point():
    """Sg = 0 (saturated) dan Rso = Rso(p) (undersaturated) harus memberi properti yang sama persis."""
    from simres_py.model import Model
    m = Model(SimParams(nx=1, ny=1), Tables.default())
    p = 2500.0
    x_sat = np.array([p, 0.25, 0.0])
    x_und = np.array([p, 0.25, float(m.tables.rs_sat(p))])
    fs = m.fluid(x_sat, np.array([True]))[3]
    fu = m.fluid(x_und, np.array([False]))[3]
    for a, b in zip(fs, fu):
        assert abs(float(np.ravel(a)[0]) - float(np.ravel(b)[0])) < 1e-9 * max(1.0, abs(float(a)))
    assert all(abs(float(np.ravel(a)[0]) - float(np.ravel(b)[0])) < 1e-9 for a, b in zip(m.inventory(x_sat, np.array([True])), m.inventory(x_und, np.array([False]))))


def test_undersaturated_only_stays_single_phase():
    out = simulate(SimParams(p0_psia=3000.0, pb_psia=2000.0, sg0=0.0, t_end_day=60.0))
    assert out.converged and out.summary.rejected_steps == 0
    assert set(_n_under(out)) == {25}
    assert max(out.sg) == 0.0  # tidak ada gas bebas
    assert out.summary.max_e_o_pct < 1e-3 and out.summary.max_e_g_pct < 1e-3
    assert out.history[-1].p_well < 3000.0


def test_undersaturated_to_saturated_when_pressure_drops_below_pb():
    out = simulate(SimParams(p0_psia=3000.0, pb_psia=2900.0, sg0=0.0, well_rate=200.0, t_end_day=180.0))
    assert out.converged
    nu = _n_under(out)
    assert nu[0] == 25 and nu[-1] == 0
    k = next(i for i, v in enumerate(nu) if v < 25)
    assert abs(out.history[k].p_avg - 2900.0) < 60.0  # sel berpindah fasa di sekitar Pb
    assert max(out.sg) > 0.0  # gas bebas muncul setelah Pb
    assert out.summary.max_e_o_pct < 1e-3 and out.summary.max_e_g_pct < 1e-3


def test_saturated_to_undersaturated_when_gas_redissolves():
    out = simulate(SimParams(
        relperm_mode="corey", p0_psia=3000.0, pb_psia=4014.5, sg0=0.03,
        well_type="water_injector", well_rate=300.0, t_end_day=180.0,
    ))
    assert out.converged
    nu = _n_under(out)
    assert nu[0] == 0 and nu[-1] == 25
    n = out.nx * out.ny
    assert np.array(out.sg[-n:]).max() == 0.0  # gas larut kembali
    assert out.summary.max_e_o_pct < 1e-3 and out.summary.max_e_g_pct < 1e-3


def test_initial_above_pb_starts_undersaturated_and_ignores_sg0_by_default():
    out = simulate(SimParams(p0_psia=3000.0, pb_psia=2000.0, sg0=0.1, t_end_day=1.0))
    assert out.sg[0] == 0.0 and out.history[0].n_undersat == 25



def test_immobile_oil_stops_with_clear_message():
    """So = 0,25 (Sg0 = 0,5): Kr oil ~0,001, laju 100 STB/d tidak bisa dipenuhi, pesan harus menjelaskan."""
    out = simulate(SimParams(p0_psia=3000.0, sw0=0.25, sg0=0.5, t_end_day=180.0))
    assert not out.converged
    assert "tidak bisa dipenuhi" in out.message and "Sg0" in out.message


def test_initial_no_free_gas_above_pb_starts_undersaturated():
    out = simulate(SimParams(p0_psia=3000.0, pb_psia=2000.0, sg0=0.0, t_end_day=1.0))
    assert out.sg[0] == 0.0 and out.history[0].n_undersat == 25


def test_pb_validation_and_rso_monotonic():
    for kw in (dict(pb_psia=0.0), dict(co_psi_inv=-1e-5)):
        with pytest.raises(SimError):
            simulate(SimParams(**kw))
    rows = pvt_rows()
    rows[4]["rso"] = rows[3]["rso"]  # Rso tidak naik tegas
    with pytest.raises(SimError):
        simulate(SimParams(pvt=rows))


def test_ui_pb_name_maps_to_pb_psia():
    assert SimParams.from_dict({"pb": 3500}).pb_psia == 3500


def test_water_filled_cell_stops_cleanly_instead_of_grinding():
    """Tabel Kr XLSM: Krw = 0 sampai Sw = 0,9999, air tertahan di sel injektor sampai So = 0."""
    out = simulate(SimParams(well_type="water_injector", well_rate=300.0, sg0=0.03, pb_psia=9000.0, t_end_day=180.0))
    assert not out.converged
    assert "penuh air" in out.message and "Kr Corey" in out.message
    assert out.summary.rejected_steps < 50  # berhenti segera, bukan ribuan langkah ditolak
    assert 100.0 < out.times[-1] < 180.0
    # Corey dengan kasus yang sama berjalan normal
    ok = simulate(SimParams(relperm_mode="corey", well_type="water_injector", well_rate=300.0, sg0=0.03, pb_psia=9000.0, t_end_day=180.0))
    assert ok.converged and ok.summary.rejected_steps == 0


def test_progress_callback_reports_every_step_without_changing_result():
    events: list[dict] = []
    cfg = SimParams(t_end_day=30.0)
    with_cb = simulate(cfg, events.append)
    plain = simulate(cfg)
    assert with_cb.history[-1].p_avg == plain.history[-1].p_avg and with_cb.times == plain.times
    assert len(events) == with_cb.summary.accepted_steps + with_cb.summary.rejected_steps
    last = events[-1]
    assert last["accepted"] and last["t"] == pytest.approx(30.0) and last["tEnd"] == 30.0
    assert last["nAccepted"] == with_cb.summary.accepted_steps
    assert len(last["eta"]) == last["iter"] + 1 and last["eta"][-1] <= cfg.tol_res


def test_residual_per_cell_and_phase_is_logged_for_small_grids():
    out = simulate(SimParams(t_end_day=20.0))
    n = out.nx * out.ny
    it = out.steps[-1].iters
    assert all(l.cells is not None and len(l.cells) == 3 * n for l in it)
    assert max(it[0].cells) == pytest.approx(it[0].eta_r, rel=1e-3)  # maks seluruh sel dan fasa = galat residual iterasi (4 angka signifikan)
    g25 = simulate(SimParams(nx=25, ny=25, t_end_day=2.0))
    assert g25.steps[-1].iters[0].cells is not None and len(g25.steps[-1].iters[0].cells) == 3 * 625
    assert g25.jacobian is not None and g25.jacobian.n == 3 * 625
    huge = simulate(SimParams(nx=35, ny=35, t_end_day=1.0))
    assert huge.steps[-1].iters[0].cells is None
