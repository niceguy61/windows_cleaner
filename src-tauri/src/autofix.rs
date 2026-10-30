use crate::lang::tr;
use serde::Serialize;
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use std::process::Command;

#[cfg(windows)]
use std::os::windows::process::CommandExt;
#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Serialize)]
pub struct FixChange {
    pub name: String,
    pub from: String,
    pub to: String,
}

#[derive(Serialize)]
pub struct FixReport {
    pub applied: bool,
    pub ok: bool,
    pub ecosystem: String,
    pub commands: Vec<String>,
    pub summary: String,
    pub changes: Vec<FixChange>,
    pub added: Vec<String>,
    pub removed: Vec<String>,
    pub message: String,
    pub raw: String,
}

fn run(dir: &Path, cmd: &str) -> (bool, String) {
    let mut c = Command::new("cmd");
    c.args(["/C", cmd]).current_dir(dir);
    #[cfg(windows)]
    c.creation_flags(CREATE_NO_WINDOW);
    match c.output() {
        Ok(o) => {
            let mut t = String::from_utf8_lossy(&o.stdout).to_string();
            let e = String::from_utf8_lossy(&o.stderr);
            if !e.trim().is_empty() {
                t.push('\n');
                t.push_str(&e);
            }
            (o.status.success(), t.trim().to_string())
        }
        Err(e) => (false, format!("실행 실패: {e}")),
    }
}

fn command_exists(bin: &str) -> bool {
    let mut c = Command::new("cmd");
    c.args(["/C", &format!("{bin} --version")]);
    #[cfg(windows)]
    c.creation_flags(CREATE_NO_WINDOW);
    c.output().map(|o| o.status.success()).unwrap_or(false)
}

fn clean_spec(v: &str) -> String {
    v.trim_start_matches(['^', '~', '=']).trim().to_string()
}

/// npm: package.json을 수정한다(package-lock이 아니라).
/// 직접 의존성 → 해당 항목 버전업. 전이 의존성 → overrides로 고정.
/// 이후 `npm install`로 lock을 재생성하므로 재설치해도 유지된다.
fn npm_fix_sync(
    dir: &Path,
    pkg: &str,
    fixed: &str,
) -> Result<(Vec<FixChange>, bool, String), String> {
    let pj = dir.join("package.json");
    let text = std::fs::read_to_string(&pj)
        .map_err(|e| format!("package.json을 읽을 수 없습니다: {e}"))?;
    let mut v: Value =
        serde_json::from_str(&text).map_err(|e| format!("package.json 파싱 실패: {e}"))?;

    let mut changes: Vec<FixChange> = Vec::new();
    let mut direct = false;

    for section in ["dependencies", "devDependencies"] {
        if let Some(obj) = v.get_mut(section).and_then(|x| x.as_object_mut()) {
            if let Some(cur) = obj.get(pkg).and_then(|x| x.as_str()).map(String::from) {
                let new_spec = format!("^{}", clean_spec(fixed));
                obj.insert(pkg.to_string(), Value::String(new_spec.clone()));
                changes.push(FixChange {
                    name: format!("{section}.{pkg}"),
                    from: cur,
                    to: new_spec,
                });
                direct = true;
            }
        }
    }

    if !direct {
        let root = v
            .as_object_mut()
            .ok_or_else(|| "package.json 형식 오류".to_string())?;
        let overrides = root.entry("overrides").or_insert_with(|| json!({}));
        let o = overrides
            .as_object_mut()
            .ok_or_else(|| "overrides 형식 오류".to_string())?;
        let from = o
            .get(pkg)
            .and_then(|x| x.as_str())
            .unwrap_or("(없음)")
            .to_string();
        o.insert(pkg.to_string(), Value::String(clean_spec(fixed)));
        changes.push(FixChange {
            name: format!("overrides.{pkg}"),
            from,
            to: clean_spec(fixed),
        });
    }

    let out = serde_json::to_string_pretty(&v).map_err(|e| e.to_string())?;
    std::fs::write(&pj, out).map_err(|e| format!("package.json 쓰기 실패: {e}"))?;

    let (ok, raw) = run(dir, "npm install");
    Ok((changes, direct, raw_with_status(ok, &raw)))
}

fn raw_with_status(ok: bool, raw: &str) -> String {
    if ok {
        raw.to_string()
    } else {
        format!("실패:\n{raw}")
    }
}

struct Plan {
    ecosystem: String,
    commands: Vec<String>,
    snapshot: PathBuf,
}

fn generic_plan(manifest: &Path, lang: &str) -> Result<Plan, String> {
    let fname = manifest
        .file_name()
        .map(|s| s.to_string_lossy().to_lowercase())
        .unwrap_or_default();
    match fname.as_str() {
        "requirements.txt" => {
            if command_exists("pip-audit") {
                Ok(Plan {
                    ecosystem: "PyPI".into(),
                    commands: vec!["pip-audit --fix -r requirements.txt".into()],
                    snapshot: manifest.to_path_buf(),
                })
            } else {
                Err(tr(
                    lang,
                    "pip-audit 미설치: 'pip install pip-audit' 후 재시도",
                    "pip-audit not installed: 'pip install pip-audit' then retry",
                ))
            }
        }
        "poetry.lock" => Ok(Plan {
            ecosystem: "PyPI".into(),
            commands: vec!["poetry update".into()],
            snapshot: manifest.to_path_buf(),
        }),
        "pipfile.lock" => Ok(Plan {
            ecosystem: "PyPI".into(),
            commands: vec!["pipenv update".into()],
            snapshot: manifest.to_path_buf(),
        }),
        "go.mod" => Ok(Plan {
            ecosystem: "Go".into(),
            commands: vec!["go get -u ./...".into(), "go mod tidy".into()],
            snapshot: manifest.to_path_buf(),
        }),
        "cargo.lock" => Ok(Plan {
            ecosystem: "crates.io".into(),
            commands: vec!["cargo update".into()],
            snapshot: manifest.to_path_buf(),
        }),
        _ => Err(tr(
            lang,
            "이 파일 형식은 자동 수정을 지원하지 않습니다.",
            "This file type does not support auto-fix.",
        )),
    }
}

pub async fn fix_dep(
    manifest: &str,
    ecosystem: &str,
    package: &str,
    fixed: Option<String>,
    parent: Option<String>,
    apply: bool,
    lang: &str,
) -> FixReport {
    let mut report = FixReport {
        applied: apply,
        ok: false,
        ecosystem: ecosystem.to_string(),
        commands: Vec::new(),
        summary: String::new(),
        changes: Vec::new(),
        added: Vec::new(),
        removed: Vec::new(),
        message: String::new(),
        raw: String::new(),
    };

    let fixed_ver = match fixed {
        Some(f) if !f.trim().is_empty() => f,
        _ => {
            report.message = tr(
                lang,
                "이 취약점은 수정 버전이 공개되지 않아 자동 패치할 수 없습니다.",
                "This vulnerability has no published fix, so it cannot be auto-patched.",
            );
            return report;
        }
    };

    if !apply {
        report.message = tr(
            lang,
            &format!("'{package}' → {fixed_ver} 로 수정합니다."),
            &format!("Will update '{package}' → {fixed_ver}."),
        );
        return report;
    }

    let manifest_path = PathBuf::from(manifest);
    let dir = manifest_path
        .parent()
        .map(|p| p.to_path_buf())
        .unwrap_or_else(|| PathBuf::from("."));

    if ecosystem == "npm" {
        let dir2 = dir.clone();
        let pkg = package.to_string();
        let fixed2 = fixed_ver.clone();
        match tauri::async_runtime::spawn_blocking(move || npm_fix_sync(&dir2, &pkg, &fixed2))
            .await
        {
            Ok(Ok((changes, direct, raw))) => {
                report.ok = !raw.starts_with("실패:");
                report.commands = vec!["npm install".into()];
                report.changes = changes;
                report.raw = raw;
                let parent_note = parent
                    .filter(|p| p != package)
                    .map(|p| format!(" (상위 '{p}'가 끌어옴)"))
                    .unwrap_or_default();
                report.summary = if direct {
                    tr(
                        lang,
                        &format!("package.json 의존성 '{package}' 버전업"),
                        &format!("Bumped package.json dependency '{package}'"),
                    )
                } else {
                    tr(
                        lang,
                        &format!("package.json overrides에 '{package}' 고정{parent_note}"),
                        &format!("Pinned '{package}' in package.json overrides{parent_note}"),
                    )
                };
                report.message = if report.ok {
                    tr(
                        lang,
                        &format!("package.json을 수정했습니다{parent_note}. 'npm install'로 반영되어 재설치해도 유지됩니다."),
                        &format!("Updated package.json{parent_note}. Applied via 'npm install', so it persists after reinstall."),
                    )
                } else {
                    tr(
                        lang,
                        "package.json은 수정했으나 npm install이 실패했습니다. 로그를 확인하세요.",
                        "package.json was updated but npm install failed. Check the log.",
                    )
                };
            }
            Ok(Err(e)) => report.message = e,
            Err(e) => report.message = e.to_string(),
        }
        return report;
    }

    let plan = match generic_plan(&manifest_path, lang) {
        Ok(p) => p,
        Err(e) => {
            report.message = e;
            return report;
        }
    };
    report.ecosystem = plan.ecosystem.clone();
    report.commands = plan.commands.clone();
    let before = crate::deps::versions_from(&plan.snapshot);

    let commands = plan.commands.clone();
    let dir2 = dir.clone();
    let (ok, raw) =
        match tauri::async_runtime::spawn_blocking(move || {
            let mut all_ok = true;
            let mut out = String::new();
            for c in &commands {
                let (o, t) = run(&dir2, c);
                all_ok &= o;
                out.push_str(&format!("$ {c}\n{t}\n\n"));
            }
            (all_ok, out.trim().to_string())
        })
        .await
        {
            Ok(r) => r,
            Err(e) => {
                report.message = e.to_string();
                return report;
            }
        };

    report.ok = ok;
    report.raw = raw;

    let after = crate::deps::versions_from(&plan.snapshot);
    for (name, ver) in &after {
        match before.get(name) {
            Some(old) if old != ver => report.changes.push(FixChange {
                name: name.clone(),
                from: old.clone(),
                to: ver.clone(),
            }),
            None => report.added.push(format!("{name}@{ver}")),
            _ => {}
        }
    }
    for (name, ver) in &before {
        if !after.contains_key(name) {
            report.removed.push(format!("{name}@{ver}"));
        }
    }
    report.changes.sort_by(|a, b| a.name.cmp(&b.name));

    report.summary = tr(
        lang,
        &format!(
            "변경 {}건 · 추가 {}건 · 제거 {}건",
            report.changes.len(),
            report.added.len(),
            report.removed.len()
        ),
        &format!(
            "{} changed · {} added · {} removed",
            report.changes.len(),
            report.added.len(),
            report.removed.len()
        ),
    );
    report.message = if !ok {
        tr(
            lang,
            "일부 명령이 실패했습니다. 로그를 확인하세요.",
            "Some commands failed. Check the log.",
        )
    } else if report.changes.is_empty() && report.added.is_empty() {
        tr(
            lang,
            "적용된 변경이 없습니다 (이미 최신이거나 수정 불가).",
            "No changes applied (already up to date or not fixable).",
        )
    } else {
        tr(
            lang,
            &format!("{}개 패키지가 업데이트되었습니다.", report.changes.len()),
            &format!("{} packages updated.", report.changes.len()),
        )
    };

    report
}
