"""Port Python dari mesin simulasi reservoir 2D black oil 3 fasa (simres-desktop/src-tauri/src/sim.rs).

Struktur modul mengikuti bagian-bagian sim.rs:

    tables.py    konstanta PVT/Kr, interp, Tables              (Properti fluida dan batuan)
    params.py    SimParams dan struct hasil                     (Parameter dan hasil)
    band.py      BandMatrix (banded LU)                           (BandMatrix)
    model.py     Grid dan Model: residual, Jacobian, sumur      (Grid, Model)
    newton.py    newton_step                                    (Newton dan time stepping)
    simulate.py  simulate, ringkasan, tampilan Jacobian         (simulate)
"""
from .params import HistRow, JacobianOut, SimError, SimParams, SimResult, StepRow, Summary
from .simulate import simulate

__all__ = [
    "simulate", "SimParams", "SimResult", "SimError",
    "HistRow", "StepRow", "Summary", "JacobianOut",
]
