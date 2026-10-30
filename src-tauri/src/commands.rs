use crate::models::{DeleteReport, Ghost, QuarantineEntry, ScanProgress};
use crate::scanner::{self, ScanConfig};
use crate::safety;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::AtomicBool;
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter, State};
use uuid::Uuid;

#[derive(Default)]
pub struct AppState {
    pub ghosts: Arc<Mutex<HashMap<String, Ghost>>>,
    pub cancel: Arc<Mutex<Option<Arc<AtomicBool>>>>,
}

fn resolve_profile(profile: Option<&str>) -> PathBuf {
    if let Some(p) = profile {
        if !p.trim().is_empty() {
            return PathBuf::from(p);
        }
    }
    dirs::home_dir().unwrap_or_else(|| PathBuf::from("C:\\"))
}

#[tauri::command]
pub fn get_profile() -> String {
    resolve_profile(None).to_string_lossy().to_string()
}

#[tauri::command]
pub async fn scan(
    app: AppHandle,
    state: State<'_, AppState>,
    profile: Option<String>,
    threshold_mb: Option<u64>,
    roots: Option<Vec<String>>,
    lang: Option<String>,
) -> Result<Vec<Ghost>, String> {
    let ghosts_store = state.ghosts.clone();
    let cancel_slot = state.cancel.clone();
    let app_handle = app.clone();

    let list = tauri::async_runtime::spawn_blocking(move || {
        let profile_path = resolve_profile(profile.as_deref());
        let flag = Arc::new(AtomicBool::new(false));
        if let Ok(mut slot) = cancel_slot.lock() {
            *slot = Some(flag.clone());
        }

        let settings = crate::settings::load();
        let threshold = threshold_mb
            .map(|m| m.saturating_mul(1024 * 1024))
            .unwrap_or_else(|| settings.large_file_threshold_mb.saturating_mul(1024 * 1024));

        let root_paths: Vec<std::path::PathBuf> = match roots {
            Some(r) if !r.is_empty() => r.into_iter().map(std::path::PathBuf::from).collect(),
            _ => settings
                .scan_roots
                .iter()
                .map(std::path::PathBuf::from)
                .collect(),
        };

        let lang = lang.unwrap_or_else(|| settings.language.clone());

        let cfg = ScanConfig {
            large_file_threshold: threshold,
            include_large_files: true,
            exclusions: settings.exclusions.clone(),
            roots: root_paths,
            lang,
        };

        let emitter = |p: ScanProgress| {
            let _ = app_handle.emit("scan-progress", p);
        };

        let list = scanner::run_scan(&profile_path, &cfg, &flag, emitter);

        if let Ok(mut store) = ghosts_store.lock() {
            store.clear();
            for g in &list {
                store.insert(g.id.clone(), g.clone());
            }
        }
        list
    })
    .await
    .map_err(|e| e.to_string())?;

    Ok(list)
}

#[tauri::command]
pub fn cancel_scan(state: State<'_, AppState>) {
    if let Ok(slot) = state.cancel.lock() {
        if let Some(flag) = slot.as_ref() {
            flag.store(true, std::sync::atomic::Ordering::Relaxed);
        }
    }
}

#[tauri::command]
pub fn delete_ghosts(
    state: State<'_, AppState>,
    ids: Vec<String>,
    permanent: bool,
) -> Result<DeleteReport, String> {
    let items: Vec<Ghost> = {
        let store = state.ghosts.lock().map_err(|e| e.to_string())?;
        ids.iter()
            .filter_map(|id| store.get(id).cloned())
            .collect()
    };

    if items.is_empty() {
        return Err("선택된 항목이 없습니다.".to_string());
    }

    let scan_id = Uuid::new_v4().to_string();
    let report = safety::process(&items, &scan_id, !permanent);
    safety::audit_log(&report);

    if let Ok(mut store) = state.ghosts.lock() {
        for item in &report.items {
            if item.ok {
                store.remove(&item.id);
            }
        }
    }

    let ok_count = report.items.iter().filter(|i| i.ok).count();
    crate::history::record(
        "ghost_cleanup",
        &format!(
            "고스트 {ok_count}개 {}",
            if report.quarantined { "격리" } else { "영구삭제" }
        ),
        report.reclaimed,
    );

    Ok(report)
}

#[tauri::command]
pub fn list_quarantine() -> Vec<QuarantineEntry> {
    safety::list_quarantine()
}

#[tauri::command]
pub fn restore_quarantine(scan_id: String) -> Result<u64, String> {
    safety::restore(&scan_id)
}

#[tauri::command]
pub fn purge_quarantine(scan_id: String) -> Result<(), String> {
    safety::purge(&scan_id)
}

#[tauri::command]
pub fn reveal(app: AppHandle, path: String) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    app.opener()
        .reveal_item_in_dir(&path)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn explain_ghost(
    state: State<'_, AppState>,
    id: String,
) -> Result<String, String> {
    let store = state.ghosts.clone();
    let ghost = {
        let guard = store.lock().map_err(|e| e.to_string())?;
        guard.get(&id).cloned()
    };
    let ghost = ghost.ok_or_else(|| "고스트를 찾을 수 없습니다.".to_string())?;
    crate::ai::explain(&ghost).await
}

#[tauri::command]
pub async fn autofix(
    manifest: String,
    ecosystem: String,
    package: String,
    fixed: Option<String>,
    parent: Option<String>,
    apply: bool,
    lang: Option<String>,
) -> Result<crate::autofix::FixReport, String> {
    let lang = lang.unwrap_or_else(|| "ko".to_string());
    let rep =
        crate::autofix::fix_dep(&manifest, &ecosystem, &package, fixed, parent, apply, &lang)
            .await;
    if apply && rep.ok {
        let target = rep
            .changes
            .first()
            .map(|c| c.to.clone())
            .unwrap_or_default();
        crate::history::record("cve_fix", &format!("{package} → {target}"), 0);
    }
    Ok(rep)
}

#[tauri::command]
pub async fn trace_dep(
    package: String,
    version: String,
    ecosystem: String,
    manifest: String,
    fixed: Option<String>,
    lang: Option<String>,
) -> Result<crate::origin::DepTrace, String> {
    let lang = lang.unwrap_or_else(|| "ko".to_string());
    Ok(crate::origin::trace(&package, &version, &ecosystem, &manifest, fixed, &lang).await)
}

#[tauri::command]
pub fn list_drives() -> Vec<crate::system::DriveInfo> {
    crate::system::list_drives()
}

#[tauri::command]
pub async fn devenv_scan() -> Result<crate::dev_env::DevEnvScan, String> {
    tauri::async_runtime::spawn_blocking(crate::dev_env::scan)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn devenv_clean(id: String) -> Result<String, String> {
    let id2 = id.clone();
    let r = tauri::async_runtime::spawn_blocking(move || crate::dev_env::clean(&id2))
        .await
        .map_err(|e| e.to_string())?;
    if r.is_ok() {
        crate::history::record("cache_cleanup", &format!("캐시 정리: {id}"), 0);
    }
    r
}

#[tauri::command]
pub fn system_stats(state: State<'_, crate::metrics::SysState>) -> crate::metrics::SystemStats {
    crate::metrics::collect(&state.0)
}

#[tauri::command]
pub fn history_list(limit: Option<usize>) -> Vec<crate::history::HistoryEvent> {
    crate::history::list(limit.unwrap_or(60))
}

#[tauri::command]
pub async fn toolchains() -> Vec<crate::dev_env::ToolInfo> {
    tauri::async_runtime::spawn_blocking(crate::dev_env::toolchains)
        .await
        .unwrap_or_default()
}

#[tauri::command]
pub fn docker_status() -> crate::docker::DockerStatus {
    crate::docker::status()
}

#[tauri::command]
pub async fn docker_df() -> Result<Vec<crate::docker::DfEntry>, String> {
    tauri::async_runtime::spawn_blocking(crate::docker::df)
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn docker_start() -> Result<crate::docker::DockerStatus, String> {
    tauri::async_runtime::spawn_blocking(crate::docker::start)
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn docker_prune(scope: String) -> Result<String, String> {
    let scope2 = scope.clone();
    let r = tauri::async_runtime::spawn_blocking(move || crate::docker::prune(&scope2))
        .await
        .map_err(|e| e.to_string())?;
    if r.is_ok() {
        crate::history::record("docker_prune", &format!("Docker {scope} 정리"), 0);
    }
    r
}

#[tauri::command]
pub async fn docker_images() -> Result<Vec<crate::docker::DockerImage>, String> {
    tauri::async_runtime::spawn_blocking(crate::docker::images)
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn docker_scout(image: String) -> crate::docker::ScoutResult {
    tauri::async_runtime::spawn_blocking(move || crate::docker::scout(&image))
        .await
        .unwrap_or_else(|e| crate::docker::ScoutResult {
            image: String::new(),
            ok: false,
            summary: "실행 실패".to_string(),
            raw: e.to_string(),
        })
}

#[tauri::command]
pub fn wsl_status() -> Vec<crate::docker::WslDistro> {
    crate::docker::wsl_status()
}

#[tauri::command]
pub async fn cve_scan(
    roots: Option<Vec<String>>,
    max_depth: Option<usize>,
) -> Result<crate::osv::CveReport, String> {
    let settings = crate::settings::load();
    let exclusions = settings.exclusions.clone();
    let profile = resolve_profile(None);
    let roots_vec: Vec<std::path::PathBuf> = match roots {
        Some(r) if !r.is_empty() => r.into_iter().map(std::path::PathBuf::from).collect(),
        _ => vec![profile],
    };
    let depth = max_depth.unwrap_or(6);

    let parsed = tauri::async_runtime::spawn_blocking(move || {
        crate::deps::discover_and_parse(&roots_vec, &exclusions, depth)
    })
    .await
    .map_err(|e| e.to_string())?;

    if parsed.deps.is_empty() {
        return Ok(crate::osv::CveReport {
            manifests: parsed.manifests,
            dependency_count: 0,
            unique_vulns: 0,
            findings: Vec::new(),
            errors: Vec::new(),
            duration_ms: 0,
        });
    }

    Ok(crate::osv::scan(&parsed.deps, parsed.manifests).await)
}

#[tauri::command]
pub fn get_settings() -> crate::settings::Settings {
    crate::settings::load()
}

#[tauri::command]
pub fn add_exclusion(path: String) -> Result<crate::settings::Settings, String> {
    let mut s = crate::settings::load();
    let norm = path.trim().to_string();
    if !norm.is_empty() && !s.exclusions.iter().any(|e| e.eq_ignore_ascii_case(&norm)) {
        s.exclusions.push(norm);
        crate::settings::save(&s)?;
    }
    Ok(s)
}

#[tauri::command]
pub fn remove_exclusion(path: String) -> Result<crate::settings::Settings, String> {
    let mut s = crate::settings::load();
    s.exclusions
        .retain(|e| !e.eq_ignore_ascii_case(path.trim()));
    crate::settings::save(&s)?;
    Ok(s)
}

#[tauri::command]
pub fn set_threshold(threshold_mb: u64) -> Result<crate::settings::Settings, String> {
    let mut s = crate::settings::load();
    s.large_file_threshold_mb = threshold_mb.max(1);
    crate::settings::save(&s)?;
    Ok(s)
}

#[tauri::command]
pub fn set_scan_roots(roots: Vec<String>) -> Result<crate::settings::Settings, String> {
    let mut s = crate::settings::load();
    s.scan_roots = roots;
    crate::settings::save(&s)?;
    Ok(s)
}

#[tauri::command]
pub fn set_llm(
    base_url: String,
    api_key: String,
    model: String,
    temperature: Option<f32>,
    max_tokens: Option<u32>,
) -> Result<crate::settings::Settings, String> {
    let mut s = crate::settings::load();
    s.llm_base_url = base_url;
    s.llm_api_key = api_key;
    s.llm_model = model;
    if let Some(t) = temperature {
        s.llm_temperature = t;
    }
    if let Some(m) = max_tokens {
        s.llm_max_tokens = m;
    }
    crate::settings::save(&s)?;
    Ok(s)
}

#[tauri::command]
pub fn set_language(language: String) -> Result<crate::settings::Settings, String> {
    let mut s = crate::settings::load();
    s.language = if language == "en" { "en".to_string() } else { "ko".to_string() };
    crate::settings::save(&s)?;
    Ok(s)
}

#[tauri::command]
pub fn defender_available() -> bool {
    crate::defender::defender_exe().is_some()
}

#[tauri::command]
pub async fn virus_scan(
    state: State<'_, AppState>,
    ids: Vec<String>,
    use_defender: bool,
) -> Result<Vec<crate::defender::ThreatResult>, String> {
    let paths: Vec<String> = {
        let store = state.ghosts.lock().map_err(|e| e.to_string())?;
        ids.iter()
            .filter_map(|id| store.get(id).map(|g| g.path.clone()))
            .collect()
    };
    if paths.is_empty() {
        return Err("검사할 항목이 없습니다.".to_string());
    }
    let results = tauri::async_runtime::spawn_blocking(move || {
        crate::defender::scan_paths(&paths, use_defender, 20)
    })
    .await
    .map_err(|e| e.to_string())?;
    Ok(results)
}

fn write_sized(path: &std::path::PathBuf, size: u64, age_days: u64) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let file = std::fs::File::create(path).map_err(|e| e.to_string())?;
    file.set_len(size).map_err(|e| e.to_string())?;
    if age_days > 0 {
        let when = std::time::SystemTime::now()
            - std::time::Duration::from_secs(age_days * 86400);
        let _ = file.set_modified(when);
    }
    Ok(())
}

#[tauri::command]
pub fn seed_demo() -> Result<Vec<String>, String> {
    let home = dirs::home_dir().ok_or("홈 디렉터리를 찾을 수 없습니다")?;
    let mut created: Vec<String> = Vec::new();

    if let Some(local) = dirs::data_local_dir() {
        let orphan = local.join("GhostDemoApp").join("Cache");
        let files = [
            ("blob_001.dat", 28u64 * 1024 * 1024),
            ("blob_002.dat", 18u64 * 1024 * 1024),
            ("session.tmp", 9u64 * 1024 * 1024),
        ];
        for (name, size) in files {
            let p = orphan.join(name);
            write_sized(&p, size, 240)?;
            created.push(p.to_string_lossy().to_string());
        }
    }

    let demo_dir = home.join("GhostBuster_Demo");
    let demos = [
        ("legacy_model_v3.gguf", 320u64 * 1024 * 1024),
        ("dataset_backup.zip", 180u64 * 1024 * 1024),
        ("old_screencast.mp4", 140u64 * 1024 * 1024),
    ];
    for (name, size) in demos {
        let p = demo_dir.join(name);
        write_sized(&p, size, 400)?;
        created.push(p.to_string_lossy().to_string());
    }

    let temp = std::env::temp_dir().join("ghost_demo_stale.tmp");
    write_sized(&temp, 12 * 1024 * 1024, 30)?;
    created.push(temp.to_string_lossy().to_string());

    Ok(created)
}
