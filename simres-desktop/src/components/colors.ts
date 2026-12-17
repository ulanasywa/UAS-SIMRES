export const PALETTES: Record<string, string[]> = {
  // tekanan: skala viridis (seragam secara persepsi, ramah buta warna), rendah = ungu tua, tinggi = kuning
  p: ["#440154", "#472d7b", "#3b528b", "#2c728e", "#21918c", "#28ae80", "#5ec962", "#addc30", "#fde725"],
  // heatmap Jacobian: viridis, kecil = ungu tua, besar = kuning (sel nol dibiarkan putih)
  jac: ["#440154", "#472d7b", "#3b528b", "#2c728e", "#21918c", "#28ae80", "#5ec962", "#addc30", "#fde725"],
  // oil: cokelat tua → amber → krem (warna minyak)
  so: ["#3a1e0b", "#7a4413", "#bf7a1c", "#e6ae4a", "#f7e3b0"],
  sw: ["#0c2d57", "#0369a1", "#06b6d4", "#2dd4bf", "#99f6e4"],
  // gas: hijau tua kebiruan → hijau lembut → krem kehijauan
  sg: ["#12332b", "#1e6f55", "#49a878", "#a3d49a", "#eef5cf"],
  dso: ["#7f1d1d", "#ef4444", "#f59e0b", "#fde68a", "#f8fafc"],
  // tab Simetri: dasar abu sangat muda supaya sel terpilih dan pasangannya (merah lembut) menonjol
  sym: ["#f3f4f7", "#e3e6ec"],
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
  return `linear-gradient(90deg, ${Array.from({ length: 17 }, (_, k) => k / 16)
    .map((t) => cssAt(t, palette))
    .join(",")})`;
}
