use serde::{Deserialize, Serialize};
use std::process::Command;
use std::time::{Duration, Instant};

#[cfg(windows)]
use std::os::windows::process::CommandExt;
#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

const DESKTOP_PATHS: &[&str] = &[r"C:\Program Files\Docker\Docker\Docker Desktop.exe"];

#[derive(Debug, Clone, Serialize)]
pub struct DockerStatus {
    pub cli: bool,
    pub desktop_installed: bool,
    pub running: bool,
    pub version: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DfEntry {
    #[serde(rename = "Type")]
    pub kind: String,
    #[serde(default, rename = "TotalCount")]
    pub count: String,
    #[serde(default, rename = "Active")]
    pub active: String,
    #[serde(default, rename = "Size")]
    pub size: String,
    #[serde(default, rename = "Reclaimable")]
    pub reclaimable: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct DockerImage {
    pub repo_tag: String,
    pub size: String,
    pub id: String,
}

pub fn desktop_exe() -> Option<String> {
    DESKTOP_PATHS
        .iter()
        .find(|p| std::path::Path::new(p).exists())
        .map(|s| s.to_string())
}

fn docker_cmd() -> Command {
    let mut c = Command::new("docker");
    #[cfg(windows)]
    c.creation_flags(CREATE_NO_WINDOW);
    c
}

fn run(args: &[&str]) -> Result<String, String> {
    match docker_cmd().args(args).output() {
        Ok(o) => {
            if o.status.success() {
                Ok(String::from_utf8_lossy(&o.stdout).trim().to_string())
            } else {
                let err = String::from_utf8_lossy(&o.stderr).trim().to_string();
                Err(if err.is_empty() {
                    format!("exit {}", o.status.code().unwrap_or(-1))
                } else {
                    err
                })
            }
        }
        Err(e) => Err(e.to_string()),
    }
}

pub fn cli_available() -> bool {
    docker_cmd().arg("--version").output().is_ok()
}

fn info_ok() -> bool {
    docker_cmd()
        .args(["info", "--format", "{{.ServerVersion}}"])
        .output()
        .map(|o| o.status.success())
        .unwrap_or(false)
}

pub fn status() -> DockerStatus {
    let cli = cli_available();
    let version = if cli {
        run(&["--version"]).ok()
    } else {
        None
    };
    DockerStatus {
        cli,
        desktop_installed: desktop_exe().is_some(),
        running: if cli { info_ok() } else { false },
        version,
    }
}

pub fn df() -> Result<Vec<DfEntry>, String> {
    let text = run(&["system", "df", "--format", "{{json .}}"])?;
    let mut out = Vec::new();
    for line in text.lines() {
        let line = line.trim();
        if line.is_empty() {
            continue;
        }
        if let Ok(entry) = serde_json::from_str::<DfEntry>(line) {
            out.push(entry);
        }
    }
    Ok(out)
}

pub fn images() -> Result<Vec<DockerImage>, String> {
    let text = run(&[
        "images",
        "--format",
        "{{.Repository}}:{{.Tag}}|{{.Size}}|{{.ID}}",
    ])?;
    let mut out = Vec::new();
    for line in text.lines() {
        let parts: Vec<&str> = line.split('|').collect();
        if parts.len() >= 3 {
            out.push(DockerImage {
                repo_tag: parts[0].to_string(),
                size: parts[1].to_string(),
                id: parts[2].to_string(),
            });
        }
    }
    Ok(out)
}

pub fn start() -> Result<DockerStatus, String> {
    let exe = desktop_exe().ok_or_else(|| "Docker Desktop이 설치되어 있지 않습니다.".to_string())?;
    let mut c = Command::new(&exe);
    #[cfg(windows)]
    c.creation_flags(CREATE_NO_WINDOW);
    c.spawn()
        .map_err(|e| format!("Docker Desktop 실행 실패: {e}"))?;

    let start = Instant::now();
    loop {
        if info_ok() {
            return Ok(status());
        }
        if start.elapsed() > Duration::from_secs(150) {
            return Err("Docker 데몬 시작 대기 시간 초과 (150초)".to_string());
        }
        std::thread::sleep(Duration::from_secs(3));
    }
}

pub fn prune(scope: &str) -> Result<String, String> {
    let mut messages = Vec::new();
    let commands: Vec<&[&str]> = match scope {
        "images" => vec![&["image", "prune", "-a", "-f"]],
        "containers" => vec![&["container", "prune", "-f"]],
        "builder" => vec![&["builder", "prune", "-f"]],
        "system" => vec![
            &["container", "prune", "-f"],
            &["image", "prune", "-f"],
            &["builder", "prune", "-f"],
        ],
        _ => return Err(format!("알 수 없는 정리 범위: {scope}")),
    };
    for args in commands {
        match run(args) {
            Ok(t) => messages.push(if t.is_empty() { "완료".into() } else { t }),
            Err(e) => messages.push(format!("실패: {e}")),
        }
    }
    Ok(messages.join("\n"))
}

#[derive(Serialize)]
pub struct ScoutResult {
    pub image: String,
    pub ok: bool,
    pub summary: String,
    pub raw: String,
}

pub fn scout(image: &str) -> ScoutResult {
    let result = run(&["scout", "cves", image, "--only-severity", "critical,high"]);
    match result {
        Ok(text) => {
            let summary = text
                .lines()
                .rev()
                .find(|l| l.contains("vulnerabilit"))
                .unwrap_or("검사 완료")
                .trim()
                .to_string();
            ScoutResult {
                image: image.to_string(),
                ok: true,
                summary,
                raw: truncate(&text, 12000),
            }
        }
        Err(e) => ScoutResult {
            image: image.to_string(),
            ok: false,
            summary: "스캔 실패".to_string(),
            raw: truncate(&e, 2000),
        },
    }
}

fn truncate(s: &str, max: usize) -> String {
    if s.len() <= max {
        s.to_string()
    } else {
        format!("{}...", &s[..max])
    }
}

#[derive(Serialize)]
pub struct WslDistro {
    pub name: String,
    pub state: String,
    pub version: String,
}

pub fn wsl_status() -> Vec<WslDistro> {
    let mut c = Command::new("wsl");
    #[cfg(windows)]
    c.creation_flags(CREATE_NO_WINDOW);
    let out = match c.args(["-l", "-v"]).output() {
        Ok(o) => o,
        Err(_) => return Vec::new(),
    };
    if !out.status.success() {
        return Vec::new();
    }
    let text = decode_utf16_lossy(&out.stdout);
    let mut distros = Vec::new();
    for (i, line) in text.lines().enumerate() {
        if i == 0 {
            continue;
        }
        let cleaned = line.replace('\0', "");
        let trimmed = cleaned.trim().trim_start_matches('*').trim();
        if trimmed.is_empty() {
            continue;
        }
        let parts: Vec<&str> = trimmed.split_whitespace().collect();
        if parts.len() >= 3 {
            distros.push(WslDistro {
                name: parts[0].to_string(),
                state: parts[1].to_string(),
                version: parts[2].to_string(),
            });
        }
    }
    distros
}

fn decode_utf16_lossy(bytes: &[u8]) -> String {
    if bytes.len() % 2 == 0 && bytes.iter().any(|b| *b == 0) {
        let units: Vec<u16> = bytes
            .chunks_exact(2)
            .map(|c| u16::from_le_bytes([c[0], c[1]]))
            .collect();
        String::from_utf16_lossy(&units)
    } else {
        String::from_utf8_lossy(bytes).to_string()
    }
}
