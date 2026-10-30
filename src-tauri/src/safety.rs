use crate::models::{DeleteOutcome, DeleteReport, Ghost};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

const PROTECTED_PREFIXES: &[&str] = &[
    r"c:\windows",
    r"c:\program files",
    r"c:\program files (x86)",
    r"c:\programdata\microsoft",
    r"c:\$recycle.bin",
    r"c:\system volume information",
    r"c:\users\default",
    r"c:\users\public",
];

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ManifestEntry {
    pub original_path: String,
    pub quarantine_path: String,
    pub size: u64,
    pub is_dir: bool,
    pub kind: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Manifest {
    pub scan_id: String,
    pub created: i64,
    pub entries: Vec<ManifestEntry>,
}

pub fn quarantine_root() -> PathBuf {
    dirs::data_local_dir()
        .unwrap_or_else(std::env::temp_dir)
        .join("GhostBusters")
        .join("Quarantine")
}

fn normalize(path: &Path) -> String {
    path.to_string_lossy()
        .replace('/', "\\")
        .to_lowercase()
        .trim_end_matches('\\')
        .to_string()
}

pub fn is_protected(path: &Path) -> bool {
    let norm = normalize(path);
    if norm.len() <= 3 {
        return true;
    }
    if !norm.contains('\\') {
        return true;
    }
    let comps: Vec<&str> = norm.split('\\').filter(|s| !s.is_empty()).collect();
    if comps.len() < 2 {
        return true;
    }
    if PROTECTED_PREFIXES.iter().any(|p| norm == *p || norm.starts_with(&format!("{p}\\"))) {
        return true;
    }
    let qroot = normalize(&quarantine_root());
    if norm == qroot || norm.starts_with(&format!("{qroot}\\")) {
        return true;
    }
    false
}

fn move_path(src: &Path, dst: &Path) -> std::io::Result<()> {
    if let Some(parent) = dst.parent() {
        fs::create_dir_all(parent)?;
    }
    match fs::rename(src, dst) {
        Ok(_) => Ok(()),
        Err(_) => {
            if src.is_dir() {
                copy_dir_recursive(src, dst)?;
                fs::remove_dir_all(src)?;
            } else {
                fs::copy(src, dst)?;
                fs::remove_file(src)?;
            }
            Ok(())
        }
    }
}

fn copy_dir_recursive(src: &Path, dst: &Path) -> std::io::Result<()> {
    fs::create_dir_all(dst)?;
    for entry in fs::read_dir(src)? {
        let entry = entry?;
        let ft = entry.file_type()?;
        let to = dst.join(entry.file_name());
        if ft.is_dir() {
            copy_dir_recursive(&entry.path(), &to)?;
        } else {
            fs::copy(entry.path(), to)?;
        }
    }
    Ok(())
}

fn remove_path(path: &Path) -> std::io::Result<()> {
    if path.is_dir() {
        fs::remove_dir_all(path)
    } else {
        fs::remove_file(path)
    }
}

pub fn process(
    ghosts: &[Ghost],
    scan_id: &str,
    quarantine: bool,
) -> DeleteReport {
    let mut outcomes: Vec<DeleteOutcome> = Vec::new();
    let mut reclaimed = 0u64;
    let mut failed = 0u64;
    let mut manifest_entries: Vec<ManifestEntry> = Vec::new();

    let qdir = quarantine_root().join(scan_id);

    for (i, ghost) in ghosts.iter().enumerate() {
        let src = PathBuf::from(&ghost.path);
        if is_protected(&src) {
            failed += 1;
            outcomes.push(DeleteOutcome {
                id: ghost.id.clone(),
                path: ghost.path.clone(),
                size: ghost.size,
                ok: false,
                message: "보호된 시스템 경로입니다. 건너뜁니다.".to_string(),
            });
            continue;
        }
        if !src.exists() {
            outcomes.push(DeleteOutcome {
                id: ghost.id.clone(),
                path: ghost.path.clone(),
                size: 0,
                ok: true,
                message: "이미 사라졌습니다.".to_string(),
            });
            continue;
        }

        let result = if quarantine {
            let file_name = src
                .file_name()
                .map(|s| s.to_string_lossy().to_string())
                .unwrap_or_else(|| format!("item_{i}"));
            let dst = qdir.join(format!("{i:04}_{file_name}"));
            match move_path(&src, &dst) {
                Ok(_) => {
                    manifest_entries.push(ManifestEntry {
                        original_path: ghost.path.clone(),
                        quarantine_path: dst.to_string_lossy().to_string(),
                        size: ghost.size,
                        is_dir: ghost.is_dir,
                        kind: format!("{:?}", ghost.kind),
                    });
                    Ok("격리함으로 이동했습니다.".to_string())
                }
                Err(e) => Err(e.to_string()),
            }
        } else {
            remove_path(&src)
                .map(|_| "영구 삭제했습니다.".to_string())
                .map_err(|e| e.to_string())
        };

        match result {
            Ok(msg) => {
                reclaimed += ghost.size;
                outcomes.push(DeleteOutcome {
                    id: ghost.id.clone(),
                    path: ghost.path.clone(),
                    size: ghost.size,
                    ok: true,
                    message: msg,
                });
            }
            Err(msg) => {
                failed += 1;
                outcomes.push(DeleteOutcome {
                    id: ghost.id.clone(),
                    path: ghost.path.clone(),
                    size: ghost.size,
                    ok: false,
                    message: format!("실패: {msg}"),
                });
            }
        }
    }

    if quarantine && !manifest_entries.is_empty() {
        let manifest = Manifest {
            scan_id: scan_id.to_string(),
            created: std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_secs() as i64)
                .unwrap_or(0),
            entries: manifest_entries,
        };
        let _ = fs::create_dir_all(&qdir);
        if let Ok(json) = serde_json::to_string_pretty(&manifest) {
            let _ = fs::write(qdir.join("manifest.json"), json);
        }
    }

    DeleteReport {
        scan_id: scan_id.to_string(),
        quarantined: quarantine,
        items: outcomes,
        reclaimed,
        failed,
    }
}

pub fn list_quarantine() -> Vec<crate::models::QuarantineEntry> {
    let root = quarantine_root();
    let mut out = Vec::new();
    let Ok(read) = fs::read_dir(&root) else {
        return out;
    };
    for entry in read.filter_map(Result::ok) {
        let dir = entry.path();
        if !dir.is_dir() {
            continue;
        }
        let manifest_path = dir.join("manifest.json");
        let Ok(text) = fs::read_to_string(&manifest_path) else {
            continue;
        };
        let Ok(manifest) = serde_json::from_str::<Manifest>(&text) else {
            continue;
        };
        let total: u64 = manifest.entries.iter().map(|e| e.size).sum();
        out.push(crate::models::QuarantineEntry {
            scan_id: manifest.scan_id,
            created: manifest.created,
            item_count: manifest.entries.len() as u64,
            total_size: total,
            dir: dir.to_string_lossy().to_string(),
        });
    }
    out.sort_by(|a, b| b.created.cmp(&a.created));
    out
}

pub fn restore(scan_id: &str) -> Result<u64, String> {
    let dir = quarantine_root().join(scan_id);
    let text = fs::read_to_string(dir.join("manifest.json"))
        .map_err(|e| format!("manifest를 읽을 수 없습니다: {e}"))?;
    let manifest: Manifest =
        serde_json::from_str(&text).map_err(|e| format!("manifest 파싱 실패: {e}"))?;

    let mut restored = 0u64;
    for entry in &manifest.entries {
        let src = PathBuf::from(&entry.quarantine_path);
        let dst = PathBuf::from(&entry.original_path);
        if !src.exists() {
            continue;
        }
        if let Some(parent) = dst.parent() {
            let _ = fs::create_dir_all(parent);
        }
        if move_path(&src, &dst).is_ok() {
            restored += 1;
        }
    }
    let _ = fs::remove_dir_all(&dir);
    Ok(restored)
}

pub fn purge(scan_id: &str) -> Result<(), String> {
    let dir = quarantine_root().join(scan_id);
    fs::remove_dir_all(&dir).map_err(|e| e.to_string())
}

pub fn audit_log(report: &DeleteReport) -> PathBuf {
    let root = dirs::data_local_dir()
        .unwrap_or_else(std::env::temp_dir)
        .join("GhostBusters")
        .join("logs");
    let _ = fs::create_dir_all(&root);
    let path = root.join(format!("{}.log", report.scan_id));
    let mut lines = Vec::new();
    lines.push(format!(
        "== GhostBusters cleanup {} (quarantine={}) ==",
        report.scan_id, report.quarantined
    ));
    for item in &report.items {
        lines.push(format!(
            "[{}] {} ({} bytes) - {}",
            if item.ok { "OK" } else { "FAIL" },
            item.path,
            item.size,
            item.message
        ));
    }
    let _ = fs::write(&path, lines.join("\n"));
    path
}
