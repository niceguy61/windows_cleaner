pub mod inventory;
pub mod large_files;
pub mod orphans;

use crate::models::{Ghost, ScanProgress};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};

pub struct ScanConfig {
    pub large_file_threshold: u64,
    pub include_large_files: bool,
    pub exclusions: Vec<String>,
    pub roots: Vec<PathBuf>,
    pub lang: String,
}

impl Default for ScanConfig {
    fn default() -> Self {
        Self {
            large_file_threshold: large_files::DEFAULT_LARGE_THRESHOLD,
            include_large_files: true,
            exclusions: Vec::new(),
            roots: Vec::new(),
            lang: "ko".to_string(),
        }
    }
}

pub fn run_scan<F: Fn(ScanProgress)>(
    profile: &Path,
    cfg: &ScanConfig,
    cancel: &AtomicBool,
    emit: F,
) -> Vec<Ghost> {
    let mut ghosts: Vec<Ghost> = Vec::new();

    let step = |phase: &str, pct: u8, found: usize, emit: &F| {
        emit(ScanProgress {
            phase: phase.to_string(),
            current_path: String::new(),
            scanned_files: 0,
            found: found as u64,
            percent: pct,
        });
    };

    // 프로필 기반 탐지(고아 앱·바로가기·임시파일·Windows.old)는
    // 스캔 범위에 프로필이 포함될 때만 수행한다.
    // (드라이브를 선택하면 그 드라이브에 프로필이 없으면 건너뜀)
    let profile_in_scope = cfg.roots.is_empty() || {
        let pn = profile.to_string_lossy().to_lowercase();
        cfg.roots.iter().any(|r| {
            let rn = r.to_string_lossy().to_lowercase();
            pn.starts_with(&rn)
        })
    };

    let en = crate::lang::is_en(&cfg.lang);
    let lang = cfg.lang.clone();
    let ph = |ko: &str, e: &str| if en { e.to_string() } else { ko.to_string() };

    if profile_in_scope {
        step(&ph("설치된 프로그램 목록 대조 중...", "Comparing installed programs..."), 4, ghosts.len(), &emit);
        let known = orphans::collect_appdata_tokens();
        if cancel.load(Ordering::Relaxed) {
            return ghosts;
        }

        step(&ph("고아 AppData 폴더 탐지 중...", "Detecting orphan AppData folders..."), 10, ghosts.len(), &emit);
        ghosts.extend(orphans::orphan_appdata(profile, &known, &cfg.exclusions, &lang));
        if cancel.load(Ordering::Relaxed) {
            return ghosts;
        }

        step(&ph("깨진 바로가기 탐지 중...", "Detecting broken shortcuts..."), 16, ghosts.len(), &emit);
        ghosts.extend(orphans::broken_shortcuts(profile, &cfg.exclusions, &lang));
        if cancel.load(Ordering::Relaxed) {
            return ghosts;
        }

        step(&ph("오래된 임시 파일 확인 중...", "Checking stale temp files..."), 22, ghosts.len(), &emit);
        ghosts.extend(orphans::old_temp_files(profile, &cfg.exclusions, &lang));
        if cancel.load(Ordering::Relaxed) {
            return ghosts;
        }

        if let Some(wo) = orphans::windows_old(&cfg.exclusions, &lang) {
            ghosts.push(wo);
        }
    }

    if cfg.include_large_files {
        let roots: Vec<PathBuf> = if cfg.roots.is_empty() {
            vec![profile.to_path_buf()]
        } else {
            cfg.roots.clone()
        };
        let n = roots.len().max(1);
        for (i, root) in roots.iter().enumerate() {
            if cancel.load(Ordering::Relaxed) {
                return ghosts;
            }
            let label = root.to_string_lossy();
            let phase = format!(
                "{} ({} / {}) — {}",
                ph("파일 검색 중", "Searching files"),
                i + 1,
                roots.len(),
                label
            );
            step(&phase, 30 + (60 * i as u8 / n as u8), ghosts.len(), &emit);
            let hits = large_files::walk_large_files(
                root,
                cfg.large_file_threshold,
                cancel,
                &cfg.exclusions,
                |_total, _p| {},
            );
            ghosts.extend(large_files::to_ghosts(hits, &lang));
        }
    }

    step(&ph("분석 완료", "Analysis complete"), 100, ghosts.len(), &emit);
    ghosts
}
