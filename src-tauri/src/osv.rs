use crate::deps::Dependency;
use serde::Serialize;
use serde_json::{json, Value};
use std::cmp::Ordering;
use std::collections::HashMap;
use std::time::{Duration, Instant};

#[derive(Serialize)]
pub struct VulnFinding {
    pub package: String,
    pub version: String,
    pub ecosystem: String,
    pub manifest: String,
    pub vuln_id: String,
    pub cve: Option<String>,
    pub aliases: Vec<String>,
    pub summary: String,
    pub severity: Option<String>,
    pub fixed: Option<String>,
    pub url: String,
}

enum Tok {
    Num(u64),
    Str(String),
}

fn tokenize(v: &str) -> Vec<Tok> {
    v.split(|c: char| !c.is_ascii_alphanumeric())
        .filter(|s| !s.is_empty())
        .map(|s| match s.parse::<u64>() {
            Ok(n) => Tok::Num(n),
            Err(_) => Tok::Str(s.to_lowercase()),
        })
        .collect()
}

fn ver_cmp(a: &str, b: &str) -> Ordering {
    let ta = tokenize(a);
    let tb = tokenize(b);
    let n = ta.len().max(tb.len());
    for i in 0..n {
        let ord = match (ta.get(i), tb.get(i)) {
            (Some(Tok::Num(x)), Some(Tok::Num(y))) => x.cmp(y),
            (Some(Tok::Num(_)), Some(Tok::Str(_))) => Ordering::Greater,
            (Some(Tok::Str(_)), Some(Tok::Num(_))) => Ordering::Less,
            (Some(Tok::Str(x)), Some(Tok::Str(y))) => x.cmp(y),
            (Some(_), None) => Ordering::Greater,
            (None, Some(_)) => Ordering::Less,
            (None, None) => Ordering::Equal,
        };
        if ord != Ordering::Equal {
            return ord;
        }
    }
    Ordering::Equal
}

#[derive(Serialize)]
pub struct CveReport {
    pub manifests: Vec<String>,
    pub dependency_count: usize,
    pub unique_vulns: usize,
    pub findings: Vec<VulnFinding>,
    pub errors: Vec<String>,
    pub duration_ms: u64,
}

struct VulnDetail {
    aliases: Vec<String>,
    cve: Option<String>,
    summary: String,
    severity: Option<String>,
    fixed: Option<String>,
}

const BATCH_SIZE: usize = 200;
const DETAIL_CAP: usize = 250;
const CONCURRENCY: usize = 8;

fn severity_rank(s: &Option<String>) -> u8 {
    match s.as_deref() {
        Some("CRITICAL") => 4,
        Some("HIGH") => 3,
        Some("MODERATE") | Some("MEDIUM") => 2,
        Some("LOW") => 1,
        _ => 0,
    }
}

async fn fetch_detail(client: &reqwest::Client, id: &str) -> Option<VulnDetail> {
    let url = format!("https://api.osv.dev/v1/vulns/{id}");
    let resp = client.get(&url).send().await.ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let v: Value = resp.json().await.ok()?;

    let mut aliases = Vec::new();
    let mut cve = None;
    if let Some(a) = v.get("aliases").and_then(|x| x.as_array()) {
        for al in a {
            if let Some(s) = al.as_str() {
                aliases.push(s.to_string());
                if cve.is_none() && s.starts_with("CVE-") {
                    cve = Some(s.to_string());
                }
            }
        }
    }
    if cve.is_none() && id.starts_with("CVE-") {
        cve = Some(id.to_string());
    }

    let summary = v
        .get("summary")
        .and_then(|x| x.as_str())
        .unwrap_or("")
        .to_string();
    let severity = v
        .get("database_specific")
        .and_then(|d| d.get("severity"))
        .and_then(|s| s.as_str())
        .map(|s| s.to_uppercase());

    let mut fixed: Option<String> = None;
    if let Some(affected) = v.get("affected").and_then(|a| a.as_array()) {
        for af in affected {
            if let Some(ranges) = af.get("ranges").and_then(|r| r.as_array()) {
                for ra in ranges {
                    if let Some(events) = ra.get("events").and_then(|e| e.as_array()) {
                        for ev in events {
                            if let Some(f) = ev.get("fixed").and_then(|x| x.as_str()) {
                                if f != "0" {
                                    let better = match &fixed {
                                        Some(cur) => ver_cmp(f, cur) == Ordering::Greater,
                                        None => true,
                                    };
                                    if better {
                                        fixed = Some(f.to_string());
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    Some(VulnDetail {
        aliases,
        cve,
        summary,
        severity,
        fixed,
    })
}

pub async fn scan(deps: &[Dependency], manifests: Vec<String>) -> CveReport {
    let start = Instant::now();
    let mut errors = Vec::new();

    let client = match reqwest::Client::builder()
        .timeout(Duration::from_secs(60))
        .build()
    {
        Ok(c) => c,
        Err(e) => {
            return CveReport {
                manifests,
                dependency_count: deps.len(),
                unique_vulns: 0,
                findings: Vec::new(),
                errors: vec![format!("HTTP 클라이언트 생성 실패: {e}")],
                duration_ms: start.elapsed().as_millis() as u64,
            }
        }
    };

    let mut pairs: Vec<(usize, String)> = Vec::new();

    for (ci, chunk) in deps.chunks(BATCH_SIZE).enumerate() {
        let base = ci * BATCH_SIZE;
        let queries: Vec<Value> = chunk
            .iter()
            .map(|d| {
                json!({
                    "package": { "name": d.name, "ecosystem": d.ecosystem },
                    "version": d.version
                })
            })
            .collect();

        let resp = match client
            .post("https://api.osv.dev/v1/querybatch")
            .json(&json!({ "queries": queries }))
            .send()
            .await
        {
            Ok(r) => r,
            Err(e) => {
                errors.push(format!("배치 질의 실패: {e}"));
                continue;
            }
        };

        let value: Value = match resp.json().await {
            Ok(v) => v,
            Err(e) => {
                errors.push(format!("배치 응답 파싱 실패: {e}"));
                continue;
            }
        };

        if let Some(results) = value.get("results").and_then(|r| r.as_array()) {
            for (i, res) in results.iter().enumerate() {
                let dep_index = base + i;
                if let Some(vulns) = res.get("vulns").and_then(|x| x.as_array()) {
                    for vul in vulns {
                        if let Some(id) = vul.get("id").and_then(|x| x.as_str()) {
                            pairs.push((dep_index, id.to_string()));
                        }
                    }
                }
            }
        }
    }

    let mut unique_ids: Vec<String> = Vec::new();
    {
        let mut seen = std::collections::HashSet::new();
        for (_, id) in &pairs {
            if seen.insert(id.clone()) {
                unique_ids.push(id.clone());
            }
        }
    }

    let mut details: HashMap<String, VulnDetail> = HashMap::new();
    let to_fetch: Vec<String> = unique_ids.iter().take(DETAIL_CAP).cloned().collect();
    let mut handles = Vec::new();

    for id in to_fetch {
        let c = client.clone();
        let id2 = id.clone();
        handles.push((
            id,
            tauri::async_runtime::spawn(async move { fetch_detail(&c, &id2).await }),
        ));
        if handles.len() >= CONCURRENCY {
            for (id, h) in handles.drain(..) {
                if let Ok(Some(d)) = h.await {
                    details.insert(id, d);
                }
            }
        }
    }
    for (id, h) in handles.drain(..) {
        if let Ok(Some(d)) = h.await {
            details.insert(id, d);
        }
    }

    let mut findings: Vec<VulnFinding> = pairs
        .iter()
        .map(|(dep_index, vuln_id)| {
            let dep = &deps[*dep_index];
            let det = details.get(vuln_id);
            VulnFinding {
                package: dep.name.clone(),
                version: dep.version.clone(),
                ecosystem: dep.ecosystem.clone(),
                manifest: dep.manifest.clone(),
                vuln_id: vuln_id.clone(),
                cve: det.and_then(|d| d.cve.clone()),
                aliases: det.map(|d| d.aliases.clone()).unwrap_or_default(),
                summary: det.map(|d| d.summary.clone()).unwrap_or_default(),
                severity: det.and_then(|d| d.severity.clone()),
                fixed: det.and_then(|d| d.fixed.clone()),
                url: format!("https://osv.dev/vulnerability/{vuln_id}"),
            }
        })
        .collect();

    findings.sort_by(|a, b| {
        severity_rank(&b.severity)
            .cmp(&severity_rank(&a.severity))
            .then_with(|| a.package.cmp(&b.package))
    });

    CveReport {
        manifests,
        dependency_count: deps.len(),
        unique_vulns: unique_ids.len(),
        findings,
        errors,
        duration_ms: start.elapsed().as_millis() as u64,
    }
}
