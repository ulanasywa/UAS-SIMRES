import type { WellType } from "../wells";
import { wellCss } from "../scene3d";

const WHEEL = "#d9372a";

/** Wellhead Christmas tree (injeksi): flens, dua master valve, wing valve ke flowline, dan gauge di puncak. */
function Tree({ color }: { color: string }) {
  return (
    <>
      <rect x="1.5" y="21.2" width="21" height="1.8" rx=".5" fill="#b9b6ae" />
      <rect x="6.8" y="18.6" width="10.4" height="2" rx=".6" fill="#2a3039" />
      <rect x="9.2" y="15.6" width="5.6" height="3.1" fill={color} />
      <rect x="7.6" y="14.8" width="8.8" height="1.2" rx=".4" fill="#2a3039" />
      <rect x="8.7" y="10.8" width="6.6" height="4" rx=".5" fill={color} />
      <circle cx="12" cy="12.8" r="1.7" fill="none" stroke={WHEEL} strokeWidth="1" />
      <rect x="7.6" y="10" width="8.8" height="1.1" rx=".4" fill="#2a3039" />
      <rect x="8.7" y="6.2" width="6.6" height="3.8" rx=".5" fill={color} />
      <circle cx="12" cy="8.1" r="1.6" fill="none" stroke={WHEEL} strokeWidth="1" />
      <rect x="15.3" y="6.8" width="3.2" height="2.2" fill="#2a3039" />
      <path d="M18.4 7.9H21v12.2" fill="none" stroke="#59616d" strokeWidth="1.5" strokeLinejoin="round" />
      <rect x="20.2" y="12.5" width="1.6" height="2" fill="#2a3039" />
      <rect x="10" y="3.6" width="4" height="2.6" rx=".5" fill={color} />
      <circle cx="12" cy="2.5" r="1.7" fill="#fff" stroke="#2a3039" strokeWidth=".8" />
      <path d="M12 2.5l.8-.7" stroke={WHEEL} strokeWidth=".5" />
      <path d="M5.2 8.4H8.7" stroke="#59616d" strokeWidth="1.4" />
      <circle cx="4.6" cy="7.2" r="1.1" fill="#fff" stroke="#2a3039" strokeWidth=".6" />
    </>
  );
}

/**
 * Ikon 2D sumur: pumpjack (produksi), Christmas tree biru (injeksi air), Christmas tree hijau (injeksi gas).
 * `animate` membuat beam pumpjack mengangguk (dipakai di overlay run).
 */
export default function WellIcon({ type, animate = false }: { type: WellType; animate?: boolean }) {
  const c = wellCss(type);
  if (type === "water_injector" || type === "gas_injector")
    return (
      <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" className="wl-cat">
        <Tree color={type === "water_injector" ? "#2563b0" : "#1f9d6b"} />
      </svg>
    );
  return (
    <svg viewBox="0 0 28 24" width="26" height="26" aria-hidden="true" className="wl-cat">
      <rect x="1" y="21.2" width="26" height="1.8" rx=".5" fill="#b9b6ae" />
      <rect x="2.2" y="19.8" width="17" height="1.5" fill="#2a3039" />
      <rect x="3.6" y="14.6" width="6.6" height="5.4" rx=".8" fill="#6b7280" />
      <circle cx="6.4" cy="14.2" r="3.3" fill="#2a3039" />
      <circle cx="6.4" cy="14.2" r="1.1" fill="#cdd3da" />
      <path d="M11.2 20 14.4 7.4 17.6 20" fill="none" stroke={c} strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M12.3 15.6h4.2" stroke={c} strokeWidth="1.1" />
      <g className={animate ? "wi-nod" : undefined} style={{ transformOrigin: "14.4px 6.6px" }}>
        <path d="M4 8.2 23 5.4" stroke={c} strokeWidth="2.4" strokeLinecap="round" />
        <path d="M21 3.6c3.2.6 4.6 2.4 4.6 6.4h-2.6c0-2.4-.8-3.6-2.6-4.2Z" fill={c} />
        <path d="M6.1 11.2 5.2 8.6" stroke="#59616d" strokeWidth=".9" />
        <path d="M24 9.8v5.2" stroke="#59616d" strokeWidth=".7" />
      </g>
      <rect x="22" y="16.4" width="3.8" height="4.4" rx=".6" fill="#59616d" />
      <path d="M23.9 14.6v2" stroke="#cdd3da" strokeWidth=".9" />
      <path d="M25.8 18.6h1.6v2.6" fill="none" stroke="#59616d" strokeWidth="1" />
    </svg>
  );
}
