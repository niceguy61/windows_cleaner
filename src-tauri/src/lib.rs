mod ai;
mod autofix;
mod commands;
mod defender;
mod deps;
mod dev_env;
mod docker;
mod history;
mod lang;
mod metrics;
mod models;
mod origin;
mod osv;
mod safety;
mod scanner;
mod settings;
mod shell;
mod system;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let _ = dotenvy::dotenv();
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(commands::AppState::default())
        .manage(crate::metrics::SysState::new())
        .invoke_handler(tauri::generate_handler![
            commands::get_profile,
            commands::scan,
            commands::cancel_scan,
            commands::delete_ghosts,
            commands::list_quarantine,
            commands::restore_quarantine,
            commands::purge_quarantine,
            commands::reveal,
            commands::seed_demo,
            commands::explain_ghost,
            commands::list_drives,
            commands::trace_dep,
            commands::autofix,
            commands::get_settings,
            commands::add_exclusion,
            commands::remove_exclusion,
            commands::set_threshold,
            commands::set_scan_roots,
            commands::set_language,
            commands::set_llm,
            commands::defender_available,
            commands::virus_scan,
            commands::cve_scan,
            commands::devenv_scan,
            commands::devenv_clean,
            commands::toolchains,
            commands::docker_status,
            commands::docker_df,
            commands::docker_start,
            commands::docker_prune,
            commands::docker_images,
            commands::docker_scout,
            commands::wsl_status,
            commands::system_stats,
            commands::history_list,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
