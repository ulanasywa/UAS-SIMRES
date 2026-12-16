import { useEffect, useRef, useState } from "react";
import type { SimParams } from "../types";
import { getWells, TYPE_LABEL } from "../wells";
import WellIcon from "./WellIcon";
import { isMuted, setMuted, startRunSound } from "../meow";

const fmt = (ms: number) => {
  const s = ms / 1000;
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, "0")}:${(s - m * 60).toFixed(1).padStart(4, "0")}`;
};

/** Lapisan proses saat simulasi berjalan: maskot sumur melompat, waktu berjalan, dan ringkasan kasus yang dihitung. */
export default function RunOverlay({ params, onCancel }: { params: SimParams; onCancel: () => void }) {
  const [ms, setMs] = useState(0);
  const [cancelling, setCancelling] = useState(false);
  const [muted, setMutedState] = useState(isMuted);
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  // suara (klip bila ada, jika tidak kucing mengeong) selama simulasi berjalan; berhenti otomatis saat overlay hilang
  useEffect(() => startRunSound(() => mutedRef.current), []);
  const toggleMute = () => {
    setMuted(!muted);
    setMutedState(!muted);
  };
  useEffect(() => {
    const t0 = performance.now();
    const id = window.setInterval(() => setMs(performance.now() - t0), 100);
    return () => window.clearInterval(id);
  }, []);
  const wells = getWells(params);
  const solver = params.linearSolver === "direct" ? "Direct (LU pita)" : params.linearSolver === "gmres" ? "GMRES + ILU(0)" : "BiCGSTAB + ILU(0)";
  return (
    <div className="ro-backdrop" role="status" aria-live="polite">
      <div className="ro-card">
        <button
          type="button"
          onClick={toggleMute}
          aria-label={muted ? "Nyalakan suara kucing" : "Matikan suara kucing"}
          title={muted ? "Nyalakan suara kucing" : "Matikan suara kucing"}
          style={{ position: "absolute", top: 10, right: 12, background: "none", border: "none", cursor: "pointer", fontSize: 18, lineHeight: 1 }}
        >
          {muted ? "🔇" : "🔊"}
        </button>
        <div className="ro-mascots" aria-hidden="true">
          {wells.slice(0, 6).map((w, k) => (
            <span key={k} className="ro-hop" style={{ animationDelay: `${k * 0.14}s` }}>
              <WellIcon type={w.type} />
            </span>
          ))}
        </div>
        <h2>Menjalankan simulasi</h2>
        <p>Newton-Raphson fully implicit, dihitung oleh Python (simres_py)</p>
        <div className="ro-timer">{fmt(ms)}</div>
        <div className="ro-bar" aria-hidden="true"><i /></div>
        <button
          type="button"
          className="ro-cancel"
          disabled={cancelling}
          onClick={() => { setCancelling(true); onCancel(); }}
        >
          {cancelling ? "Membatalkan..." : "Batalkan"}
        </button>
        <div className="ro-chips">
          <span>Grid {params.nx} × {params.ny}</span>
          <span>{params.tEndDay} hari</span>
          <span>{wells.length} sumur</span>
          <span>{solver}</span>
        </div>
        <ul className="ro-wells">
          {wells.map((w, k) => (
            <li key={k}>
              <i className={`ro-dot t-${w.type}`} />
              {w.name}
              <em>{TYPE_LABEL[w.type]} · ({w.i}, {w.j})</em>
            </li>
          ))}
        </ul>
        <small>Grid besar atau solver iteratif butuh waktu lebih lama. Hasil lama tetap aman sampai proses selesai, atau jika dibatalkan.</small>
      </div>
    </div>
  );
}
