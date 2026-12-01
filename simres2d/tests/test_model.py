"""M23: pengujian modul (pytest). Jalankan: pytest -q di folder simres2d."""

from __future__ import annotations

from dataclasses import replace
from pathlib import Path

import numpy as np
import pytest

from src.config import load_case, InputError, PVTTable
from src.grid import build_grid
from src.physics import (Model, pack_state, unpack_state, oil_saturation)
from src.jacobian import build_jacobian, jacobian_structure
from src.newton import newton_step
from src.simulator import run_simulation

HERE = Path(__file__).resolve().parent.parent
CASE5 = HERE / "input" / "case_5x5.json"
CASE25 = HERE / "input" / "case_25x25.json"


@pytest.fixture(scope="module")
def setup5():
    cfg, pvt, rp = load_case(CASE5)
    grid = build_grid(cfg)
    return cfg, pvt, rp, grid, Model(cfg, grid, pvt, rp)


# M1 -------------------------------------------------------------------------
def test_input_valid(tmp_path):
    cfg, pvt, rp = load_case(CASE5)
    assert cfg.n_blocks == 25
    assert abs(cfg.so0 - 0.70) < 1e-12
    assert pvt.p.shape[0] == 10


def test_input_invalid_closure(tmp_path):
    text = CASE5.read_text(encoding="utf-8")
    bad = text.replace('"sg0": 0.05', '"sg0": 0.80')
    path = tmp_path / "bad.json"
    path.write_text(bad, encoding="utf-8")
    # file tabel harus ikut berada di folder yang sama
    for name in ("pvt.csv", "swof.csv", "sgof.csv"):
        (tmp_path / name).write_text((HERE / "input" / name).read_text(
            encoding="utf-8"), encoding="utf-8")
    with pytest.raises(InputError):
        load_case(path)


# M2/M3 ----------------------------------------------------------------------
def test_grid_counts(setup5):
    cfg, _, _, grid, _ = setup5
    assert grid.n == 25
    assert grid.n_edges == 40
    assert grid.well_block == 12
    assert cfg.n_unknown == 75
    deg = [len(v) for v in grid.neighbors]
    assert deg[12] == 4           # interior
    assert deg[0] == 2            # sudut
    assert deg[1] == 3            # tepi


def test_grid_25_well_block():
    cfg, pvt, rp = load_case(CASE25)
    grid = build_grid(cfg)
    assert grid.well_block == 312
    assert grid.n_edges == 1200


# M4 -------------------------------------------------------------------------
def test_pore_volume(setup5):
    cfg, _, _, _, model = setup5
    pv = model.pore_volume(np.array([cfg.p0_psia]))[0]
    assert pv == pytest.approx(200 * 200 * 50 * 0.20 / 5.615, rel=1e-12)
    assert pv == pytest.approx(71237.76, rel=1e-4)


# M5/M6 ---------------------------------------------------------------------
def test_pvt_nodes_and_midpoint():
    pvt = PVTTable(HERE / "input" / "pvt.csv")
    node = pvt.eval_scalar(3014.7)
    assert node["Bo"] == pytest.approx(1.565)
    assert node["Rso"] == pytest.approx(930.0)
    assert node["Bg"] == pytest.approx(0.0060642 / 5.615)
    mid = pvt.eval_scalar(0.5 * (14.7 + 264.7))
    assert mid["Bo"] == pytest.approx(0.5 * (1.062 + 1.15))
    assert mid["muo"] == pytest.approx(0.5 * (1.04 + 0.975))


# M7 -------------------------------------------------------------------------
def test_relperm_bounds(setup5):
    _, _, _, _, model = setup5
    rng = np.random.default_rng(1)
    sw = rng.uniform(0, 0.95, 500)
    sg = rng.uniform(0, 1 - sw)
    kr = model.relperm_eval(sw, sg)
    for k in ("kro", "krw", "krg"):
        assert np.all(kr[k] >= 0) and np.all(kr[k] <= 1)


# M8 -------------------------------------------------------------------------
def test_transmissibility(setup5):
    _, _, _, grid, _ = setup5
    assert np.allclose(grid.trans, 5.635, atol=1e-10)


# M9 -------------------------------------------------------------------------
def test_flux_conservation(setup5):
    cfg, _, _, grid, model = setup5
    x = model.initial_state()
    p, sw, sg = unpack_state(x)
    p = p.copy()
    p[grid.well_block] -= 50.0
    x = pack_state(p, sw, sg)
    an = model.inventory(*unpack_state(x))
    dt = 1.0
    r = model.residual(x, x, dt, an)
    qo = np.zeros(model.n)
    qg = np.zeros(model.n)
    qo[grid.well_block] = cfg.q_o_stbd
    rso = model.pvt.eval_scalar(p[grid.well_block])["Rso"]
    qg[grid.well_block] = rso * cfg.q_o_stbd
    # jumlah residual oil = jumlah sumber (flux internal saling menghapus)
    assert np.sum(r[0::3]) == pytest.approx(np.sum(qo), abs=1e-8)
    assert np.sum(r[2::3]) == pytest.approx(np.sum(qg), rel=1e-10)


# M10 ------------------------------------------------------------------------
def test_well_source(setup5):
    cfg, _, _, grid, model = setup5
    p = np.full(model.n, 3000.0)
    qo, qw, qg = model.well_rates(p)
    assert np.count_nonzero(qo) == 1
    assert qo[grid.well_block] == cfg.q_o_stbd
    assert np.all(qw == 0)
    rso = model.pvt.eval_scalar(3000.0)["Rso"]
    assert qg[grid.well_block] == pytest.approx(rso * cfg.q_o_stbd)


# M11 ------------------------------------------------------------------------
def test_initial_inventory(setup5):
    cfg, _, _, _, model = setup5
    x0 = model.initial_state()
    inv = model.initial_inventory(x0)
    assert inv["o"] == pytest.approx(797_562, rel=1e-3)
    assert inv["w"] == pytest.approx(429_967, rel=1e-3)
    assert inv["g"] > 8.0e8


def test_idle_state():
    cfg, pvt, rp = load_case(CASE5)
    cfg0 = replace(cfg, q_o_stbd=0.0, t_end_day=1.0)
    grid = build_grid(cfg0)
    model = Model(cfg0, grid, pvt, rp)
    res = run_simulation(model, verbose=False)
    arr = res.arrays()
    assert res.converged
    assert np.allclose(arr["p"][-1], cfg0.p0_psia, atol=1e-9)
    assert np.allclose(arr["Sw"][-1], cfg0.sw0, atol=1e-12)
    assert np.allclose(arr["Sg"][-1], cfg0.sg0, atol=1e-12)


# M15 ------------------------------------------------------------------------
def test_jacobian_pattern_symmetric(setup5):
    cfg, _, _, _, model = setup5
    rows, cols = jacobian_structure(model)
    n = 3 * model.n
    from scipy.sparse import coo_matrix
    pat = coo_matrix((np.ones(rows.size), (rows, cols)), shape=(n, n)).tocsr()
    assert (pat != pat.T).nnz == 0


def test_jacobian_reflection(setup5):
    cfg, _, _, _, model = setup5
    x = model.initial_state()
    J = build_jacobian(model, x, x, cfg.dt_init_day).toarray()
    n = 3 * model.n
    perm = np.zeros(model.n, dtype=int)
    for j in range(cfg.ny):
        for i in range(cfg.nx):
            b = i + cfg.nx * j
            perm[b] = (cfg.nx - 1 - i) + cfg.nx * (cfg.ny - 1 - j)
    pu = np.empty(n, dtype=int)
    for b in range(model.n):
        for c in range(3):
            pu[3 * b + c] = 3 * perm[b] + c
    Q = np.zeros((n, n))
    Q[pu, np.arange(n)] = 1.0
    eta = np.linalg.norm(J - Q @ J @ Q.T) / np.linalg.norm(J)
    assert eta < 1e-5


# M14/M20 --------------------------------------------------------------------
def test_mass_balance_short_run():
    cfg, pvt, rp = load_case(CASE5)
    cfg = replace(cfg, t_end_day=2.0)
    grid = build_grid(cfg)
    model = Model(cfg, grid, pvt, rp)
    res = run_simulation(model, verbose=False)
    assert res.converged
    for row in res.history[1:]:
        assert row["E_o_pct"] < 0.01
        assert row["E_w_pct"] < 0.01
        assert row["E_g_pct"] < 0.01


# M16 ------------------------------------------------------------------------
def test_newton_converges_first_step(setup5):
    cfg, _, _, _, model = setup5
    x0 = model.initial_state()
    out = newton_step(model, x0, cfg.dt_init_day)
    assert out.success
    assert out.eta_r <= cfg.tol_res
    p, sw, sg = unpack_state(out.x)
    assert np.all(sw >= 0) and np.all(sg >= 0)
    assert np.all(1 - sw - sg >= 0)
