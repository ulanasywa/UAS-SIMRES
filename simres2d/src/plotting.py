"""M22: visualisasi peta p/S, riwayat tekanan, laju, residual, dt, Jacobian."""

from __future__ import annotations

from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

from .physics import Model
from .simulator import SimResult


def _nearest_index(times, target):
    return int(np.argmin(np.abs(np.asarray(times) - target)))


def plot_maps(model: Model, res: SimResult, outdir: Path) -> list[Path]:
    cfg = model.cfg
    outdir = Path(outdir)
    outdir.mkdir(parents=True, exist_ok=True)
    arr = res.arrays()
    targets = [0.0, 30.0, 90.0, cfg.t_end_day]
    idxs = [_nearest_index(arr["t"], tt) for tt in targets]
    ext = [0, cfg.nx * cfg.dx_ft, 0, cfg.ny * cfg.dy_ft]

    fields = [
        ("p", "Tekanan p (psia)", "viridis"),
        ("So", "Saturasi minyak $S_o$ (-)", "plasma"),
        ("Sw", "Saturasi air $S_w$ (-)", "Blues"),
        ("Sg", "Saturasi gas $S_g$ (-)", "Greens"),
    ]
    paths = []
    for key, label, cmap in fields:
        fig, axes = plt.subplots(1, len(idxs), figsize=(15, 3.6), dpi=150)
        data = arr[key].reshape((-1, cfg.ny, cfg.nx))
        vmin = float(np.min(data))
        vmax = float(np.max(data))
        if abs(vmax - vmin) < 1e-12:
            vmax = vmin + 1.0
        for ax, idx in zip(axes, idxs):
            im = ax.imshow(data[idx], origin="lower", extent=ext, cmap=cmap,
                           vmin=vmin, vmax=vmax, aspect="equal")
            ax.set_title(f"t = {arr['t'][idx]:.1f} hari", fontsize=10)
            ax.set_xlabel("x (ft)")
            if ax is axes[0]:
                ax.set_ylabel("y (ft)")
            # posisi sumur
            wx = (cfg.well_i - 0.5) * cfg.dx_ft
            wy = (cfg.well_j - 0.5) * cfg.dy_ft
            ax.plot(wx, wy, marker="o", ms=6, mfc="none", mec="red", mew=1.4)
        fig.colorbar(im, ax=axes.ravel().tolist(), shrink=0.9, label=label)
        fig.suptitle(f"{cfg.case_name}: peta {label}", fontsize=12)
        path = outdir / f"map_{key}.png"
        fig.savefig(path, dpi=300, bbox_inches="tight")
        plt.close(fig)
        paths.append(path)
    return paths


def plot_history(model: Model, res: SimResult, outdir: Path) -> list[Path]:
    outdir = Path(outdir)
    h = res.history
    t = np.array([row["t_day"] for row in h])
    p_well = np.array([row["p_well"] for row in h])
    p_avg = np.array([row["p_avg"] for row in h])
    paths = []

    fig, ax = plt.subplots(figsize=(7, 4), dpi=150)
    ax.plot(t, p_well, "o-", ms=2.5, label="Blok sumur")
    ax.plot(t, p_avg, "s--", ms=2.0, label="Rata-rata reservoir")
    ax.set_xlabel("Waktu (hari)")
    ax.set_ylabel("Tekanan (psia)")
    ax.set_title(f"Tekanan vs waktu - {model.cfg.case_name}")
    ax.grid(alpha=0.3)
    ax.legend()
    path = outdir / "pressure_history.png"
    fig.savefig(path, dpi=300, bbox_inches="tight")
    plt.close(fig)
    paths.append(path)

    fig, axes = plt.subplots(2, 1, figsize=(7, 6), dpi=150, sharex=True)
    qo = np.array([row["qo_stbd"] for row in h])
    qg = np.array([row["qg_scfd"] for row in h])
    axes[0].plot(t, -qo, "o-", ms=2.5, color="tab:green", label="Oil")
    axes[0].set_ylabel("Laju oil (STB/hari)")
    axes[0].grid(alpha=0.3)
    axes[0].legend()
    axes[0].set_title("Laju dan produksi kumulatif")
    Np = np.array([row["Np_o_stb"] for row in h])
    axes[1].plot(t, Np, "-", color="tab:blue")
    axes[1].set_xlabel("Waktu (hari)")
    axes[1].set_ylabel("Np oil (STB)")
    axes[1].grid(alpha=0.3)
    fig.savefig(outdir / "rates_cumulative.png", dpi=300, bbox_inches="tight")
    plt.close(fig)
    paths.append(outdir / "rates_cumulative.png")

    fig, axes = plt.subplots(2, 1, figsize=(7, 6), dpi=150, sharex=True)
    dt = np.array([row.get("dt_day", np.nan) for row in h])
    it = np.array([row.get("newton_iter", np.nan) for row in h])
    axes[0].semilogy(t, dt, "o-", ms=2.5)
    axes[0].set_ylabel("dt (hari)")
    axes[0].grid(alpha=0.3, which="both")
    axes[0].set_title("Riwayat time step adaptif")
    axes[1].plot(t, it, "s-", ms=2.5, color="tab:red")
    axes[1].set_xlabel("Waktu (hari)")
    axes[1].set_ylabel("Iterasi Newton")
    axes[1].grid(alpha=0.3)
    fig.savefig(outdir / "timestep_iterations.png", dpi=300, bbox_inches="tight")
    plt.close(fig)
    paths.append(outdir / "timestep_iterations.png")

    eta = np.array([row.get("eta_r", np.nan) for row in h])
    fig, ax = plt.subplots(figsize=(7, 4), dpi=150)
    ax.semilogy(t[1:], eta[1:], "o-", ms=2.5)
    ax.axhline(model.cfg.tol_res, color="k", ls="--", lw=0.8,
               label=f"toleransi {model.cfg.tol_res:g}")
    ax.set_xlabel("Waktu (hari)")
    ax.set_ylabel(r"$\eta_r$ akhir step (-)")
    ax.set_title("Residual ternormalisasi tiap step diterima")
    ax.grid(alpha=0.3, which="both")
    ax.legend()
    fig.savefig(outdir / "residual_history.png", dpi=300, bbox_inches="tight")
    plt.close(fig)
    paths.append(outdir / "residual_history.png")
    return paths


def plot_jacobian(model: Model, res: SimResult, outdir: Path) -> list[Path]:
    outdir = Path(outdir)
    paths = []
    if res.jacobian0 is None:
        return paths
    J = res.jacobian0
    fig, ax = plt.subplots(figsize=(6, 6), dpi=150)
    ax.spy(J, markersize=1.0)
    ax.set_title(f"Pola elemen nol Jacobian ({J.shape[0]} x {J.shape[1]})")
    path = outdir / "jacobian_spy.png"
    fig.savefig(path, dpi=300, bbox_inches="tight")
    plt.close(fig)
    paths.append(path)

    if res.jacobian_state0 is not None:
        x0 = res.jacobian_state0
        p, sw, sg = x0[0::3], x0[1::3], x0[2::3]
        diag = {
            "p": (p, 2, "tab:blue"),
            "Sw": (sw, 1, "tab:orange"),
            "Sg": (sg, 2, "tab:green"),
        }
        fig, axes = plt.subplots(1, 3, figsize=(11, 3.5), dpi=150)
        for ax, (name, (vals, comp, color)) in zip(axes, diag.items()):
            ax.plot(vals, color=color, lw=1.2)
            ax.set_title(f"Profil awal {name} per blok")
            ax.set_xlabel("Indeks blok (i + Nx j)")
            ax.grid(alpha=0.3)
        fig.savefig(outdir / "initial_profiles.png", dpi=300,
                    bbox_inches="tight")
        plt.close(fig)
        paths.append(outdir / "initial_profiles.png")
    return paths


def plot_center_profile(model: Model, res: SimResult, outdir: Path) -> Path:
    cfg = model.cfg
    arr = res.arrays()
    j = cfg.well_j - 1
    fig, ax = plt.subplots(figsize=(7, 4), dpi=150)
    for tt in (0.0, 30.0, 90.0, cfg.t_end_day):
        idx = _nearest_index(arr["t"], tt)
        prow = arr["p"][idx].reshape(cfg.ny, cfg.nx)[j, :]
        x = (np.arange(cfg.nx) + 0.5) * cfg.dx_ft
        ax.plot(x, prow, "o-", ms=3, label=f"t = {arr['t'][idx]:.0f} hari")
    ax.set_xlabel("x (ft)")
    ax.set_ylabel("Tekanan (psia)")
    ax.set_title("Profil tekanan pada baris sumur")
    ax.grid(alpha=0.3)
    ax.legend()
    path = Path(outdir) / "pressure_profile.png"
    fig.savefig(path, dpi=300, bbox_inches="tight")
    plt.close(fig)
    return path
