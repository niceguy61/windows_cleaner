use crate::lang::tr;
use crate::models::{Ghost, GhostKind, RiskLevel};
use crate::scanner::inventory::{installed_apps, known_name_tokens, normalize};
use lnk::encoding::WINDOWS_1252;
use lnk::ShellLink;
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use uuid::Uuid;
use walkdir::WalkDir;

const APPDATA_SAFELIST: &[&str] = &[
    "microsoft",
    "packages",
    "programs",
    "temp",
    "connecteddevicesplatform",
    "d3dscache",
    "crashdumps",
    "history",
    "comms",
    "fontcache",
    "iconcache",
    "publisher",
    "virtualstore",
    "windows",
    "cht",
    "elevateddiagnostics",
    "nvidia",
    "nvidia corporation",
    "intel",
    "amd",
    "google",
    "mozilla",
    "adobe",
    "local",
    "roaming",
    "application data",
    "low",
    "placeholderTileCache",
];

pub const TEMP_MAX_AGE_DAYS: u64 = 7;

fn now_unix() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

fn dir_stats(path: &Path) -> (u64, u64) {
    let mut size = 0u64;
    let mut count = 0u64;
    for entry in WalkDir::new(path).follow_links(false).into_iter().filter_map(Result::ok) {
        if entry.file_type().is_file() {
            if let Ok(meta) = entry.metadata() {
                size += meta.len();
                count += 1;
            }
        }
    }
    (size, count)
}

fn is_safe_name(lower: &str) -> bool {
    APPDATA_SAFELIST.iter().any(|s| lower == s.to_lowercase())
}

fn matches_known(norm: &str, known: &HashSet<String>) -> bool {
    if norm.len() < 3 {
        return true;
    }
    known.iter().any(|k| {
        k.len() >= 4 && (norm.contains(k.as_str()) || k.contains(norm))
    })
}

pub fn orphan_appdata(
    profile: &Path,
    known: &HashSet<String>,
    exclusions: &[String],
    lang: &str,
) -> Vec<Ghost> {
    // 레지스트리 인벤토리가 없는 플랫폼(macOS 등)에서는 고아 판정이 불가하므로 건너뜀
    if !crate::scanner::inventory::supports_inventory() {
        return Vec::new();
    }
    let mut roots: Vec<PathBuf> = Vec::new();
    if let Some(p) = dirs::data_local_dir() {
        roots.push(p.clone());
        roots.push(p.join("Programs"));
    }
    roots.push(profile.join("AppData").join("Roaming"));

    let mut out: Vec<Ghost> = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();

    for root in roots {
        let read = match std::fs::read_dir(&root) {
            Ok(r) => r,
            Err(_) => continue,
        };
        for entry in read.filter_map(Result::ok) {
            let path = entry.path();
            if !path.is_dir() {
                continue;
            }
            let name = match path.file_name() {
                Some(n) => n.to_string_lossy().to_string(),
                None => continue,
            };
            if crate::settings::is_excluded(&path, exclusions) {
                continue;
            }
            let lower = name.to_lowercase();
            if is_safe_name(&lower) || lower.starts_with('.') {
                continue;
            }
            if seen.contains(&path.to_string_lossy().to_lowercase()) {
                continue;
            }
            let norm = normalize(&name);
            if matches_known(&norm, known) {
                continue;
            }

            let (size, count) = dir_stats(&path);
            if size < 5 * 1024 * 1024 {
                continue;
            }
            let confidence = if size > 100 * 1024 * 1024 { 65 } else { 55 };
            seen.insert(path.to_string_lossy().to_lowercase());
            out.push(Ghost {
                id: Uuid::new_v4().to_string(),
                kind: GhostKind::OrphanAppData,
                name: name.clone(),
                path: path.to_string_lossy().to_string(),
                size,
                file_count: count,
                is_dir: true,
                risk: RiskLevel::Caution,
                confidence,
                reason: tr(
                    lang,
                    &format!(
                        "설치된 프로그램 목록에서 '{}'을 찾을 수 없습니다. 제거된 앱이 남긴 데이터 폴더로 추정됩니다.",
                        name
                    ),
                    &format!(
                        "'{}' not found in the installed programs list. Likely leftover data from a removed app.",
                        name
                    ),
                ),
                modified: std::fs::metadata(&path)
                    .and_then(|m| m.modified())
                    .ok()
                    .and_then(|m| m.duration_since(UNIX_EPOCH).ok())
                    .map(|d| d.as_secs() as i64),
            });
        }
    }

    out.sort_by(|a, b| b.size.cmp(&a.size));
    out.truncate(40);
    out
}

fn shortcut_dirs(profile: &Path) -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    if let Some(d) = dirs::desktop_dir() {
        dirs.push(d);
    }
    if let Some(pd) = std::env::var_os("PUBLIC") {
        dirs.push(PathBuf::from(pd).join("Desktop"));
    }
    if let Some(appdata) = dirs::data_dir() {
        dirs.push(appdata.join(r"Microsoft\Windows\Start Menu\Programs"));
    }
    dirs.push(profile.join("Recent"));
    dirs
}

pub fn broken_shortcuts(profile: &Path, exclusions: &[String], lang: &str) -> Vec<Ghost> {
    let mut out: Vec<Ghost> = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();

    for root in shortcut_dirs(profile) {
        if !root.exists() {
            continue;
        }
        for entry in WalkDir::new(&root).max_depth(4).into_iter().filter_map(Result::ok) {
            let path = entry.path();
            if crate::settings::is_excluded(path, exclusions) {
                continue;
            }
            if path.extension().and_then(|e| e.to_str()).map(|e| e.eq_ignore_ascii_case("lnk")) != Some(true) {
                continue;
            }
            let key = path.to_string_lossy().to_lowercase();
            if seen.contains(&key) {
                continue;
            }
            seen.insert(key);

            let target = match ShellLink::open(path, WINDOWS_1252) {
                Ok(link) => link.link_target(),
                Err(_) => None,
            };
            let target = match target {
                Some(t) => t,
                None => continue,
            };
            if target.trim().is_empty() {
                continue;
            }
            let target_path = Path::new(&target);
            if target_path.exists() {
                continue;
            }
            let name = path
                .file_stem()
                .map(|s| s.to_string_lossy().to_string())
                .unwrap_or_else(|| target.clone());

            out.push(Ghost {
                id: Uuid::new_v4().to_string(),
                kind: GhostKind::BrokenShortcut,
                name,
                path: path.to_string_lossy().to_string(),
                size: std::fs::metadata(path).map(|m| m.len()).unwrap_or(0),
                file_count: 1,
                is_dir: false,
                risk: RiskLevel::Safe,
                confidence: 95,
                reason: tr(
                    lang,
                    &format!("바로가기가 존재하지 않는 대상을 가리킵니다: {}", target),
                    &format!("Shortcut points to a missing target: {}", target),
                ),
                modified: std::fs::metadata(path)
                    .and_then(|m| m.modified())
                    .ok()
                    .and_then(|m| m.duration_since(UNIX_EPOCH).ok())
                    .map(|d| d.as_secs() as i64),
            });
        }
    }
    out
}

pub fn old_temp_files(profile: &Path, exclusions: &[String], lang: &str) -> Vec<Ghost> {
    let _ = profile;
    let temp = std::env::temp_dir();
    let now = now_unix();
    let max_age = (TEMP_MAX_AGE_DAYS * 86400) as i64;
    let mut out: Vec<Ghost> = Vec::new();

    for entry in WalkDir::new(&temp).max_depth(2).into_iter().filter_map(Result::ok) {
        if !entry.file_type().is_file() {
            continue;
        }
        let path = entry.path();
        if crate::settings::is_excluded(path, exclusions) {
            continue;
        }
        let meta = match entry.metadata() {
            Ok(m) => m,
            Err(_) => continue,
        };
        let modified = meta
            .modified()
            .ok()
            .and_then(|m| m.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_secs() as i64)
            .unwrap_or(now);
        if now - modified < max_age {
            continue;
        }
        let size = meta.len();
        if size == 0 {
            continue;
        }
        out.push(Ghost {
            id: Uuid::new_v4().to_string(),
            kind: GhostKind::TempFile,
            name: path
                .file_name()
                .map(|s| s.to_string_lossy().to_string())
                .unwrap_or_default(),
            path: path.to_string_lossy().to_string(),
            size,
            file_count: 1,
            is_dir: false,
            risk: RiskLevel::Safe,
            confidence: 85,
            reason: tr(
                lang,
                "7일 이상 방치된 임시 파일입니다.",
                "Temp file left untouched for 7+ days.",
            ),
            modified: Some(modified),
        });
    }
    out.sort_by(|a, b| b.size.cmp(&a.size));
    out.truncate(200);
    out
}

pub fn windows_old(exclusions: &[String], lang: &str) -> Option<Ghost> {
    let path = PathBuf::from(r"C:\Windows.old");
    if !path.exists() || crate::settings::is_excluded(&path, exclusions) {
        return None;
    }
    let (size, count) = dir_stats(&path);
    Some(Ghost {
        id: Uuid::new_v4().to_string(),
        kind: GhostKind::WindowsOld,
        name: "Windows.old".to_string(),
        path: path.to_string_lossy().to_string(),
        size,
        file_count: count,
        is_dir: true,
        risk: RiskLevel::Caution,
        confidence: 90,
        reason: tr(
            lang,
            "이전 Windows 설치 백업입니다. 관리자 권한이 필요합니다.",
            "Backup of a previous Windows installation. Requires admin rights.",
        ),
        modified: None,
    })
}

pub fn collect_appdata_tokens() -> HashSet<String> {
    let apps = installed_apps();
    known_name_tokens(&apps)
}
