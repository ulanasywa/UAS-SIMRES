"""CLI: python -m simres_py [--params case.json] [--set kunci=nilai ...] [--out folder]
       python -m simres_py --stdio     (dipakai app desktop: JSON parameter dari stdin, JSON hasil ke stdout)

`--params` membaca JSON dengan nama field yang sama dengan UI (camelCase, mis. dxFt, wellBhpPsia).
`--set` menimpa satu field (nama camelCase atau snake_case), mis. --set tEndDay=60 --set wellType=gas_injector.
"""
from __future__ import annotations

import argparse
import csv
import json
import sys
import time
from dataclasses import asdict
from pathlib import Path

import numpy as np

from . import SimError, SimParams, simulate


def _parse_value(text: str):
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        return text  # string biasa, mis. gas_injector


def _finite(o):
    """Ganti NaN/Inf dengan None agar JSON valid bagi JSON.parse dan serde_json."""
    if isinstance(o, float):
        return o if np.isfinite(o) else None
    if isinstance(o, dict):
        return {k: _finite(v) for k, v in o.items()}
    if isinstance(o, list):
        return [_finite(v) for v in o]
    return o


PROGRESS_TAG = "@@SIMRES_PROGRESS "
PROGRESS_EVERY_S = 0.08  # paling sering 12 kali per detik; langkah di antaranya dilewati


def _progress_writer():
    """Callback progress: satu baris JSON berawalan PROGRESS_TAG ke stderr, dibatasi laju kirimnya."""
    last = [0.0]

    def emit(ev: dict) -> None:
        now = time.perf_counter()
        # langkah ditolak selalu dikirim (jarang, dan menarik); yang diterima dibatasi waktu
        if ev.get("accepted") and now - last[0] < PROGRESS_EVERY_S:
            return
        last[0] = now
        try:
            sys.stderr.write(PROGRESS_TAG + json.dumps(_finite(ev), allow_nan=False) + "\n")
            sys.stderr.flush()
        except (OSError, ValueError):
            pass  # progres hanya tambahan, jangan menggagalkan simulasi

    return emit


def _stdio(progress: bool = False) -> int:
    """Mode untuk app desktop: kontrak yang sama dengan perintah run_simulation di Tauri.

    Dengan `--progress`, jalannya iterasi dikirim ke stderr (lihat PROGRESS_TAG); tanpa itu stderr hanya berisi pesan galat.
    """
    for stream in (sys.stdin, sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8")
    try:
        raw = json.loads(sys.stdin.read() or "{}")
        cfg = SimParams.from_dict(raw)
        res = simulate(cfg, _progress_writer() if progress else None)
    except SimError as e:
        print(str(e), file=sys.stderr)  # pesan input tidak valid, ditampilkan apa adanya oleh UI
        return 2
    except (json.JSONDecodeError, TypeError, ValueError) as e:
        print(f"Parameter tidak dapat dibaca: {e}", file=sys.stderr)
        return 2
    try:
        text = json.dumps(res.to_dict(), allow_nan=False)
    except ValueError:
        text = json.dumps(_finite(res.to_dict()), allow_nan=False)
    sys.stdout.write(text)
    sys.stdout.flush()
    return 0


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="simres_py", description="Simulator reservoir 2D black oil 3 fasa (port dari sim.rs)")
    ap.add_argument("--params", type=Path, help="file JSON parameter (camelCase seperti UI)")
    ap.add_argument("--set", dest="sets", action="append", default=[], metavar="KUNCI=NILAI", help="timpa satu parameter")
    ap.add_argument("--out", type=Path, help="folder keluaran: result.json, history.csv, state.npz")
    ap.add_argument("--stdio", action="store_true", help="baca JSON parameter dari stdin, tulis JSON hasil ke stdout (untuk app desktop)")
    ap.add_argument("--progress", action="store_true", help="bersama --stdio: kirim progres tiap langkah waktu ke stderr")
    args = ap.parse_args(argv)

    if args.stdio:
        return _stdio(args.progress)

    raw: dict = json.loads(args.params.read_text(encoding="utf-8")) if args.params else {}
    for item in args.sets:
        if "=" not in item:
            ap.error(f"--set butuh format KUNCI=NILAI, dapat: {item!r}")
        k, v = item.split("=", 1)
        raw[k] = _parse_value(v)

    try:
        cfg = SimParams.from_dict(raw)
        res = simulate(cfg)
    except SimError as e:
        print(f"Input tidak valid: {e}", file=sys.stderr)
        return 2

    s = res.summary
    print(res.message)
    print(f"grid {res.nx} x {res.ny} | langkah diterima {s.accepted_steps}, ditolak {s.rejected_steps} | "
          f"Newton rata-rata {s.mean_newton_iter:.2f}, maks {s.max_newton_iter} | {res.elapsed_ms} ms")
    print(f"OIP {s.oip_stb:,.0f} STB | Np akhir {s.final_np_o_stb:,.1f} STB | "
          f"p sumur {s.final_p_well:.2f} psia | p rata-rata {s.final_p_avg:.2f} psia")
    print(f"galat Material Balance maks: oil {s.max_e_o_pct:.2e} %, air {s.max_e_w_pct:.2e} %, gas {s.max_e_g_pct:.2e} %")

    if args.out:
        args.out.mkdir(parents=True, exist_ok=True)
        (args.out / "result.json").write_text(json.dumps(res.to_dict()), encoding="utf-8")
        with open(args.out / "history.csv", "w", newline="", encoding="utf-8") as f:
            rows = [asdict(h) for h in res.history]
            w = csv.DictWriter(f, fieldnames=list(rows[0]))
            w.writeheader()
            w.writerows(rows)
        shape = (len(res.times), res.ny, res.nx)
        np.savez(args.out / "state.npz", times=res.times,
                 p=np.reshape(res.p, shape), sw=np.reshape(res.sw, shape), sg=np.reshape(res.sg, shape))
        print(f"keluaran ditulis ke {args.out}")
    return 0 if res.converged else 1


if __name__ == "__main__":
    raise SystemExit(main())
