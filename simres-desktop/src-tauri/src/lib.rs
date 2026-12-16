mod pyengine;
#[allow(dead_code)] // mesin Rust lama, tidak dipakai lagi: semua perhitungan dikerjakan paket Python simres_py
mod sim;

use serde_json::Value;

/// Seluruh simulasi dihitung oleh `simres_py` (lihat pyengine.rs); parameter dan hasil lewat JSON.
#[tauri::command]
async fn run_simulation(params: Value) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || pyengine::simulate(params))
        .await
        .map_err(|e| format!("worker error: {e}"))?
}

/// Hentikan run yang sedang berjalan; `run_simulation` yang bersangkutan mengembalikan error "dibatalkan".
#[tauri::command]
fn cancel_simulation() {
    pyengine::cancel();
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![run_simulation, cancel_simulation])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
