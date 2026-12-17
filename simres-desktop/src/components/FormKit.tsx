import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { SimParams, SimResult } from "../types";
import type { InfoEntry } from "../gridInfo";
import CodeView from "./CodeView";
import "../gridform.css";

/* ------------------------------------------------------- simbol bersubskrip */
/** Ubah "S_w0", "c_r", dan juga "Sw" / "Sg" / "So" polos menjadi huruf dengan subskrip (tanpa garis bawah). */
const SYM_SPLIT = /((?<![A-Za-z])Δ?S[wgo](?![A-Za-z0-9])|[A-Za-z\u0370-\u03FF]+_[A-Za-z0-9]+(?:,[A-Za-z0-9]+)*)/g;
const SYM_PART = /^(Δ?S)([wgo])$|^([A-Za-z\u0370-\u03FF]+)_([A-Za-z0-9]+(?:,[A-Za-z0-9]+)*)$/;
export function Sym({ children }: { children: string }) {
  return (
    <>
      {children.split(SYM_SPLIT).map((t, i) => {
        const m = SYM_PART.exec(t);
        return m ? (
          <React.Fragment key={i}>
            {m[1] ?? m[3]}
            <sub className="sym-sub">{m[2] ?? m[4]}</sub>
          </React.Fragment>
        ) : (
          <React.Fragment key={i}>{t}</React.Fragment>
        );
      })}
    </>
  );
}

/* ------------------------------------------------------------------ input */
export function NumInput({
  value,
  onChange,
  int = false,
  step,
  unit,
  stepper = false,
  label,
}: {
  value: number;
  onChange: (v: number) => void;
  int?: boolean;
  step: number;
  unit?: string;
  stepper?: boolean;
  label: string;
}) {
  const [text, setText] = useState(String(value));
  const [focus, setFocus] = useState(false);

  useEffect(() => {
    if (!focus) setText(String(value));
  }, [value, focus]);

  const commit = (v: number) => {
    const next = int ? Math.max(1, Math.round(v)) : Number(v.toPrecision(12));
    onChange(next);
    setText(String(next));
  };

  const bump = (dir: 1 | -1, mult = 1) => commit(value + dir * step * mult);

  return (
    <div className={`gf-input${stepper ? " has-stepper" : ""}`}>
      {stepper ? (
        <button type="button" className="gf-step" tabIndex={-1} aria-label={`Kurangi ${label}`} onClick={() => bump(-1)} disabled={int && value <= 1}>
          −
        </button>
      ) : null}
      <input
        type="text"
        inputMode="decimal"
        spellCheck={false}
        aria-label={label}
        value={text}
        onFocus={(e) => {
          setFocus(true);
          e.currentTarget.select();
        }}
        onBlur={() => setFocus(false)}
        onKeyDown={(e) => {
          if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault();
            bump(e.key === "ArrowUp" ? 1 : -1, e.shiftKey ? 10 : e.altKey ? 0.1 : 1);
          } else if (e.key === "Enter") {
            e.currentTarget.blur();
          }
        }}
        onChange={(e) => {
          const raw = e.target.value;
          setText(raw);
          if (raw.trim() === "") return;
          const v = Number(raw.replace(",", "."));
          if (Number.isFinite(v)) onChange(int ? Math.max(1, Math.round(v)) : v);
        }}
      />
      {unit ? <span className="gf-unit">{unit}</span> : null}
      {stepper ? (
        <button type="button" className="gf-step" tabIndex={-1} aria-label={`Tambah ${label}`} onClick={() => bump(1)}>
          +
        </button>
      ) : null}
    </div>
  );
}

export function Seg<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="gf-seg" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          className={value === o.value ? "on" : ""}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function InfoButton({ info, active, onClick }: { info: InfoEntry; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      className={`gf-info${active ? " on" : ""}`}
      aria-label={`Penjelasan ${info.symbol.replace("_", "")}`}
      aria-pressed={active}
      title="Apa ini?"
      onClick={onClick}
    >
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
        <circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" strokeWidth="1.3" />
        <circle cx="8" cy="4.9" r="0.95" fill="currentColor" />
        <path d="M8 7.4v4.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    </button>
  );
}

export function Field({
  info,
  active,
  onInfo,
  children,
  wide = false,
}: {
  info: InfoEntry;
  active: string | null;
  onInfo: (k: string) => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  const k = info.key;
  return (
    <div className={`gf-field${active === k ? " active" : ""}${wide ? " wide" : ""}`}>
      <div className="gf-label">
        <span className="gf-name">
          <Sym>{info.symbol}</Sym>
        </span>
        <span className="gf-sub"><Sym>{info.title}</Sym></span>
        <InfoButton info={info} active={active === k} onClick={() => onInfo(k)} />
      </div>
      {children}
    </div>
  );
}

export function Stat({
  info,
  active,
  onInfo,
  value,
}: {
  info: InfoEntry;
  active: string | null;
  onInfo: (k: string) => void;
  value: string;
}) {
  const k = info.key;
  return (
    <button type="button" className={`gf-stat${active === k ? " active" : ""}`} onClick={() => onInfo(k)} aria-pressed={active === k}>
      <span className="gf-stat-l">
        {info.title}
        <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
          <circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" strokeWidth="1.3" />
          <circle cx="8" cy="4.9" r="0.95" fill="currentColor" />
          <path d="M8 7.4v4.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      </span>
      <b>{value}</b>
    </button>
  );
}

/* ------------------------------------------------------------ panel kanan */
export function InfoDrawer({
  entry,
  entries,
  params,
  result = null,
  onClose,
  onGo,
  liveText,
  className,
}: {
  entry: InfoEntry;
  entries: InfoEntry[];
  params: SimParams;
  result?: SimResult | null;
  onClose: () => void;
  onGo: (dir: 1 | -1) => void;
  /** menggantikan `entry.live` (mis. nilai dari progres run yang sedang berjalan) */
  liveText?: (entry: InfoEntry) => string | undefined;
  /** kelas tambahan untuk panel, mis. "on-top" agar tampil di atas lapisan lain */
  className?: string;
}) {
  const [top, setTop] = useState(0);
  const idx = entries.findIndex((e) => e.key === entry.key);

  useEffect(() => {
    const measure = () => setTop(document.querySelector("nav")?.getBoundingClientRect().bottom ?? 0);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const live = liveText ? liveText(entry) : entry.live?.(params, result);

  return createPortal(
    <aside className={"info-drawer" + (className ? ` ${className}` : "")} style={{ top }} role="complementary" aria-label={`Penjelasan ${entry.title}`}>
      <div className="info-head">
        <span className="info-sym">
          <Sym>{entry.symbol}</Sym>
        </span>
        <div className="info-title">
          <h2><Sym>{entry.title}</Sym></h2>
          {entry.unit ? <span>Satuan: {entry.unit}</span> : null}
        </div>
        <button type="button" className="info-close" onClick={onClose} aria-label="Tutup panel">
          ×
        </button>
      </div>

      <div className="info-body" key={entry.key}>
        <p className="info-what"><Sym>{entry.what}</Sym></p>

        {entry.code.map((b, i) => (
          <CodeView block={b} key={i} />
        ))}

        <section className="info-how">
          <h4>Cara kerjanya</h4>
          <ol>
            {entry.how.map((h, i) => (
              <li key={i}><Sym>{h}</Sym></li>
            ))}
          </ol>
        </section>

        {live ? (
          <div className="info-live">
            <span>Nilai sekarang</span>
            <b>
              <Sym>{live}</Sym>
            </b>
          </div>
        ) : null}
      </div>

      <div className="info-foot">
        <button type="button" onClick={() => onGo(-1)} disabled={idx <= 0}>
          ‹ Sebelumnya
        </button>
        <span>
          {idx + 1} / {entries.length}
        </span>
        <button type="button" onClick={() => onGo(1)} disabled={idx >= entries.length - 1}>
          Berikutnya ›
        </button>
      </div>
    </aside>,
    document.body,
  );
}

