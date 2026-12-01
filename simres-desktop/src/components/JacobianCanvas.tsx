import { useEffect, useRef } from "react";
import { cssAt } from "./colors";

export default function JacobianCanvas({
  values,
  n,
  mode,
}: {
  values: number[];
  n: number;
  mode: "heat" | "spy";
}) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || n <= 0 || values.length < n * n) return;
    const W = 680;
    const H = 680;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#050a12";
    ctx.fillRect(0, 0, W, H);
    const cell = W / n;

    if (mode === "heat") {
      let lo = Infinity;
      let hi = -Infinity;
      for (const v of values) {
        const a = Math.abs(v);
        if (a > 1e-30) {
          const l = Math.log10(a);
          if (l < lo) lo = l;
          if (l > hi) hi = l;
        }
      }
      if (!Number.isFinite(lo)) lo = -30;
      if (!Number.isFinite(hi)) hi = 0;
      const span = Math.max(1e-9, hi - lo);
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
          const v = Math.abs(values[i * n + j]);
          if (v <= 1e-30) continue;
          const t = (Math.log10(v) - lo) / span;
          ctx.fillStyle = cssAt(t, "p");
          ctx.fillRect(j * cell, i * cell, Math.ceil(cell), Math.ceil(cell));
        }
      }
    } else {
      ctx.fillStyle = "#22d3ee";
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
          if (Math.abs(values[i * n + j]) > 1e-30) {
            ctx.fillRect(j * cell, i * cell, Math.max(1, cell - 0.2), Math.max(1, cell - 0.2));
          }
        }
      }
    }

    ctx.strokeStyle = "rgba(148,163,184,0.10)";
    ctx.lineWidth = 0.5;
    for (let k = 0; k <= n; k += 3) {
      const p = k * cell;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, H);
      ctx.moveTo(0, p);
      ctx.lineTo(W, p);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(244,63,94,0.45)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(W, H);
    ctx.stroke();
  }, [values, n, mode]);

  return <canvas ref={ref} className={"jac-canvas " + mode} />;
}
