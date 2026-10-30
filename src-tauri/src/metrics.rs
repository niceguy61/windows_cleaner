use serde::Serialize;
use std::process::Command;
use std::sync::Mutex;
use sysinfo::System;

#[cfg(windows)]
use std::os::windows::process::CommandExt;
#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

pub struct SysState(pub Mutex<System>);

impl SysState {
    pub fn new() -> Self {
        let mut s = System::new_all();
        s.refresh_cpu_usage();
        SysState(Mutex::new(s))
    }
}

impl Default for SysState {
    fn default() -> Self {
        Self::new()
    }
}

#[derive(Serialize)]
pub struct GpuStat {
    pub name: String,
    pub util: f32,
    pub mem_used: u64,
    pub mem_total: u64,
}

#[derive(Serialize)]
pub struct SystemStats {
    pub cpu_percent: f32,
    pub cpu_count: usize,
    pub mem_used: u64,
    pub mem_total: u64,
    pub swap_used: u64,
    pub swap_total: u64,
    pub gpus: Vec<GpuStat>,
    pub disks: Vec<crate::system::DriveInfo>,
}

pub fn gpus() -> Vec<GpuStat> {
    let mut c = Command::new("nvidia-smi");
    c.args([
        "--query-gpu=name,utilization.gpu,memory.used,memory.total",
        "--format=csv,noheader,nounits",
    ]);
    #[cfg(windows)]
    c.creation_flags(CREATE_NO_WINDOW);

    let out = match c.output() {
        Ok(o) if o.status.success() => o,
        _ => return Vec::new(),
    };
    let text = String::from_utf8_lossy(&out.stdout);
    let mut gpus = Vec::new();
    for line in text.lines() {
        let parts: Vec<&str> = line.split(',').map(|s| s.trim()).collect();
        if parts.len() >= 4 {
            gpus.push(GpuStat {
                name: parts[0].to_string(),
                util: parts[1].parse::<f32>().unwrap_or(0.0),
                mem_used: parts[2].parse::<u64>().unwrap_or(0) * 1024 * 1024,
                mem_total: parts[3].parse::<u64>().unwrap_or(0) * 1024 * 1024,
            });
        }
    }
    gpus
}

pub fn collect(state: &Mutex<System>) -> SystemStats {
    let (cpu_percent, cpu_count, mem_used, mem_total, swap_used, swap_total) = {
        let mut s = state.lock().unwrap();
        s.refresh_cpu_usage();
        s.refresh_memory();
        (
            s.global_cpu_usage(),
            s.cpus().len(),
            s.used_memory(),
            s.total_memory(),
            s.used_swap(),
            s.total_swap(),
        )
    };

    SystemStats {
        cpu_percent,
        cpu_count,
        mem_used,
        mem_total,
        swap_used,
        swap_total,
        gpus: gpus(),
        disks: crate::system::list_drives(),
    }
}
