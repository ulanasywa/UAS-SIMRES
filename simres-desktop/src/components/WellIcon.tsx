import type { WellType } from "../wells";
import { wellCss } from "../scene3d";

/** Ikon 2D maskot sumur: kucing (produksi), Doraemon (injeksi air), anjing polisi (injeksi gas). */
export default function WellIcon({ type }: { type: WellType }) {
  const c = wellCss(type);
  if (type === "water_injector")
    return (
      <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" className="wl-cat">
        <circle cx="12" cy="11" r="9.6" fill="#0f9ae0" />
        <ellipse cx="12" cy="11.6" rx="8.2" ry="7.9" fill="#fff" />
        <ellipse cx="9.9" cy="6.5" rx="2.5" ry="3" fill="#fff" stroke="#1b1f27" strokeWidth=".7" />
        <ellipse cx="14.1" cy="6.5" rx="2.5" ry="3" fill="#fff" stroke="#1b1f27" strokeWidth=".7" />
        <ellipse cx="11.2" cy="7.1" rx=".62" ry="1" fill="#1b1f27" />
        <ellipse cx="12.8" cy="7.1" rx=".62" ry="1" fill="#1b1f27" />
        <circle cx="12" cy="9.9" r="1.35" fill="#e5252a" />
        <path d="M12 11.3v3.4" stroke="#1b1f27" strokeWidth=".6" />
        <path d="M5.6 12.6c1.4 5.6 11.4 5.6 12.8 0" stroke="#1b1f27" strokeWidth=".8" fill="none" strokeLinecap="round" />
        <path d="M4.2 10.4l4-.4M4.2 12l4 .1M19.8 10.4l-4-.4M19.8 12l-4 .1" stroke="#1b1f27" strokeWidth=".5" />
        <rect x="6.2" y="19.8" width="11.6" height="2.4" rx="1.2" fill="#e5252a" />
        <circle cx="12" cy="22.3" r="1.2" fill="#f9d71c" />
      </svg>
    );
  if (type === "gas_injector")
    return (
      <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" className="wl-cat">
        <path d="M4.6 3.6 8 8.6 6.4 14Z" fill="#7b3b19" />
        <path d="M19.4 3.6 16 8.6l1.6 5.4Z" fill="#7b3b19" />
        <path d="M5.9 6.6 7.8 9.2 7 12Z" fill="#e79a9a" />
        <path d="M18.1 6.6 16.2 9.2l.8 2.8Z" fill="#e79a9a" />
        <ellipse cx="12" cy="14.6" rx="6.6" ry="6.1" fill="#e8ae52" />
        <path d="M7.2 10.4c1.4-1.2 2.8-1.6 4.8-1.6s3.4.4 4.8 1.6L16 12.6H8Z" fill="#7b3b19" />
        <path d="M6.4 8.6C6.4 5.9 8.8 4.4 12 4.4s5.6 1.5 5.6 4.2v.6H6.4Z" fill="#22337a" />
        <rect x="5.9" y="8.4" width="12.2" height="1.5" rx=".6" fill="#f0d23a" />
        <ellipse cx="9.3" cy="13" rx="1.2" ry="1.5" fill="#fff" />
        <ellipse cx="14.7" cy="13" rx="1.2" ry="1.5" fill="#fff" />
        <circle cx="9.4" cy="13.2" r=".85" fill="#7a3418" />
        <circle cx="14.6" cy="13.2" r=".85" fill="#7a3418" />
        <circle cx="9.1" cy="12.8" r=".3" fill="#fff" />
        <circle cx="14.3" cy="12.8" r=".3" fill="#fff" />
        <ellipse cx="12" cy="16.2" rx="1.4" ry="1" fill="#1d1410" />
        <path d="M9 18c1 1.6 2 2.1 3 2.1s2-.5 3-2.1" stroke="#1d1410" strokeWidth=".8" fill="#fff" strokeLinecap="round" />
      </svg>
    );
  return type === "oil_producer" ? (
    <svg viewBox="3 1.5 18 20.5" width="26" height="26" aria-hidden="true" className="wl-cat">
      <path d="M6 7.5 5.2 3.2 9 5.3c.9-.3 1.9-.4 3-.4s2.1.1 3 .4l3.8-2.1L18 7.5c1.2 1 1.9 2.4 1.9 4 0 3.3-3.5 5.9-7.9 5.9s-7.9-2.6-7.9-5.9c0-1.6.7-3 1.9-4Z" fill={c} />
      <path d="M12 17c0 2.6 1.6 3.9 3.6 3.9 2.5 0 4.2-1.9 4.2-5.2V8" stroke={c} strokeWidth="1.9" strokeLinecap="round" fill="none" />
      <ellipse cx="9" cy="11" rx="1.15" ry="1.5" fill="#1b1f27" />
      <ellipse cx="15" cy="11" rx="1.15" ry="1.5" fill="#1b1f27" />
      <circle cx="8.6" cy="10.4" r=".45" fill="#fff" />
      <circle cx="14.6" cy="10.4" r=".45" fill="#fff" />
      <path d="M10.6 13.6c.5.6 1 .6 1.4 0 .4.6.9.6 1.4 0" stroke="#1b1f27" strokeWidth=".7" fill="none" strokeLinecap="round" />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" className="wl-cat">
      <path d="M1.5 18.2 6 14.4l1.8 3.8Z" fill={c} />
      <ellipse cx="11" cy="15.2" rx="6.2" ry="4.6" fill={c} />
      <path d="M6.8 11.2 8.2 8.4l1.5 2.6 1.3-3 1.4 3.2Z" fill="#000" opacity=".28" />
      <circle cx="16.4" cy="9.2" r="3.7" fill={c} />
      <ellipse cx="19.4" cy="10.4" rx="2.6" ry="2.1" fill={c} />
      <circle cx="16.9" cy="8.4" r="1.2" fill="#1b1f27" />
      <circle cx="16.5" cy="8" r=".42" fill="#fff" />
      <rect x="8" y="18.6" width="2.6" height="3.1" rx="1.2" fill={c} />
      <rect x="12.8" y="18.6" width="2.6" height="3.1" rx="1.2" fill={c} />
      <path d="M18 12c.5.5 1.2.5 1.7 0" stroke="#1b1f27" strokeWidth=".7" fill="none" strokeLinecap="round" />
    </svg>
  );
}
