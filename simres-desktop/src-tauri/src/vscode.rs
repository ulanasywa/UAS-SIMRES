//! Buka file sumber di VS Code pada baris tertentu (dipakai tombol "VS Code" di panel penjelasan).

use std::path::{Component, Path, PathBuf};
use std::process::Command;

/// Lokasi VS Code: folder instalasi standar Windows, lalu `code` dari PATH.
fn vscode_command() -> Command {
    #[cfg(windows)]
    {
        let mut roots: Vec<PathBuf> = Vec::new();
        for var in ["LOCALAPPDATA", "ProgramFiles", "ProgramFiles(x86)"] {
            if let Ok(v) = std::env::var(var) {
                let base = PathBuf::from(v);
                roots.push(if var == "LOCALAPPDATA" { base.join("Programs") } else { base });
            }
        }
        for r in roots {
            let exe = r.join("Microsoft VS Code").join("Code.exe");
            if exe.is_file() {
                return Command::new(exe);
            }
        }
        let mut c = Command::new("cmd");
        c.args(["/C", "code"]);
        c
    }
    #[cfg(not(windows))]
    {
        Command::new("code")
    }
}

/// `file` relatif terhadap folder proyek (mis. "simres_py/model.py"). Hanya file `.py`, `.ts`, `.tsx` di dalam folder proyek
/// yang boleh dibuka, jadi perintah ini tidak bisa dipakai untuk membuka file sembarang.
pub fn open(root: &Path, file: &str, line: u32) -> Result<(), String> {
    let rel = Path::new(file);
    if rel.is_absolute() || rel.components().any(|c| !matches!(c, Component::Normal(_))) {
        return Err("path tidak valid".into());
    }
    let ok_ext = rel
        .extension()
        .and_then(|e| e.to_str())
        .map_or(false, |e| matches!(e, "py" | "ts" | "tsx"));
    if !ok_ext {
        return Err("hanya file .py, .ts, dan .tsx yang bisa dibuka".into());
    }
    let root = root.canonicalize().map_err(|e| format!("folder proyek tidak terbaca: {e}"))?;
    let full = root.join(rel).canonicalize().map_err(|_| format!("file tidak ditemukan: {file}"))?;
    if !full.starts_with(&root) || !full.is_file() {
        return Err("file berada di luar folder proyek".into());
    }
    // canonicalize di Windows menghasilkan awalan \\?\ yang tidak dikenali VS Code
    let shown = full.to_string_lossy().trim_start_matches(r"\\?\").to_string();
    let target = format!("{}:{}:1", shown, line.max(1));

    let mut cmd = vscode_command();
    cmd.arg("-g").arg(&target);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW: tanpa kilatan jendela konsol
    }
    cmd.spawn().map(|_| ()).map_err(|e| format!("VS Code tidak bisa dijalankan: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn root() -> PathBuf {
        Path::new(env!("CARGO_MANIFEST_DIR")).join("..").join("..")
    }

    #[test]
    fn menolak_path_berbahaya() {
        let r = root();
        assert!(open(&r, "../x.py", 1).is_err(), "naik folder");
        assert!(open(&r, "simres_py/../../x.py", 1).is_err(), "naik folder di tengah");
        assert!(open(&r, "C:/Windows/win.ini", 1).is_err(), "path absolut");
        assert!(open(&r, "/etc/passwd", 1).is_err(), "path absolut unix");
        assert!(open(&r, "simres_py/__init__.pyc", 1).is_err(), "ekstensi tidak diizinkan");
        assert!(open(&r, "Cargo.toml", 1).is_err(), "bukan file sumber");
        assert!(open(&r, "simres_py/tidak_ada.py", 1).is_err(), "file tidak ada");
    }
}
