use std::collections::HashSet;
use winreg::enums::*;
use winreg::RegKey;

#[derive(Debug, Clone)]
pub struct InstalledApp {
    pub name: String,
    pub install_location: Option<String>,
}

fn collect_from(hive: &RegKey, sub: &str, out: &mut Vec<InstalledApp>) {
    if let Ok(key) = hive.open_subkey(sub) {
        for name in key.enum_keys().filter_map(Result::ok) {
            if let Ok(sub_key) = key.open_subkey(&name) {
                let display: Result<String, _> = sub_key.get_value("DisplayName");
                if let Ok(display) = display {
                    if display.trim().is_empty() {
                        continue;
                    }
                    let loc: Result<String, _> = sub_key.get_value("InstallLocation");
                    out.push(InstalledApp {
                        name: display,
                        install_location: loc.ok().filter(|s| !s.trim().is_empty()),
                    });
                }
            }
        }
    }
}

pub fn installed_apps() -> Vec<InstalledApp> {
    let mut apps: Vec<InstalledApp> = Vec::new();
    let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);

    collect_from(
        &hklm,
        r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall",
        &mut apps,
    );
    collect_from(
        &hklm,
        r"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall",
        &mut apps,
    );
    collect_from(
        &hkcu,
        r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall",
        &mut apps,
    );

    apps
}

pub fn normalize(s: &str) -> String {
    s.chars()
        .filter(|c| c.is_alphanumeric())
        .flat_map(|c| c.to_lowercase())
        .collect()
}

pub fn known_name_tokens(apps: &[InstalledApp]) -> HashSet<String> {
    let mut set = HashSet::new();
    for app in apps {
        let n = normalize(&app.name);
        if n.len() >= 3 {
            set.insert(n);
        }
        for token in app.name.split(|c: char| !c.is_alphanumeric()) {
            let t = normalize(token);
            if t.len() >= 4 {
                set.insert(t);
            }
        }
        if let Some(loc) = &app.install_location {
            for token in loc.split(['\\', '/']) {
                let t = normalize(token);
                if t.len() >= 4 {
                    set.insert(t);
                }
            }
        }
    }
    set
}
