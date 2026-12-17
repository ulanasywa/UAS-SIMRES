import { REF, clonePvt, cloneSgof, cloneSwof, type PvtRow, type SgofRow, type SwofRow } from "./pvtData";

export interface ExtraWell {
  i: number;
  j: number;
  type: "oil_producer" | "water_injector" | "gas_injector";
  rate: number;
  control: "rate" | "bhp";
  bhpPsia: number;
  name: string;
}

export interface SimParams {
  nx: number;
  ny: number;
  dxFt: number;
  dyFt: number;
  hFt: number;
  phiRef: number;
  pRefPsia: number;
  crPsiInv: number;
  kMd: number;
  p0Psia: number;
  sw0: number;
  sg0: number;
  wellI: number;
  wellJ: number;
  wellName: string;
  wellType: "oil_producer" | "water_injector" | "gas_injector";
  wellRate: number;
  wellControl: "rate" | "bhp";
  wellBhpPsia: number;
  wellRwFt: number;
  wellSkin: number;
  well2Enabled: boolean;
  well2I: number;
  well2J: number;
  well2Name: string;
  well2Type: "oil_producer" | "water_injector" | "gas_injector";
  well2Rate: number;
  well2Control: "rate" | "bhp";
  well2BhpPsia: number;
  /** Sumur ke-3 dan seterusnya (sumur 1 dan 2 memakai field well* dan well2*). */
  extraWells: ExtraWell[];
  relpermMode: "base" | "corey";
  dtInitDay: number;
  dtMinDay: number;
  dtMaxDay: number;
  tEndDay: number;
  fGrow: number;
  fCut: number;
  newtonMaxIter: number;
  tolRes: number;
  dpMaxIterPsia: number;
  dsMaxIter: number;
  perturbDpRel: number;
  perturbDpMinPsia: number;
  perturbDs: number;
  tolLinear: number;
  /** direct = banded LU; gmres / bicgstab = iteratif dengan preconditioner ILU(0) blok. */
  linearSolver: "direct" | "gmres" | "bicgstab";
  linearMaxIter: number;
  linearRestart: number;
  /** Bubble point (psia). Satu-satunya sumber Pb: dipakai mesin, grafik, dan tabel undersaturated. p0 > Pb berarti mulai undersaturated (sg0 diabaikan); p0 ≤ Pb mulai saturated dengan sg0. */
  pb: number;
  /** kompresibilitas oil dan air undersaturated (1/psi); dipakai mesin untuk Bo dan Bw di atas Pb */
  coPsiInv: number;
  cwPsiInv: number;
  /** referensi saja, belum dipakai mesin */
  cgPsiInv: number;
  denOilLbFt3: number;
  denWatLbFt3: number;
  denGasLbFt3: number;
  /** Tabel yang dikirim ke mesin; default = data xlsm, bisa diganti dari UI. */
  pvt: PvtRow[];
  swof: SwofRow[];
  sgof: SgofRow[];
}

export interface HistRow {
  tDay: number;
  dtDay: number;
  newtonIter: number;
  etaR: number;
  pWell: number;
  pAvg: number;
  pMin: number;
  pMax: number;
  qoStbd: number;
  qwStbd: number;
  qgScfd: number;
  npOStb: number;
  npWStb: number;
  npGScf: number;
  eOPct: number;
  eWPct: number;
  eGPct: number;
  /** Jumlah sel undersaturated (tanpa free gas) pada waktu ini. */
  nUndersat?: number;
}

/** Satu iterasi Newton dalam satu time step. iter 0 = residual awal step (sebelum koreksi). */
export interface IterRow {
  iter: number;
  etaR: number;
  /** Faktor redaman koreksi (0 pada iter 0). */
  alpha: number;
  /** max |alpha dp| (psi) dan max |alpha dS| pada iterasi ini. */
  maxDp: number;
  maxDs: number;
  /** Residual tak berdimensi dt|R|B/Vp per sel, urut [oil, air, gas] tiap sel. Ada hanya untuk grid kecil. */
  cells?: number[] | null;
  /** Sel dengan residual terbesar: [indeks sel (dari 0), oil, air, gas], urut menurun. Dipakai untuk grid yang terlalu besar bagi `cells`. */
  worst?: number[][] | null;
  /** Jumlah sel yang residual maksimumnya masih di atas toleransi pada iterasi ini. */
  nOver?: number;
}

export interface StepRow {
  step: number;
  tDay: number;
  dtDay: number;
  accepted: boolean;
  newtonIter: number;
  etaR: number;
  reason: string;
  /** Hanya ada pada hasil yang dijalankan dengan mesin terbaru. */
  iters?: IterRow[];
  /** Waktu dinding per tahap selama step ini (ms): residual, jacobian, factor, solve, check, update, log, total. */
  timing?: Record<string, number>;
}

export interface Summary {
  oipStb: number;
  wipStb: number;
  gipScf: number;
  pv0Rb: number;
  acceptedSteps: number;
  rejectedSteps: number;
  meanNewtonIter: number;
  maxNewtonIter: number;
  maxEOPct: number;
  maxEWPct: number;
  maxEGPct: number;
  maxEtaR: number;
  finalPWell: number;
  finalPAvg: number;
  finalNpOStb: number;
  finalNpGScf: number;
  /** Iterasi linear solver iteratif (0 untuk Direct Solver). */
  totalLinearIter?: number;
  meanLinearIter?: number;
}

export interface JacobianOut {
  n: number;
  bandwidth: number;
  nnz: number;
  maxAbs: number;
  etaT: number;
  etaP: number;
  /** Entri tak nol (COO): baris, kolom, nilai. Grid 25 × 25 punya 1875 unknown, jadi bentuk padat tidak dikirim. */
  rows: number[];
  cols: number[];
  vals: number[];
}

export interface SimResult {
  nx: number;
  ny: number;
  times: number[];
  p: number[];
  sw: number[];
  sg: number[];
  history: HistRow[];
  steps: StepRow[];
  summary: Summary;
  jacobian: JacobianOut | null;
  message: string;
  converged: boolean;
  elapsedMs: number;
  /** Total waktu (ms) per tahap seluruh run; kosong pada hasil dari mesin lama. */
  profile?: Record<string, number>;
}

export const defaultParams: SimParams = {
  nx: 5,
  ny: 5,
  dxFt: 200,
  dyFt: 200,
  hFt: 50,
  phiRef: 0.2,
  pRefPsia: 3000,
  crPsiInv: 3e-6,
  kMd: 100,
  p0Psia: 3000,
  sw0: 0.25,
  sg0: 0.05,
  wellI: 3,
  wellJ: 3,
  wellName: "Sumur-1",
  wellType: "oil_producer",
  wellRate: 100,
  wellControl: "rate",
  wellBhpPsia: 2900,
  wellRwFt: 0.25,
  wellSkin: 0,
  well2Enabled: false,
  well2I: 2,
  well2J: 2,
  well2Name: "Injektor-1",
  well2Type: "water_injector",
  well2Rate: 100,
  well2Control: "rate",
  well2BhpPsia: 3100,
  extraWells: [],
  relpermMode: "base",
  dtInitDay: 0.1,
  dtMinDay: 1e-4,
  dtMaxDay: 5,
  tEndDay: 180,
  fGrow: 1.3,
  fCut: 0.5,
  newtonMaxIter: 12,
  tolRes: 1e-6,
  dpMaxIterPsia: 300,
  dsMaxIter: 0.1,
  perturbDpRel: 1e-4,
  perturbDpMinPsia: 1,
  perturbDs: 1e-6,
  tolLinear: 1e-10,
  linearSolver: "direct",
  linearMaxIter: 200,
  linearRestart: 30,
  pb: REF.PB,
  coPsiInv: REF.COREF,
  cwPsiInv: REF.CWREF,
  cgPsiInv: REF.CGREF,
  denOilLbFt3: REF.DENOIL,
  denWatLbFt3: REF.DENWAT,
  denGasLbFt3: REF.DENGAS,
  pvt: clonePvt(),
  swof: cloneSwof(),
  sgof: cloneSgof(),
};

/** Progres satu percobaan langkah waktu, dikirim mesin selama simulasi berjalan (event "sim-progress"). */
export interface SimProgress {
  step: number;
  t: number;
  dt: number;
  tEnd: number;
  accepted: boolean;
  nAccepted: number;
  nRejected: number;
  /** jumlah iterasi Newton pada langkah ini */
  iter: number;
  /** galat residual tiap iterasi; indeks 0 = residual awal */
  eta: number[];
  reason: string;
  pAvg: number;
  nUndersat: number;
  /** tekanan tiap blok (psia), urut i + nx·j; ada pada mesin terbaru */
  p?: number[];
  /** nomor run (naik tiap simulasi); event dari run yang lebih lama dari yang sudah terlihat diabaikan */
  run?: number;
}
