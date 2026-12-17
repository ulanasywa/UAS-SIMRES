import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cssAt, gradientCss } from "./colors";

/**
 * Viewer matriks Jacobian: zoom (scroll / tombol), geser (drag), nilai muncul saat kursor diarahkan,
 * dan saat di-zoom label variabel tampil: kolom = variabel [p, Sw, Sg], baris = persamaan [Ro, Rw, Rg] per blok.
 */

const GL = 54; // lebar gutter kiri (label baris)
const GT = 46; // tinggi gutter atas (label kolom)
const MAX_CELL = 120; // ukuran sel maksimum (px) saat zoom penuh
const LABEL_CELL = 14; // ukuran sel minimum agar label p/Sw/Sg per kolom ditampilkan
const VALUE_CELL = 44; // ukuran sel minimum agar nilai ditulis di dalam sel

const COL_NAMES = ["p", "Sw", "Sg"] as const;
const ROW_NAMES = ["Ro", "Rw", "Rg"] as const;
const ROW_DESC = ["persamaan oil", "persamaan air", "persamaan gas"] as const;
const COL_DESC = ["tekanan", "saturasi air", "saturasi gas"] as const;
const COL_COLOR = ["#1d4ed8", "#0284c7", "#15803d"];
const ROW_COLOR = ["#c2410c", "#0284c7", "#15803d"];

const fmtVal = (v: number, d = 4) => v.toExponential(d).replace(".", ",");

/** persegi bersudut membulat; kembali ke fillRect bila API roundRect tidak ada */
function fillRound(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  if (r > 0.5 && typeof ctx.roundRect === "function") {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fill();
  } else {
    ctx.fillRect(x, y, w, h);
  }
}

type View = { s: number; ox: number; oy: number };
type Hover = { i: number; j: number; x: number; y: number };

export default function JacobianCanvas({
  rows,
  cols,
  vals,
  n,
  nx,
}: {
  rows: number[];
  cols: number[];
  vals: number[];
  n: number;
  nx?: number;
}) {
  // pencarian nilai per (baris, kolom) untuk hover; hanya entri tak nol yang disimpan
  const lookup = useMemo(() => {
    const m = new Map<number, number>();
    for (let k = 0; k < vals.length; k++) m.set(rows[k] * n + cols[k], vals[k]);
    return m;
  }, [rows, cols, vals, n]);
  const valueAt = (i: number, j: number) => lookup.get(i * n + j) ?? 0;
  const wrapRef = useRef<HTMLDivElement>(null);
  const baseRef = useRef<HTMLCanvasElement>(null);
  const overRef = useRef<HTMLCanvasElement>(null);
  const [box, setBox] = useState({ w: 680, h: 680 });
  const [full, setFull] = useState(false);
  const W = box.w;
  const H = box.h;
  const [view, setView] = useState<View>({ s: 1, ox: 0, oy: 0 });
  const [hover, setHover] = useState<Hover | null>(null);
  const drag = useRef<{ x: number; y: number; ox: number; oy: number; moved: boolean } | null>(null);
  const [dragging, setDragging] = useState(false);

  const PW = W - GL;
  const PH = H - GT;
  // matriks mengisi seluruh area plot: skala x dan y dihitung terpisah, zoom (view.s) mengalikan keduanya
  const fx = PW / Math.max(1, n);
  const fy = PH / Math.max(1, n);
  const kMax = Math.max(2, MAX_CELL / Math.max(1e-6, Math.min(fx, fy)));

  // rentang log10|J| untuk heatmap
  const range = useMemo(() => {
    let lo = Infinity;
    let hi = -Infinity;
    for (const v of vals) {
      const a = Math.abs(v);
      if (a > 1e-30) {
        const l = Math.log10(a);
        if (l < lo) lo = l;
        if (l > hi) hi = l;
      }
    }
    if (!Number.isFinite(lo)) lo = -30;
    if (!Number.isFinite(hi)) hi = 0;
    return { lo, hi, span: Math.max(1e-9, hi - lo) };
  }, [vals]);

  const clampView = useCallback(
    (v: View): View => {
      const s = Math.max(1, Math.min(kMax, v.s));
      const ox = Math.min(0, Math.max(PW - s * PW, v.ox));
      const oy = Math.min(0, Math.max(PH - s * PH, v.oy));
      return { s, ox, oy };
    },
    [kMax, PW, PH],
  );

  // ukuran: persegi mengikuti lebar wadah; layar penuh memakai seluruh jendela (di bawah baris kontrol)
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const upd = () => {
      if (full) {
        setBox({ w: Math.max(360, window.innerWidth - 48), h: Math.max(300, window.innerHeight - 96) });
      } else {
        // penuh selebar kartu; tinggi mengikuti jendela supaya satu layar cukup
        const w = Math.max(360, Math.floor(el.clientWidth));
        setBox({ w, h: Math.max(420, Math.min(Math.round(w * 0.62), window.innerHeight - 200)) });
      }
    };
    upd();
    window.addEventListener("resize", upd);
    if (full) return () => window.removeEventListener("resize", upd);
    const ro = new ResizeObserver(upd);
    ro.observe(el);
    return () => {
      window.removeEventListener("resize", upd);
      ro.disconnect();
    };
  }, [full]);

  // layar penuh: Esc keluar, halaman di belakang tidak ikut scroll; coba juga fullscreen asli peramban/jendela
  useEffect(() => {
    if (!full) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFull(false);
    };
    const onFs = () => {
      if (!document.fullscreenElement) setFull(false);
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", onFs);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    let native = false;
    wrapRef.current?.requestFullscreen?.().then(() => { native = true; }).catch(() => {});
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("fullscreenchange", onFs);
      document.body.style.overflow = prev;
      if (native && document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    };
  }, [full]);

  // tampilan awal (muat penuh) bila ukuran atau n berubah
  useEffect(() => {
    setView(clampView({ s: 1, ox: 0, oy: 0 }));
  }, [clampView]);

  const zoomAt = useCallback(
    (factor: number, cx: number, cy: number) => {
      setView((v) => {
        const s = Math.max(1, Math.min(kMax, v.s * factor));
        const k = s / v.s;
        // titik di bawah kursor tetap di tempatnya
        return clampView({ s, ox: cx - (cx - v.ox) * k, oy: cy - (cy - v.oy) * k });
      });
    },
    [kMax, clampView],
  );

  // wheel harus non-passive agar halaman tidak ikut scroll
  useEffect(() => {
    const c = overRef.current;
    if (!c) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = c.getBoundingClientRect();
      zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left - GL, e.clientY - r.top - GT);
    };
    c.addEventListener("wheel", onWheel, { passive: false });
    return () => c.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  /* ----------------------------------------------------------------- lapisan dasar */
  useEffect(() => {
    const canvas = baseRef.current;
    if (!canvas || n <= 0) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);

    const { ox, oy } = view;
    const sx = view.s * fx;
    const sy = view.s * fy;
    const sm = Math.min(sx, sy);
    const j0 = Math.max(0, Math.floor(-ox / sx));
    const j1 = Math.min(n, Math.ceil((PW - ox) / sx));
    const i0 = Math.max(0, Math.floor(-oy / sy));
    const i1 = Math.min(n, Math.ceil((PH - oy) / sy));

    // ---- sel
    ctx.save();
    ctx.beginPath();
    ctx.rect(GL, GT, PW, PH);
    ctx.clip();
    // blok 3×3 di diagonal diberi latar halus supaya struktur per blok terbaca
    ctx.fillStyle = "#eef2f9";
    for (let b = Math.floor(i0 / 3); b < Math.ceil(i1 / 3); b++) {
      fillRound(ctx, GL + ox + b * 3 * sx + 1, GT + oy + b * 3 * sy + 1, 3 * sx - 2, 3 * sy - 2, Math.min(6, sm * 0.5));
    }
    const gap = sm >= 8 ? 1 : 0;
    const showVals = sx >= VALUE_CELL && sy >= 17;
    if (showVals) {
      ctx.font = "10.5px Inter, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
    }
    // hanya entri tak nol yang digambar, jadi 25 × 25 sel (1875 × 1875) tetap ringan saat zoom dan geser
    for (let k = 0; k < vals.length; k++) {
      const i = rows[k];
      const j = cols[k];
      if (i < i0 || i >= i1 || j < j0 || j >= j1) continue;
      const raw = vals[k];
      const a = Math.abs(raw);
      if (a <= 1e-30) continue;
      const x = GL + ox + j * sx;
      const y = GT + oy + i * sy;
      const t = (Math.log10(a) - range.lo) / range.span;
      ctx.fillStyle = cssAt(t, "jac");
      const w = gap ? sx - gap : Math.max(1, Math.ceil(sx));
      const h = gap ? sy - gap : Math.max(1, Math.ceil(sy));
      fillRound(ctx, x, y, w, h, gap ? Math.min(3, sm * 0.22) : 0);
      if (showVals) {
        ctx.fillStyle = t > 0.62 ? "#0f172a" : "#ffffff";
        ctx.fillText(fmtVal(raw, 1), x + w / 2, y + h / 2);
      }
    }

    // ---- batas blok (tiap 3 baris/kolom); garis per sel tidak digambar, celah antar sel sudah cukup
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(71,85,105,0.18)";
    ctx.beginPath();
    for (let k = Math.ceil(j0 / 3) * 3; k <= j1; k += 3) {
      const px = Math.round(GL + ox + k * sx) + 0.5;
      ctx.moveTo(px, GT);
      ctx.lineTo(px, GT + PH);
    }
    for (let k = Math.ceil(i0 / 3) * 3; k <= i1; k += 3) {
      const py = Math.round(GT + oy + k * sy) + 0.5;
      ctx.moveTo(GL, py);
      ctx.lineTo(GL + PW, py);
    }
    ctx.stroke();

    ctx.restore();

    // ---- label kolom (atas) dan baris (kiri)
    ctx.fillStyle = "#6b7280";
    ctx.font = "10px Inter, system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillText("↓ persamaan", 4, GT - 24);
    ctx.fillText("→ variabel", 4, GT - 10);

    const nb = Math.floor(n / 3);
    const perCol = sx >= LABEL_CELL;
    const perRow = sy >= 11;
    // pilih kelipatan blok yang jaraknya cukup lebar bila label per blok tidak muat
    const colStep = Math.max(1, Math.ceil(26 / (3 * sx)));
    const rowStep = Math.max(1, Math.ceil(16 / (3 * sy)));
    const b0 = Math.max(0, Math.floor(j0 / 3));
    const b1 = Math.min(nb, Math.ceil(j1 / 3));
    const r0 = Math.max(0, Math.floor(i0 / 3));
    const r1 = Math.min(nb, Math.ceil(i1 / 3));

    // kolom
    ctx.save();
    ctx.beginPath();
    ctx.rect(GL, 0, PW, GT);
    ctx.clip();
    if (perCol) {
      ctx.font = `${sx >= 22 ? 11 : 10}px Inter, system-ui, sans-serif`;
      for (let j = j0; j < j1; j++) {
        const cx = GL + ox + j * sx + sx / 2;
        ctx.save();
        ctx.translate(cx, GT - 4);
        ctx.rotate(-Math.PI / 2);
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillStyle = COL_COLOR[j % 3];
        ctx.fillText(`${COL_NAMES[j % 3]}${Math.floor(j / 3) + 1}`, 0, 0);
        ctx.restore();
      }
    } else {
      ctx.font = "600 10px Inter, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "#374151";
      for (let b = b0; b < b1; b++) {
        if (b % colStep !== 0) continue;
        ctx.fillText(String(b + 1), GL + ox + (b * 3 + 1.5) * sx, GT - 6);
      }
    }
    ctx.restore();

    // baris
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, GT, GL, PH);
    ctx.clip();
    if (perRow) {
      ctx.font = `${sy >= 22 ? 11 : 10}px Inter, system-ui, sans-serif`;
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      for (let i = i0; i < i1; i++) {
        ctx.fillStyle = ROW_COLOR[i % 3];
        ctx.fillText(`${ROW_NAMES[i % 3]}${Math.floor(i / 3) + 1}`, GL - 5, GT + oy + i * sy + sy / 2);
      }
    } else {
      ctx.font = "600 10px Inter, system-ui, sans-serif";
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#374151";
      for (let b = r0; b < r1; b++) {
        if (b % rowStep !== 0) continue;
        ctx.fillText(String(b + 1), GL - 5, GT + oy + (b * 3 + 1.5) * sy);
      }
    }
    ctx.restore();

    // bingkai area plot
    ctx.strokeStyle = "#d5d9e0";
    ctx.lineWidth = 1;
    ctx.strokeRect(GL + 0.5, GT + 0.5, PW - 1, PH - 1);
  }, [rows, cols, vals, n, view, W, H, PW, PH, fx, fy, range]);

  /* ------------------------------------------------------------------ lapisan hover */
  useEffect(() => {
    const canvas = overRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (!hover) return;
    const { ox, oy } = view;
    const sx = view.s * fx;
    const sy = view.s * fy;
    const x = GL + ox + hover.j * sx;
    const y = GT + oy + hover.i * sy;
    ctx.save();
    ctx.beginPath();
    ctx.rect(GL, GT, PW, PH);
    ctx.clip();
    ctx.fillStyle = "rgba(59,130,246,0.10)";
    ctx.fillRect(GL, y, PW, sy); // baris
    ctx.fillRect(x, GT, sx, PH); // kolom
    // blok 3×3 yang memuat sel ini (persamaan blok baris × variabel blok kolom)
    ctx.strokeStyle = "rgba(37,99,235,0.75)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(
      GL + ox + Math.floor(hover.j / 3) * 3 * sx + 0.5,
      GT + oy + Math.floor(hover.i / 3) * 3 * sy + 0.5,
      3 * sx - 1,
      3 * sy - 1,
    );
    ctx.strokeStyle = "#111827";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x + 0.5, y + 0.5, Math.max(2, sx - 1), Math.max(2, sy - 1));
    ctx.restore();
    // tandai label di gutter
    ctx.fillStyle = "rgba(59,130,246,0.18)";
    ctx.fillRect(x, 0, sx, GT);
    ctx.fillRect(0, y, GL, sy);
  }, [hover, view, W, H, PW, PH, fx, fy]);

  /* ---------------------------------------------------------------------- interaksi */
  const pos = (e: React.PointerEvent | React.MouseEvent) => {
    const r = (overRef.current as HTMLCanvasElement).getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    const p = pos(e);
    drag.current = { x: p.x, y: p.y, ox: view.ox, oy: view.oy, moved: false };
    (e.target as Element).setPointerCapture?.(e.pointerId);
    setDragging(true);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const p = pos(e);
    const d = drag.current;
    if (d) {
      const dx = p.x - d.x;
      const dy = p.y - d.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
      if (d.moved) setView((v) => clampView({ s: v.s, ox: d.ox + dx, oy: d.oy + dy }));
    }
    const mx = p.x - GL;
    const my = p.y - GT;
    if (mx < 0 || my < 0 || mx >= PW || my >= PH) return setHover(null);
    const j = Math.floor((mx - view.ox) / (view.s * fx));
    const i = Math.floor((my - view.oy) / (view.s * fy));
    if (i < 0 || j < 0 || i >= n || j >= n) return setHover(null);
    setHover({ i, j, x: p.x, y: p.y });
  };
  const onPointerUp = () => {
    drag.current = null;
    setDragging(false);
  };
  const reset = () => setView(clampView({ s: 1, ox: 0, oy: 0 }));
  const center = { x: PW / 2, y: PH / 2 };

  // keterangan hover
  const info = (() => {
    if (!hover) return null;
    const { i, j } = hover;
    const v = valueAt(i, j);
    const blk = (k: number) => {
      const b = Math.floor(k / 3) + 1;
      return nx && nx > 0 ? `blok ${b} (${((b - 1) % nx) + 1}, ${Math.floor((b - 1) / nx) + 1})` : `blok ${b}`;
    };
    return {
      row: `${ROW_NAMES[i % 3]} · ${ROW_DESC[i % 3]} · ${blk(i)}`,
      col: `${COL_NAMES[j % 3]} · ${COL_DESC[j % 3]} · ${blk(j)}`,
      val: Math.abs(v) > 1e-30 ? fmtVal(v, 5) : "0",
      log: Math.abs(v) > 1e-30 ? `log₁₀|J| = ${Math.log10(Math.abs(v)).toFixed(2).replace(".", ",")}` : "tidak ada koneksi (nol struktural)",
      diag: i === j,
    };
  })();

  const tipLeft = hover ? (hover.x > W - 290 ? hover.x - 280 : hover.x + 14) : 0;
  const tipTop = hover ? (hover.y > H - 130 ? hover.y - 120 : hover.y + 14) : 0;

  return (
    <div className={"jac-viewer" + (full ? " is-full" : "")} ref={wrapRef}>
      <div className="jac-bar" style={{ width: W }}>
        <div className="jac-legend">
          <span className="jac-legend-t">Besar elemen |J|</span>
          <span>{fmtVal(Math.pow(10, range.lo), 1)}</span>
          <div style={{ background: gradientCss("jac") }} />
          <span>{fmtVal(Math.pow(10, range.hi), 1)}</span>
        </div>
        <div className="jac-zoom">
          <button type="button" onClick={() => zoomAt(1.6, center.x, center.y)} aria-label="Perbesar" title="Perbesar">+</button>
          <button type="button" onClick={() => zoomAt(1 / 1.6, center.x, center.y)} aria-label="Perkecil" title="Perkecil">−</button>
          <button type="button" onClick={reset} aria-label="Reset zoom" title="Reset (klik dua kali pada matriks)">⤢</button>
          <span>{Math.round(view.s * 100)}%</span>
          <button
            type="button"
            onClick={() => setFull((f) => !f)}
            aria-label={full ? "Keluar layar penuh" : "Layar penuh"}
            title={full ? "Keluar layar penuh (Esc)" : "Layar penuh"}
          >
            {full ? "✕" : "⛶"}
          </button>
        </div>
      </div>
      <div className="jac-stage" style={{ width: W, height: H }}>
        <canvas ref={baseRef} className="jac-canvas" style={{ width: W, height: H }} />
        <canvas
          ref={overRef}
          className={"jac-over" + (dragging ? " grabbing" : "")}
          style={{ width: W, height: H }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onPointerLeave={() => { if (!drag.current) setHover(null); }}
          onDoubleClick={reset}
        />
        {hover && info ? (
          <div className="jac-tip" style={{ left: tipLeft, top: tipTop }}>
            <b>J = {info.val}</b>
            <span>{info.log}{info.diag ? " · diagonal" : ""}</span>
            <span>baris {hover.i + 1}: {info.row}</span>
            <span>kolom {hover.j + 1}: {info.col}</span>
          </div>
        ) : null}
      </div>
    </div>
  );
}
