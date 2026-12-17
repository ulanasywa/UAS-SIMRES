//! Jembatan ke simulator Python: menjalankan `python -m simres_py --stdio`, mengirim parameter (JSON) lewat stdin
//! dan membaca hasil (JSON) dari stdout. Semua perhitungan dilakukan oleh paket `simres_py`.
//! Progres per time step ditulis Python ke stderr (baris berawalan `PROGRESS_TAG`) dan diteruskan ke tampilan
//! sebagai event Tauri `sim-progress` selama run berjalan.

use serde_json::Value;
use std::io::{BufRead, BufReader, ErrorKind, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

/// Pesan error yang dikembalikan `simulate` bila run dibatalkan (dicocokkan persis oleh UI).
pub const CANCEL_MSG: &str = "dibatalkan";

/// Awalan baris progres di stderr Python (sama dengan PROGRESS_TAG di simres_py/__main__.py).
const PROGRESS_TAG: &str = "@@SIMRES_PROGRESS ";

/// PID proses Python yang sedang menghitung (None bila tidak ada run). Dipakai `cancel` untuk mematikannya.
static CURRENT_PID: Mutex<Option<u32>> = Mutex::new(None);
static CANCELLED: AtomicBool = AtomicBool::new(false);
/// Nomor run, naik tiap `simulate`; ikut dikirim pada event progres supaya tampilan mengabaikan event run yang lebih lama.
static RUN_SEQ: AtomicU64 = AtomicU64::new(0);

fn kill_tree(pid: u32) {
    #[cfg(windows)]
    {
        // /T ikut mematikan anak proses (mis. python yang dibuka lewat peluncur `py`)
        let mut c = Command::new("taskkill");
        c.args(["/PID", &pid.to_string(), "/T", "/F"]).stdout(Stdio::null()).stderr(Stdio::null());
        c.creation_flags(0x0800_0000);
        let _ = c.status();
    }
    #[cfg(not(windows))]
    {
        let _ = Command::new("kill").args(["-9", &pid.to_string()]).status();
    }
}

/// Batalkan run yang sedang berjalan: matikan proses Python-nya. Tidak melakukan apa-apa bila tidak ada run.
pub fn cancel() {
    let pid = *CURRENT_PID.lock().unwrap();
    if let Some(pid) = pid {
        CANCELLED.store(true, Ordering::SeqCst);
        kill_tree(pid);
    }
}

/// Folder yang berisi paket `simres_py`: env `SIMRES_PY_DIR`, lalu folder proyek (saat dev), lalu sekitar file exe.
fn find_module_dir() -> Option<PathBuf> {
    let has_pkg = |p: &Path| p.join("simres_py").join("__init__.py").is_file();
    let mut cands: Vec<PathBuf> = Vec::new();
    if let Ok(d) = std::env::var("SIMRES_PY_DIR") {
        let p = PathBuf::from(d);
        if p.file_name().map_or(false, |n| n == "simres_py") {
            if let Some(parent) = p.parent() {
                cands.push(parent.to_path_buf());
            }
        }
        cands.push(p);
    }
    cands.push(Path::new(env!("CARGO_MANIFEST_DIR")).join("..").join(".."));
    if let Ok(exe) = std::env::current_exe() {
        let mut cur = exe.parent().map(Path::to_path_buf);
        for _ in 0..6 {
            let Some(dir) = cur else { break };
            cands.push(dir.clone());
            cands.push(dir.join("resources"));
            cur = dir.parent().map(Path::to_path_buf);
        }
    }
    cands.into_iter().find(|p| has_pkg(p))
}

/// Folder proyek (yang memuat `simres_py`), dipakai untuk membuka file sumber dari panel penjelasan.
pub fn project_root() -> Option<PathBuf> {
    find_module_dir()
}

/// Urutan interpreter yang dicoba: env `SIMRES_PYTHON`, lalu `python`, `python3`, dan peluncur Windows `py -3`.
fn python_candidates() -> Vec<(String, Vec<&'static str>)> {
    let mut v: Vec<(String, Vec<&'static str>)> = Vec::new();
    if let Ok(p) = std::env::var("SIMRES_PYTHON") {
        v.push((p, vec![]));
    }
    v.push(("python".into(), vec![]));
    v.push(("python3".into(), vec![]));
    v.push(("py".into(), vec!["-3"]));
    v
}

pub fn simulate(app: &AppHandle, params: Value) -> Result<Value, String> {
    let dir = find_module_dir().ok_or_else(|| {
        "Folder paket Python `simres_py` tidak ditemukan. Letakkan di folder proyek, atau set env SIMRES_PY_DIR ke folder yang memuatnya."
            .to_string()
    })?;
    let payload = serde_json::to_vec(&params).map_err(|e| format!("gagal menyiapkan parameter: {e}"))?;
    CANCELLED.store(false, Ordering::SeqCst);
    let run_id = RUN_SEQ.fetch_add(1, Ordering::SeqCst) + 1;

    let mut last_err = String::from("Python tidak ditemukan");
    for (exe, pre) in python_candidates() {
        let mut cmd = Command::new(&exe);
        cmd.args(&pre)
            .args(["-X", "utf8", "-m", "simres_py", "--stdio", "--progress"])
            .current_dir(&dir)
            .env("PYTHONIOENCODING", "utf-8")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        #[cfg(windows)]
        cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW: tanpa jendela konsol

        let mut child = match cmd.spawn() {
            Ok(c) => c,
            Err(e) if e.kind() == ErrorKind::NotFound => {
                last_err = format!("`{exe}` tidak ditemukan di PATH");
                continue;
            }
            Err(e) => return Err(format!("gagal menjalankan `{exe}`: {e}")),
        };
        *CURRENT_PID.lock().unwrap() = Some(child.id());
        if CANCELLED.load(Ordering::SeqCst) {
            kill_tree(child.id()); // cancel masuk tepat setelah spawn
        }
        if let Some(mut stdin) = child.stdin.take() {
            if let Err(e) = stdin.write_all(&payload) {
                *CURRENT_PID.lock().unwrap() = None;
                if CANCELLED.swap(false, Ordering::SeqCst) {
                    return Err(CANCEL_MSG.to_string());
                }
                return Err(format!("gagal mengirim parameter ke Python: {e}"));
            }
        } // stdin ditutup di sini sehingga Python membaca sampai EOF
        // stderr dibaca di thread sendiri: baris progres diteruskan sebagai event, sisanya dikumpulkan untuk pesan error.
        // stdout dibaca di thread ini sampai Python selesai (hasil JSON bisa beberapa MB).
        let child_stdout = child.stdout.take();
        let child_stderr = child.stderr.take();
        let app_ev = app.clone();
        let err_thread = std::thread::spawn(move || {
            let mut rest = String::new();
            if let Some(e) = child_stderr {
                for line in BufReader::new(e).lines() {
                    let Ok(line) = line else { break };
                    if let Some(js) = line.strip_prefix(PROGRESS_TAG) {
                        if let Ok(mut v) = serde_json::from_str::<Value>(js) {
                            if let Some(o) = v.as_object_mut() {
                                o.insert("run".into(), Value::from(run_id));
                            }
                            let _ = app_ev.emit("sim-progress", v);
                        }
                    } else {
                        rest.push_str(&line);
                        rest.push('\n');
                    }
                }
            }
            rest
        });
        let mut stdout_buf: Vec<u8> = Vec::new();
        if let Some(mut o) = child_stdout {
            let _ = o.read_to_end(&mut stdout_buf);
        }
        let status = child.wait();
        let stderr_text = err_thread.join().unwrap_or_default();
        *CURRENT_PID.lock().unwrap() = None;
        if CANCELLED.swap(false, Ordering::SeqCst) {
            return Err(CANCEL_MSG.to_string());
        }
        let status = status.map_err(|e| format!("gagal menunggu Python: {e}"))?;
        let stderr = stderr_text.trim().to_string();

        if status.success() {
            return serde_json::from_slice::<Value>(&stdout_buf)
                .map_err(|e| format!("keluaran Python bukan JSON yang valid: {e}"));
        }
        // Stub Microsoft Store (`python` tanpa instalasi) keluar dengan pesan ini; coba kandidat berikutnya.
        if stderr.contains("Python was not found") || stderr.contains("was not found") && stdout_buf.is_empty() && exe != "py" {
            last_err = format!("`{exe}` hanya stub, Python belum terpasang");
            continue;
        }
        if stderr.contains("No module named") {
            return Err(format!(
                "Python (`{exe}`) belum punya paket yang dibutuhkan. Jalankan: pip install numpy\n{stderr}"
            ));
        }
        return Err(if stderr.is_empty() {
            format!("Python keluar dengan kode {}", status.code().unwrap_or(-1))
        } else {
            stderr
        });
    }
    Err(format!("Python tidak dapat dijalankan ({last_err}). Pasang Python 3 dan numpy, atau set env SIMRES_PYTHON."))
}
