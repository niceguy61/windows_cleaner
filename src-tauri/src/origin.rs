use crate::lang::tr;
use serde::Serialize;
use serde_json::Value;
use std::cmp::Ordering;
use std::collections::{HashMap, HashSet, VecDeque};
use std::path::{Path, PathBuf};
use std::time::Duration;

#[derive(Serialize)]
pub struct DepTrace {
    pub package: String,
    pub ecosystem: String,
    pub chain: Vec<String>,
    pub direct_parent: Option<String>,
    pub parent_latest: Option<String>,
    pub parent_recommended: Option<String>,
    pub resolves: bool,
    pub note: Option<String>,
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

fn strip_ver(s: &str) -> String {
    match s.rsplit_once('@') {
        Some((name, _)) if !name.is_empty() => name.to_string(),
        _ => s.to_string(),
    }
}

fn range_allows_at_least(range: &str, fixed: &str) -> bool {
    let min = range.trim_start_matches(|c: char| {
        c == '^' || c == '~' || c == '>' || c == '=' || c == '<' || c == ' ' || c == 'v'
    });
    let min = min.split([',', ' ']).next().unwrap_or("");
    if min.is_empty() || min == "*" {
        return true;
    }
    ver_cmp(min, fixed) != Ordering::Less
}

/// package-lock.json만으로 부모 체인을 계산한다(각 항목의 dependencies가 누구를 끌어오는지 박제됨).
fn npm_chain_from_lock(lock: &Path, target: &str) -> Result<Vec<String>, String> {
    let text = std::fs::read_to_string(lock)
        .map_err(|e| format!("package-lock.json을 읽을 수 없습니다: {e}"))?;
    let v: Value =
        serde_json::from_str(&text).map_err(|e| format!("package-lock.json 파싱 실패: {e}"))?;

    let packages = v
        .get("packages")
        .and_then(|p| p.as_object())
        .ok_or_else(|| "lockfile v2/v3(packages) 형식이 아닙니다".to_string())?;

    let mut node_deps: HashMap<String, Vec<String>> = HashMap::new();
    let mut versions: HashMap<String, String> = HashMap::new();

    for (k, info) in packages {
        let name = if k.is_empty() {
            String::new()
        } else {
            match k.rfind("node_modules/") {
                Some(i) => k[i + "node_modules/".len()..].to_string(),
                None => k.clone(),
            }
        };
        let mut deps = Vec::new();
        for sec in [
            "dependencies",
            "devDependencies",
            "optionalDependencies",
            "peerDependencies",
        ] {
            if let Some(o) = info.get(sec).and_then(|x| x.as_object()) {
                for dn in o.keys() {
                    deps.push(dn.clone());
                }
            }
        }
        node_deps.entry(name.clone()).or_default().extend(deps);
        if let Some(ver) = info.get("version").and_then(|x| x.as_str()) {
            versions.insert(name, ver.to_string());
        }
    }

    // 역방향 그래프: 각 의존성을 누가 선언했는지(parent) 기록
    let mut parents: HashMap<String, Vec<String>> = HashMap::new();
    for (name, deps) in &node_deps {
        if name.is_empty() {
            continue;
        }
        for d in deps {
            parents.entry(d.clone()).or_default().push(name.clone());
        }
    }

    let direct: HashSet<String> = node_deps
        .get("")
        .cloned()
        .unwrap_or_default()
        .into_iter()
        .collect();

    let fmt = |name: &str| {
        format!(
            "{}@{}",
            name,
            versions.get(name).cloned().unwrap_or_else(|| "?".into())
        )
    };

    // target이 package.json 직접 의존성이면 그대로.
    if direct.contains(target) {
        return Ok(vec![fmt(target)]);
    }

    // 위로 BFS하며 최초로 '직접 의존성'을 만나는 경로(=최상단 actionable)를 찾는다.
    let mut visited: HashSet<String> = HashSet::new();
    let mut q: VecDeque<Vec<String>> = VecDeque::new();
    q.push_back(vec![target.to_string()]);
    visited.insert(target.to_string());

    let mut best: Option<Vec<String>> = None;
    let mut topmost: Option<Vec<String>> = None;

    while let Some(path) = q.pop_front() {
        let cur = path.last().cloned().unwrap_or_default();
        if direct.contains(&cur) {
            best = Some(path);
            break;
        }
        match parents.get(&cur) {
            Some(ps) if !ps.is_empty() => {
                if path.len() >= 16 {
                    topmost = Some(path);
                    continue;
                }
                for p in ps {
                    if visited.insert(p.clone()) {
                        let mut np = path.clone();
                        np.push(p.clone());
                        q.push_back(np);
                    }
                }
            }
            _ => {
                topmost = Some(path);
            }
        }
    }

    let mut upward = best.or(topmost).ok_or_else(|| {
        "lockfile에서 이 패키지로 이어지는 경로를 찾지 못했습니다".to_string()
    })?;
    upward.reverse();

    Ok(upward.iter().map(|n| fmt(n)).collect())
}

async fn registry_doc(client: &reqwest::Client, name: &str) -> Option<Value> {
    let url = format!("https://registry.npmjs.org/{name}");
    let resp = client.get(&url).send().await.ok()?;
    if !resp.status().is_success() {
        return None;
    }
    resp.json().await.ok()
}

/// parent 패키지 중, deps에서 `dep`를 `fixed` 이상으로 허용하는 **최소 버전**과 dist-tags.latest를 찾는다.
async fn npm_parent_versions(
    client: &reqwest::Client,
    parent: &str,
    dep: &str,
    fixed: &str,
) -> (Option<String>, Option<String>) {
    let doc = match registry_doc(client, parent).await {
        Some(d) => d,
        None => return (None, None),
    };
    let latest = doc
        .get("dist-tags")
        .and_then(|d| d.get("latest"))
        .and_then(|x| x.as_str())
        .map(|s| s.to_string());

    let mut minimum_ok = None;
    if let Some(versions) = doc.get("versions").and_then(|v| v.as_object()) {
        let mut keys: Vec<&String> = versions.keys().collect();
        keys.sort_by(|a, b| ver_cmp(a, b));
        for k in keys {
            if let Some(rng) = versions[k]
                .get("dependencies")
                .and_then(|d| d.get(dep))
                .and_then(|x| x.as_str())
            {
                if range_allows_at_least(rng, fixed) {
                    minimum_ok = Some(k.clone());
                    break;
                }
            }
        }
    }
    (latest, minimum_ok)
}

pub async fn trace(
    package: &str,
    _version: &str,
    ecosystem: &str,
    manifest: &str,
    fixed: Option<String>,
    lang: &str,
) -> DepTrace {
    let mut trace = DepTrace {
        package: package.to_string(),
        ecosystem: ecosystem.to_string(),
        chain: Vec::new(),
        direct_parent: None,
        parent_latest: None,
        parent_recommended: None,
        resolves: false,
        note: None,
    };

    if ecosystem != "npm" {
        trace.note = Some(tr(
            lang,
            &format!("{ecosystem}는 부모 경로 추적을 지원하지 않습니다. 수정 버전으로 직접 업데이트하세요."),
            &format!("{ecosystem} does not support origin tracing. Update directly to the fixed version."),
        ));
        return trace;
    }

    let lock = PathBuf::from(manifest);
    let pkg = package.to_string();
    let chain =
        match tauri::async_runtime::spawn_blocking(move || npm_chain_from_lock(&lock, &pkg)).await
        {
            Ok(Ok(c)) => c,
            Ok(Err(e)) => {
                trace.note = Some(e);
                return trace;
            }
            Err(e) => {
                trace.note = Some(e.to_string());
                return trace;
            }
        };
    trace.chain = chain.clone();

    let fixed = match fixed {
        Some(f) if !f.is_empty() => f,
        _ => {
            trace.note = Some(tr(
                lang,
                "아직 수정 버전이 공개되지 않았습니다.",
                "No fixed version has been published yet.",
            ));
            return trace;
        }
    };

    if chain.len() <= 1 {
        trace.direct_parent = Some(strip_ver(&chain[0]));
        trace.parent_recommended = Some(fixed.clone());
        trace.resolves = true;
        trace.note = Some(tr(
            lang,
            "package.json의 직접 의존성입니다. 이 패키지를 업데이트하세요.",
            "This is a direct dependency in package.json. Update this package.",
        ));
        return trace;
    }

    let topmost = strip_ver(&chain[0]);
    let immediate = strip_ver(&chain[chain.len() - 2]);
    trace.direct_parent = Some(topmost.clone());

    let client = match reqwest::Client::builder()
        .timeout(Duration::from_secs(30))
        .build()
    {
        Ok(c) => c,
        Err(_) => {
            trace.note = Some(tr(
                lang,
                &format!("package.json overrides에 '{package}': \"{fixed}\" 를 추가하세요."),
                &format!("Add to package.json overrides: \"{package}\": \"{fixed}\"."),
            ));
            return trace;
        }
    };

    if immediate == topmost {
        let (latest, minimum_ok) = npm_parent_versions(&client, &topmost, package, &fixed).await;
        trace.parent_latest = latest.clone();
        if let Some(min) = minimum_ok {
            trace.parent_recommended = Some(min);
            trace.resolves = true;
        } else if let Some(lat) = latest {
            trace.parent_recommended = Some(lat);
            trace.note = Some(tr(
                lang,
                &format!("'{topmost}'의 공개 버전에서 '{package}' {fixed}+ 를 확인하지 못했습니다. overrides 고정을 권장합니다."),
                &format!("Could not confirm '{package}' {fixed}+ in any published version of '{topmost}'. Consider pinning via overrides."),
            ));
        }
    } else {
        if let Some(doc) = registry_doc(&client, &topmost).await {
            if let Some(lat) = doc
                .get("dist-tags")
                .and_then(|t| t.get("latest"))
                .and_then(|x| x.as_str())
            {
                trace.parent_latest = Some(lat.to_string());
                trace.parent_recommended = Some(lat.to_string());
            }
        }
        trace.note = Some(tr(
            lang,
            &format!("최상단 '{topmost}'가 '{immediate}'를 거쳐 끌어옵니다. '{topmost}'를 최신으로 올리거나, package.json overrides에 '{package}': \"{fixed}\" 를 추가하세요."),
            &format!("Top-level '{topmost}' pulls this in via '{immediate}'. Update '{topmost}' to latest, or add to package.json overrides: \"{package}\": \"{fixed}\"."),
        ));
    }

    if trace.parent_recommended.is_none() {
        trace.note = Some(tr(
            lang,
            &format!("package.json overrides에 '{package}': \"{fixed}\" 를 추가하세요."),
            &format!("Add to package.json overrides: \"{package}\": \"{fixed}\"."),
        ));
    }

    trace
}
