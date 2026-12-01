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
  wellBhp: number;
  well2Enabled: boolean;
  well2I: number;
  well2J: number;
  well2Name: string;
  well2Type: "oil_producer" | "water_injector" | "gas_injector";
  well2Rate: number;
  well2Control: "rate" | "bhp";
  well2Bhp: number;
  relpermMode: "base" | "corey";
  dtInitDay: number;
  dtMinDay: number;
  dtMaxDay: number;
  tEndDay: number;
  fGrow: number;
  fCut: number;
  newtonMaxIter: number;
  tolRes: number;
  tolDpPsia: number;
  tolDs: number;
  dpMaxIterPsia: number;
  dsMaxIter: number;
  perturbDpRel: number;
  perturbDpMinPsia: number;
  perturbDs: number;
  tolLinear: number;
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
}

export interface StepRow {
  step: number;
  tDay: number;
  dtDay: number;
  accepted: boolean;
  newtonIter: number;
  etaR: number;
  reason: string;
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
}

export interface JacobianOut {
  n: number;
  bandwidth: number;
  nnz: number;
  maxAbs: number;
  etaT: number;
  etaP: number;
  values: number[];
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
  wellBhp: 2900,
  well2Enabled: false,
  well2I: 2,
  well2J: 2,
  well2Name: "Injektor-1",
  well2Type: "water_injector",
  well2Rate: 100,
  well2Control: "rate",
  well2Bhp: 3100,
  relpermMode: "base",
  dtInitDay: 0.1,
  dtMinDay: 1e-4,
  dtMaxDay: 5,
  tEndDay: 180,
  fGrow: 1.5,
  fCut: 0.5,
  newtonMaxIter: 20,
  tolRes: 1e-7,
  tolDpPsia: 1e-2,
  tolDs: 1e-5,
  dpMaxIterPsia: 200,
  dsMaxIter: 0.1,
  perturbDpRel: 1e-6,
  perturbDpMinPsia: 1e-3,
  perturbDs: 1e-6,
  tolLinear: 1e-10,
};
