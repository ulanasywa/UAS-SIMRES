import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { InfoEntry } from "../gridInfo";
import type { SimParams, SimResult } from "../types";
import { InfoButton, InfoDrawer } from "./FormKit";

/** Pilih entri dari satu daftar menurut urutan kunci yang diberikan (kunci yang tidak ada dilewati). */
export function pickInfo(all: InfoEntry[], keys: string[]): InfoEntry[] {
  const by = new Map(all.map((e) => [e.key, e]));
  return keys.map((k) => by.get(k)).filter((e): e is InfoEntry => !!e);
}

/**
 * Tombol "i" + panel penjelasan untuk halaman yang bukan formulir.
 * `I(kunci)` menghasilkan tombol "i" untuk ditaruh di samping judul atau nilai; `drawer` dan `mark` ditaruh sekali di halaman.
 * `mark` membuat isi halaman menyempit saat panel terbuka (lihat `.info-mark` di extra.css).
 */
export function useInfoHost(entries: InfoEntry[], params: SimParams, result: SimResult | null = null, resetOn?: unknown) {
  const [active, setActive] = useState<string | null>(null);
  const byKey = useMemo(() => Object.fromEntries(entries.map((e) => [e.key, e])), [entries]);
  const toggle = useCallback((k: string) => setActive((a) => (a === k ? null : k)), []);
  const close = useCallback(() => setActive(null), []);
  const go = useCallback(
    (dir: 1 | -1) =>
      setActive((a) => {
        const i = entries.findIndex((e) => e.key === a);
        return entries[Math.min(entries.length - 1, Math.max(0, i + dir))]?.key ?? a;
      }),
    [entries],
  );
  // pindah halaman atau daftar entri berganti: tutup panel
  useEffect(() => setActive(null), [resetOn, entries]);

  const I = (k: string): ReactNode => (byKey[k] ? <InfoButton info={byKey[k]} active={active === k} onClick={() => toggle(k)} /> : null);
  const entry = active ? byKey[active] : null;
  const drawer = entry ? <InfoDrawer entry={entry} entries={entries} params={params} result={result} onClose={close} onGo={go} /> : null;
  const mark = entry ? <span className="info-mark" aria-hidden="true" /> : null;
  return { I, drawer, mark, active, toggle };
}

/** Konteks supaya komponen yang dalam bisa memasang tombol "i" tanpa meneruskan props. */
const InfoCtx = createContext<(k: string) => ReactNode>(() => null);
export const InfoProvider = InfoCtx.Provider;
/** Tombol "i" untuk kunci `k` dari host terdekat; tidak menampilkan apa pun bila tidak ada host atau kuncinya tidak ada. */
export function Ib({ k }: { k: string }) {
  return <>{useContext(InfoCtx)(k)}</>;
}
