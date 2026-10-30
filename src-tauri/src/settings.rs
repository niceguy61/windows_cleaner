use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Settings {
    #[serde(default)]
    pub exclusions: Vec<String>,
    #[serde(default = "default_threshold")]
    pub large_file_threshold_mb: u64,
    #[serde(default)]
    pub scan_roots: Vec<String>,
    #[serde(default = "default_language")]
    pub language: String,
}

fn default_threshold() -> u64 {
    100
}

fn default_language() -> String {
    "ko".to_string()
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            exclusions: default_exclusions(),
            large_file_threshold_mb: 100,
            scan_roots: Vec::new(),
            language: "ko".to_string(),
        }
    }
}

pub fn default_exclusions() -> Vec<String> {
    vec![
        r"C:\Windows".to_string(),
        r"C:\Program Files".to_string(),
        r"C:\Program Files (x86)".to_string(),
        r"C:\ProgramData".to_string(),
        r"C:\$Recycle.Bin".to_string(),
        r"C:\System Volume Information".to_string(),
        r"C:\Recovery".to_string(),
    ]
}

fn settings_dir() -> PathBuf {
    dirs::data_local_dir()
        .unwrap_or_else(std::env::temp_dir)
        .join("GhostBusters")
}

fn settings_path() -> PathBuf {
    settings_dir().join("settings.json")
}

pub fn normalize(path: &str) -> String {
    path.replace('/', "\\")
        .to_lowercase()
        .trim_end_matches('\\')
        .to_string()
}

pub fn is_excluded(path: &Path, exclusions: &[String]) -> bool {
    let norm = normalize(&path.to_string_lossy());
    exclusions.iter().any(|e| {
        let ex = normalize(e);
        !ex.is_empty() && (norm == ex || norm.starts_with(&format!("{ex}\\")))
    })
}

pub fn load() -> Settings {
    let path = settings_path();
    match std::fs::read_to_string(&path) {
        Ok(text) => serde_json::from_str(&text).unwrap_or_default(),
        Err(_) => {
            let s = Settings::default();
            let _ = save(&s);
            s
        }
    }
}

pub fn save(settings: &Settings) -> Result<(), String> {
    let dir = settings_dir();
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let json = serde_json::to_string_pretty(settings).map_err(|e| e.to_string())?;
    std::fs::write(settings_path(), json).map_err(|e| e.to_string())
}
