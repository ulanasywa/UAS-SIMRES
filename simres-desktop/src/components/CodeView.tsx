import React from "react";
import type { CodeBlock } from "../gridInfo";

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
export default function CodeView({ block }: { block: CodeBlock }) {
  const lines = block.src.split("\n");
  const hl = new Set(block.hl ?? []);
  return (
    <figure className="code">
      <figcaption>
        <span>{block.label}</span>
        <em>{LANGS[block.lang].name}</em>
      </figcaption>
      <pre>
        <code>
          {lines.map((ln, i) => (
            <div key={i} className={`code-ln${hl.has(i + 1) ? " hl" : ""}`}>
              <span className="code-no">{i + 1}</span>
              <span className="code-tx">{highlight(ln, block.lang)}{ln === "" ? "\u200b" : null}</span>
            </div>
          ))}
        </code>
      </pre>
    </figure>
  );
}
