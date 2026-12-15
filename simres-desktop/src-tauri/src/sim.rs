//! Mesin simulasi reservoir black oil 3 fasa 2D.
//!
//! Port langsung dari model Python `simres2d`: fully implicit, backward Euler,
//! upstream weighting, Jacobian perturbasi numerik berwarna, dan LU dense berpivoting.
//! Data PVT dan kr berasal dari `ressim_NewClass.xlsm` (sheet PVT dan ROCK).

use serde::{Deserialize, Serialize};

const ALPHA_C: f64 = 5.615; // ft3/rb
const BETA_C: f64 = 0.001127; // rb.cP/(hari.psi.mD.ft)

const PVT_P: [f64; 10] = [
    14.7, 264.7, 514.7, 1014.7, 2014.7, 2514.7, 3014.7, 4014.7, 5014.7, 9014.7,
];
const PVT_BO: [f64; 10] = [
    1.062, 1.15, 1.207, 1.295, 1.435, 1.5, 1.565, 1.695, 1.827, 2.353,
];
const PVT_MUO: [f64; 10] = [
    1.04, 0.975, 0.91, 0.83, 0.695, 0.641, 0.594, 0.51, 0.449, 0.203,
];
const PVT_RSO: [f64; 10] = [1.0, 90.5, 180.0, 371.0, 636.0, 775.0, 930.0, 1270.0, 1600.0, 2984.0];
#[allow(dead_code)]
const PVT_BG_RCF: [f64; 10] = [
    0.9358295, 0.0679021, 0.0352285, 0.0179511, 0.0090626, 0.0072658, 0.0060642,
    0.00455376, 0.003644, 0.00216739,
];
const PVT_BG: [f64; 10] = [
    0.9358295 / ALPHA_C, 0.0679021 / ALPHA_C, 0.0352285 / ALPHA_C,
    0.0179511 / ALPHA_C, 0.0090626 / ALPHA_C, 0.0072658 / ALPHA_C,
    0.0060642 / ALPHA_C, 0.00455376 / ALPHA_C, 0.003644 / ALPHA_C,
    0.00216739 / ALPHA_C,
];
const PVT_MUG: [f64; 10] = [
    0.008, 0.0096, 0.0112, 0.014, 0.0189, 0.0208, 0.0228, 0.0268, 0.0329, 0.047,
];
const PVT_BW: [f64; 10] = [
    1.04473539, 1.043962905, 1.04319042, 1.04164545, 1.03855551, 1.03701054,
    1.03546557, 1.03237563, 1.02928569, 1.01692593,
];
const MUW: f64 = 0.31;

const SWOF_SW: [f64; 3] = [0.0, 0.9999, 1.0];
const SWOF_KROW: [f64; 3] = [1.0, 1.0, 0.0];
const SWOF_KRW: [f64; 3] = [0.0, 0.0, 1.0];

const SGOF_SG: [f64; 15] = [
    0.0, 0.001, 0.02, 0.05, 0.12, 0.2, 0.25, 0.3, 0.4, 0.45, 0.5, 0.6, 0.7, 0.85, 1.0,
];
const SGOF_KROG: [f64; 15] = [
    1.0, 1.0, 0.997, 0.98, 0.7, 0.35, 0.2, 0.09, 0.021, 0.01, 0.001, 0.0001, 0.0, 0.0, 0.0,
];
const SGOF_KRG: [f64; 15] = [
    0.0, 0.0, 0.0, 0.005, 0.025, 0.075, 0.125, 0.19, 0.41, 0.6, 0.72, 0.87, 0.94, 0.98, 1.0,
];

// ---------------------------------------------------------------------------
// Parameter dan hasil
// ---------------------------------------------------------------------------
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SimParams {
    pub nx: usize,
    pub ny: usize,
    pub dx_ft: f64,
    pub dy_ft: f64,
    pub h_ft: f64,
    pub phi_ref: f64,
    pub p_ref_psia: f64,
    pub cr_psi_inv: f64,
    pub k_md: f64,
    pub p0_psia: f64,
    pub sw0: f64,
    pub sg0: f64,
    pub q_o_stbd: f64,
    pub well_i: usize,
    pub well_j: usize,
    pub well_name: String,
    pub well_type: String,
    pub well_rate: f64,
    pub well_control: String,
    pub well_bhp_psia: f64,
    pub well_rw_ft: f64,
    pub well_skin: f64,
    pub well2_enabled: bool,
    pub well2_i: usize,
    pub well2_j: usize,
    pub well2_name: String,
    pub well2_type: String,
    pub well2_rate: f64,
    pub well2_control: String,
    pub well2_bhp_psia: f64,
    pub relperm_mode: String,
    pub dt_init_day: f64,
    pub dt_min_day: f64,
    pub dt_max_day: f64,
    pub t_end_day: f64,
    pub f_grow: f64,
    pub f_cut: f64,
    pub newton_max_iter: usize,
    pub tol_res: f64,
    pub tol_dp_psia: f64,
    pub tol_ds: f64,
    pub dp_max_iter_psia: f64,
    pub ds_max_iter: f64,
    pub perturb_dp_rel: f64,
    pub perturb_dp_min_psia: f64,
    pub perturb_ds: f64,
    pub tol_linear: f64,
    pub pvt: Option<Vec<PvtRowIn>>,
    pub swof: Option<Vec<SwofRowIn>>,
    pub sgof: Option<Vec<SgofRowIn>>,
}

impl Default for SimParams {
    fn default() -> Self {
        Self {
            nx: 5,
            ny: 5,
            dx_ft: 200.0,
            dy_ft: 200.0,
            h_ft: 50.0,
            phi_ref: 0.20,
            p_ref_psia: 3000.0,
            cr_psi_inv: 3.0e-6,
            k_md: 100.0,
            p0_psia: 3000.0,
            sw0: 0.25,
            sg0: 0.05,
            q_o_stbd: -100.0,
            well_i: 3,
            well_j: 3,
            well_name: "Sumur-1".to_string(),
            well_type: "oil_producer".to_string(),
            well_rate: 100.0,
            well_control: "rate".to_string(),
            well_bhp_psia: 2900.0,
            well_rw_ft: 0.25,
            well_skin: 0.0,
            well2_enabled: false,
            well2_i: 2,
            well2_j: 2,
            well2_name: "Injektor-1".to_string(),
            well2_type: "water_injector".to_string(),
            well2_rate: 100.0,
            well2_control: "rate".to_string(),
            well2_bhp_psia: 3100.0,
            relperm_mode: "base".to_string(),
            dt_init_day: 0.1,
            dt_min_day: 1.0e-4,
            dt_max_day: 5.0,
            t_end_day: 180.0,
            f_grow: 1.5,
            f_cut: 0.5,
            newton_max_iter: 20,
            tol_res: 1.0e-7,
            tol_dp_psia: 1.0e-2,
            tol_ds: 1.0e-5,
            dp_max_iter_psia: 200.0,
            ds_max_iter: 0.1,
            perturb_dp_rel: 1.0e-6,
            perturb_dp_min_psia: 1.0e-3,
            perturb_ds: 1.0e-6,
            tol_linear: 1.0e-10,
            pvt: None,
            swof: None,
            sgof: None,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HistRow {
    pub t_day: f64,
    pub dt_day: f64,
    pub newton_iter: usize,
    pub eta_r: f64,
    pub p_well: f64,
    pub p_avg: f64,
    pub p_min: f64,
    pub p_max: f64,
    pub qo_stbd: f64,
    pub qw_stbd: f64,
    pub qg_scfd: f64,
    pub np_o_stb: f64,
    pub np_w_stb: f64,
    pub np_g_scf: f64,
    pub e_o_pct: f64,
    pub e_w_pct: f64,
    pub e_g_pct: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StepRow {
    pub step: usize,
    pub t_day: f64,
    pub dt_day: f64,
    pub accepted: bool,
    pub newton_iter: usize,
    pub eta_r: f64,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Summary {
    pub oip_stb: f64,
    pub wip_stb: f64,
    pub gip_scf: f64,
    pub pv0_rb: f64,
    pub accepted_steps: usize,
    pub rejected_steps: usize,
    pub mean_newton_iter: f64,
    pub max_newton_iter: usize,
    pub max_e_o_pct: f64,
    pub max_e_w_pct: f64,
    pub max_e_g_pct: f64,
    pub max_eta_r: f64,
    pub final_p_well: f64,
    pub final_p_avg: f64,
    pub final_np_o_stb: f64,
    pub final_np_g_scf: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct JacobianOut {
    pub n: usize,
    pub bandwidth: usize,
    pub nnz: usize,
    pub max_abs: f64,
    pub eta_t: f64,
    pub eta_p: f64,
    pub values: Vec<f64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SimResult {
    pub nx: usize,
    pub ny: usize,
    pub times: Vec<f64>,
    pub p: Vec<f64>,
    pub sw: Vec<f64>,
    pub sg: Vec<f64>,
    pub history: Vec<HistRow>,
    pub steps: Vec<StepRow>,
    pub summary: Summary,
    pub jacobian: Option<JacobianOut>,
    pub message: String,
    pub converged: bool,
    pub elapsed_ms: u128,
}

// ---------------------------------------------------------------------------
// Properti fluida dan batuan
// ---------------------------------------------------------------------------
#[derive(Clone, Copy)]
struct Props {
    bo: f64,
    bw: f64,
    bg: f64,
    muo: f64,
    muw: f64,
    mug: f64,
    rso: f64,
}

fn interp(xs: &[f64], ys: &[f64], x: f64) -> f64 {
    let n = xs.len();
    if x <= xs[0] {
        return ys[0];
    }
    if x >= xs[n - 1] {
        return ys[n - 1];
    }
    let mut lo = 0usize;
    let mut hi = n - 1;
    while hi - lo > 1 {
        let mid = (lo + hi) / 2;
        if xs[mid] <= x {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    let t = (x - xs[lo]) / (xs[hi] - xs[lo]);
    ys[lo] + t * (ys[hi] - ys[lo])
}

// ---------------------------------------------------------------------------
// Tabel PVT dan kr yang bisa diganti dari UI. Bila tidak dikirim, dipakai
// data bawaan xlsm di atas.
// ---------------------------------------------------------------------------
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PvtRowIn {
    pub p: f64,
    pub bo: f64,
    pub muo: f64,
    pub rso: f64,
    pub bg_rcf: f64,
    pub mug: f64,
    pub bw: f64,
    pub muw: f64,
}

#[derive(Debug, Clone, Deserialize)]
pub struct SwofRowIn {
    pub sw: f64,
    pub krow: f64,
    pub krw: f64,
}

#[derive(Debug, Clone, Deserialize)]
pub struct SgofRowIn {
    pub sg: f64,
    pub krog: f64,
    pub krg: f64,
}

#[derive(Clone)]
struct Tables {
    p: Vec<f64>,
    bo: Vec<f64>,
    muo: Vec<f64>,
    rso: Vec<f64>,
    bg: Vec<f64>,
    mug: Vec<f64>,
    bw: Vec<f64>,
    muw: Vec<f64>,
    sw: Vec<f64>,
    krow: Vec<f64>,
    krw: Vec<f64>,
    sg: Vec<f64>,
    krog: Vec<f64>,
    krg: Vec<f64>,
}

fn check_axis(name: &str, xs: &[f64]) -> Result<(), String> {
    if xs.len() < 2 {
        return Err(format!("Tabel {name} butuh minimal 2 baris"));
    }
    if xs.iter().any(|v| !v.is_finite()) {
        return Err(format!("Tabel {name} berisi nilai bukan angka"));
    }
    if xs.windows(2).any(|w| w[1] <= w[0]) {
        return Err(format!("Kolom pertama tabel {name} harus naik tegas (tanpa duplikat)"));
    }
    Ok(())
}

fn check_positive(name: &str, col: &str, v: &[f64]) -> Result<(), String> {
    if v.iter().any(|x| !x.is_finite() || *x <= 0.0) {
        return Err(format!("{col} pada tabel {name} harus positif"));
    }
    Ok(())
}

fn check_kr(name: &str, col: &str, v: &[f64]) -> Result<(), String> {
    if v.iter().any(|x| !x.is_finite() || *x < 0.0 || *x > 1.0) {
        return Err(format!("{col} pada tabel {name} harus di antara 0 dan 1"));
    }
    Ok(())
}

impl Tables {
    fn default_tables() -> Tables {
        Tables {
            p: PVT_P.to_vec(),
            bo: PVT_BO.to_vec(),
            muo: PVT_MUO.to_vec(),
            rso: PVT_RSO.to_vec(),
            bg: PVT_BG.to_vec(),
            mug: PVT_MUG.to_vec(),
            bw: PVT_BW.to_vec(),
            muw: vec![MUW; PVT_P.len()],
            sw: SWOF_SW.to_vec(),
            krow: SWOF_KROW.to_vec(),
            krw: SWOF_KRW.to_vec(),
            sg: SGOF_SG.to_vec(),
            krog: SGOF_KROG.to_vec(),
            krg: SGOF_KRG.to_vec(),
        }
    }

    fn from_cfg(cfg: &SimParams) -> Result<Tables, String> {
        let mut t = Tables::default_tables();
        if let Some(rows) = &cfg.pvt {
            t.p = rows.iter().map(|r| r.p).collect();
            t.bo = rows.iter().map(|r| r.bo).collect();
            t.muo = rows.iter().map(|r| r.muo).collect();
            t.rso = rows.iter().map(|r| r.rso).collect();
            t.bg = rows.iter().map(|r| r.bg_rcf / ALPHA_C).collect();
            t.mug = rows.iter().map(|r| r.mug).collect();
            t.bw = rows.iter().map(|r| r.bw).collect();
            t.muw = rows.iter().map(|r| r.muw).collect();
            check_axis("PVT", &t.p)?;
            if t.p[0] <= 0.0 {
                return Err("Tekanan pada tabel PVT harus positif".into());
            }
            for (col, v) in [("Bo", &t.bo), ("μo", &t.muo), ("Bg", &t.bg), ("μg", &t.mug), ("Bw", &t.bw), ("μw", &t.muw)] {
                check_positive("PVT", col, v)?;
            }
            if t.rso.iter().any(|x| !x.is_finite() || *x < 0.0) {
                return Err("Rso pada tabel PVT tidak boleh negatif".into());
            }
        }
        if let Some(rows) = &cfg.swof {
            t.sw = rows.iter().map(|r| r.sw).collect();
            t.krow = rows.iter().map(|r| r.krow).collect();
            t.krw = rows.iter().map(|r| r.krw).collect();
            check_axis("Oil-water", &t.sw)?;
            check_kr("Oil-water", "Krow", &t.krow)?;
            check_kr("Oil-water", "Krw", &t.krw)?;
        }
        if let Some(rows) = &cfg.sgof {
            t.sg = rows.iter().map(|r| r.sg).collect();
            t.krog = rows.iter().map(|r| r.krog).collect();
            t.krg = rows.iter().map(|r| r.krg).collect();
            check_axis("Gas-oil", &t.sg)?;
            check_kr("Gas-oil", "Krog", &t.krog)?;
            check_kr("Gas-oil", "Krg", &t.krg)?;
        }
        Ok(t)
    }

    fn p_min(&self) -> f64 {
        self.p[0]
    }
    fn p_max(&self) -> f64 {
        self.p[self.p.len() - 1]
    }

    fn props(&self, p: f64) -> Props {
        Props {
            bo: interp(&self.p, &self.bo, p),
            bw: interp(&self.p, &self.bw, p),
            bg: interp(&self.p, &self.bg, p),
            muo: interp(&self.p, &self.muo, p),
            muw: interp(&self.p, &self.muw, p),
            mug: interp(&self.p, &self.mug, p),
            rso: interp(&self.p, &self.rso, p),
        }
    }
}

struct Grid {
    nx: usize,
    #[allow(dead_code)]
    ny: usize,
    n: usize,
    ea: Vec<usize>,
    eb: Vec<usize>,
    trans: Vec<f64>,
    neighbors: Vec<Vec<usize>>,
    well: usize,
    well2: Option<usize>,
}

impl Grid {
    fn new(cfg: &SimParams) -> Grid {
        let nx = cfg.nx;
        let ny = cfg.ny;
        let n = nx * ny;
        let mut ea = Vec::new();
        let mut eb = Vec::new();
        let mut trans = Vec::new();

        for j in 0..ny {
            for i in 1..nx {
                let a = (i - 1) + nx * j;
                let b = i + nx * j;
                ea.push(a);
                eb.push(b);
                trans.push(BETA_C * cfg.k_md * (cfg.dy_ft * cfg.h_ft) / cfg.dx_ft);
            }
        }
        for j in 1..ny {
            for i in 0..nx {
                let a = i + nx * (j - 1);
                let b = i + nx * j;
                ea.push(a);
                eb.push(b);
                trans.push(BETA_C * cfg.k_md * (cfg.dx_ft * cfg.h_ft) / cfg.dy_ft);
            }
        }

        let mut neighbors: Vec<Vec<usize>> = vec![Vec::new(); n];
        for (a, b) in ea.iter().zip(eb.iter()) {
            neighbors[*a].push(*b);
            neighbors[*b].push(*a);
        }
        // urutkan agar pola deterministik
        for v in neighbors.iter_mut() {
            v.sort_unstable();
        }

        let well = (cfg.well_i.clamp(1, nx) - 1) + nx * (cfg.well_j.clamp(1, ny) - 1);
        let well2 = if cfg.well2_enabled {
            Some((cfg.well2_i.clamp(1, nx) - 1) + nx * (cfg.well2_j.clamp(1, ny) - 1))
        } else {
            None
        };
        Grid { nx, ny, n, ea, eb, trans, neighbors, well, well2 }
    }
}

struct Model {
    cfg: SimParams,
    grid: Grid,
    vb: f64,
    tables: Tables,
}

impl Model {
    fn new(cfg: SimParams, tables: Tables) -> Model {
        let grid = Grid::new(&cfg);
        let vb = cfg.dx_ft * cfg.dy_ft * cfg.h_ft;
        Model { cfg, grid, vb, tables }
    }

    fn pv(&self, p: f64) -> f64 {
        let phi = self.cfg.phi_ref * (self.cfg.cr_psi_inv * (p - self.cfg.p_ref_psia)).exp();
        self.vb * phi / ALPHA_C
    }

    fn relperm(&self, sw: f64, sg: f64) -> (f64, f64, f64) {
        if self.cfg.relperm_mode == "corey" {
            self.relperm_corey(sw, sg)
        } else {
            self.relperm_table(sw, sg)
        }
    }

    fn relperm_table(&self, sw: f64, sg: f64) -> (f64, f64, f64) {
        let krow = interp(&self.tables.sw, &self.tables.krow, sw);
        let krw = interp(&self.tables.sw, &self.tables.krw, sw);
        let krog = interp(&self.tables.sg, &self.tables.krog, sg);
        let krg = interp(&self.tables.sg, &self.tables.krg, sg);
        let a = krow + krw;
        let b = krog + krg;
        let kro = (a * b - krw - krg).clamp(0.0, 1.0);
        (kro, krw.clamp(0.0, 1.0), krg.clamp(0.0, 1.0))
    }

    /// Kurva koreksi Corey: Swc 0.20, Sor 0.20, Sgc 0.02, Sorg 0.20.
    fn relperm_corey(&self, sw: f64, sg: f64) -> (f64, f64, f64) {
        let swc = 0.20;
        let sor = 0.20;
        let sgc = 0.02;
        let sorg = 0.20;
        let sw = sw.clamp(0.0, 1.0);
        let sg = sg.clamp(0.0, 1.0);

        let krw = if sw <= swc {
            0.0
        } else if sw >= 1.0 - sor {
            0.6
        } else {
            0.6 * ((sw - swc) / (1.0 - swc - sor)).powf(2.0)
        };
        let krow = if sw <= swc {
            1.0
        } else if sw >= 1.0 - sor {
            0.0
        } else {
            ((1.0 - sor - sw) / (1.0 - sor - swc)).powf(2.0)
        };
        let krg = if sg <= sgc {
            0.0
        } else if sg >= 1.0 - sorg {
            0.9
        } else {
            0.9 * ((sg - sgc) / (1.0 - sgc - sorg)).powf(2.0)
        };
        let krog = if sg <= sgc {
            1.0
        } else if sg >= 1.0 - sorg {
            0.0
        } else {
            ((1.0 - sorg - sg) / (1.0 - sorg - sgc)).powf(2.0)
        };

        let a = krow + krw;
        let b = krog + krg;
        let kro = (a * b - krw - krg).clamp(0.0, 1.0);
        (kro, krw.clamp(0.0, 1.0), krg.clamp(0.0, 1.0))
    }

    fn inventory(&self, p: &[f64], sw: &[f64], sg: &[f64]) -> (Vec<f64>, Vec<f64>, Vec<f64>) {
        let n = self.grid.n;
        let mut ao = vec![0.0; n];
        let mut aw = vec![0.0; n];
        let mut ag = vec![0.0; n];
        for i in 0..n {
            let so = 1.0 - sw[i] - sg[i];
            let pv = self.pv(p[i]);
            let f = self.tables.props(p[i]);
            ao[i] = pv * so / f.bo;
            aw[i] = pv * sw[i] / f.bw;
            ag[i] = pv * (sg[i] / f.bg + f.rso * so / f.bo);
        }
        (ao, aw, ag)
    }

    fn initial_state(&self) -> Vec<f64> {
        let n = self.grid.n;
        let mut x = vec![0.0; 3 * n];
        for i in 0..n {
            x[3 * i] = self.cfg.p0_psia;
            x[3 * i + 1] = self.cfg.sw0;
            x[3 * i + 2] = self.cfg.sg0;
        }
        x
    }

    fn well_index(&self) -> f64 {
        let re = 0.2 * self.cfg.dx_ft.max(1.0);
        let rw = self.cfg.well_rw_ft.max(1.0e-3);
        let s = self.cfg.well_skin;
        0.001127 * 2.0 * std::f64::consts::PI * self.cfg.k_md * self.cfg.h_ft
            / ((re / rw).ln() + s)
    }

    /// Model sumur simple flowrate: laju fasa tetap di blok sumur.
    /// Produksi bertanda negatif, injeksi bertanda positif.
    fn well_rates(&self, p: &[f64], sw: &[f64], sg: &[f64]) -> (Vec<f64>, Vec<f64>, Vec<f64>) {
        let n = self.grid.n;
        let mut qo = vec![0.0; n];
        let mut qw = vec![0.0; n];
        let mut qg = vec![0.0; n];

        let mut wells: Vec<(usize, &str, f64, &str, f64)> = vec![(
            self.grid.well,
            self.cfg.well_type.as_str(),
            self.cfg.well_rate,
            self.cfg.well_control.as_str(),
            self.cfg.well_bhp_psia,
        )];
        if let Some(w2) = self.grid.well2 {
            wells.push((
                w2,
                self.cfg.well2_type.as_str(),
                self.cfg.well2_rate,
                self.cfg.well2_control.as_str(),
                self.cfg.well2_bhp_psia,
            ));
        }

        for (w, wtype, rate, control, bhp) in wells {
            let fl = self.tables.props(p[w]);
            if control == "bhp" {
                let (kro, krw, krg) = self.relperm(sw[w], sg[w]);
                let lam_o = kro / (fl.muo * fl.bo);
                let lam_w = krw / (fl.muw * fl.bw);
                let lam_g = krg / (fl.mug * fl.bg);
                let dp = bhp - p[w];
                let wi = self.well_index();
                match wtype {
                    "water_injector" => {
                        qw[w] += (wi * lam_w * dp).max(0.0);
                    }
                    "gas_injector" => {
                        qg[w] += (wi * lam_g * dp).max(0.0);
                    }
                    _ => {
                        let q_o = (wi * lam_o * dp).min(0.0);
                        let q_w = (wi * lam_w * dp).min(0.0);
                        let q_g = (wi * lam_g * dp).min(0.0);
                        qo[w] += q_o;
                        qw[w] += q_w;
                        qg[w] += q_g + fl.rso * q_o;
                    }
                }
            } else {
                let rate = rate.max(0.0);
                match wtype {
                    "water_injector" => {
                        qw[w] += rate;
                    }
                    "gas_injector" => {
                        qg[w] += rate;
                    }
                    _ => {
                        let q = -rate;
                        qo[w] += q;
                        if self.cfg.relperm_mode == "corey" {
                            let (kro, krw, krg) = self.relperm(sw[w], sg[w]);
                            let lam_o = kro / (fl.muo * fl.bo);
                            let lam_w = krw / (fl.muw * fl.bw);
                            let lam_g = krg / (fl.mug * fl.bg);
                            let lo = lam_o.max(1.0e-12);
                            qw[w] += q * lam_w / lo;
                            qg[w] += q * lam_g / lo + fl.rso * q;
                        } else {
                            qg[w] += fl.rso * q;
                        }
                    }
                }
            }
        }
        (qo, qw, qg)
    }

    fn residual(&self, x: &[f64], an: (&[f64], &[f64], &[f64]), dt: f64) -> Vec<f64> {
        let n = self.grid.n;
        let mut p = vec![0.0; n];
        let mut sw = vec![0.0; n];
        let mut sg = vec![0.0; n];
        for i in 0..n {
            p[i] = x[3 * i];
            sw[i] = x[3 * i + 1];
            sg[i] = x[3 * i + 2];
        }

        let mut ao = vec![0.0; n];
        let mut aw = vec![0.0; n];
        let mut ag = vec![0.0; n];
        let mut lam_o = vec![0.0; n];
        let mut lam_w = vec![0.0; n];
        let mut lam_g = vec![0.0; n];
        let mut rso = vec![0.0; n];
        for i in 0..n {
            let so = 1.0 - sw[i] - sg[i];
            let pv = self.pv(p[i]);
            let f = self.tables.props(p[i]);
            let (kro, krw, krg) = self.relperm(sw[i], sg[i]);
            ao[i] = pv * so / f.bo;
            aw[i] = pv * sw[i] / f.bw;
            ag[i] = pv * (sg[i] / f.bg + f.rso * so / f.bo);
            lam_o[i] = kro / (f.muo * f.bo);
            lam_w[i] = krw / (f.muw * f.bw);
            lam_g[i] = krg / (f.mug * f.bg);
            rso[i] = f.rso;
        }

        let mut r = vec![0.0; 3 * n];
        for e in 0..self.grid.ea.len() {
            let a = self.grid.ea[e];
            let b = self.grid.eb[e];
            let dp = p[a] - p[b];
            let up = if dp > 0.0 { a } else { b };
            let t = self.grid.trans[e];
            let fo = t * lam_o[up] * dp;
            let fw = t * lam_w[up] * dp;
            let fg = t * lam_g[up] * dp + rso[up] * fo;
            r[3 * a] -= fo;
            r[3 * b] += fo;
            r[3 * a + 1] -= fw;
            r[3 * b + 1] += fw;
            r[3 * a + 2] -= fg;
            r[3 * b + 2] += fg;
        }

        let (qo_v, qw_v, qg_v) = self.well_rates(&p, &sw, &sg);
        for i in 0..n {
            r[3 * i] += qo_v[i] - (ao[i] - an.0[i]) / dt;
            r[3 * i + 1] += qw_v[i] - (aw[i] - an.1[i]) / dt;
            r[3 * i + 2] += qg_v[i] - (ag[i] - an.2[i]) / dt;
        }
        r
    }

    fn residual_scale(&self, an: (&[f64], &[f64], &[f64]), dt: f64) -> Vec<f64> {
        let n = self.grid.n;
        let mut d = vec![0.0; 3 * n];
        for i in 0..n {
            d[3 * i] = (an.0[i].abs() / dt).max(1.0);
            d[3 * i + 1] = (an.1[i].abs() / dt).max(1.0);
            d[3 * i + 2] = (an.2[i].abs() / dt).max(1.0);
        }
        d
    }

    fn physical(&self, x: &[f64]) -> bool {
        let n = self.grid.n;
        for i in 0..n {
            let p = x[3 * i];
            let sw = x[3 * i + 1];
            let sg = x[3 * i + 2];
            let so = 1.0 - sw - sg;
            if !p.is_finite() || !sw.is_finite() || !sg.is_finite() {
                return false;
            }
            if sw < -1e-10 || sg < -1e-10 || so < -1e-10 {
                return false;
            }
            if sw > 1.0 + 1e-10 || sg > 1.0 + 1e-10 {
                return false;
            }
            if p < self.tables.p_min() || p > self.tables.p_max() {
                return false;
            }
        }
        true
    }

    fn jacobian(&self, x: &[f64], an: (&[f64], &[f64], &[f64]), dt: f64, r0: &[f64]) -> BandMatrix {
        // Jacobian numerik dengan pewarnaan graf.
        // Dua unknown tidak boleh diwarnai sama bila bloknya sama atau bertetangga,
        // karena keduanya memengaruhi residual blok yang sama. Blok diberi warna
        // (i mod 3, j mod 3) sehingga blok sewarna berjarak minimal 3, lalu tiap
        // fasa (p, Sw, Sg) memakai warna terpisah: total 27 warna.
        let n = self.grid.n;
        let dim = 3 * n;
        let m = 3 * self.grid.nx + 2;
        let mut j = BandMatrix::zeros(dim, m);
        let nx = self.grid.nx;

        let mut cols_by_color: Vec<Vec<usize>> = vec![Vec::new(); 27];
        for b in 0..n {
            let ci = b % nx;
            let cj = b / nx;
            let block_color = (ci % 3) + 3 * (cj % 3);
            for comp in 0..3 {
                cols_by_color[3 * block_color + comp].push(3 * b + comp);
            }
        }

        for cols in cols_by_color.iter() {
            if cols.is_empty() {
                continue;
            }
            let mut xp = x.to_vec();
            let mut eps_list = Vec::with_capacity(cols.len());
            for &col in cols {
                let b = col / 3;
                let comp = col % 3;
                let eps = if comp == 0 {
                    let e = (self.cfg.perturb_dp_rel * x[col].abs())
                        .max(self.cfg.perturb_dp_min_psia);
                    if x[col] + e > self.tables.p_max() {
                        -e
                    } else {
                        e
                    }
                } else {
                    let s = x[col];
                    let other = if comp == 1 { x[3 * b + 2] } else { x[3 * b + 1] };
                    let e = self.cfg.perturb_ds;
                    if s + e > 1.0 - other - 1e-12 {
                        -e
                    } else {
                        e
                    }
                };
                xp[col] += eps;
                eps_list.push(eps);
            }
            let rp = self.residual(&xp, an, dt);
            for (idx, &col) in cols.iter().enumerate() {
                let b = col / 3;
                let eps = eps_list[idx];
                let mut heads = Vec::with_capacity(self.grid.neighbors[b].len() + 1);
                heads.push(b);
                heads.extend_from_slice(&self.grid.neighbors[b]);
                for h in &heads {
                    for ph in 0..3 {
                        let row = 3 * h + ph;
                        j.set(row, col, (rp[row] - r0[row]) / eps);
                    }
                }
            }
        }
        j
    }
}

// ---------------------------------------------------------------------------
// Newton dan time stepping
// ---------------------------------------------------------------------------
struct NewtonOut {
    success: bool,
    x: Vec<f64>,
    n_iter: usize,
    eta: f64,
    reason: String,
    logs: Vec<IterLog>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IterLog {
    pub iter: usize,
    pub eta_r: f64,
    pub alpha: f64,
    pub max_dp: f64,
    pub max_ds: f64,
}

fn inf_norm(v: &[f64]) -> f64 {
    v.iter().fold(0.0_f64, |m, x| m.max(x.abs()))
}

/// Matriks pita dengan half-bandwidth m. Dipakai untuk Jacobian yang
/// strukturnya lokal (grid lima titik), sehingga LU O(n*m^2).
#[derive(Clone)]
struct BandMatrix {
    n: usize,
    m: usize,
    w: usize,
    a: Vec<f64>,
}

impl BandMatrix {
    fn zeros(n: usize, m: usize) -> BandMatrix {
        BandMatrix { n, m, w: 2 * m + 1, a: vec![0.0; n * (2 * m + 1)] }
    }
    #[inline]
    fn pos(&self, i: usize, j: usize) -> usize {
        i * self.w + (j + self.m - i)
    }
    #[inline]
    fn get(&self, i: usize, j: usize) -> f64 {
        if j + self.m < i || j > i + self.m {
            0.0
        } else {
            self.a[self.pos(i, j)]
        }
    }
    #[inline]
    fn set(&mut self, i: usize, j: usize, v: f64) {
        if j + self.m >= i && j <= i + self.m {
            let p = self.pos(i, j);
            self.a[p] = v;
        }
    }
    fn row_abs_max(&self) -> Vec<f64> {
        let mut s: Vec<f64> = vec![0.0; self.n];
        for i in 0..self.n {
            for j in i.saturating_sub(self.m)..(i + self.m + 1).min(self.n) {
                s[i] = s[i].max(self.get(i, j).abs());
            }
            if s[i] == 0.0 {
                s[i] = 1.0;
            }
        }
        s
    }
    fn scale_rows(&mut self, s: &[f64]) {
        for i in 0..self.n {
            for j in i.saturating_sub(self.m)..(i + self.m + 1).min(self.n) {
                let v = self.get(i, j) / s[i];
                self.set(i, j, v);
            }
        }
    }
    fn factor(&mut self) -> Option<()> {
        let n = self.n;
        let m = self.m;
        for k in 0..n {
            let piv = self.get(k, k);
            if !piv.is_finite() || piv.abs() < 1e-14 {
                return None;
            }
            let imax = (k + m + 1).min(n);
            let jmax = imax;
            for i in (k + 1)..imax {
                let f = self.get(i, k) / piv;
                if f == 0.0 {
                    continue;
                }
                self.set(i, k, f);
                for j in (k + 1)..jmax {
                    let v = self.get(i, j) - f * self.get(k, j);
                    self.set(i, j, v);
                }
            }
        }
        Some(())
    }
    fn solve_factored(&self, b: &[f64]) -> Vec<f64> {
        let n = self.n;
        let m = self.m;
        let mut y = b.to_vec();
        for i in 0..n {
            let mut s = 0.0;
            for j in i.saturating_sub(m)..i {
                s += self.get(i, j) * y[j];
            }
            y[i] -= s;
        }
        let mut x = vec![0.0; n];
        for i in (0..n).rev() {
            let mut s = 0.0;
            for j in (i + 1)..(i + m + 1).min(n) {
                s += self.get(i, j) * x[j];
            }
            let d = self.get(i, i);
            if d.abs() < 1e-300 {
                return vec![f64::NAN; n];
            }
            x[i] = (y[i] - s) / d;
        }
        x
    }
    fn matvec(&self, x: &[f64]) -> Vec<f64> {
        let n = self.n;
        let m = self.m;
        let mut y = vec![0.0; n];
        for i in 0..n {
            let mut s = 0.0;
            for j in i.saturating_sub(m)..(i + m + 1).min(n) {
                s += self.get(i, j) * x[j];
            }
            y[i] = s;
        }
        y
    }
    fn inf_norm(&self) -> f64 {
        let mut best = 0.0_f64;
        for i in 0..self.n {
            let mut s = 0.0;
            for j in i.saturating_sub(self.m)..(i + self.m + 1).min(self.n) {
                s += self.get(i, j).abs();
            }
            best = best.max(s);
        }
        best
    }
}

fn newton_step(model: &Model, xn: &[f64], dt: f64) -> NewtonOut {
    let cfg = &model.cfg;
    let n = model.grid.n;
    let (pn, swn, sgn) = (
        xn.iter().step_by(3).copied().collect::<Vec<_>>(),
        xn.iter().skip(1).step_by(3).copied().collect::<Vec<_>>(),
        xn.iter().skip(2).step_by(3).copied().collect::<Vec<_>>(),
    );
    let (ao_n, aw_n, ag_n) = model.inventory(&pn, &swn, &sgn);
    let an = (ao_n.as_slice(), aw_n.as_slice(), ag_n.as_slice());
    let scale = model.residual_scale(an, dt);

    let mut x = xn.to_vec();
    let mut r = model.residual(&x, an, dt);
    let mut eta = inf_norm(&r.iter().zip(scale.iter()).map(|(a, b)| a / b).collect::<Vec<_>>());
    let mut logs = Vec::new();

    if eta <= cfg.tol_res {
        return NewtonOut { success: true, x, n_iter: 0, eta, reason: "konvergen awal".into(), logs };
    }

    for k in 1..=cfg.newton_max_iter {
        let mut j = model.jacobian(&x, an, dt, &r);
        let orig = j.clone();
        // Equilibrasi baris: skala kolom air/gas sangat besar dibanding tekanan.
        let scales = j.row_abs_max();
        j.scale_rows(&scales);
        if j.factor().is_none() {
            return NewtonOut {
                success: false, x, n_iter: k - 1, eta,
                reason: "faktorisasi LU pita gagal (pivot nol)".into(), logs,
            };
        }
        let rhs: Vec<f64> = r.iter().zip(scales.iter()).map(|(v, s)| -v / s).collect();
        let dx = j.solve_factored(&rhs);
        if !dx.iter().all(|v| v.is_finite()) {
            return NewtonOut { success: false, x, n_iter: k - 1, eta, reason: "dx tidak finite".into(), logs };
        }
        // cek residual linear pada matriks asli (belum diskala)
        let lin = orig.matvec(&dx);
        let jnorm = orig.inf_norm();
        let dxn = inf_norm(&dx);
        let rn = inf_norm(&r);
        let e_lin = lin.iter().zip(r.iter()).map(|(a, b)| (a + b).abs())
            .fold(0.0_f64, f64::max) / (jnorm * dxn + rn + 1e-30);
        if e_lin > cfg.tol_linear.max(1e-9) {
            return NewtonOut {
                success: false, x, n_iter: k - 1, eta,
                reason: format!("residual linear {:.2e}", e_lin), logs,
            };
        }

        let max_dp = (0..n).map(|i| dx[3 * i].abs()).fold(0.0, f64::max);
        let max_ds = (0..n)
            .map(|i| dx[3 * i + 1].abs().max(dx[3 * i + 2].abs()))
            .fold(0.0, f64::max);
        let mut alpha = 1.0_f64;
        if max_dp > cfg.dp_max_iter_psia {
            alpha = alpha.min(cfg.dp_max_iter_psia / max_dp);
        }
        if max_ds > cfg.ds_max_iter {
            alpha = alpha.min(cfg.ds_max_iter / max_ds);
        }
        let alpha = alpha.max(1e-6);

        let mut accepted = false;
        let mut best: Option<(f64, Vec<f64>, Vec<f64>, f64, f64, f64)> = None;
        let mut a = alpha;
        for _ in 0..18 {
            let trial: Vec<f64> = x.iter().zip(dx.iter()).map(|(xi, di)| xi + a * di).collect();
            if model.physical(&trial) {
                let rt = model.residual(&trial, an, dt);
                let etat = inf_norm(&rt.iter().zip(scale.iter()).map(|(v, s)| v / s).collect::<Vec<_>>());
                if etat.is_finite() {
                    best = Some((a, trial, rt, etat, a * max_dp, a * max_ds));
                    if etat <= eta * (1.0 - 1e-10) || etat <= cfg.tol_res {
                        accepted = true;
                        break;
                    }
                }
            }
            a *= 0.5;
        }

        if !accepted {
            if let Some((_, _, _, etat, _, _)) = &best {
                if *etat <= eta * (1.0 + 1e-12) {
                    accepted = true;
                }
            }
        }
        if !accepted {
            return NewtonOut { success: false, x, n_iter: k, eta, reason: "line search gagal".into(), logs };
        }

        let (aa, trial, rt, etat, adp, ads) = best.unwrap();
        x = trial;
        r = rt;
        eta = etat;
        logs.push(IterLog { iter: k, eta_r: eta, alpha: aa, max_dp: adp, max_ds: ads });

        if eta <= cfg.tol_res && adp <= cfg.tol_dp_psia && ads <= cfg.tol_ds {
            return NewtonOut { success: true, x, n_iter: k, eta, reason: "konvergen".into(), logs };
        }
    }

    NewtonOut {
        success: false,
        x,
        n_iter: cfg.newton_max_iter,
        eta,
        reason: "batas iterasi Newton".into(),
        logs,
    }
}

pub fn simulate(cfg: SimParams) -> Result<SimResult, String> {
    let start = std::time::Instant::now();
    if cfg.nx < 1 || cfg.ny < 1 {
        return Err("nx dan ny harus >= 1".into());
    }
    if cfg.sw0 < 0.0 || cfg.sg0 < 0.0 || cfg.sw0 + cfg.sg0 >= 1.0 {
        return Err("Saturasi awal tidak valid".into());
    }
    let tables = Tables::from_cfg(&cfg)?;
    let (pmin, pmax) = (tables.p_min(), tables.p_max());
    if cfg.p0_psia < pmin || cfg.p0_psia > pmax {
        return Err("p0 di luar domain PVT".into());
    }
    if cfg.t_end_day <= 0.0 || cfg.dt_init_day <= 0.0 || cfg.dt_max_day <= 0.0 {
        return Err("t_end dan dt harus positif".into());
    }
    if cfg.well_i < 1 || cfg.well_i > cfg.nx || cfg.well_j < 1 || cfg.well_j > cfg.ny {
        return Err("Posisi sumur di luar grid".into());
    }
    if cfg.well_rate < 0.0 {
        return Err("Laju sumur tidak boleh negatif".into());
    }
    if !matches!(cfg.well_type.as_str(), "oil_producer" | "water_injector" | "gas_injector") {
        return Err("Tipe sumur tidak dikenal".into());
    }
    if !matches!(cfg.well_control.as_str(), "rate" | "bhp") {
        return Err("Kontrol sumur harus rate atau bhp".into());
    }
    if cfg.well_control == "bhp" && (cfg.well_bhp_psia < pmin || cfg.well_bhp_psia > pmax) {
        return Err("BHP sumur di luar domain PVT".into());
    }
    if cfg.well_rw_ft <= 0.0 {
        return Err("rw sumur harus positif".into());
    }
    if cfg.well2_enabled {
        if cfg.well2_i < 1 || cfg.well2_i > cfg.nx || cfg.well2_j < 1 || cfg.well2_j > cfg.ny {
            return Err("Posisi sumur kedua di luar grid".into());
        }
        if cfg.well2_rate < 0.0 {
            return Err("Laju sumur kedua tidak boleh negatif".into());
        }
        if !matches!(cfg.well2_type.as_str(), "oil_producer" | "water_injector" | "gas_injector") {
            return Err("Tipe sumur kedua tidak dikenal".into());
        }
        if !matches!(cfg.well2_control.as_str(), "rate" | "bhp") {
            return Err("Kontrol sumur kedua harus rate atau bhp".into());
        }
        if cfg.well2_control == "bhp" && (cfg.well2_bhp_psia < pmin || cfg.well2_bhp_psia > pmax) {
            return Err("BHP sumur kedua di luar domain PVT".into());
        }
        if cfg.well2_i == cfg.well_i && cfg.well2_j == cfg.well_j {
            return Err("Sumur kedua tidak boleh di blok yang sama".into());
        }
    }
    let model = Model::new(cfg.clone(), tables);
    let n = model.grid.n;

    let mut x = model.initial_state();
    let (ao0, aw0, ag0) = model.inventory(&x.iter().step_by(3).copied().collect::<Vec<_>>(),
                                           &x.iter().skip(1).step_by(3).copied().collect::<Vec<_>>(),
                                           &x.iter().skip(2).step_by(3).copied().collect::<Vec<_>>());
    let n0_o: f64 = ao0.iter().sum();
    let n0_w: f64 = aw0.iter().sum();
    let n0_g: f64 = ag0.iter().sum();
    let pv0: f64 = (0..n).map(|i| model.pv(x[3 * i])).sum();

    let mut times: Vec<f64> = vec![0.0];
    let mut snaps_p: Vec<f64> = x.iter().step_by(3).copied().collect();
    let mut snaps_sw: Vec<f64> = x.iter().skip(1).step_by(3).copied().collect();
    let mut snaps_sg: Vec<f64> = x.iter().skip(2).step_by(3).copied().collect();
    let mut history: Vec<HistRow> = Vec::new();
    let mut steps: Vec<StepRow> = Vec::new();
    let mut cum_o = 0.0_f64;
    let mut cum_w = 0.0_f64;
    let mut cum_g = 0.0_f64;

    let mut t = 0.0_f64;
    let mut dt = cfg.dt_init_day.min(cfg.dt_max_day).min(cfg.t_end_day);
    let mut converged = true;
    let message;

    // snapshot awal
    {
        let mut h = make_hist(&model, &x, 0.0, 0.0, 0, 0.0, 0.0, 0.0, 0.0, 0.0,
                             n0_o, n0_w, n0_g);
        h.np_o_stb = 0.0;
        h.np_w_stb = 0.0;
        h.np_g_scf = 0.0;
        history.push(h);
    }

    let mut step_no = 0usize;
    while t < cfg.t_end_day - 1e-12 {
        step_no += 1;
        dt = dt.min(cfg.t_end_day - t);
        let out = newton_step(&model, &x, dt);

        if !out.success {
            steps.push(StepRow {
                step: step_no, t_day: t, dt_day: dt, accepted: false,
                newton_iter: out.n_iter, eta_r: out.eta, reason: out.reason.clone(),
            });
            dt *= cfg.f_cut;
            if dt < cfg.dt_min_day {
                converged = false;
                message = format!("Gagal pada t = {:.4} hari: dt < dt_min ({})", t, out.reason);
                let summary = make_summary(&model, &history, &steps, &steps_acc(&steps),
                                           &times, pv0, n0_o, n0_w, n0_g,
                                           start.elapsed().as_millis());
                return Ok(SimResult {
                    nx: cfg.nx, ny: cfg.ny, times, p: snaps_p, sw: snaps_sw, sg: snaps_sg,
                    history, steps, summary, jacobian: None, message, converged,
                    elapsed_ms: start.elapsed().as_millis(),
                });
            }
            continue;
        }

        x = out.x;
        t += dt;
        let p_now: Vec<f64> = x.iter().step_by(3).copied().collect();
        let sw_now: Vec<f64> = x.iter().skip(1).step_by(3).copied().collect();
        let sg_now: Vec<f64> = x.iter().skip(2).step_by(3).copied().collect();
        let (qo_v, qw_v, qg_v) = model.well_rates(&p_now, &sw_now, &sg_now);
        let qo: f64 = qo_v.iter().sum();
        let qw: f64 = qw_v.iter().sum();
        let qg: f64 = qg_v.iter().sum();
        cum_o += qo * dt;
        cum_w += qw * dt;
        cum_g += qg * dt;
        let (ao, aw, ag) = model.inventory(&p_now, &sw_now, &sg_now);
        let n_o: f64 = ao.iter().sum();
        let n_w: f64 = aw.iter().sum();
        let n_g: f64 = ag.iter().sum();
        let e_o = 100.0 * (n_o - n0_o - cum_o).abs() / n0_o.abs().max(cum_o.abs()).max(1.0);
        let e_w = 100.0 * (n_w - n0_w - cum_w).abs() / n0_w.abs().max(cum_w.abs()).max(1.0);
        let e_g = 100.0 * (n_g - n0_g - cum_g).abs() / n0_g.abs().max(cum_g.abs()).max(1.0);

        times.push(t);
        snaps_p.extend_from_slice(&p_now);
        snaps_sw.extend_from_slice(&sw_now);
        snaps_sg.extend_from_slice(&sg_now);

        let mut h = make_hist(&model, &x, t, dt, out.n_iter, out.eta, e_o, e_w, e_g,
                              cum_o, n_o, n_w, n_g);
        h.np_o_stb = -cum_o;
        h.np_w_stb = -cum_w;
        h.np_g_scf = -cum_g;
        h.qo_stbd = qo;
        h.qw_stbd = qw;
        h.qg_scfd = qg;
        history.push(h);
        steps.push(StepRow {
            step: step_no, t_day: t, dt_day: dt, accepted: true,
            newton_iter: out.n_iter, eta_r: out.eta, reason: out.reason,
        });

        dt = (cfg.f_grow * dt).min(cfg.dt_max_day).min(cfg.t_end_day - t);
        if dt < cfg.dt_min_day && t < cfg.t_end_day - 1e-12 {
            dt = cfg.dt_min_day;
        }
    }

    message = if t >= cfg.t_end_day - 1e-9 {
        format!("Selesai t = {:.3} hari", t)
    } else {
        format!("Berhenti pada t = {:.3} hari", t)
    };
    let summary = make_summary(&model, &history, &steps, &steps_acc(&steps),
                               &times, pv0, n0_o, n0_w, n0_g,
                               start.elapsed().as_millis());
    let jdt = history.last().map(|h| h.dt_day).unwrap_or(1.0);
    let jacobian = build_jacobian_view(&model, &x, jdt);
    Ok(SimResult {
        nx: cfg.nx, ny: cfg.ny, times, p: snaps_p, sw: snaps_sw, sg: snaps_sg,
        history, steps, summary, jacobian, message, converged,
        elapsed_ms: start.elapsed().as_millis(),
    })
}

fn build_jacobian_view(model: &Model, x: &[f64], dt: f64) -> Option<JacobianOut> {
    let nb = model.grid.n;
    let dim = 3 * nb;
    // Batasi heatmap penuh agar payload tetap wajar; 5x5 = 75.
    if dim > 300 {
        return None;
    }
    let p: Vec<f64> = x.iter().step_by(3).copied().collect();
    let sw: Vec<f64> = x.iter().skip(1).step_by(3).copied().collect();
    let sg: Vec<f64> = x.iter().skip(2).step_by(3).copied().collect();
    let inv = model.inventory(&p, &sw, &sg);
    let an = (inv.0.as_slice(), inv.1.as_slice(), inv.2.as_slice());
    let r = model.residual(x, an, dt.max(1.0e-6));
    let j = model.jacobian(x, an, dt.max(1.0e-6), &r);

    let mut values = vec![0.0f64; dim * dim];
    let mut nnz = 0usize;
    let mut max_abs = 0.0f64;
    for i in 0..dim {
        for k in 0..dim {
            let v = j.get(i, k);
            values[i * dim + k] = v;
            if v.abs() > 1.0e-30 {
                nnz += 1;
            }
            if v.abs() > max_abs {
                max_abs = v.abs();
            }
        }
    }

    let nx = model.grid.nx;
    let ny = model.grid.ny;
    let mut perm = vec![0usize; dim];
    for jj in 0..ny {
        for ii in 0..nx {
            let b = ii + nx * jj;
            let br = (nx - 1 - ii) + nx * (ny - 1 - jj);
            for c in 0..3 {
                perm[3 * b + c] = 3 * br + c;
            }
        }
    }

    let mut norm2 = 0.0f64;
    let mut asym2 = 0.0f64;
    let mut ref2 = 0.0f64;
    for i in 0..dim {
        for k in 0..dim {
            let v = values[i * dim + k];
            norm2 += v * v;
            let d = v - values[k * dim + i];
            asym2 += d * d;
            let dr = v - values[perm[i] * dim + perm[k]];
            ref2 += dr * dr;
        }
    }
    let norm = norm2.sqrt().max(1.0e-300);
    Some(JacobianOut {
        n: dim,
        bandwidth: 3 * nx + 2,
        nnz,
        max_abs,
        eta_t: asym2.sqrt() / norm,
        eta_p: ref2.sqrt() / norm,
        values,
    })
}

#[allow(clippy::too_many_arguments)]
fn make_hist(model: &Model, x: &[f64], t: f64, dt: f64, iters: usize, eta: f64,
             e_o: f64, e_w: f64, e_g: f64, cum_o: f64, _n_o: f64, _n_w: f64, _n_g: f64) -> HistRow {
    let n = model.grid.n;
    let p: Vec<f64> = x.iter().step_by(3).copied().collect();
    let sw: Vec<f64> = x.iter().skip(1).step_by(3).copied().collect();
    let sg: Vec<f64> = x.iter().skip(2).step_by(3).copied().collect();
    let p_well = p[model.grid.well];
    let p_avg = p.iter().sum::<f64>() / n as f64;
    let p_min = p.iter().cloned().fold(f64::INFINITY, f64::min);
    let p_max = p.iter().cloned().fold(f64::NEG_INFINITY, f64::max);
    let (qo_v, qw_v, qg_v) = model.well_rates(&p, &sw, &sg);
    HistRow {
        t_day: t, dt_day: dt, newton_iter: iters, eta_r: eta,
        p_well, p_avg, p_min, p_max,
        qo_stbd: qo_v.iter().sum(), qw_stbd: qw_v.iter().sum(), qg_scfd: qg_v.iter().sum(),
        np_o_stb: -cum_o, np_w_stb: 0.0, np_g_scf: 0.0,
        e_o_pct: e_o, e_w_pct: e_w, e_g_pct: e_g,
    }
}

fn steps_acc(steps: &[StepRow]) -> Vec<usize> {
    steps.iter().filter(|s| s.accepted).map(|s| s.newton_iter).collect()
}

fn make_summary(_model: &Model, history: &[HistRow], steps: &[StepRow], iters: &[usize],
                _times: &[f64], pv0: f64, n0_o: f64, n0_w: f64, n0_g: f64,
                _elapsed: u128) -> Summary {
    let accepted = steps.iter().filter(|s| s.accepted).count();
    let rejected = steps.len() - accepted;
    let mean_it = if iters.is_empty() { 0.0 } else { iters.iter().sum::<usize>() as f64 / iters.len() as f64 };
    let max_it = iters.iter().copied().max().unwrap_or(0);
    let mut max_eo: f64 = 0.0;
    let mut max_ew: f64 = 0.0;
    let mut max_eg: f64 = 0.0;
    let mut max_eta: f64 = 0.0;
    for h in history.iter().skip(1) {
        max_eo = max_eo.max(h.e_o_pct);
        max_ew = max_ew.max(h.e_w_pct);
        max_eg = max_eg.max(h.e_g_pct);
        max_eta = max_eta.max(h.eta_r);
    }
    let last = history.last().cloned();
    Summary {
        oip_stb: n0_o, wip_stb: n0_w, gip_scf: n0_g, pv0_rb: pv0,
        accepted_steps: accepted, rejected_steps: rejected,
        mean_newton_iter: mean_it, max_newton_iter: max_it,
        max_e_o_pct: max_eo, max_e_w_pct: max_ew, max_e_g_pct: max_eg,
        max_eta_r: max_eta,
        final_p_well: last.as_ref().map(|h| h.p_well).unwrap_or(0.0),
        final_p_avg: last.as_ref().map(|h| h.p_avg).unwrap_or(0.0),
        final_np_o_stb: last.as_ref().map(|h| h.np_o_stb).unwrap_or(0.0),
        final_np_g_scf: last.as_ref().map(|h| h.np_g_scf).unwrap_or(0.0),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pvt_nodes() {
        let f = Tables::default_tables().props(3014.7);
        assert!((f.bo - 1.565).abs() < 1e-12);
        assert!((f.rso - 930.0).abs() < 1e-9);
        assert!((f.bg - 0.0060642 / ALPHA_C).abs() < 1e-15);
    }

    #[test]
    fn custom_tables_change_result_and_validate() {
        let base = simulate(SimParams { t_end_day: 5.0, ..SimParams::default() }).unwrap();

        // tabel bawaan dikirim eksplisit harus memberi hasil identik
        let same = SimParams {
            t_end_day: 5.0,
            pvt: Some(
                (0..PVT_P.len())
                    .map(|i| PvtRowIn {
                        p: PVT_P[i], bo: PVT_BO[i], muo: PVT_MUO[i], rso: PVT_RSO[i],
                        bg_rcf: PVT_BG_RCF[i], mug: PVT_MUG[i], bw: PVT_BW[i], muw: MUW,
                    })
                    .collect(),
            ),
            ..SimParams::default()
        };
        let r = simulate(same).unwrap();
        assert!((r.summary.final_p_well - base.summary.final_p_well).abs() < 1e-9);

        // viskositas oil dikali 2 harus mengubah hasil
        let mut rows: Vec<PvtRowIn> = (0..PVT_P.len())
            .map(|i| PvtRowIn {
                p: PVT_P[i], bo: PVT_BO[i], muo: PVT_MUO[i] * 2.0, rso: PVT_RSO[i],
                bg_rcf: PVT_BG_RCF[i], mug: PVT_MUG[i], bw: PVT_BW[i], muw: MUW,
            })
            .collect();
        let visc = simulate(SimParams { t_end_day: 5.0, pvt: Some(rows.clone()), ..SimParams::default() }).unwrap();
        assert!((visc.summary.final_p_well - base.summary.final_p_well).abs() > 1e-6);

        // tekanan tidak naik tegas ditolak
        rows[3].p = rows[2].p;
        assert!(simulate(SimParams { pvt: Some(rows), ..SimParams::default() }).is_err());

        // kr di luar 0..1 ditolak
        let bad = vec![
            SwofRowIn { sw: 0.0, krow: 1.0, krw: 0.0 },
            SwofRowIn { sw: 1.0, krow: 0.0, krw: 1.5 },
        ];
        assert!(simulate(SimParams { swof: Some(bad), ..SimParams::default() }).is_err());
    }

    #[test]
    fn grid_counts() {
        let g = Grid::new(&SimParams::default());
        assert_eq!(g.n, 25);
        assert_eq!(g.ea.len(), 40);
        assert_eq!(g.well, 12);
    }

    #[test]
    fn transmissibility() {
        let g = Grid::new(&SimParams::default());
        for t in &g.trans {
            assert!((t - 5.635).abs() < 1e-10);
        }
    }

    #[test]
    fn run_5x5() {
        let out = simulate(SimParams::default()).unwrap();
        assert!(out.converged);
        assert!((out.summary.final_np_o_stb - 18000.0).abs() < 1e-6);
        assert!((out.summary.final_p_well - 2867.74).abs() < 0.1);
        assert_eq!(out.summary.accepted_steps, 44);
        assert!(out.summary.max_e_o_pct < 1e-6);
    }

    #[test]
    fn water_injector_runs() {
        let mut p = SimParams::default();
        p.well_type = "water_injector".to_string();
        p.well_rate = 100.0;
        p.t_end_day = 30.0;
        let out = simulate(p).unwrap();
        assert!(out.converged);
        assert!(out.summary.final_np_o_stb.abs() < 1e-9);
        let h = out.history.last().unwrap();
        assert!(h.np_w_stb < 0.0, "water injection harus negatif di np_w");
        assert!(h.p_well > 3000.0, "injeksi harus menaikkan tekanan");
    }

    #[test]
    fn gas_injector_runs() {
        let mut p = SimParams::default();
        p.well_type = "gas_injector".to_string();
        p.well_rate = 100_000.0;
        p.t_end_day = 30.0;
        let out = simulate(p).unwrap();
        assert!(out.converged);
        let h = out.history.last().unwrap();
        assert!(h.np_g_scf < 0.0, "gas injection harus negatif di np_g");
        assert!(h.p_well > 3000.0);
    }

    #[test]
    fn well_corner_moves() {
        let mut p = SimParams::default();
        p.well_i = 1;
        p.well_j = 1;
        p.t_end_day = 20.0;
        let out = simulate(p).unwrap();
        assert!(out.converged);
        let h = out.history.last().unwrap();
        assert!(h.p_well < h.p_avg);
    }


    #[test]
    fn water_injector_180d() {
        let mut p = SimParams::default();
        p.well_type = "water_injector".to_string();
        p.well_rate = 100.0;
        p.t_end_day = 180.0;
        let out = simulate(p).unwrap();
        println!("water 180 conv={} steps={} msg={}", out.converged, out.summary.accepted_steps, out.message);
        assert!(out.converged);
    }

    #[test]
    fn gas_injector_180d() {
        let mut p = SimParams::default();
        p.well_type = "gas_injector".to_string();
        p.well_rate = 100_000.0;
        p.t_end_day = 180.0;
        let out = simulate(p).unwrap();
        println!("gas 180 conv={} steps={} msg={}", out.converged, out.summary.accepted_steps, out.message);
        assert!(out.converged);
    }


    #[test]
    fn corey_corrected_5x5() {
        let mut p = SimParams::default();
        p.relperm_mode = "corey".to_string();
        p.t_end_day = 180.0;
        let out = simulate(p).unwrap();
        let n = 25;
        let last = (out.times.len() - 1) * n;
        let sw = &out.sw[last..last + n];
        let sg = &out.sg[last..last + n];
        let so: Vec<f64> = sw.iter().zip(sg.iter()).map(|(a, b)| 1.0 - a - b).collect();
        let mn = |v: &[f64]| v.iter().cloned().fold(f64::INFINITY, f64::min);
        let mx = |v: &[f64]| v.iter().cloned().fold(f64::NEG_INFINITY, f64::max);
        println!("corey conv={} steps={} msg={} Sw=[{:.4},{:.4}] Sg=[{:.4},{:.4}] So=[{:.4},{:.4}] Np={:.0}",
            out.converged, out.summary.accepted_steps, out.message,
            mn(sw), mx(sw), mn(sg), mx(sg), mn(&so), mx(&so), out.summary.final_np_o_stb);
        assert!(out.converged);
    }


    #[test]
    fn waterflood_two_wells() {
        let mut p = SimParams::default();
        p.relperm_mode = "corey".to_string();
        p.well_i = 4;
        p.well_j = 4;
        p.well_type = "oil_producer".to_string();
        p.well_rate = 100.0;
        p.well2_enabled = true;
        p.well2_i = 2;
        p.well2_j = 2;
        p.well2_type = "water_injector".to_string();
        p.well2_rate = 100.0;
        p.t_end_day = 180.0;
        let out = simulate(p).unwrap();
        let n = 25;
        let last = (out.times.len() - 1) * n;
        let sw = &out.sw[last..last + n];
        let sg = &out.sg[last..last + n];
        let so: Vec<f64> = sw.iter().zip(sg.iter()).map(|(a, b)| 1.0 - a - b).collect();
        let mn = |v: &[f64]| v.iter().cloned().fold(f64::INFINITY, f64::min);
        let mx = |v: &[f64]| v.iter().cloned().fold(f64::NEG_INFINITY, f64::max);
        println!("waterflood conv={} steps={} msg={} Sw=[{:.4},{:.4}] Sg=[{:.4},{:.4}] So=[{:.4},{:.4}] Np={:.0}",
            out.converged, out.summary.accepted_steps, out.message,
            mn(sw), mx(sw), mn(sg), mx(sg), mn(&so), mx(&so), out.summary.final_np_o_stb);
        assert!(out.converged);
    }


    #[test]
    fn bhp_producer_5x5() {
        let mut p = SimParams::default();
        p.relperm_mode = "corey".to_string();
        p.well_control = "bhp".to_string();
        p.well_bhp_psia = 2950.0;
        p.t_end_day = 180.0;
        let out = simulate(p).unwrap();
        let n = 25;
        let last = (out.times.len() - 1) * n;
        let sw = &out.sw[last..last + n];
        let sg = &out.sg[last..last + n];
        let so: Vec<f64> = sw.iter().zip(sg.iter()).map(|(a, b)| 1.0 - a - b).collect();
        let mn = |v: &[f64]| v.iter().cloned().fold(f64::INFINITY, f64::min);
        let mx = |v: &[f64]| v.iter().cloned().fold(f64::NEG_INFINITY, f64::max);
        println!("bhp conv={} steps={} p_well={:.1} Np={:.0} Sw=[{:.3},{:.3}] Sg=[{:.3},{:.3}] So=[{:.3},{:.3}]",
            out.converged, out.summary.accepted_steps, out.summary.final_p_well,
            out.summary.final_np_o_stb, mn(sw), mx(sw), mn(sg), mx(sg), mn(&so), mx(&so));
        assert!(out.converged);
        assert!(out.summary.final_p_well > 2950.0);
    }

    #[test]
    fn bhp_waterflood_5x5() {
        let mut p = SimParams::default();
        p.relperm_mode = "corey".to_string();
        p.well_i = 4;
        p.well_j = 4;
        p.well_control = "bhp".to_string();
        p.well_bhp_psia = 2900.0;
        p.well2_enabled = true;
        p.well2_i = 2;
        p.well2_j = 2;
        p.well2_type = "water_injector".to_string();
        p.well2_control = "bhp".to_string();
        p.well2_bhp_psia = 3200.0;
        p.t_end_day = 180.0;
        let out = simulate(p).unwrap();
        let n = 25;
        let last = (out.times.len() - 1) * n;
        let sw = &out.sw[last..last + n];
        let sg = &out.sg[last..last + n];
        let so: Vec<f64> = sw.iter().zip(sg.iter()).map(|(a, b)| 1.0 - a - b).collect();
        let mn = |v: &[f64]| v.iter().cloned().fold(f64::INFINITY, f64::min);
        let mx = |v: &[f64]| v.iter().cloned().fold(f64::NEG_INFINITY, f64::max);
        println!("bhp flood conv={} steps={} Np={:.0} Sw=[{:.3},{:.3}] Sg=[{:.3},{:.3}] So=[{:.3},{:.3}]",
            out.converged, out.summary.accepted_steps, out.summary.final_np_o_stb,
            mn(sw), mx(sw), mn(sg), mx(sg), mn(&so), mx(&so));
        assert!(out.converged);
    }

}
