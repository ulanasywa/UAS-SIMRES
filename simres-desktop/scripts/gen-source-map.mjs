// Membangun src/sourceMap.generated.ts: untuk setiap potongan kode di panel info (src/*Info.ts) dicari
// baris aslinya di file sumber (simres_py/*.py atau src/**/*.ts), supaya tombol "VS Code" membuka file
// di baris yang sama dengan yang sedang ditampilkan.
//
//   node scripts/gen-source-map.mjs            tulis peta + laporan
//   node scripts/gen-source-map.mjs --strict   gagal (exit 1) bila potongan di runInfo.ts tidak cocok persis
//
// Dijalankan otomatis sebelum `npm run dev` dan `npm run build` (hook predev/prebuild), jadi nomor baris
// selalu mengikuti kode Python terbaru.
import { build } from "esbuild";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(here, "..");
const srcDir = path.join(appDir, "src");
const repoRoot = path.resolve(appDir, "..");
const strict = process.argv.includes("--strict");
const norm = (p) => p.replace(/\\/g, "/");

// ---------- 1. kumpulkan semua potongan kode dari modul *Info.ts (di-bundle sementara dengan esbuild)
const infoFiles = fs.readdirSync(srcDir).filter((f) => /Info\.ts$/.test(f)).sort();
const entry = [
  ...infoFiles.map((f, i) => `import * as m${i} from ${JSON.stringify(norm(path.join(srcDir, f)))};`),
  `import * as ref from ${JSON.stringify(norm(path.join(srcDir, "sourceRef.ts")))};`,
  `export const mods = { ${infoFiles.map((f, i) => `${JSON.stringify(f)}: m${i}`).join(", ")} };`,
  `export { ref };`,
].join("\n");

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "simres-srcmap-"));
const outFile = path.join(tmp, "bundle.mjs");
await build({
  stdin: { contents: entry, resolveDir: srcDir, loader: "ts" },
  bundle: true,
  platform: "node",
  format: "esm",
  outfile: outFile,
  logLevel: "error",
  target: "node18",
});
const { mods, ref } = await import(pathToFileURL(outFile).href);
fs.rmSync(tmp, { recursive: true, force: true });

const isBlock = (v) => v && typeof v === "object" && typeof v.src === "string" && typeof v.label === "string" && typeof v.lang === "string";
const blocks = []; // { block, mod }
for (const [mod, ns] of Object.entries(mods)) {
  for (const v of Object.values(ns)) {
    let list = v;
    // fungsi pembuat entri (mis. wellInfo(getSel)): dipanggil dengan pembaca pilihan palsu; fungsi lain yang gagal dilewati
    if (typeof v === "function" && v.length <= 1) {
      try { list = v(() => 0); } catch { continue; }
    }
    if (Array.isArray(list)) {
      for (const e of list) for (const b of e?.code ?? []) if (isBlock(b)) blocks.push({ block: b, mod });
    } else if (isBlock(list)) blocks.push({ block: list, mod });
  }
}

// ---------- 2. indeks file sumber berdasarkan nama
const index = new Map(); // "model.py" -> path relatif dari root repo
const walk = (dir, exts) => {
  for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
    if (d.name === "__pycache__" || d.name === "node_modules" || d.name === "tests") continue;
    const p = path.join(dir, d.name);
    if (d.isDirectory()) walk(p, exts);
    else if (exts.some((x) => d.name.endsWith(x)) && !index.has(d.name)) index.set(d.name, norm(path.relative(repoRoot, p)));
  }
};
walk(path.join(repoRoot, "simres_py"), [".py"]);
walk(srcDir, [".ts", ".tsx"]);

const fileCache = new Map();
function loadFile(rel, lang) {
  if (!fileCache.has(rel)) {
    const lines = fs.readFileSync(path.join(repoRoot, rel), "utf8").split(/\r?\n/);
    const code = [];
    lines.forEach((raw, i) => {
      const t = ref.normLine(raw, lang);
      if (t) code.push({ n: i + 1, t, raw });
    });
    fileCache.set(rel, { lines, code });
  }
  return fileCache.get(rel);
}

// ---------- 3. cari baris awal potongan di file sumber
const WINDOW = 80; // baris kode ke depan yang dicari untuk tiap baris potongan (celah `# ...` boleh ada)
function locate(block) {
  const name = ref.blockFile(block.label);
  if (!name || !index.has(name)) return null;
  const rel = index.get(name);
  const lang = rel.endsWith(".py") ? "py" : "ts";
  const { code, lines } = loadFile(rel, lang);
  const B = ref.codeLines(block.src, block.lang);

  let best = null;
  for (let i = 0; i < code.length && B.length; i++) {
    if (code[i].t !== B[0]) continue;
    let j = i;
    let hit = 1;
    const idx = [i]; // indeks (di `code`) baris yang cocok untuk tiap baris potongan; -1 bila tidak ketemu
    for (let b = 1; b < B.length; b++) {
      let k = j + 1;
      while (k < code.length && k <= j + WINDOW && code[k].t !== B[b]) k++;
      if (k < code.length && k <= j + WINDOW) { j = k; hit++; idx.push(k); } else idx.push(-1);
    }
    if (!best || hit > best.hit) best = { i, hit, idx };
    if (hit === B.length) break;
  }
  if (best) {
    const quality = best.hit === B.length ? "exact" : best.hit >= Math.min(3, B.length) ? "partial" : "first-line";
    // baris sorot kuat (hl, nomor baris potongan) -> nomor baris asli lewat urutan baris kode bermakna
    const rawToCode = new Map();
    let c = 0;
    block.src.split("\n").forEach((raw, r) => { if (ref.normLine(raw, block.lang)) rawToCode.set(r + 1, c++); });
    const matched = best.idx.filter((k) => k >= 0).map((k) => code[k].n);
    const hl = (block.hl ?? []).map((r) => best.idx[rawToCode.get(r)]).filter((k) => k !== undefined && k >= 0).map((k) => code[k].n);
    return { file: rel, line: code[best.i].n, quality, hit: best.hit, total: B.length, matched, hl, lang, lines };
  }
  // potongan sudah diubah dari kode asli: buka definisi fungsi/kelas dari label
  const sym = ref.blockSymbol(block.label);
  if (sym) {
    const re = lang === "py"
      ? new RegExp(`^\\s*(?:async\\s+)?(?:def|class)\\s+${sym}\\b`)
      : new RegExp(`^\\s*(?:export\\s+)?(?:async\\s+)?(?:function|const|class)\\s+${sym}\\b`);
    const at = lines.findIndex((l) => re.test(l));
    if (at >= 0) return { file: rel, line: at + 1, quality: "definition", hit: 0, total: B.length, matched: [at + 1], hl: [at + 1], lang, lines };
  }
  return { file: rel, line: 1, quality: "file", hit: 0, total: B.length };
}

// ---------- 3b. ambil fungsi pembungkus utuh dari file asli (ditampilkan di app, bukan potongan)
const MAX_FN = 180;
const indentOf = (t) => t.match(/^\s*/)[0].length;
function enclosing(lines, ln, lang) {
  const i = ln - 1;
  const isStart = lang === "py"
    ? (t) => /^\s*(async\s+)?def\s|^\s*class\s/.test(t)
    : (t) => /^(export\s+)?(default\s+)?(async\s+)?(function|class)\s|^(export\s+)?const\s+\w+\s*(:[^=]+)?=\s*(async\s*)?(\(|function)/.test(t);
  const endOf = (d) => {
    const dInd = indentOf(lines[d]);
    let end = d;
    for (let k = d + 1; k < lines.length; k++) {
      const t = lines[k];
      if (!t.trim()) continue;
      if (indentOf(t) <= dInd && !(lang === "ts" && /^\s*[})\]]/.test(t))) break;
      end = k;
    }
    if (lang === "ts") { // sertakan penutup `}` / `};` tepat setelah isi fungsi
      let k = end + 1;
      while (k < lines.length && !lines[k].trim()) k++;
      if (k < lines.length && indentOf(lines[k]) === dInd && /^[})\]]/.test(lines[k].trim())) end = k;
    }
    return end;
  };
  // naik dari baris yang dicari: lewati fungsi bersarang yang sudah selesai sebelum baris itu, cari yang membungkusnya
  let base = indentOf(lines[i]);
  let d = -1;
  let end = -1;
  for (let k = i; k >= 0; k--) {
    const t = lines[k];
    if (!t.trim() || !isStart(t)) continue;
    if (!(k === i || indentOf(t) < base || lang === "ts")) continue;
    const e = endOf(k);
    if (e >= i) { d = k; end = e; break; }
    base = Math.min(base, indentOf(t)); // fungsi bersarang itu bukan pembungkus; terus naik
  }
  if (d < 0) return null;
  let start = d;
  if (lang === "py") while (start > 0 && /^\s*@/.test(lines[start - 1])) start--;
  if (end - start + 1 > MAX_FN) { // terlalu panjang: ambil jendela di sekitar baris yang dicari
    start = Math.max(start, i - 12);
    end = Math.min(end, start + MAX_FN - 1);
  }
  return { start: start + 1, end: end + 1 };
}

// ---------- 4. tulis peta dan laporan
const map = {};
const funcs = {}; // id -> { file, start, code }
const stats = { exact: 0, partial: 0, "first-line": 0, definition: 0, file: 0, skipped: 0 };
const problems = [];
for (const { block, mod } of blocks) {
  const key = ref.blockKey(block);
  if (map[key]) continue; // potongan yang sama dipakai di beberapa entri
  const r = locate(block);
  if (!r) { stats.skipped++; continue; }
  stats[r.quality]++;
  if (r.quality === "file") { problems.push({ mod, label: block.label, r }); continue; } // tidak ketemu di sumber: tanpa tombol, bukan menunjuk baris 1
  let fnId = "";
  const rng = r.lines ? enclosing(r.lines, r.line, r.lang) : null;
  if (rng) {
    fnId = `${r.file}:${rng.start}-${rng.end}`;
    if (!funcs[fnId]) funcs[fnId] = { file: r.file, start: rng.start, code: r.lines.slice(rng.start - 1, rng.end).join("\n").replace(/\s+$/g, "") };
  }
  map[key] = [r.file, r.line, fnId, r.hl ?? [], r.matched ?? []];
  if (r.quality !== "exact") problems.push({ mod, label: block.label, r });
  if (strict && mod === "runInfo.ts" && r.quality !== "exact") {
    console.error(`STRICT: potongan runInfo tidak cocok persis (${r.hit}/${r.total}): ${block.label}`);
    process.exitCode = 1;
  }
}

const sorted = Object.fromEntries(Object.entries(map).sort(([a], [b]) => a.localeCompare(b)));
const out = `// DIBANGKITKAN oleh scripts/gen-source-map.mjs (jalan otomatis sebelum dev/build). Jangan diedit.
// Peta potongan kode panel info -> [file relatif dari root repo, nomor baris awal, id fungsi utuh, baris sorot, baris cocok].
// SOURCE_FUNCS: teks asli fungsi pembungkus (dengan nomor baris awal) yang ditampilkan utuh di app.
export const SOURCE_ROOT = ${JSON.stringify(norm(repoRoot))};
export const SOURCE_LINES: Record<string, [string, number, string, number[], number[]]> = ${JSON.stringify(sorted)};
export const SOURCE_FUNCS: Record<string, { file: string; start: number; code: string }> = ${JSON.stringify(Object.fromEntries(Object.entries(funcs).sort(([a], [b]) => a.localeCompare(b))))};
`;
const target = path.join(srcDir, "sourceMap.generated.ts");
if (!fs.existsSync(target) || fs.readFileSync(target, "utf8") !== out) fs.writeFileSync(target, out); // tidak menyentuh file bila tak berubah (hindari HMR sia-sia)

console.log(`[source-map] ${Object.keys(map).length} potongan dipetakan dari ${blocks.length} blok:`, JSON.stringify(stats));
if (process.argv.includes("--verbose")) {
  for (const p of problems) console.log(`  ${p.r.quality.padEnd(10)} ${p.r.hit}/${p.r.total}  ${p.mod}  ${p.label}  -> ${p.r.file}:${p.r.line}`);
}
