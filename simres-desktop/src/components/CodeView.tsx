import React, { useEffect, useRef, useState } from "react";
import type { CodeBlock } from "../gridInfo";
import { openInVSCode, sourceOf } from "../openSource";

const LANGS = {
  rust: {
    comment: "\\/\\/.*$",
    keywords: "let|mut|fn|for|in|if|else|pub|impl|struct|as|self|Self|const|return|match|true|false",
    types: "usize|f64|bool|Vec|Option|Some|None|Math",
    name: "Rust",
  },
  py: {
    comment: "#.*$",
    keywords: "def|for|in|if|else|elif|return|raise|not|and|or|is|self|class|import|from|lambda|property|True|False|None",
    types: "np|math|float|int|bool|BandMatrix|SimError|Tables",
    name: "Python",
  },
  ts: {
    comment: "\\/\\/.*$",
    keywords: "const|let|function|return|if|else|for|of|in|new|true|false",
    types: "Math|Number|Array|Set",
    name: "TypeScript",
  },
} as const;

// urutan grup: komentar, string, angka, keyword, tipe
const CACHE: Record<string, RegExp> = {};
function tokenFor(lang: keyof typeof LANGS): RegExp {
  if (!CACHE[lang]) {
    const l = LANGS[lang];
    CACHE[lang] = new RegExp(
      `(${l.comment})|("(?:[^"\\\\]|\\\\.)*"|'(?:[^'\\\\]|\\\\.)*')|\\b(\\d[\\d_]*(?:\\.\\d+)?(?:e-?\\d+)?)\\b|\\b(${l.keywords})\\b|\\b(${l.types})\\b`,
      "g",
    );
  }
  return CACHE[lang];
}
const CLASSES = ["tk-c", "tk-s", "tk-n", "tk-k", "tk-t"];

function highlight(line: string, lang: keyof typeof LANGS): React.ReactNode[] {
  const TOKEN = tokenFor(lang);
  const out: React.ReactNode[] = [];
  let last = 0;
  TOKEN.lastIndex = 0;
  for (let m = TOKEN.exec(line); m; m = TOKEN.exec(line)) {
    if (m.index > last) out.push(line.slice(last, m.index));
    const g = m.slice(1).findIndex((x) => x !== undefined);
    out.push(
      <span key={m.index} className={CLASSES[g]}>
        {m[0]}
      </span>,
    );
    last = m.index + m[0].length;
    if (m[0].length === 0) TOKEN.lastIndex++;
  }
  if (last < line.length) out.push(line.slice(last));
  return out;
}

/** Penampil kode read-only: syntax highlight ringan + sorotan baris yang berkaitan dengan parameter. */
function CodeView({ block }: { block: CodeBlock }) {
  const loc = sourceOf(block);
  const full = loc?.full ?? null;
  // utuh: fungsi asli dari file .py (nomor baris asli); tanpa peta: potongan seperti semula
  const lines = full ? full.code.split("\n") : block.src.split("\n");
  const first = full ? full.start : 1;
  const hl = new Set(full ? loc!.hl : block.hl ?? []);
  const hit = new Set(full ? loc!.matched : []);
  const bodyRef = useRef<HTMLPreElement>(null);
  const [file, ...rest] = block.label.split(" · ");
  const sym = rest.join(" · ");
  const [state, setState] = useState<"idle" | "busy" | "copied" | "opened">("idle");
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  // fungsi panjang: gulir ke bagian yang dijelaskan
  useEffect(() => {
    const pre = bodyRef.current;
    const el = pre?.querySelector<HTMLElement>(".code-ln.hl, .code-ln.in");
    if (pre && el && full) pre.scrollTop = Math.max(0, el.offsetTop - 36);
  }, [full]);
  const open = async () => {
    if (!loc || state === "busy") return;
    setState("busy");
    const r = await openInVSCode(loc);
    setState(r);
    timer.current = window.setTimeout(() => setState("idle"), 2600);
  };
  return (
    <figure className="code">
      <figcaption>
        <span className="code-name" title={block.label}>
          <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 1.8h5.2L12.5 5v9.2H4z" /><path d="M9 1.8V5h3.5" />
          </svg>
          <b>{file}</b>
          {sym ? <i>{sym}</i> : null}
        </span>
        {loc ? (
          <button type="button" className={`code-open ${state}`} onClick={open} title={`Buka ${loc.file}:${loc.line} di VS Code (${LANGS[block.lang].name})`} aria-label={`Buka ${loc.file} baris ${loc.line} di VS Code`}>
            <svg viewBox="0 0 16 16" width="11" height="11" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M6 3.5H3.5v9h9V10M9 3h4v4M13 3 7.5 8.5" />
            </svg>
            {state === "busy" ? "Membuka…" : state === "opened" ? "Terbuka" : state === "copied" ? "Path disalin" : `baris ${loc.line}`}
          </button>
        ) : (
          <em>{LANGS[block.lang].name}</em>
        )}
      </figcaption>
      <pre ref={bodyRef} className={full ? "full" : undefined}>
        <code>
          {lines.map((ln, i) => (
            <div key={i} className={`code-ln${hl.has(i + first) ? " hl" : hit.has(i + first) ? " in" : ""}`}>
              <span className="code-no">{i + first}</span>
              <span className="code-tx">{highlight(ln, block.lang)}{ln === "" ? "\u200b" : null}</span>
            </div>
          ))}
        </code>
      </pre>
    </figure>
  );
}

export default React.memo(CodeView);
