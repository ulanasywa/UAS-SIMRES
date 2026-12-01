export const PALETTES: Record<string, string[]> = {
  p: ["#0b1d4d", "#1d4ed8", "#0ea5e9", "#34d399", "#fde047"],
  so: ["#1e1b4b", "#7c3aed", "#db2777", "#f59e0b", "#fde68a"],
  sw: ["#082f49", "#0369a1", "#38bdf8", "#bae6fd", "#f0f9ff"],
  sg: ["#052e16", "#166534", "#22c55e", "#a3e635", "#f7fee7"],
  dso: ["#7f1d1d", "#ef4444", "#f59e0b", "#fde68a", "#f8fafc"],
  dp: ["#f8fafc", "#fde68a", "#fb923c", "#ef4444", "#7f1d1d"],
};

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

export function rgbAt(t: number, palette: string): [number, number, number] {
  const stops = (PALETTES[palette] ?? PALETTES.p).map(hexToRgb);
  const x = Math.max(0, Math.min(1, t)) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(x));
  const f = x - i;
  const a = stops[i];
  const b = stops[i + 1];
  return [
    Math.round(a[0] + (b[0] - a[0]) * f),
    Math.round(a[1] + (b[1] - a[1]) * f),
    Math.round(a[2] + (b[2] - a[2]) * f),
  ];
}

export function cssAt(t: number, palette: string): string {
  const [r, g, b] = rgbAt(t, palette);
  return `rgb(${r},${g},${b})`;
}

export function gradientCss(palette: string): string {
  return `linear-gradient(90deg, ${[0, 0.25, 0.5, 0.75, 1]
    .map((t) => cssAt(t, palette))
    .join(",")})`;
}
