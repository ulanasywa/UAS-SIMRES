import React from "react";

export type LegendKind = "sw" | "so" | "sg" | "max" | "min" | "avg" | "well" | "gor" | "rso" | "comp" | "pres";

const DROP = "M9 1.5 C9 1.5 3.2 8 3.2 11.4 a5.8 5.8 0 0 0 11.6 0 C14.8 8 9 1.5 9 1.5 Z";

/** Ikon legenda kecil (18×18) untuk fluida dan seri tekanan. */
export function LegendIcon({ kind, color }: { kind: LegendKind; color: string }) {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" style={{ flex: "none" }}>
      {kind === "sw" ? <path d={DROP} fill={color} /> : null}
      {kind === "so" ? (
        <>
          <path d={DROP} fill={color} />
          <path d="M5.4 12.2 Q9 10.2 12.6 12.2" stroke="#fff" strokeWidth="1.3" fill="none" strokeLinecap="round" opacity="0.85" />
        </>
      ) : null}
      {kind === "sg" || kind === "gor" ? (
        <>
          <circle cx="6.4" cy="11.6" r="4.2" fill={color} />
          <circle cx="12.6" cy="6.2" r="3" fill={color} opacity="0.75" />
          <circle cx="5" cy="10.2" r="1.1" fill="#fff" opacity="0.7" />
        </>
      ) : null}
      {kind === "rso" ? (
        <>
          <path d={DROP} fill={color} />
          <circle cx="7.6" cy="11.6" r="1.7" fill="#fff" opacity="0.9" />
          <circle cx="11" cy="9.6" r="1.1" fill="#fff" opacity="0.75" />
        </>
      ) : null}
      {kind === "comp" ? (
        <>
          <rect x="2.5" y="11.5" width="13" height="4" rx="1" fill={color} />
          <rect x="2.5" y="6.8" width="13" height="4" rx="1" fill={color} opacity="0.7" />
          <rect x="2.5" y="2.2" width="13" height="4" rx="1" fill={color} opacity="0.4" />
        </>
      ) : null}
      {kind === "pres" ? (
        <>
          <path d="M2.8 13.2 A6.6 6.6 0 1 1 15.2 13.2" fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
          <path d="M9 10.6 L12.2 6.2" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="9" cy="10.8" r="1.4" fill={color} />
        </>
      ) : null}
      {kind === "max" ? <path d="M9 3 L15 13.5 H3 Z" fill={color} /> : null}
      {kind === "min" ? <path d="M9 15 L15 4.5 H3 Z" fill={color} /> : null}
      {kind === "avg" ? (
        <path d="M2 11 C4.5 5, 6.5 5, 9 9 S13.5 13, 16 7" stroke={color} strokeWidth="2.4" fill="none" strokeLinecap="round" />
      ) : null}
      {kind === "well" ? (
        <>
          <circle cx="9" cy="9" r="6.2" fill="none" stroke={color} strokeWidth="1.8" />
          <circle cx="9" cy="9" r="2.6" fill={color} />
        </>
      ) : null}
    </svg>
  );
}

export interface LegendItem { kind: LegendKind; name: string; color: string; textColor?: string }

export function IconLegend({ items, align = "center" }: { items: LegendItem[]; align?: "center" | "right" }) {
  return (
    <ul style={{ display: "flex", justifyContent: align === "right" ? "flex-end" : "center", flexWrap: "wrap", gap: "4px 18px", margin: 0, padding: 0, listStyle: "none", fontSize: 12 }}>
      {items.map((it) => (
        <li key={it.name} style={{ display: "flex", alignItems: "center", gap: 6, color: it.textColor ?? it.color, fontWeight: 600 }}>
          <LegendIcon kind={it.kind} color={it.color} />
          {it.name}
        </li>
      ))}
    </ul>
  );
}
