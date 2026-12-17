import type { CodeBlock } from "./gridInfo";

/**
 * Menghubungkan potongan kode di panel info dengan baris aslinya di file sumber.
 * Fungsi di sini murni (tanpa DOM) karena dipakai bersama oleh UI dan skrip scripts/gen-source-map.mjs,
 * supaya kunci yang dihitung skrip sama persis dengan kunci yang dicari UI.
 */

/** Buang komentar satu baris (`#` untuk Python, `//` untuk TS/Rust) yang berada di luar tanda kutip. */
export function stripComment(line: string, lang: CodeBlock["lang"]): string {
  let q = "";
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === "\\") i++;
      else if (c === q) q = "";
      continue;
    }
    if (c === '"' || c === "'") q = c;
    else if (lang === "py" ? c === "#" : c === "/" && line[i + 1] === "/") return line.slice(0, i);
  }
  return line;
}

/** Satu baris kode tanpa komentar dan dengan spasi seragam; "" bila barisnya kosong atau hanya komentar. */
export function normLine(line: string, lang: CodeBlock["lang"]): string {
  return stripComment(line, lang).trim().replace(/\s+/g, " ");
}

/** Baris kode bermakna dari sebuah potongan (komentar penjelas dan penanda `# ...` dibuang). */
export function codeLines(src: string, lang: CodeBlock["lang"]): string[] {
  return src.split("\n").map((l) => normLine(l, lang)).filter(Boolean);
}

/** Nama file dari label potongan, mis. "model.py · Model.pv" -> "model.py". null bila bukan file .py atau .ts. */
export function blockFile(label: string): string | null {
  const m = /^([\w.-]+\.(?:py|tsx?))\b/.exec(label.trim());
  return m ? m[1] : null;
}

/** Nama fungsi atau kelas dari label, mis. "model.py · Model.jacobian" -> "jacobian". */
export function blockSymbol(label: string): string | null {
  const m = /·\s*([\w.]+)/.exec(label);
  return m ? m[1].split(".").pop() ?? null : null;
}

/** Kunci peta sumber: label + baris kode pertama. Dua potongan dengan kunci sama selalu menunjuk kode yang sama. */
export function blockKey(b: Pick<CodeBlock, "label" | "src" | "lang">): string {
  return `${b.label}::${codeLines(b.src, b.lang)[0] ?? ""}`;
}
