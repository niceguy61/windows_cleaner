use crate::lang::tr;
use crate::models::{Ghost, GhostKind, RiskLevel};
use rayon::prelude::*;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::UNIX_EPOCH;
use uuid::Uuid;
use walkdir::WalkDir;

pub const DEFAULT_LARGE_THRESHOLD: u64 = 100 * 1024 * 1024;

const MODEL_EXTS: &[&str] = &[
    "gguf", "ggml", "safetensors", "ckpt", "pt", "pth", "onnx", "h5", "pb", "tflite",
    "mlmodel", "npz", "npy", "bin", "model", "weights", "msgpack", "joblib",
];
const MEDIA_EXTS: &[&str] = &[
    "mp4", "mkv", "avi", "mov", "wmv", "flv", "webm", "m4v", "iso", "vmdk", "vdi", "img", "dmg",
    "vhd", "vhdx",
];
const ARCHIVE_EXTS: &[&str] = &["zip", "7z", "rar", "tar", "gz", "xz", "bz2", "cab"];

pub struct FileHit {
    pub path: String,
    pub size: u64,
    pub modified: Option<i64>,
}

fn classify(ext: &str) -> (&'static str, &'static str, RiskLevel) {
    let e = ext.to_ascii_lowercase();
    if MODEL_EXTS.contains(&e.as_str()) {
        ("AI/ML 모델 파일", "AI/ML model file", RiskLevel::Caution)
    } else if MEDIA_EXTS.contains(&e.as_str()) {
        ("대용량 미디어/이미지", "Large media/image", RiskLevel::Caution)
    } else if ARCHIVE_EXTS.contains(&e.as_str()) {
        ("대용량 압축 아카이브", "Large archive", RiskLevel::Safe)
    } else {
        ("대용량 파일", "Large file", RiskLevel::Caution)
    }
}

pub fn walk_large_files<F: Fn(u64, &str) + Sync>(
    root: &Path,
    min_size: u64,
    cancel: &AtomicBool,
    exclusions: &[String],
    on_progress: F,
) -> Vec<FileHit> {
    let files: Vec<std::path::PathBuf> = WalkDir::new(root)
        .follow_links(false)
        .into_iter()
        .filter_entry(|e| {
            !cancel.load(Ordering::Relaxed)
                && !crate::settings::is_excluded(e.path(), exclusions)
        })
        .filter_map(Result::ok)
        .filter(|e| e.file_type().is_file())
        .map(|e| e.into_path())
        .collect();

    let total = files.len() as u64;

    let hits: Vec<FileHit> = files
        .par_iter()
        .filter_map(|p| {
            if cancel.load(Ordering::Relaxed) {
                return None;
            }
            let meta = std::fs::metadata(p).ok()?;
            let size = meta.len();
            if size < min_size {
                return None;
            }
            let modified = meta
                .modified()
                .ok()
                .and_then(|m| m.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_secs() as i64);
            Some(FileHit {
                path: p.to_string_lossy().to_string(),
                size,
                modified,
            })
        })
        .collect();

    on_progress(total, "");
    hits
}

pub fn to_ghosts(hits: Vec<FileHit>, lang: &str) -> Vec<Ghost> {
    let mut out: Vec<Ghost> = hits
        .into_iter()
        .map(|hit| {
            let path = Path::new(&hit.path);
            let name = path
                .file_name()
                .map(|s| s.to_string_lossy().to_string())
                .unwrap_or_else(|| hit.path.clone());
            let ext = path
                .extension()
                .map(|s| s.to_string_lossy().to_string())
                .unwrap_or_default();
            let (cat_ko, cat_en, risk) = classify(&ext);
            let mb = hit.size as f64 / (1024.0 * 1024.0);
            let reason = tr(
                lang,
                &format!(
                    "{} — {:.1} MB. 오래 방치된 대용량 파일일 수 있습니다.",
                    cat_ko, mb
                ),
                &format!(
                    "{} — {:.1} MB. May be a long-neglected large file.",
                    cat_en, mb
                ),
            );
            Ghost {
                id: Uuid::new_v4().to_string(),
                kind: GhostKind::LargeFile,
                name,
                path: hit.path,
                size: hit.size,
                file_count: 1,
                is_dir: false,
                risk,
                confidence: 100,
                reason,
                modified: hit.modified,
            }
        })
        .collect();
    out.sort_by(|a, b| b.size.cmp(&a.size));
    out
}
