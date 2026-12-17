import { invoke } from "@tauri-apps/api/core";
import type { CodeBlock } from "./gridInfo";
import { SOURCE_FUNCS, SOURCE_LINES, SOURCE_ROOT } from "./sourceMap.generated";
import { blockKey } from "./sourceRef";

export interface SourceLoc {
  /** relatif dari root repo, mis. "simres_py/model.py" */
  file: string;
  line: number;
  /** fungsi pembungkus utuh dari file asli (ditampilkan di app); null bila tidak ditemukan */
  full: { start: number; code: string } | null;
  /** nomor baris asli yang disorot kuat, dan semua baris yang cocok dengan potongan */
  hl: number[];
  matched: number[];
}

/** Lokasi asli potongan kode di file sumber; null bila potongan tidak ditemukan di sumber (tanpa tombol). */
export function sourceOf(block: CodeBlock): SourceLoc | null {
  const hit = SOURCE_LINES[blockKey(block)];
  if (!hit) return null;
  const fn = hit[2] ? SOURCE_FUNCS[hit[2]] : undefined;
  return { file: hit[0], line: hit[1], full: fn ? { start: fn.start, code: fn.code } : null, hl: hit[3] ?? [], matched: hit[4] ?? [] };
}

const absPath = (loc: SourceLoc) => `${SOURCE_ROOT}/${loc.file}`;

/** URL yang dibuka VS Code: file + baris + kolom. Spasi dan karakter khusus di path di-encode. */
export function vscodeUrl(loc: SourceLoc): string {
  return `vscode://file/${encodeURI(absPath(loc))}:${loc.line}:1`;
}

export type OpenResult = "opened" | "copied";

/** Cadangan: tautan `vscode://` (butuh persetujuan dialog VS Code sekali) lalu salin path:baris bila tidak ada tanda VS Code terbuka. */
function openByProtocol(loc: SourceLoc): Promise<OpenResult> {
  return new Promise((resolve) => {
    let left = false;
    const onLeave = () => { left = true; };
    window.addEventListener("blur", onLeave);
    document.addEventListener("visibilitychange", onLeave);

    const a = document.createElement("a");
    a.href = vscodeUrl(loc);
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    a.remove();

    window.setTimeout(() => {
      window.removeEventListener("blur", onLeave);
      document.removeEventListener("visibilitychange", onLeave);
      if (left) return resolve("opened");
      try {
        void navigator.clipboard?.writeText(`${absPath(loc)}:${loc.line}`).catch(() => undefined);
      } catch {
        /* clipboard tidak tersedia: tetap lapor "copied" supaya tombol tidak tertahan */
      }
      resolve("copied");
    }, 1400);
  });
}

/**
 * Buka file di VS Code pada baris yang sama dengan potongan yang ditampilkan.
 * Di app desktop, command Rust `open_in_vscode` menjalankan `Code.exe --goto file:baris` langsung (tanpa dialog, hasilnya pasti).
 * Di luar Tauri, atau kalau command gagal, dipakai tautan `vscode://`.
 */
export async function openInVSCode(loc: SourceLoc): Promise<OpenResult> {
  try {
    await invoke("open_in_vscode", { file: loc.file, line: loc.line });
    return "opened";
  } catch {
    return openByProtocol(loc);
  }
}
