import React, { useEffect, useMemo, useState } from "react";
import type { SimParams } from "../types";
import type { CodeBlock } from "../gridInfo";
import CodeView from "./CodeView";
import { useInfoHost } from "./InfoHost";
import { CONN_INFO } from "../connInfo";
import "../gridform.css";

const BETA_C = 0.001127;
const CX = "#7c3aed"; // koneksi arah x
const CY = "#d97706"; // koneksi arah y

const nf = (v: number, sig = 6) =>
  Number.isFinite(v) ? v.toLocaleString("id-ID", { maximumSignificantDigits: sig }) : "-";
const nInt = (v: number) => v.toLocaleString("id-ID");
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

type Dir = "L" | "R" | "B" | "T";
const DIRS: { d: Dir; label: string; di: number; dj: number; axis: "x" | "y" }[] = [
  { d: "L", label: "Kiri", di: -1, dj: 0, axis: "x" },
  { d: "R", label: "Kanan", di: 1, dj: 0, axis: "x" },
  { d: "B", label: "Bawah", di: 0, dj: -1, axis: "y" },
  { d: "T", label: "Atas", di: 0, dj: 1, axis: "y" },
];

const GRID_CODE: CodeBlock = {
  label: "model.py · Grid.__init__",
  lang: "py",
  src: `for j in range(ny):
    for i in range(1, nx):
        ea.append((i - 1) + nx * j)   # sel kiri
        eb.append(i + nx * j)         # sel kanan
        trans.append(BETA_C * cfg.k_md * (cfg.dy_ft * cfg.h_ft) / cfg.dx_ft)
for j in range(1, ny):
    for i in range(nx):
        ea.append(i + nx * (j - 1))   # sel bawah
        eb.append(i + nx * j)         # sel atas
        trans.append(BETA_C * cfg.k_md * (cfg.dx_ft * cfg.h_ft) / cfg.dy_ft)`,
  hl: [3, 4, 5, 8, 9, 10],
};

const NBR_CODE: CodeBlock = {
  label: "model.py · Grid.__init__ (daftar tetangga)",
  lang: "py",
  src: `neighbors = [[] for _ in range(n)]
for a, b in zip(ea, eb):
    neighbors[a].append(b)
    neighbors[b].append(a)
for v in neighbors:
    v.sort()   # urutkan agar pola deterministik`,
  hl: [3, 4],
};

const Sub = ({ children }: { children: React.ReactNode }) => <sub className="sym-sub">{children}</sub>;
const Sup = ({ children }: { children: React.ReactNode }) => <sup className="sym-sup">{children}</sup>;
/** Pecahan: pembilang di atas garis, penyebut di bawah. */
const Frac = ({ n, d }: { n: React.ReactNode; d: React.ReactNode }) => (
  <span className="mf">
    <span>{n}</span>
    <span>{d}</span>
  </span>
);
const V = ({ children }: { children: React.ReactNode }) => <i>{children}</i>;

type Tab = "index" | "trans" | "jac" | "code";
const TABS: { id: Tab; label: string }[] = [
  { id: "index", label: "Indeks & tetangga" },
  { id: "trans", label: "Transmissibility" },
  { id: "jac", label: "Pola untuk solver" },
  { id: "code", label: "Kode" },
];

export default function ConnectivityForm({ params }: { params: SimParams }) {
  const { nx, ny, dxFt, dyFt, hFt, kMd } = params;
  const [sel, setSel] = useState<{ i: number; j: number }>({
    i: clamp(params.wellI, 1, nx),
    j: clamp(params.wellJ, 1, ny),
  });
  const [focus, setFocus] = useState<Dir | null>(null);
  const [tab, setTab] = useState<Tab>("index");
  const { I, drawer, mark } = useInfoHost(CONN_INFO, params);

  // grid bisa berubah dari halaman lain
  useEffect(() => {
    setSel((s) => ({ i: clamp(s.i, 1, nx), j: clamp(s.j, 1, ny) }));
  }, [nx, ny]);

  const block = (i: number, j: number) => i - 1 + nx * (j - 1) + 1;
  const tx = (BETA_C * kMd * dyFt * hFt) / dxFt;
  const ty = (BETA_C * kMd * dxFt * hFt) / dyFt;
  const nx_conn = (nx - 1) * ny;
  const ny_conn = nx * (ny - 1);

  // geometri gambar: j = 1 di bawah (sama dengan keterangan "sel bawah / atas" di kode)
  const cs = clamp(Math.floor(560 / Math.max(nx, ny)), 14, 84);
  const pad = 34;
  const W = nx * cs + 2 * pad;
  const H = ny * cs + 2 * pad;
  const ctr = (i: number, j: number) => ({ x: pad + (i - 0.5) * cs, y: pad + (ny - j + 0.5) * cs });
  const box = cs * 0.62;
  const showNum = cs >= 24;

  const edgesPath = useMemo(() => {
    let d = "";
    for (let j = 1; j <= ny; j++) {
      for (let i = 1; i <= nx; i++) {
        const a = { x: pad + (i - 0.5) * cs, y: pad + (ny - j + 0.5) * cs };
        if (i < nx) d += `M${a.x},${a.y}h${cs}`;
        if (j < ny) d += `M${a.x},${a.y}v${-cs}`;
      }
    }
    return d;
  }, [nx, ny, cs]);

  const stubPath = useMemo(() => {
    let d = "";
    const e = 5; // setengah lebar palang
    for (let j = 1; j <= ny; j++) {
      const y = pad + (ny - j + 0.5) * cs;
      d += `M${pad + 0.5 * cs},${y}H${pad - 6}M${pad - 6},${y - e}v${2 * e}`;
      d += `M${pad + (nx - 0.5) * cs},${y}H${pad + nx * cs + 6}M${pad + nx * cs + 6},${y - e}v${2 * e}`;
    }
    for (let i = 1; i <= nx; i++) {
      const x = pad + (i - 0.5) * cs;
      d += `M${x},${pad + 0.5 * cs}V${pad - 6}M${x - e},${pad - 6}h${2 * e}`;
      d += `M${x},${pad + (ny - 0.5) * cs}V${pad + ny * cs + 6}M${x - e},${pad + ny * cs + 6}h${2 * e}`;
    }
    return d;
  }, [nx, ny, cs]);

  const nbrs = DIRS.map((o) => {
    const i = sel.i + o.di;
    const j = sel.j + o.dj;
    const ok = i >= 1 && i <= nx && j >= 1 && j <= ny;
    return { ...o, i, j, ok, b: ok ? block(i, j) : 0 };
  });
  const active = nbrs.filter((n) => n.ok);
  const me = block(sel.i, sel.j);
  const c0 = ctr(sel.i, sel.j);
  const focusN = focus ? nbrs.find((n) => n.d === focus && n.ok) : undefined;

  const onKey = (e: React.KeyboardEvent) => {
    const m: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
    const v = m[e.key];
    if (!v) return;
    e.preventDefault();
    setSel((s) => ({ i: clamp(s.i + v[0], 1, nx), j: clamp(s.j + v[1], 1, ny) }));
  };

  return (
    <div className="cn">
      {mark}
      {drawer}
      <div className="cn-sum">
        <div><span>Koneksi antar blok{I("nconn")}</span><b>{nInt(nx_conn + ny_conn)} <em><i style={{ color: CX }}>x {nInt(nx_conn)}</i> · <i style={{ color: CY }}>y {nInt(ny_conn)}</i></em></b></div>
        <div><span>Batas luar{I("boundary")}</span><b>No-flow</b></div>
        <div><span>Pembobotan fluks{I("upstream")}</span><b>Upstream</b></div>
      </div>

      <div className="cn-main">
        <div className="cn-left">
          <p className="cn-hint">Klik blok (atau pakai tombol panah) untuk melihat ke mana ia terhubung.</p>
          <svg
            className="cn-svg"
            viewBox={`0 0 ${W} ${H}`}
            style={{ maxWidth: `min(${W}px, calc((100vh - 300px) * ${(W / H).toFixed(4)}))` }}
            role="group"
            aria-label={`Jaringan koneksi grid ${nx} kali ${ny}`}
            tabIndex={0}
            onKeyDown={onKey}
          >
            {/* semua koneksi, tipis */}
            <path d={edgesPath} stroke="#c9ced8" strokeWidth={cs >= 30 ? 2 : 1.2} fill="none" />

            {/* batas luar: no-flow (garis pendek berujung palang) */}
            {cs >= 24 ? <path d={stubPath} stroke="#b4bac6" strokeWidth="2" fill="none" strokeLinecap="round" /> : null}

            {/* koneksi blok terpilih */}
            {active.map((n) => {
              const c = ctr(n.i, n.j);
              const col = n.axis === "x" ? CX : CY;
              const on = focus === n.d;
              return (
                <g key={n.d}>
                  <line x1={c0.x} y1={c0.y} x2={c.x} y2={c.y} stroke={col} strokeWidth={on ? 6 : 4} strokeLinecap="round" opacity={focus && !on ? 0.35 : 1} />
                  {cs >= 34 ? (
                    <g transform={`translate(${(c0.x + c.x) / 2},${(c0.y + c.y) / 2})`}>
                      <circle r="11" fill="#fff" stroke={col} strokeWidth="2" />
                      <text textAnchor="middle" dy="3.5" fontSize="10" fontWeight="700" fill={col}>
                        T{n.axis}
                      </text>
                    </g>
                  ) : null}
                </g>
              );
            })}

            {/* blok */}
            {Array.from({ length: ny }, (_, jj) => ny - jj).flatMap((j) =>
              Array.from({ length: nx }, (_, ii) => ii + 1).map((i) => {
                const c = ctr(i, j);
                const isSel = i === sel.i && j === sel.j;
                const nb = active.find((n) => n.i === i && n.j === j);
                const col = nb ? (nb.axis === "x" ? CX : CY) : "#a9b0bd";
                return (
                  <g
                    key={`${i}-${j}`}
                    onClick={() => {
                      setSel({ i, j });
                      setFocus(null);
                    }}
                    style={{ cursor: "pointer" }}
                  >
                    <rect
                      x={c.x - box / 2}
                      y={c.y - box / 2}
                      width={box}
                      height={box}
                      rx={Math.max(3, box * 0.18)}
                      fill={isSel ? "#111" : nb ? "#fff" : "#f4f5f8"}
                      stroke={isSel ? "#111" : col}
                      strokeWidth={nb ? 3 : 1.5}
                    />
                    {showNum ? (
                      <text x={c.x} y={c.y} textAnchor="middle" dominantBaseline="central" fontSize={clamp(box * 0.36, 9, 16)} fontWeight="700" fill={isSel ? "#fff" : "#2b303a"}>
                        {block(i, j)}
                      </text>
                    ) : null}
                  </g>
                );
              }),
            )}

            {/* sumbu */}
            {cs >= 22 ? (
              <g fontSize="10" fill="#6b7280" textAnchor="middle">
                {Array.from({ length: nx }, (_, k) => k + 1)
                  .filter((i) => nx <= 12 || i === 1 || i % 5 === 0 || i === nx)
                  .map((i) => (
                    <text key={`xi${i}`} x={pad + (i - 0.5) * cs} y={H - 8}>
                      {i}
                    </text>
                  ))}
                {Array.from({ length: ny }, (_, k) => k + 1)
                  .filter((j) => ny <= 12 || j === 1 || j % 5 === 0 || j === ny)
                  .map((j) => (
                    <text key={`yj${j}`} x={10} y={pad + (ny - j + 0.5) * cs + 3}>
                      {j}
                    </text>
                  ))}
              </g>
            ) : null}
          </svg>
          <div className="cn-legend">
            <span><i style={{ background: CX }} /> Arah x (T<Sub>x</Sub>)</span>
            <span><i style={{ background: CY }} /> Arah y (T<Sub>y</Sub>)</span>
            <span><i className="stub" /> Batas luar: no-flow, tidak ada koneksi</span>
            <span className="cn-axes">i → kanan · j ↑ atas · angka di blok = nomor blok</span>
          </div>
        </div>

        <div className="cn-right">
          <section className="cn-card">
            <div className="cn-head">
              <span className="cn-badge">{me}</span>
              <div>
                <h3>Blok {me}</h3>
                <span>i = {sel.i}, j = {sel.j} · terhubung ke {active.length} blok</span>
              </div>
            </div>
            <ul className="cn-list">
              {nbrs.map((n) => {
                const t = n.axis === "x" ? tx : ty;
                const col = n.axis === "x" ? CX : CY;
                return n.ok ? (
                  <li key={n.d}>
                    <button
                      type="button"
                      className={focus === n.d ? "on" : ""}
                      onMouseEnter={() => setFocus(n.d)}
                      onMouseLeave={() => setFocus(null)}
                      onFocus={() => setFocus(n.d)}
                      onBlur={() => setFocus(null)}
                      onClick={() => {
                        setSel({ i: n.i, j: n.j });
                        setFocus(null);
                      }}
                      title="Klik untuk pindah ke blok ini"
                    >
                      <i style={{ background: col }} />
                      <span className="cn-dir">{n.label}</span>
                      <span className="cn-to">blok {n.b}</span>
                      <b>T<Sub>{n.axis}</Sub> {nf(t, 4)}</b>
                    </button>
                  </li>
                ) : (
                  <li key={n.d} className="off">
                    <span className="cn-dir">{n.label}</span>
                    <span className="cn-to">no-flow</span>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="cn-card cn-formulas">
            <div className="cn-tabs" role="tablist" aria-label="Rumus utama">
              {TABS.map((t) => (
                <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={tab === t.id ? "on" : ""} onClick={() => setTab(t.id)}>
                  {t.label}
                </button>
              ))}
            </div>

            {tab === "index" ? (
              <div className="cn-pane">
                <p className="cn-lead">Sebelum solver jalan, grid cuma jadi daftar: nomor tiap blok dan pasangan blok yang bersebelahan.</p>
                <div className="mf-row">
                  <span className="mf-eq">
                    <V>n</V> = <V>i</V> + <V>N</V><Sub>x</Sub>(<V>j</V> − 1){I("index")}
                  </span>
                  <span className="mf-num">
                    blok ini: {me} = {sel.i} + {nx}({sel.j} − 1), dengan <V>i</V> = 1…{nx}, <V>j</V> = 1…{ny}
                  </span>
                </div>
                <div className="mf-row">
                  <span className="mf-eq mf-small">
                    kiri <V>n</V> − 1{"  "}kanan <V>n</V> + 1{"  "}bawah <V>n</V> − <V>N</V><Sub>x</Sub>{"  "}atas <V>n</V> + <V>N</V><Sub>x</Sub>{I("nbr")}
                  </span>
                  <span className="mf-num">
                    {nbrs.map((n) => (n.ok ? `${n.label.toLowerCase()} ${n.b}` : `${n.label.toLowerCase()} tidak ada (no-flow)`)).join(" · ")}
                  </span>
                  <span className="mf-num">tetangga hanya ada bila <V>i</V> &gt; 1 (kiri), <V>i</V> &lt; <V>N</V><Sub>x</Sub> (kanan), <V>j</V> &gt; 1 (bawah), <V>j</V> &lt; <V>N</V><Sub>y</Sub> (atas)</span>
                </div>
                <div className="mf-row">
                  <span className="mf-eq">
                    <V>N</V><Sub>koneksi</Sub> = (<V>N</V><Sub>x</Sub> − 1)<V>N</V><Sub>y</Sub> + <V>N</V><Sub>x</Sub>(<V>N</V><Sub>y</Sub> − 1){I("nconn")}
                  </span>
                  <span className="mf-num">
                    = ({nx} − 1)·{ny} + {nx}·({ny} − 1) = {nInt(nx_conn)} + {nInt(ny_conn)} = <b>{nInt(nx_conn + ny_conn)}</b>
                  </span>
                </div>
              </div>
            ) : null}

            {tab === "trans" ? (
              <div className="cn-pane">
                <p className="cn-lead">Bobot tiap koneksi: seberapa mudah fluida lewat. Dihitung sekali dari geometri dan permeabilitas, lalu diserahkan ke solver.</p>
                <div className={`mf-row${focusN?.axis === "x" ? " hot" : ""}`}>
                  <span className="mf-eq">
                    <V>T</V><Sub>x</Sub> = <V>β</V><Sub>c</Sub> · <V>k</V> · <Frac n={<><V>Δy</V> · <V>h</V></>} d={<V>Δx</V>} />{I("tx")}
                  </span>
                  <span className="mf-num">= {nf(BETA_C)} × {nf(kMd)} × <Frac n={<>{nf(dyFt)} × {nf(hFt)}</>} d={nf(dxFt)} /> = <b>{nf(tx)}</b></span>
                </div>
                <div className={`mf-row${focusN?.axis === "y" ? " hot" : ""}`}>
                  <span className="mf-eq">
                    <V>T</V><Sub>y</Sub> = <V>β</V><Sub>c</Sub> · <V>k</V> · <Frac n={<><V>Δx</V> · <V>h</V></>} d={<V>Δy</V>} />{I("ty")}
                  </span>
                  <span className="mf-num">= {nf(BETA_C)} × {nf(kMd)} × <Frac n={<>{nf(dxFt)} × {nf(hFt)}</>} d={nf(dyFt)} /> = <b>{nf(ty)}</b></span>
                </div>
                <p className="cn-note">
                  <V>β</V><Sub>c</Sub> = 0,001127 (konversi satuan lapangan). Beda permeabilitas antar blok dirata-ratakan harmonik,{" "}
                  <V>k</V><Sub>ab</Sub> = 2<V>k</V><Sub>a</Sub><V>k</V><Sub>b</Sub> / (<V>k</V><Sub>a</Sub> + <V>k</V><Sub>b</Sub>). Di model ini k seragam, jadi <V>k</V><Sub>ab</Sub> = <V>k</V>.
                </p>
              </div>
            ) : null}

            {tab === "jac" ? (
              <div className="cn-pane">
                <p className="cn-lead">Yang dibutuhkan solver dari halaman ini: daftar tetangga dan <V>T</V>. Dari situ pola nonzero Jacobian sudah bisa ditentukan.</p>
                <div className="mf-row">
                  <span className="mf-eq">
                    kolom nonzero baris blok <V>n</V>: {"{"}<V>n</V>{"}"} ∪ tetangga(<V>n</V>){I("pattern")}
                  </span>
                  <span className="mf-num">
                    blok {me}: {"{"}{[me, ...active.map((n) => n.b)].join(", ")}{"}"}: {active.length + 1} blok × 3 unknown [<V>p</V>, <V>S</V><Sub>w</Sub>, <V>S</V><Sub>g</Sub>] = <b>{3 * (active.length + 1)}</b> kolom per persamaan
                  </span>
                </div>
                <div className="mf-row">
                  <span className="mf-eq">
                    blok 3×3 = <V>N</V> + 2<V>N</V><Sub>koneksi</Sub>{I("blocks")}
                  </span>
                  <span className="mf-num">
                    = {nInt(nx * ny)} + 2 × {nInt(nx_conn + ny_conn)} = <b>{nInt(nx * ny + 2 * (nx_conn + ny_conn))}</b> blok (diagonal + dua arah tiap koneksi), tiap blok 9 entri
                  </span>
                </div>
                <p className="cn-note">
                  Dua blok yang tidak bertetangga tidak pernah saling memengaruhi lewat aliran, jadi entri Jacobian-nya nol. Sumur hanya menambah suku di blok sumurnya sendiri, tanpa koneksi baru.
                </p>
              </div>
            ) : null}

            {tab === "code" ? (
              <div className="cn-pane">
                <CodeView block={GRID_CODE} />
                <CodeView block={NBR_CODE} />
              </div>
            ) : null}
          </section>
        </div>
      </div>
    </div>
  );
}
