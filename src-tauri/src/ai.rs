use crate::models::{Ghost, GhostKind};
use serde_json::json;
use std::time::Duration;

fn kind_label(kind: &GhostKind) -> &'static str {
    match kind {
        GhostKind::LargeFile => "대용량 파일",
        GhostKind::OrphanAppData => "고아 앱 데이터 폴더",
        GhostKind::BrokenShortcut => "깨진 바로가기",
        GhostKind::TempFile => "오래된 임시 파일",
        GhostKind::EmptyFolder => "빈 폴더",
        GhostKind::OrphanStartup => "시작프로그램 고아 항목",
        GhostKind::WindowsOld => "Windows.old 백업",
        GhostKind::OldDownload => "오래된 다운로드",
    }
}

fn age_days(modified: Option<i64>) -> Option<i64> {
    modified.map(|m| {
        (std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_secs() as i64)
            .unwrap_or(0)
            - m)
            / 86400
    })
}

fn env_or(key: &str, default: &str) -> String {
    std::env::var(key).unwrap_or_else(|_| default.to_string())
}

fn build_ghost_prompt(ghost: &Ghost) -> String {
    let age = match age_days(ghost.modified) {
        Some(d) if d > 0 => format!("마지막 수정 약 {d}일 전"),
        _ => "수정 시각 알 수 없음".to_string(),
    };
    format!(
        "항목 종류: {}\n이름: {}\n경로: {}\n크기: {:.1} MB\n파일 수: {}\n탐지 근거: {}\n{}",
        kind_label(&ghost.kind),
        ghost.name,
        ghost.path,
        ghost.size as f64 / (1024.0 * 1024.0),
        ghost.file_count,
        ghost.reason,
        age
    )
}

async fn chat(system: &str, user: &str) -> Result<String, String> {
    let s = crate::settings::load();

    let api_key = if !s.llm_api_key.trim().is_empty() {
        s.llm_api_key.clone()
    } else {
        std::env::var("NVIDIA_API_KEY").map_err(|_| {
            "AI API 키가 설정되어 있지 않습니다. 설정 → AI(LLM)에서 입력하세요.".to_string()
        })?
    };
    let base = if !s.llm_base_url.trim().is_empty() {
        s.llm_base_url.clone()
    } else {
        env_or("NVIDIA_BASE_URL", "https://integrate.api.nvidia.com/v1")
    };
    let model = if !s.llm_model.trim().is_empty() {
        s.llm_model.clone()
    } else {
        env_or("NVIDIA_MODEL", "z-ai/glm-5.3-flash")
    };
    let timeout_secs = env_or("NVIDIA_TIMEOUT", "120").parse::<u64>().unwrap_or(120);
    let temperature = if s.llm_temperature > 0.0 {
        s.llm_temperature as f64
    } else {
        env_or("NVIDIA_TEMPERATURE", "0.3").parse::<f64>().unwrap_or(0.3)
    };
    let max_tokens = if s.llm_max_tokens > 0 {
        s.llm_max_tokens
    } else {
        env_or("NVIDIA_MAXTOKEN", "2560").parse::<u32>().unwrap_or(2560)
    };

    let url = format!("{}/chat/completions", base.trim_end_matches('/'));

    let body = json!({
        "model": model,
        "temperature": temperature,
        "max_tokens": max_tokens,
        "messages": [
            { "role": "system", "content": system },
            { "role": "user", "content": user }
        ]
    });

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(timeout_secs))
        .build()
        .map_err(|e| e.to_string())?;

    let resp = client
        .post(&url)
        .bearer_auth(api_key)
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("AI 요청 실패: {e}"))?;

    let status = resp.status();
    let text = resp.text().await.map_err(|e| e.to_string())?;

    if !status.is_success() {
        return Err(format!("AI 오류 {status}: {}", truncate(&text, 300)));
    }

    let value: serde_json::Value =
        serde_json::from_str(&text).map_err(|e| format!("응답 파싱 실패: {e}"))?;

    let msg = value
        .get("choices")
        .and_then(|c| c.get(0))
        .and_then(|c| c.get("message"));

    msg.and_then(|m| m.get("content"))
        .and_then(|c| c.as_str())
        .filter(|s| !s.trim().is_empty())
        .map(|s| s.to_string())
        .or_else(|| {
            msg.and_then(|m| m.get("reasoning_content"))
                .and_then(|c| c.as_str())
                .map(|s| s.to_string())
        })
        .ok_or_else(|| "AI가 빈 응답을 반환했습니다.".to_string())
}

pub async fn explain(ghost: &Ghost) -> Result<String, String> {
    let system = "당신은 Windows 정리 도우미 'GhostBuster'의 분석가입니다. 사용자 프로필에 남은 잔여 파일/폴더(고스트)가 무엇인지, 왜 남았는지, 지워도 안전한지를 초보자도 이해할 수 있게 한국어로 설명합니다. 정확하고 간결하게 2~3문장으로 답하고, 마지막에 '안전도: 높음/보통/낮음'을 한 줄로 덧붙이세요. 이모지는 쓰지 마세요.";
    let user = format!(
        "다음 '고스트' 항목을 분석해 주세요.\n\n{}\n\n이 항목이 무엇인지, 왜 남았는지, 지워도 되는지 설명해 주세요.",
        build_ghost_prompt(ghost)
    );
    chat(system, &user).await
}

fn truncate(s: &str, max: usize) -> String {
    if s.len() <= max {
        s.to_string()
    } else {
        format!("{}...", &s[..max])
    }
}
