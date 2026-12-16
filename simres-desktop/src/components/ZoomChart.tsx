import React, { useCallback, useEffect, useRef, useState } from "react";
import { ResponsiveContainer } from "recharts";

/**
 * Pembungkus grafik Recharts yang menambah zoom dan geser pada sumbu x (jendela indeks data):
 *  - Ctrl + scroll (atau pinch trackpad) atau tombol +/−: zoom di sekitar kursor
 *  - seret: geser saat sudah di-zoom
 *  - klik dua kali atau tombol ⤢: reset
 * Sumbu y menyesuaikan data yang terlihat. Tooltip hover tetap dari Recharts.
 * `children` menerima data yang terlihat dan status zoom (untuk mengatur domain sumbu x bila perlu).
 */
type Win = { a: number; b: number } | null;

export default function ZoomChart<T>({
  data,
  height,
  children,
}: {
  data: T[];
  height: number;
  children: (view: T[], zoomed: boolean) => React.ReactElement;
}) {
  const n = data.length;
  const [win, setWin] = useState<Win>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; a: number; moved: boolean } | null>(null);
  const [dragging, setDragging] = useState(false);
  const minVis = Math.min(3, n);

  // data berganti ukuran (run baru): kembali ke tampilan penuh
  useEffect(() => setWin(null), [n]);

  const a = win ? Math.min(win.a, Math.max(0, n - minVis)) : 0;
  const b = win ? Math.min(win.b, n - 1) : n - 1;
  const vis = b - a + 1;
  const zoomed = win !== null && vis < n;
  const view = zoomed ? data.slice(a, b + 1) : data;

  // batas area plot (pixel) supaya pecahan posisi kursor akurat
  const plot = useCallback((): { left: number; width: number } => {
    const box = boxRef.current;
    const g = box?.querySelector(".recharts-cartesian-grid") as SVGGraphicsElement | null;
    const r = (g ?? box)!.getBoundingClientRect();
    return { left: r.left, width: Math.max(1, r.width) };
  }, []);

  const zoomTo = useCallback(
    (dir: 1 | -1, frac: number, strength = 1.35) => {
      setWin((w) => {
        const ca = w ? w.a : 0;
        const cb = w ? w.b : n - 1;
        const cv = cb - ca + 1;
        let nv = dir > 0 ? Math.min(cv - 1, Math.round(cv / strength)) : Math.max(cv + 1, Math.round(cv * strength));
        nv = Math.max(minVis, Math.min(n, nv));
        if (nv >= n) return null;
        const center = ca + frac * (cv - 1);
        let na = Math.round(center - frac * (nv - 1));
        na = Math.max(0, Math.min(n - nv, na));
        return { a: na, b: na + nv - 1 };
      });
    },
    [n, minVis],
  );

  // Ctrl + wheel harus non-passive agar halaman tidak ikut zoom/scroll
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return; // scroll biasa tetap menggulir halaman
      e.preventDefault();
      const p = plot();
      const frac = Math.max(0, Math.min(1, (e.clientX - p.left) / p.width));
      zoomTo(e.deltaY < 0 ? 1 : -1, frac, 1 + Math.min(0.6, Math.abs(e.deltaY) * 0.004));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [plot, zoomTo]);

  const onPointerDown = (e: React.PointerEvent) => {
    if (!zoomed || (e.target as Element).closest(".zc-tools")) return;
    drag.current = { x: e.clientX, a, moved: false };
    setDragging(true);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    if (Math.abs(dx) > 3) d.moved = true;
    if (!d.moved) return;
    const shift = Math.round((-dx / plot().width) * (vis - 1));
    const na = Math.max(0, Math.min(n - vis, d.a + shift));
    setWin({ a: na, b: na + vis - 1 });
  };
  const endDrag = () => {
    drag.current = null;
    setDragging(false);
  };

  return (
    <div
      ref={boxRef}
      className={"zc" + (zoomed ? " zoomed" : "") + (dragging ? " dragging" : "")}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onPointerLeave={endDrag}
      onDoubleClick={() => setWin(null)}
      title="Ctrl + scroll: zoom · seret: geser · klik dua kali: reset"
    >
      <ResponsiveContainer width="100%" height={height}>
        {children(view, zoomed)}
      </ResponsiveContainer>
      {n >= 4 ? (
        <div className="zc-tools">
          {zoomed ? <span>{view.length} dari {n} titik</span> : null}
          <button type="button" onClick={() => zoomTo(1, 0.5)} aria-label="Perbesar" title="Perbesar">+</button>
          <button type="button" onClick={() => zoomTo(-1, 0.5)} disabled={!zoomed} aria-label="Perkecil" title="Perkecil">−</button>
          <button type="button" onClick={() => setWin(null)} disabled={!zoomed} aria-label="Reset zoom" title="Reset (klik dua kali pada grafik)">⤢</button>
        </div>
      ) : null}
    </div>
  );
}
