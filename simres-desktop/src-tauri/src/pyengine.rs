//! Jembatan ke simulator Python: menjalankan `python -m simres_py --stdio`, mengirim parameter (JSON) lewat stdin
//! dan membaca hasil (JSON) dari stdout. Semua perhitungan dilakukan oleh paket `simres_py`.

use serde_json::Value;
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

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

pub fn simulate(params: Value) -> Result<Value, String> {
    let dir = find_module_dir().ok_or_else(|| {
        "Folder paket Python `simres_py` tidak ditemukan. Letakkan di folder proyek, atau set env SIMRES_PY_DIR ke folder yang memuatnya."
            .to_string()
    })?;
    let payload = serde_json::to_vec(&params).map_err(|e| format!("gagal menyiapkan parameter: {e}"))?;

    let mut last_err = String::from("Python tidak ditemukan");
    for (exe, pre) in python_candidates() {
        let mut cmd = Command::new(&exe);
        cmd.args(&pre)
            .args(["-X", "utf8", "-m", "simres_py", "--stdio"])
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
        if let Some(mut stdin) = child.stdin.take() {
            stdin.write_all(&payload).map_err(|e| format!("gagal mengirim parameter ke Python: {e}"))?;
        } // stdin ditutup di sini sehingga Python membaca sampai EOF
        let out = child.wait_with_output().map_err(|e| format!("gagal menunggu Python: {e}"))?;
        let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();

        if out.status.success() {
            return serde_json::from_slice::<Value>(&out.stdout)
                .map_err(|e| format!("keluaran Python bukan JSON yang valid: {e}"));
        }
        // Stub Microsoft Store (`python` tanpa instalasi) keluar dengan pesan ini; coba kandidat berikutnya.
        if stderr.contains("Python was not found") || stderr.contains("was not found") && out.stdout.is_empty() && exe != "py" {
            last_err = format!("`{exe}` hanya stub, Python belum terpasang");
            continue;
        }
        if stderr.contains("No module named") {
            return Err(format!(
                "Python (`{exe}`) belum punya paket yang dibutuhkan. Jalankan: pip install numpy\n{stderr}"
            ));
        }
        return Err(if stderr.is_empty() {
            format!("Python keluar dengan kode {}", out.status.code().unwrap_or(-1))
        } else {
            stderr
        });
    }
    Err(format!("Python tidak dapat dijalankan ({last_err}). Pasang Python 3 dan numpy, atau set env SIMRES_PYTHON."))
}
