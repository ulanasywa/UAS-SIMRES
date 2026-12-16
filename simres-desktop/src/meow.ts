/**
 * Suara kucing mengeong yang disintesis dengan Web Audio (tanpa file audio).
 * Sumber suara: gelombang gigi gergaji dengan nada naik-turun dan getar halus, disaring dua formant yang bergeser
 * ("m" sengau, "i/e" tinggi, lalu "au/ow" rendah), ditambah desah napas tipis. Tiap eongan diacak
 * (tinggi nada, panjang, jenis) supaya tidak terdengar berulang.
 */

type Kind = "mew" | "meow" | "mrrow" | "double" | "chirp";

const KINDS: { kind: Kind; w: number }[] = [
  { kind: "meow", w: 4 },
  { kind: "mew", w: 3 },
  { kind: "mrrow", w: 2 },
  { kind: "double", w: 2 },
  { kind: "chirp", w: 1 },
];

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const pick = (): Kind => {
  const total = KINDS.reduce((s, k) => s + k.w, 0);
  let r = Math.random() * total;
  for (const k of KINDS) if ((r -= k.w) <= 0) return k.kind;
  return "meow";
};

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;

function audio(): AudioContext | null {
  if (ctx) return ctx;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  const comp = ctx.createDynamicsCompressor();
  master = ctx.createGain();
  master.gain.value = 0.55;
  master.connect(comp);
  comp.connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return ctx;
}

/** Satu suku kata eongan mulai pada waktu `t0` (detik, jam AudioContext). */
function syllable(c: AudioContext, t0: number, o: {
  dur: number; f0: number; peak: number; end: number; vol: number; f2a: number; f2b: number; trill?: number;
}) {
  const { dur, f0, peak, end, vol } = o;
  const out = master!;

  // nada dasar: naik cepat lalu turun perlahan
  const osc = c.createOscillator();
  osc.type = "sawtooth";
  osc.frequency.setValueAtTime(f0 * 0.82, t0);
  osc.frequency.exponentialRampToValueAtTime(f0 * peak, t0 + dur * 0.32);
  osc.frequency.exponentialRampToValueAtTime(f0 * end, t0 + dur);

  // getar halus (vibrato), atau trill cepat untuk "mrrow"
  const lfo = c.createOscillator();
  const lfoGain = c.createGain();
  lfo.frequency.value = o.trill ?? rnd(5, 7.5);
  lfoGain.gain.value = o.trill ? f0 * 0.07 : f0 * 0.012;
  lfo.connect(lfoGain);
  lfoGain.connect(osc.frequency);

  // dua formant paralel yang bergeser: F1 membuka lalu menutup, F2 turun dari "i" ke "au"
  const sum = c.createGain();
  const mk = (f1: number, f2: number, f3: number, q: number, g: number) => {
    const bp = c.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = q;
    bp.frequency.setValueAtTime(f1, t0);
    bp.frequency.linearRampToValueAtTime(f2, t0 + dur * 0.4);
    bp.frequency.linearRampToValueAtTime(f3, t0 + dur);
    const gn = c.createGain();
    gn.gain.value = g;
    osc.connect(bp);
    bp.connect(gn);
    gn.connect(sum);
  };
  mk(520, 880, 560, 5, 1.0); // F1: "m" menuju "a/e" lalu menutup
  mk(o.f2a, o.f2a * 0.78, o.f2b, 7, 0.75); // F2: "i" tinggi turun ke "au"
  mk(3000, 3200, 2600, 4, 0.18); // sedikit kilau

  // sengau "m" di awal: lowpass menutup lalu terbuka
  const nasal = c.createBiquadFilter();
  nasal.type = "lowpass";
  nasal.frequency.setValueAtTime(500, t0);
  nasal.frequency.exponentialRampToValueAtTime(7000, t0 + dur * 0.22);
  sum.connect(nasal);

  const env = c.createGain();
  env.gain.setValueAtTime(0.0001, t0);
  env.gain.exponentialRampToValueAtTime(vol, t0 + Math.min(0.07, dur * 0.2));
  env.gain.setValueAtTime(vol, t0 + dur * 0.55);
  env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  nasal.connect(env);
  env.connect(out);

  // desah napas
  if (noiseBuf) {
    const ns = c.createBufferSource();
    ns.buffer = noiseBuf;
    ns.loop = true;
    const nf = c.createBiquadFilter();
    nf.type = "bandpass";
    nf.frequency.value = 2600;
    nf.Q.value = 0.8;
    const ng = c.createGain();
    ng.gain.setValueAtTime(0.0001, t0);
    ng.gain.exponentialRampToValueAtTime(vol * 0.12, t0 + dur * 0.3);
    ng.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    ns.connect(nf);
    nf.connect(ng);
    ng.connect(out);
    ns.start(t0);
    ns.stop(t0 + dur + 0.05);
  }

  osc.start(t0);
  lfo.start(t0);
  osc.stop(t0 + dur + 0.05);
  lfo.stop(t0 + dur + 0.05);
}

/** Mainkan satu eongan acak. Mengembalikan lamanya (detik). */
export function meowOnce(): number {
  const c = audio();
  if (!c || !master) return 0;
  if (c.state === "suspended") void c.resume();
  const t = c.currentTime + 0.02;
  const kitten = Math.random() < 0.3; // sebagian eongan lebih kecil dan tinggi seperti anak kucing
  const f0 = (kitten ? rnd(560, 760) : rnd(330, 520)) * (Math.random() < 0.5 ? 1 : 1.06);
  const vol = rnd(0.16, 0.26);
  const kind = pick();
  switch (kind) {
    case "mew": { // pendek dan manis: "miu"
      const dur = rnd(0.28, 0.42);
      syllable(c, t, { dur, f0, peak: 1.35, end: 0.95, vol, f2a: 2500, f2b: 1700 });
      return dur;
    }
    case "meow": { // klasik: "mi-au" panjang
      const dur = rnd(0.6, 0.95);
      syllable(c, t, { dur, f0, peak: rnd(1.3, 1.55), end: rnd(0.62, 0.8), vol, f2a: 2300, f2b: 1050 });
      return dur;
    }
    case "mrrow": { // "mrrrau": trill pendek menanjak
      const dur = rnd(0.4, 0.6);
      syllable(c, t, { dur, f0: f0 * 0.9, peak: 1.25, end: 1.05, vol, f2a: 1500, f2b: 1300, trill: rnd(22, 30) });
      return dur;
    }
    case "double": { // "mi-miau": dua suku kata
      const d1 = rnd(0.16, 0.22);
      const d2 = rnd(0.45, 0.65);
      syllable(c, t, { dur: d1, f0: f0 * 1.05, peak: 1.2, end: 1.0, vol: vol * 0.85, f2a: 2500, f2b: 2100 });
      syllable(c, t + d1 + 0.06, { dur: d2, f0, peak: 1.4, end: 0.7, vol, f2a: 2300, f2b: 1100 });
      return d1 + 0.06 + d2;
    }
    case "chirp": { // cicit kecil, dua nada naik
      const d = rnd(0.12, 0.17);
      syllable(c, t, { dur: d, f0: f0 * 1.3, peak: 1.5, end: 1.3, vol: vol * 0.8, f2a: 2700, f2b: 2300 });
      syllable(c, t + d + 0.05, { dur: d, f0: f0 * 1.45, peak: 1.5, end: 1.35, vol: vol * 0.8, f2a: 2700, f2b: 2300 });
      return d * 2 + 0.05;
    }
  }
}

const KEY = "simres.meow.muted";
export const isMuted = (): boolean => {
  try { return localStorage.getItem(KEY) === "1"; } catch { return false; }
};
export const setMuted = (m: boolean) => {
  try { localStorage.setItem(KEY, m ? "1" : "0"); } catch { /* abaikan */ }
};

/**
 * Mulai mengeong berulang dengan jeda acak (sekitar 0,5 sampai 1,8 detik) sampai fungsi pembatal dipanggil.
 * `muted()` dicek tiap putaran sehingga tombol bisu berlaku seketika.
 */
export function startMeows(muted: () => boolean = isMuted): () => void {
  let stop = false;
  let timer = 0;
  const loop = () => {
    if (stop) return;
    let d = 0;
    if (!muted()) {
      try { d = meowOnce(); } catch { d = 0; }
    }
    timer = window.setTimeout(loop, (d + rnd(0.5, 1.8)) * 1000);
  };
  timer = window.setTimeout(loop, 120);
  return () => { stop = true; window.clearTimeout(timer); };
}

/** Klip di `simres-desktop/public/suara/` (diacak). Bila semuanya gagal dimuat, dipakai suara kucing. */
const CLIP_URLS = [
  "/suara/rakyat-di-desa-gak-pake-dollar-kok-v2.mp3",
  "/suara/hidup-jokowi-prabowo.mp3",
  "/suara/prabowo-emang-gue-pikirin.mp3",
  "/suara/prabowo-sodara-sodara.mp3",
  "/suara/prabowo-silahkan-cari-negara-lain.mp3",
  // dua klip di bawah belum ada di soundboard; taruh filenya di public/suara/ dengan nama persis ini (klip yang tidak ada dilewati)
  "/suara/untuk-apa-jadi-sarjana-kalau-tidak-makan.mp3",
  "/suara/saya-dapat-laporan.mp3",
];

/** Klip yang sudah didekode, dengan hening di awal dan akhir dipotong supaya langsung bunyi. */
interface Clip { buf: AudioBuffer; start: number; end: number }
let clipsPromise: Promise<Clip[]> | null = null;

async function loadOne(c: AudioContext, url: string): Promise<Clip | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const buf = await c.decodeAudioData(await res.arrayBuffer());
    // sampel pertama dan terakhir yang benar-benar bersuara (mp3 punya hening encoder di awal)
    const thr = 0.01;
    let first = buf.length, last = 0;
    for (let ch = 0; ch < buf.numberOfChannels; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < d.length; i++) if (Math.abs(d[i]) > thr) { if (i < first) first = i; break; }
      for (let i = d.length - 1; i >= 0; i--) if (Math.abs(d[i]) > thr) { if (i > last) last = i; break; }
    }
    if (first >= last) return null;
    return { buf, start: first / buf.sampleRate, end: (last + 1) / buf.sampleRate };
  } catch {
    return null;
  }
}

function loadClips(): Promise<Clip[]> {
  if (clipsPromise) return clipsPromise;
  clipsPromise = (async () => {
    const c = audio();
    if (!c) return [];
    const all = await Promise.all(CLIP_URLS.map((u) => loadOne(c, u)));
    return all.filter((x): x is Clip => x !== null);
  })();
  return clipsPromise;
}

// muat dan dekode semua klip begitu aplikasi dibuka, jadi saat simulasi mulai tinggal diputar (tanpa menunggu)
if (typeof window !== "undefined") {
  void loadClips();
  const unlock = () => { void ctx?.resume(); };
  window.addEventListener("pointerdown", unlock, { once: true });
  window.addEventListener("keydown", unlock, { once: true });
}

/**
 * Suara saat simulasi berjalan, dibuat bervariasi supaya tidak terasa berulang:
 * - sistem kocokan: semua klip diputar sekali dulu (urutan diacak) sebelum ada yang kembali, dan klip terakhir
 *   satu putaran tidak jadi klip pertama putaran berikutnya;
 * - tiap pemutaran sedikit berbeda: kecepatan 0,95 sampai 1,06x dan volume 0,8 sampai 1;
 * - jeda antar klip pendek dan acak; klip berikutnya baru mulai setelah klip sebelumnya selesai (tidak bertabrakan);
 * - klip pertama langsung bunyi dari milidetik pertama.
 * Bila tidak ada klip yang bisa dimuat, jatuh ke suara kucing. Mengembalikan fungsi pembatal.
 */
export function startRunSound(muted: () => boolean = isMuted): () => void {
  let stopped = false;
  let stopFallback: (() => void) | null = null;
  let src: AudioBufferSourceNode | null = null;
  let timer = 0;
  let bag: number[] = [];
  let prev = -1;

  const refill = (n: number) => {
    bag = Array.from({ length: n }, (_, k) => k);
    for (let k = n - 1; k > 0; k--) { // kocok Fisher-Yates
      const j = Math.floor(Math.random() * (k + 1));
      [bag[k], bag[j]] = [bag[j], bag[k]];
    }
    if (n > 1 && bag[bag.length - 1] === prev) { // klip yang akan keluar pertama (di ujung) tidak boleh sama dengan sebelumnya
      const j = Math.floor(Math.random() * (n - 1));
      [bag[bag.length - 1], bag[j]] = [bag[j], bag[bag.length - 1]];
    }
  };

  void loadClips().then((clips) => {
    const c = ctx;
    if (stopped) return;
    if (!clips.length || !c) { stopFallback = startMeows(muted); return; }
    const next = () => {
      if (stopped) return;
      if (c.state === "suspended") void c.resume();
      if (!bag.length) refill(clips.length);
      const i = bag.pop() as number;
      prev = i;
      const clip = clips[i];
      const rate = rnd(0.95, 1.06);
      const gap = Math.random() < 0.2 ? rnd(0.9, 1.5) : rnd(0.15, 0.55); // jeda pendek, sesekali sedikit lebih panjang
      const later = (ms: number) => { timer = window.setTimeout(next, ms); };
      if (muted()) { // bisu: tidak ada suara, cek lagi sebentar lagi
        later(400);
        return;
      }
      const s = c.createBufferSource();
      s.buffer = clip.buf;
      s.playbackRate.value = rate;
      const g = c.createGain();
      g.gain.value = rnd(0.8, 1.0);
      s.connect(g);
      g.connect(c.destination);
      // klip berikutnya baru dijadwalkan setelah klip ini benar-benar selesai, jadi tidak pernah bertabrakan
      s.onended = () => { s.disconnect(); g.disconnect(); if (src === s) src = null; later(gap * 1000); };
      s.start(0, clip.start, clip.end - clip.start); // mulai tepat di sampel bersuara pertama
      src = s;
    };
    next();
  });

  return () => {
    stopped = true;
    window.clearTimeout(timer);
    if (src) src.onended = null;
    try { src?.stop(); } catch { /* sudah berhenti */ }
    src?.disconnect();
    stopFallback?.();
  };
}
