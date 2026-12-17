export type NumericIconKind = "numeric" | "solver" | "log" | "summary" | "residual" | "convergence" | "newton" | "retry" | "grid" | "jacobian" | "cost" | "cube" | "map" | "rate" | "cum" | "symmetry";

/** Ikon 18×18 untuk switcher halaman Numerik & solver: kurva konvergensi, banded matrix, dan daftar log. */
export default function NumericIcon({ kind }: { kind: NumericIconKind }) {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: "none" }}>
      {kind === "numeric" ? (
        <>
          <path d="M3 2.5v12.5h12.5" />
          <path d="M5 5c1.2 6.2 4 7.6 9.5 8" />
          <circle cx="5" cy="5" r="1.1" fill="currentColor" stroke="none" />
          <circle cx="9.6" cy="11" r="1.1" fill="currentColor" stroke="none" />
          <circle cx="14.5" cy="13" r="1.1" fill="currentColor" stroke="none" />
        </>
      ) : null}
      {kind === "solver" ? (
        <>
          <rect x="2.5" y="2.5" width="13" height="13" rx="2.5" />
          <rect x="4.6" y="4.6" width="2.6" height="2.6" rx=".6" fill="currentColor" stroke="none" />
          <rect x="7.7" y="7.7" width="2.6" height="2.6" rx=".6" fill="currentColor" stroke="none" />
          <rect x="10.8" y="10.8" width="2.6" height="2.6" rx=".6" fill="currentColor" stroke="none" />
          <rect x="7.7" y="4.6" width="2.6" height="2.6" rx=".6" fill="currentColor" fillOpacity=".35" stroke="none" />
          <rect x="4.6" y="7.7" width="2.6" height="2.6" rx=".6" fill="currentColor" fillOpacity=".35" stroke="none" />
          <rect x="10.8" y="7.7" width="2.6" height="2.6" rx=".6" fill="currentColor" fillOpacity=".35" stroke="none" />
          <rect x="7.7" y="10.8" width="2.6" height="2.6" rx=".6" fill="currentColor" fillOpacity=".35" stroke="none" />
        </>
      ) : null}
      {kind === "summary" ? (
        <>
          <rect x="2.5" y="2.5" width="5.6" height="7" rx="1.4" />
          <rect x="9.9" y="2.5" width="5.6" height="4" rx="1.4" />
          <rect x="2.5" y="11.5" width="5.6" height="4" rx="1.4" />
          <rect x="9.9" y="8.5" width="5.6" height="7" rx="1.4" />
        </>
      ) : null}
      {kind === "jacobian" ? (
        <>
          <path d="M5.6 2.5H3.2v13h2.4M12.4 2.5h2.4v13h-2.4" />
          <rect x="6" y="5.4" width="2" height="2" rx=".5" fill="currentColor" stroke="none" />
          <rect x="8" y="7.4" width="2" height="2" rx=".5" fill="currentColor" stroke="none" />
          <rect x="10" y="9.4" width="2" height="2" rx=".5" fill="currentColor" stroke="none" />
          <rect x="8" y="5.4" width="2" height="2" rx=".5" fill="currentColor" fillOpacity=".35" stroke="none" />
          <rect x="6" y="7.4" width="2" height="2" rx=".5" fill="currentColor" fillOpacity=".35" stroke="none" />
          <rect x="10" y="7.4" width="2" height="2" rx=".5" fill="currentColor" fillOpacity=".35" stroke="none" />
          <rect x="8" y="9.4" width="2" height="2" rx=".5" fill="currentColor" fillOpacity=".35" stroke="none" />
        </>
      ) : null}
      {kind === "symmetry" ? (
        <>
          <path d="M9 2.5v13" strokeDasharray="1.6 2" />
          <path d="M7 4.5H3.4v9H7" />
          <path d="M11 4.5h3.6v9H11" />
          <path d="M3.4 9h3.2M11.4 9h3.2" />
        </>
      ) : null}
      {kind === "cube" ? (
        <>
          <path d="M9 2.2l6 3.3v7L9 15.8l-6-3.3v-7L9 2.2z" />
          <path d="M3 5.5l6 3.3 6-3.3M9 8.8v7" />
        </>
      ) : null}
      {kind === "map" ? (
        <>
          <rect x="2.5" y="2.5" width="5.6" height="5.6" rx="1.4" fill="currentColor" fillOpacity=".8" />
          <rect x="9.9" y="2.5" width="5.6" height="5.6" rx="1.4" fill="currentColor" fillOpacity=".25" />
          <rect x="2.5" y="9.9" width="5.6" height="5.6" rx="1.4" fill="currentColor" fillOpacity=".25" />
          <rect x="9.9" y="9.9" width="5.6" height="5.6" rx="1.4" fill="currentColor" fillOpacity=".55" />
        </>
      ) : null}
      {kind === "cum" ? (
        <>
          <path d="M3 2.5v13h12.5" />
          <path d="M3.6 15c2.4 0 2.6-2.8 4.6-4.6 1.8-1.6 3.4-1.2 6.4-5.6v10.2z" fill="currentColor" fillOpacity=".22" stroke="none" />
          <path d="M3.6 15c2.4 0 2.6-2.8 4.6-4.6 1.8-1.6 3.4-1.2 6.4-5.6" />
        </>
      ) : null}
      {kind === "rate" ? (
        <>
          <path d="M3 2.5v13h12.5" />
          <path d="M5.4 12.8c2.6 0 2.8-4.4 5-5.8 1.6-1 2.8-.8 4.2-2.6" />
          <circle cx="14.6" cy="4.4" r="1.1" fill="currentColor" stroke="none" />
        </>
      ) : null}
      {kind === "residual" ? (
        <>
          <path d="M3 15.5h12.5" />
          <path d="M4.8 3.5v12M8 6.5v9M11.2 10v5.5M14.4 12.8v2.7" />
        </>
      ) : null}
      {kind === "convergence" ? (
        <>
          <circle cx="9" cy="9" r="6.3" />
          <circle cx="9" cy="9" r="2.8" />
          <circle cx="9" cy="9" r=".6" fill="currentColor" />
        </>
      ) : null}
      {kind === "newton" ? (
        <>
          <path d="M2.5 15.5h13" />
          <path d="M3.5 4.5c2.2 7 6.2 9.2 11.5 9.7" />
          <path d="M5.6 3.5 14 14" strokeDasharray="2.2 2" />
          <circle cx="7.2" cy="11" r="1.1" fill="currentColor" stroke="none" />
        </>
      ) : null}
      {kind === "retry" ? (
        <>
          <path d="M14.8 9a5.8 5.8 0 1 1-1.9-4.3" />
          <path d="M14.2 2.4v3.2h-3.2" />
        </>
      ) : null}
      {kind === "grid" ? (
        <>
          <circle cx="4" cy="4" r="1.5" />
          <circle cx="14" cy="4" r="1.5" />
          <circle cx="4" cy="14" r="1.5" />
          <circle cx="14" cy="14" r="1.5" />
          <circle cx="9" cy="9" r="1.5" />
          <path d="M5.3 4h7.4M5.3 14h7.4M4 5.3v7.4M14 5.3v7.4M5 5l3 3M13 5l-3 3M5 13l3-3M13 13l-3-3" opacity=".55" />
        </>
      ) : null}
      {kind === "cost" ? (
        <>
          <path d="M2.8 15.2h12.4" />
          <rect x="3.6" y="9.4" width="2.6" height="5.8" rx=".6" fill="currentColor" fillOpacity=".35" />
          <rect x="7.7" y="3" width="2.6" height="12.2" rx=".6" fill="currentColor" />
          <rect x="11.8" y="6.6" width="2.6" height="8.6" rx=".6" fill="currentColor" fillOpacity=".35" />
        </>
      ) : null}
      {kind === "log" ? (
        <>
          <circle cx="3.6" cy="4.5" r="1" fill="currentColor" stroke="none" />
          <circle cx="3.6" cy="9" r="1" fill="currentColor" stroke="none" />
          <circle cx="3.6" cy="13.5" r="1" fill="currentColor" stroke="none" />
          <path d="M7 4.5h8M7 9h8M7 13.5h5.2" />
        </>
      ) : null}
    </svg>
  );
}
