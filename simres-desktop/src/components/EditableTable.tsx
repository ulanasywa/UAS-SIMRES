import type React from "react";
import { useEffect, useState } from "react";
import { fmtNum } from "../pvtData";
import { Sym } from "./FormKit";

export interface Col<T> {
  label: string;
  unit?: string;
  /** kunci penjelasan (tombol "i" di judul kolom) */
  info?: string;
  get: (row: T) => number;
  /** Tanpa `set`, kolom hanya-baca (nilai turunan). */
  set?: (row: T, v: number) => T;
}

/** Sel angka: tampil format Indonesia saat diam, teks mentah saat diedit. Koma atau titik diterima. */
function Cell({ value, onCommit }: { value: number; onCommit: (v: number) => void }) {
  const [text, setText] = useState(String(value));
  const [focus, setFocus] = useState(false);
  const [bad, setBad] = useState(false);

  useEffect(() => {
    if (!focus) {
      setText(fmtNum(value));
      setBad(false);
    }
  }, [value, focus]);

  return (
    <input
      className={`pvt-cell${bad ? " bad" : ""}`}
      type="text"
      inputMode="decimal"
      spellCheck={false}
      value={text}
      onFocus={(e) => {
        setFocus(true);
        setText(String(value).replace(".", ","));
        e.currentTarget.select();
      }}
      onBlur={() => setFocus(false)}
      onChange={(e) => {
        const raw = e.target.value;
        setText(raw);
        const v = Number(raw.replace(",", "."));
        if (raw.trim() === "" || !Number.isFinite(v)) {
          setBad(true);
          return;
        }
        setBad(false);
        onCommit(v);
      }}
    />
  );
}

export default function EditableTable<T>({
  cols,
  rows,
  onChange,
  onAdd,
  onReset,
  isDefault,
  minRows = 2,
  issues = [],
  renderInfo,
}: {
  cols: Col<T>[];
  rows: T[];
  onChange: (rows: T[]) => void;
  onAdd: () => void;
  onReset: () => void;
  isDefault: boolean;
  minRows?: number;
  issues?: string[];
  /** membuat tombol "i" untuk kunci penjelasan sebuah kolom */
  renderInfo?: (key: string) => React.ReactNode;
}) {
  return (
    <div className="pvt-edit">
      <div className="table-wrap pvt-wrap">
        <table className="pvt-table pvt-table-edit">
          <thead>
            <tr>
              {cols.map((c, i) => (
                <th key={i}>
                  <Sym>{c.label}</Sym>
                  {c.unit ? <em>{c.unit}</em> : null}
                  {c.info && renderInfo ? renderInfo(c.info) : null}
                </th>
              ))}
              <th className="pvt-act" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, ri) => (
              <tr key={ri}>
                {cols.map((c, ci) => (
                  <td key={ci} className="mono">
                    {c.set ? (
                      <Cell
                        value={c.get(r)}
                        onCommit={(v) => onChange(rows.map((x, k) => (k === ri ? c.set!(x, v) : x)))}
                      />
                    ) : (
                      <span className="pvt-ro">{fmtNum(c.get(r))}</span>
                    )}
                  </td>
                ))}
                <td className="pvt-act">
                  <button
                    type="button"
                    className="pvt-x"
                    title="Hapus baris"
                    disabled={rows.length <= minRows}
                    onClick={() => onChange(rows.filter((_, k) => k !== ri))}
                  >
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="pvt-tools">
        <button type="button" onClick={onAdd}>
          + Tambah baris
        </button>
        <button type="button" onClick={onReset} disabled={isDefault}>
          Reset ke default
        </button>
        <span className={isDefault ? "pvt-state" : "pvt-state edited"}>
          {isDefault ? "Default (xlsm)" : "Diubah dari default"}
        </span>
      </div>
      {issues.length ? (
        <ul className="pvt-issues">
          {issues.map((m, i) => (
            <li key={i}>{m}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
