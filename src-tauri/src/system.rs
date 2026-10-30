use serde::Serialize;
use sysinfo::Disks;

#[derive(Debug, Clone, Serialize)]
pub struct DriveInfo {
    pub mount: String,
    pub label: String,
    pub total: u64,
    pub free: u64,
    pub removable: bool,
    pub fs: String,
    pub used_percent: f64,
}

pub fn list_drives() -> Vec<DriveInfo> {
    let disks = Disks::new_with_refreshed_list();
    let mut out: Vec<DriveInfo> = disks
        .iter()
        .map(|d| {
            let total = d.total_space();
            let free = d.available_space();
            let used = total.saturating_sub(free);
            DriveInfo {
                mount: d.mount_point().to_string_lossy().to_string(),
                label: d.name().to_string_lossy().to_string(),
                total,
                free,
                removable: d.is_removable(),
                fs: d.file_system().to_string_lossy().to_string(),
                used_percent: if total > 0 {
                    used as f64 / total as f64 * 100.0
                } else {
                    0.0
                },
            }
        })
        .collect();
    out.sort_by(|a, b| a.mount.cmp(&b.mount));
    out
}
