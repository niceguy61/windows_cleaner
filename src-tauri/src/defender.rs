use serde::Serialize;
use std::path::Path;
use std::process::Command;

#[derive(Debug, Clone, Serialize)]
pub struct ThreatResult {
    pub path: String,
    pub engine: String,
    pub status: String,
    pub detail: String,
}

const DANGEROUS_EXTS: &[&str] = &[
    "exe", "scr", "bat", "cmd", "com", "pif", "vbs", "vbe", "js", "jse", "wsf", "wsh", "ps1",
    "psm1", "hta", "cpl", "msi", "jar",
];
const SUSPICIOUS_WORDS: &[&str] = &[
    "crack", "keygen", "activator", "patch", "hacktool", "keylogger", "ransom", "warez",
    "miner", "stealer", "trojan", "backdoor",
];

pub fn defender_exe() -> Option<String> {
    let candidates = [
        r"C:\Program Files\Windows Defender\MpCmdRun.exe",
        r"C:\Program Files (x86)\Windows Defender\MpCmdRun.exe",
    ];
    candidates
        .iter()
        .find(|p| Path::new(p).exists())
        .map(|s| s.to_string())
}

pub fn heuristic(path: &Path) -> Vec<String> {
    let mut flags = Vec::new();
    let name = path
        .file_name()
        .map(|s| s.to_string_lossy().to_lowercase())
        .unwrap_or_default();
    let ext = path
        .extension()
        .map(|s| s.to_string_lossy().to_lowercase())
        .unwrap_or_default();
    let full = path.to_string_lossy().to_lowercase();

    let parts: Vec<&str> = name.split('.').filter(|s| !s.is_empty()).collect();
    if parts.len() >= 3 && DANGEROUS_EXTS.contains(&ext.as_str()) {
        flags.push("이중 확장자 (위장 가능성)".to_string());
    }
    if SUSPICIOUS_WORDS.iter().any(|w| name.contains(w)) {
        flags.push("의심 키워드 포함".to_string());
    }
    if name == "autorun.inf" {
        flags.push("autorun.inf (USB 자동실행)".to_string());
    }
    let in_temp = full.contains(r"\temp\") || full.contains(r"\tmp\") || full.contains(r"\downloads\");
    if in_temp && DANGEROUS_EXTS.contains(&ext.as_str()) {
        flags.push("임시/다운로드 폴더 내 실행 파일".to_string());
    }
    flags
}

fn run_defender(exe: &str, path: &str) -> (String, String) {
    let output = Command::new(exe)
        .args([
            "-Scan",
            "-ScanType",
            "3",
            "-File",
            path,
            "-DisableRemediation",
        ])
        .output();

    match output {
        Ok(out) => {
            let code = out.status.code().unwrap_or(-1);
            let text = format!(
                "{}{}",
                String::from_utf8_lossy(&out.stdout),
                String::from_utf8_lossy(&out.stderr)
            );
            let text = text.trim().to_string();
            match code {
                0 => ("clean".to_string(), "위협 없음".to_string()),
                2 => (
                    "threat".to_string(),
                    if text.is_empty() {
                        "위협이 발견되었습니다.".to_string()
                    } else {
                        text
                    },
                ),
                _ => ("error".to_string(), format!("종료 코드 {code}")),
            }
        }
        Err(e) => ("error".to_string(), format!("실행 실패: {e}")),
    }
}

pub fn scan_paths(paths: &[String], use_defender: bool, max_defender: usize) -> Vec<ThreatResult> {
    let mut results = Vec::new();
    let exe = if use_defender { defender_exe() } else { None };
    let mut defender_count = 0usize;

    for p in paths {
        let path = Path::new(p);
        if !path.exists() {
            continue;
        }

        let flags = heuristic(path);
        if !flags.is_empty() {
            results.push(ThreatResult {
                path: p.clone(),
                engine: "휴리스틱".to_string(),
                status: "suspicious".to_string(),
                detail: flags.join(", "),
            });
        }

        if let Some(ref exe_path) = exe {
            if defender_count < max_defender {
                defender_count += 1;
                let (status, detail) = run_defender(exe_path, p);
                if status != "clean" {
                    results.push(ThreatResult {
                        path: p.clone(),
                        engine: "Defender".to_string(),
                        status,
                        detail,
                    });
                }
            }
        }
    }

    results
}
