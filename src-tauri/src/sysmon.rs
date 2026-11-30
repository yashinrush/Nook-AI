//! System monitor: CPU, memory, GPU, network and system-drive usage.
//!
//! Nothing runs in the background. The frontend calls `system_stats` about
//! once a second only while a monitor view is on screen; rates (CPU %,
//! network speed) are computed against the previous call.

use std::sync::Mutex;
use windows::core::w;
use windows::Win32::Foundation::FILETIME;
use windows::Win32::NetworkManagement::IpHelper::{FreeMibTable, GetIfTable2, MIB_IF_TABLE2};
use windows::Win32::NetworkManagement::Ndis::IfOperStatusUp;
use windows::Win32::Storage::FileSystem::GetDiskFreeSpaceExW;
use windows::Win32::System::Performance::{
    PdhAddEnglishCounterW, PdhCollectQueryData, PdhGetFormattedCounterArrayW, PdhOpenQueryW, PDH_FMT_COUNTERVALUE_ITEM_W,
    PDH_FMT_DOUBLE, PDH_MORE_DATA,
};
use windows::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};
use windows::Win32::System::Threading::GetSystemTimes;

#[derive(serde::Serialize, Default, Clone)]
pub struct SystemStats {
    /// 0-100, None on the first call (needs two samples).
    pub cpu: Option<f64>,
    pub mem_used: u64,
    pub mem_total: u64,
    /// Busiest GPU engine, 0-100. None if the counter is unavailable.
    pub gpu: Option<f64>,
    /// Bytes per second since the previous call.
    pub net_down: Option<f64>,
    pub net_up: Option<f64>,
    pub disk_used: u64,
    pub disk_total: u64,
}

struct Prev {
    at: std::time::Instant,
    idle: u64,
    total: u64,
    rx: u64,
    tx: u64,
}

struct Gpu {
    query: isize,
    counter: isize,
}

static PREV: Mutex<Option<Prev>> = Mutex::new(None);
static GPU: Mutex<Option<Option<Gpu>>> = Mutex::new(None);

fn ft(t: FILETIME) -> u64 {
    ((t.dwHighDateTime as u64) << 32) | t.dwLowDateTime as u64
}

fn cpu_times() -> Option<(u64, u64)> {
    let (mut idle, mut kernel, mut user) = (FILETIME::default(), FILETIME::default(), FILETIME::default());
    unsafe { GetSystemTimes(Some(&mut idle), Some(&mut kernel), Some(&mut user)).ok()? };
    // Kernel time includes idle time.
    Some((ft(idle), ft(kernel) + ft(user)))
}

/// Total bytes in/out across physical, connected interfaces.
fn net_bytes() -> Option<(u64, u64)> {
    unsafe {
        let mut table: *mut MIB_IF_TABLE2 = std::ptr::null_mut();
        if GetIfTable2(&mut table).is_err() || table.is_null() {
            return None;
        }
        let rows = std::slice::from_raw_parts((*table).Table.as_ptr(), (*table).NumEntries as usize);
        let (mut rx, mut tx) = (0u64, 0u64);
        for row in rows {
            // Skip loopback/virtual filters: only hardware interfaces that are up.
            if row.OperStatus == IfOperStatusUp && row.InterfaceAndOperStatusFlags._bitfield & 1 != 0 {
                rx += row.InOctets;
                tx += row.OutOctets;
            }
        }
        FreeMibTable(table as *const _);
        Some((rx, tx))
    }
}

fn memory() -> (u64, u64) {
    let mut m = MEMORYSTATUSEX { dwLength: std::mem::size_of::<MEMORYSTATUSEX>() as u32, ..Default::default() };
    if unsafe { GlobalMemoryStatusEx(&mut m) }.is_ok() {
        (m.ullTotalPhys - m.ullAvailPhys, m.ullTotalPhys)
    } else {
        (0, 0)
    }
}

fn system_drive() -> (u64, u64) {
    let (mut free, mut total) = (0u64, 0u64);
    let root: Vec<u16> = format!("{}\\", std::env::var("SystemDrive").unwrap_or_else(|_| "C:".into()))
        .encode_utf16()
        .chain(Some(0))
        .collect();
    unsafe {
        let _ = GetDiskFreeSpaceExW(windows::core::PCWSTR(root.as_ptr()), None, Some(&mut total), Some(&mut free));
    }
    (total.saturating_sub(free), total)
}

fn open_gpu_query() -> Option<Gpu> {
    unsafe {
        let mut query = Default::default();
        if PdhOpenQueryW(None, 0, &mut query) != 0 {
            return None;
        }
        let mut counter = Default::default();
        if PdhAddEnglishCounterW(query, w!("\\GPU Engine(*)\\Utilization Percentage"), 0, &mut counter) != 0 {
            return None;
        }
        let _ = PdhCollectQueryData(query);
        Some(Gpu { query: query.0 as isize, counter: counter.0 as isize })
    }
}

/// Utilization of the busiest engine type (3D, video decode, copy...), summed
/// across processes, which is how Task Manager's headline GPU number works.
fn gpu_usage() -> Option<f64> {
    let mut slot = GPU.lock().ok()?;
    let gpu = slot.get_or_insert_with(open_gpu_query).as_ref()?;
    unsafe {
        use windows::Win32::System::Performance::{PDH_HCOUNTER, PDH_HQUERY};
        let query = PDH_HQUERY(gpu.query as *mut _);
        let counter = PDH_HCOUNTER(gpu.counter as *mut _);
        if PdhCollectQueryData(query) != 0 {
            return None;
        }
        let (mut size, mut count) = (0u32, 0u32);
        if PdhGetFormattedCounterArrayW(counter, PDH_FMT_DOUBLE, &mut size, &mut count, None) != PDH_MORE_DATA {
            return None;
        }
        let mut buf = vec![0u8; size as usize];
        let items = buf.as_mut_ptr() as *mut PDH_FMT_COUNTERVALUE_ITEM_W;
        if PdhGetFormattedCounterArrayW(counter, PDH_FMT_DOUBLE, &mut size, &mut count, Some(items)) != 0 {
            return None;
        }
        let mut by_engine: std::collections::HashMap<String, f64> = std::collections::HashMap::new();
        for item in std::slice::from_raw_parts(items, count as usize) {
            let name = item.szName.to_string().unwrap_or_default();
            // Instance names end in "..._engtype_3D"; group by engine type.
            let engine = name.rsplit("engtype_").next().unwrap_or("").to_string();
            *by_engine.entry(engine).or_default() += item.FmtValue.Anonymous.doubleValue;
        }
        by_engine.values().cloned().fold(None, |m: Option<f64>, v| Some(m.map_or(v, |m| m.max(v)))).map(|v| v.min(100.0))
    }
}

#[tauri::command]
pub async fn system_stats() -> SystemStats {
    tauri::async_runtime::spawn_blocking(|| {
        let mut stats = SystemStats::default();
        (stats.mem_used, stats.mem_total) = memory();
        (stats.disk_used, stats.disk_total) = system_drive();
        stats.gpu = gpu_usage();

        let now = std::time::Instant::now();
        let (idle, total) = cpu_times().unwrap_or_default();
        let (rx, tx) = net_bytes().unwrap_or_default();
        if let Ok(mut prev) = PREV.lock() {
            if let Some(p) = prev.as_ref() {
                let dt = now.duration_since(p.at).as_secs_f64();
                let d_total = total.saturating_sub(p.total);
                if d_total > 0 {
                    let busy = d_total.saturating_sub(idle.saturating_sub(p.idle));
                    stats.cpu = Some((busy as f64 / d_total as f64 * 100.0).clamp(0.0, 100.0));
                }
                if dt > 0.05 {
                    stats.net_down = Some(rx.saturating_sub(p.rx) as f64 / dt);
                    stats.net_up = Some(tx.saturating_sub(p.tx) as f64 / dt);
                }
            }
            *prev = Some(Prev { at: now, idle, total, rx, tx });
        }
        stats
    })
    .await
    .unwrap_or_default()
}
