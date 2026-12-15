import React from "react";
import { cssAt, gradientCss } from "./colors";

interface Props {
  values: number[];
  nx: number;
  ny: number;
  min: number;
  max: number;
  palette: string;
  wellIndex: number;
  wellColor?: string;
  well2Index?: number | null;
  well2Color?: string;
  onCellClick?: (index: number) => void;
  digits?: number;
  unit?: string;
}

export default function Heatmap({
  values,
  nx,
  ny,
  min,
  max,
  palette,
  wellIndex,
  wellColor,
  well2Index,
  well2Color,
  onCellClick,
  digits = 2,
  unit = "",
}: Props) {
  const span = Math.max(1e-12, max - min);
  const wc = wellColor ?? "#b91c1c";
  const wc2 = well2Color ?? "#1d4ed8";
  const hasW2 = well2Index !== undefined && well2Index !== null;
  return (
    <div className="heatmap-wrap">
      <div
        className="heatmap"
        style={{ gridTemplateColumns: `repeat(${nx}, 1fr)` }}
        aria-label={`Peta ${palette}`}
      >
        {values.map((v, i) => {
          const t = (v - min) / span;
          const isW2 = hasW2 && i === well2Index;
          return (
            <div
              key={i}
              className={"hm-cell" + (i === wellIndex ? " well" : "") + (isW2 ? " well2" : "") + (onCellClick ? " clickable" : "")}
              style={{
                background: cssAt(t, palette),
                boxShadow: i === wellIndex ? `inset 0 0 0 2px ${wc}` : isW2 ? `inset 0 0 0 2px ${wc2}` : undefined,
              }}
              title={`Blok ${i + 1}: ${v.toFixed(digits)} ${unit}${onCellClick ? " (klik untuk pindah sumur)" : ""}`}
              onClick={onCellClick ? () => onCellClick(i) : undefined}
            >
              {i === wellIndex ? (
                <span className="well-dot" style={{ background: wc, boxShadow: "0 0 0 1.5px #ffffff" }} />
              ) : null}
              {isW2 ? (
                <span className="well-dot" style={{ background: wc2, boxShadow: "0 0 0 1.5px #ffffff" }} />
              ) : null}
            </div>
          );
        })}
      </div>
      <div className="colorbar">
        <span>{min.toFixed(digits)}</span>
        <div className="colorbar-bar" style={{ background: gradientCss(palette) }} />
        <span>{max.toFixed(digits)}</span>
      </div>
    </div>
  );
}
