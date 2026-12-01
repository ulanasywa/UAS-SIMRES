mod sim;

use sim::{SimParams, SimResult};

#[tauri::command]
async fn run_simulation(params: SimParams) -> Result<SimResult, String> {
    tauri::async_runtime::spawn_blocking(move || sim::simulate(params))
        .await
        .map_err(|e| format!("worker error: {e}"))?
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![run_simulation])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
