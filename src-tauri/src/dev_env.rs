use serde::Serialize;
use std::path::PathBuf;
use walkdir::WalkDir;

#[derive(Debug, Clone, Serialize)]
pub struct CacheTarget {
    pub id: String,
    pub label: String,
    pub tool: String,
    pub path: String,
    pub size: u64,
    pub exists: bool,
    pub cleanable: bool,
    pub command: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct DevEnvScan {
    pub targets: Vec<CacheTarget>,
    pub total: u64,
}

struct Spec {
    id: &'static str,
    label: &'static str,
    tool: &'static str,
    path: PathBuf,
    command: Option<&'static str>,
}

fn local() -> PathBuf {
    dirs::data_local_dir().unwrap_or_else(std::env::temp_dir)
}

fn home() -> PathBuf {
    dirs::home_dir().unwrap_or_else(|| PathBuf::from("C:\\"))
}

fn specs() -> Vec<Spec> {
    let l = local();
    let h = home();
    let mut v = vec![
        Spec {
            id: "npm-cache",
            label: "npm 캐시",
            tool: "Node.js",
            path: l.join("npm-cache"),
            command: Some("npm cache clean --force"),
        },
        Spec {
            id: "yarn-cache",
            label: "Yarn 캐시",
            tool: "Node.js",
            path: l.join("Yarn").join("Cache"),
            command: Some("yarn cache clean"),
        },
        Spec {
            id: "pnpm-store",
            label: "pnpm 스토어",
            tool: "Node.js",
            path: l.join("pnpm-store"),
            command: Some("pnpm store prune"),
        },
        Spec {
            id: "pip-cache",
            label: "pip 캐시",
            tool: "Python",
            path: l.join("pip").join("Cache"),
            command: Some("pip cache purge"),
        },
        Spec {
            id: "go-build",
            label: "Go 빌드 캐시",
            tool: "Go",
            path: l.join("go-build"),
            command: Some("go clean -cache"),
        },
        Spec {
            id: "go-mod",
            label: "Go 모듈 캐시",
            tool: "Go",
            path: h.join("go").join("pkg").join("mod"),
            command: Some("go clean -modcache"),
        },
        Spec {
            id: "cargo-registry",
            label: "Cargo 레지스트리 캐시",
            tool: "Rust",
            path: h.join(".cargo").join("registry"),
            command: None,
        },
        Spec {
            id: "cargo-git",
            label: "Cargo git 캐시",
            tool: "Rust",
            path: h.join(".cargo").join("git"),
            command: None,
        },
        Spec {
            id: "gradle-caches",
            label: "Gradle 캐시",
            tool: "Java",
            path: h.join(".gradle").join("caches"),
            command: None,
        },
        Spec {
            id: "nuget-packages",
            label: "NuGet 패키지",
            tool: ".NET",
            path: h.join(".nuget").join("packages"),
            command: Some("dotnet nuget locals all --clear"),
        },
        Spec {
            id: "maven-repo",
            label: "Maven 저장소",
            tool: "Java",
            path: h.join(".m2").join("repository"),
            command: None,
        },
    ];
    v.retain(|s| s.path.exists());
    v
}

fn dir_size(path: &PathBuf) -> u64 {
    WalkDir::new(path)
        .follow_links(false)
        .into_iter()
        .filter_map(Result::ok)
        .filter(|e| e.file_type().is_file())
        .filter_map(|e| e.metadata().ok())
        .map(|m| m.len())
        .sum()
}

pub fn scan() -> DevEnvScan {
    let targets: Vec<CacheTarget> = specs()
        .into_iter()
        .map(|s| {
            let size = dir_size(&s.path);
            CacheTarget {
                id: s.id.to_string(),
                label: s.label.to_string(),
                tool: s.tool.to_string(),
                path: s.path.to_string_lossy().to_string(),
                size,
                exists: true,
                cleanable: s.command.is_some(),
                command: s.command.map(|c| c.to_string()),
            }
        })
        .collect();
    let total = targets.iter().map(|t| t.size).sum();
    DevEnvScan { targets, total }
}

pub fn clean(id: &str) -> Result<String, String> {
    let spec = specs().into_iter().find(|s| s.id == id);
    let command = match spec {
        Some(s) => s.command,
        None => return Err(format!("알 수 없는 캐시 대상: {id}")),
    };
    let command = command.ok_or_else(|| "이 캐시는 자동 정리를 지원하지 않습니다. 직접 삭제하세요.".to_string())?;

    let output = std::process::Command::new("cmd")
        .args(["/C", command])
        .output()
        .map_err(|e| format!("실행 실패: {e}"))?;

    let mut text = String::new();
    text.push_str(&String::from_utf8_lossy(&output.stdout));
    text.push_str(&String::from_utf8_lossy(&output.stderr));
    let text = text.trim().to_string();

    if output.status.success() {
        Ok(if text.is_empty() {
            "정리 완료".to_string()
        } else {
            text
        })
    } else {
        Err(format!(
            "명령 실패 (exit {}): {}",
            output.status.code().unwrap_or(-1),
            text
        ))
    }
}

#[derive(Serialize)]
pub struct ToolInfo {
    pub name: String,
    pub version: String,
}

pub fn toolchains() -> Vec<ToolInfo> {
    let tools = [
        ("Node.js", "node", "--version"),
        ("npm", "npm", "--version"),
        ("pnpm", "pnpm", "--version"),
        ("Yarn", "yarn", "--version"),
        ("Python", "python", "--version"),
        ("pip", "pip", "--version"),
        ("Rust", "rustc", "--version"),
        ("Cargo", "cargo", "--version"),
        ("Go", "go", "version"),
        ("Java", "java", "-version"),
        ("dotnet", "dotnet", "--version"),
        ("Git", "git", "--version"),
    ];
    let mut out = Vec::new();
    for (name, bin, arg) in tools {
        if let Ok(o) = std::process::Command::new(bin).arg(arg).output() {
            let mut text = String::from_utf8_lossy(&o.stdout).trim().to_string();
            if text.is_empty() {
                text = String::from_utf8_lossy(&o.stderr).trim().to_string();
            }
            if text.is_empty() {
                continue;
            }
            let first = text.lines().next().unwrap_or("").to_string();
            out.push(ToolInfo {
                name: name.to_string(),
                version: first,
            });
        }
    }
    out
}
