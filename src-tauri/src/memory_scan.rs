#[cfg(target_os = "linux")]
use std::fs;
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};

const NEEDLE: &[u8] = b"?accountId=";
const NONCE_PREFIX: &[u8] = b"&nonce=";
const SESSION_PREFIX: &[u8] = b"&sessionId=";
const SESSION_SEARCH_RANGE: usize = 200;
const CHUNK: u64 = 65536;
const OVERLAP: usize = 256;

pub(crate) struct MemRegion {
    pub(crate) start: u64,
    pub(crate) end: u64,
}

/// Caches the anonymous memory region where the auth string was last found.
/// Warframe typically reuses the same heap buffer for API URL construction,
/// so a cached region is likely to contain the active auth token on the next
/// periodic fetch - avoids a full region walk on the common path.
static AUTH_LOCATION: Mutex<Option<MemRegion>> = Mutex::new(None);

/// The game only keeps its API URL (with the auth query) in memory for a few
/// seconds around each server request, but the nonce in it stays valid for
/// the whole game session. So once found, the auth string is kept here (in
/// memory only, never written to disk) and reused until the API rejects it.
static AUTH_CACHE: Mutex<Option<String>> = Mutex::new(None);
static SEARCHING: AtomicBool = AtomicBool::new(false);
static CANCEL_SEARCH: AtomicBool = AtomicBool::new(false);

/// Memory that is not resident has to come back from the page file when it
/// is read, which is far slower than reading RAM. Used for estimates only.
const PAGED_BYTES_PER_SEC: f64 = 20.0 * 1024.0 * 1024.0;

pub fn cached_auth() -> Option<String> {
    AUTH_CACHE.lock().ok().and_then(|c| c.clone())
}

pub fn set_cached_auth(auth: Option<String>) {
    if let Ok(mut c) = AUTH_CACHE.lock() {
        *c = auth;
    }
}

/// Which part of the game's memory a search reads.
/// `Active`: only pages the game is using right now (resident in RAM). The
/// auth URL is written just before each server request, so it is always in
/// active memory, and reading active pages never forces the game's swapped
/// out memory back into RAM.
/// `Full`: every private readable page. Slow and heavy; only used for the
/// very first sync on a PC (first pass only).
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum ScanMode {
    Active,
    Full,
}

impl ScanMode {
    pub fn parse(s: &str) -> Self {
        if s.eq_ignore_ascii_case("full") { ScanMode::Full } else { ScanMode::Active }
    }
}

/// The ranges a pass in `mode` would read, sorted by address.
fn plan_scan(pid: u32, mode: ScanMode) -> Option<Vec<MemRegion>> {
    let regions = readable_anonymous_regions(pid)?;
    if mode == ScanMode::Full {
        return Some(regions);
    }
    #[cfg(target_os = "windows")]
    {
        match resident_ranges(pid) {
            Some(resident) => Some(intersect_ranges(&regions, &resident)),
            None => Some(regions),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        Some(regions)
    }
}

fn total_bytes(ranges: &[MemRegion]) -> u64 {
    ranges.iter().map(|r| r.end - r.start).sum()
}

/// Both inputs sorted and non-overlapping.
#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
fn intersect_ranges(a: &[MemRegion], b: &[MemRegion]) -> Vec<MemRegion> {
    let (mut i, mut j) = (0, 0);
    let mut out = Vec::new();
    while i < a.len() && j < b.len() {
        let start = a[i].start.max(b[j].start);
        let end = a[i].end.min(b[j].end);
        if start < end {
            out.push(MemRegion { start, end });
        }
        if a[i].end < b[j].end { i += 1; } else { j += 1; }
    }
    out
}

#[derive(serde::Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ScanEstimate {
    pub game_running: bool,
    pub active_bytes: u64,
    pub full_bytes: u64,
    pub active_secs: f64,
    pub full_secs: f64,
    pub bytes_per_sec: f64,
}

/// Size up both kinds of search and time a short read of active memory on
/// this PC, so the UI can say how long a pass will take.
pub fn estimate_search(known_bytes_per_sec: Option<f64>) -> ScanEstimate {
    let empty = ScanEstimate {
        game_running: false, active_bytes: 0, full_bytes: 0,
        active_secs: 0.0, full_secs: 0.0, bytes_per_sec: 0.0,
    };
    let Some(pid) = crate::log_scanner::get_warframe_pid() else { return empty };
    let full = plan_scan(pid, ScanMode::Full).unwrap_or_default();
    let active = plan_scan(pid, ScanMode::Active).unwrap_or_default();
    let full_bytes = total_bytes(&full);
    let active_bytes = total_bytes(&active);

    // Speed: what a real pass measured on this PC last time, else a quick
    // benchmark over a sample spread across the whole active set (the first
    // regions alone read faster than the fragmented rest).
    let speed = match known_bytes_per_sec {
        Some(s) if s > 1.0 => s,
        _ => {
            const SAMPLE: u64 = 128 * 1024 * 1024;
            let step = (active.len() / 512).max(1);
            let mut sample = Vec::new();
            let mut taken = 0u64;
            for r in active.iter().step_by(step) {
                if taken >= SAMPLE { break; }
                let end = r.end.min(r.start + (4 * 1024 * 1024));
                sample.push(MemRegion { start: r.start, end });
                taken += end - r.start;
            }
            let t = std::time::Instant::now();
            let never = AtomicBool::new(false);
            let (_, read) = scan_ranges(pid, &sample, &never);
            let secs = t.elapsed().as_secs_f64().max(0.001);
            // Measured on a small sample; real passes run a bit slower.
            if read > 0 { read as f64 / secs * 0.6 } else { 500.0 * 1024.0 * 1024.0 }
        }
    };

    let paged = full_bytes.saturating_sub(active_bytes) as f64;
    ScanEstimate {
        game_running: true,
        active_bytes,
        full_bytes,
        active_secs: active_bytes as f64 / speed,
        full_secs: active_bytes as f64 / speed + paged / PAGED_BYTES_PER_SEC,
        bytes_per_sec: speed,
    }
}

#[derive(serde::Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct SearchProgress {
    pass: u32,
    mode: &'static str,
    elapsed_ms: u64,
    pass_ms: u64,
    bytes: u64,
}

#[derive(serde::Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct SearchEnded {
    found: bool,
    reason: &'static str,
}

pub fn is_searching() -> bool {
    SEARCHING.load(Ordering::SeqCst)
}

pub fn cancel_search() {
    CANCEL_SEARCH.store(true, Ordering::SeqCst);
}

/// Search the game's memory for the auth query, pass after pass, until it is
/// found, the user cancels, the game closes or `max_secs` runs out. Runs only
/// when the user asks (or on the very first launch), on a low-priority
/// background thread. `Full` mode reads everything on the first pass only;
/// later passes read active memory, which is where a fresh URL appears.
/// Emits `auth-search-progress` after each pass, then `inventory-auth-found`
/// or `auth-search-ended`.
pub fn start_search(app: tauri::AppHandle, mode: ScanMode, max_secs: u64) -> Result<(), String> {
    use tauri::Emitter;
    if cached_auth().is_some() {
        let _ = app.emit("inventory-auth-found", ());
        return Ok(());
    }
    if SEARCHING.swap(true, Ordering::SeqCst) {
        return Err("A search is already running".into());
    }
    CANCEL_SEARCH.store(false, Ordering::SeqCst);
    std::thread::spawn(move || {
        set_background_priority(true);
        let started = std::time::Instant::now();
        let mut pass = 0u32;
        let reason: &'static str = loop {
            if CANCEL_SEARCH.load(Ordering::SeqCst) { break "cancelled"; }
            if started.elapsed().as_secs() >= max_secs { break "timeout"; }
            let Some(pid) = crate::log_scanner::get_warframe_pid() else { break "game_closed"; };
            let pass_mode = if pass == 0 { mode } else { ScanMode::Active };
            let t = std::time::Instant::now();

            // Fast path: the region where the auth turned up last time.
            let mut found = AUTH_LOCATION.lock().ok()
                .and_then(|c| c.as_ref().map(|r| MemRegion { start: r.start, end: r.end }))
                .and_then(|r| scan_single_region(pid, &r));
            let mut bytes = 0;
            if found.is_none() {
                if let Some(ranges) = plan_scan(pid, pass_mode) {
                    let (f, read) = scan_ranges(pid, &ranges, &CANCEL_SEARCH);
                    found = f;
                    bytes = read;
                }
            }
            pass += 1;
            let pass_ms = t.elapsed().as_millis() as u64;
            elog!("[AUTH_SEARCH] pass {} ({:?}) read {} MB in {} ms, found={}",
                pass, pass_mode, bytes / (1024 * 1024), pass_ms, found.is_some());
            let _ = app.emit("auth-search-progress", SearchProgress {
                pass,
                mode: if pass_mode == ScanMode::Full { "full" } else { "active" },
                elapsed_ms: started.elapsed().as_millis() as u64,
                pass_ms,
                bytes,
            });
            if let Some(auth) = found {
                set_cached_auth(Some(auth));
                let _ = app.emit("inventory-auth-found", ());
                break "found";
            }
            // Rest at least as long as the pass took (1.5-5 s), so the search
            // never uses more than about half of one core.
            let rest_ticks = (pass_ms.clamp(1500, 5000) / 100) as usize;
            for _ in 0..rest_ticks {
                if CANCEL_SEARCH.load(Ordering::SeqCst) { break; }
                std::thread::sleep(std::time::Duration::from_millis(100));
            }
        };
        set_background_priority(false);
        SEARCHING.store(false, Ordering::SeqCst);
        if reason != "found" {
            let _ = app.emit("auth-search-ended", SearchEnded { found: false, reason });
        } else {
            let _ = app.emit("auth-search-ended", SearchEnded { found: true, reason });
        }
    });
    Ok(())
}

/// Read every range once (one process handle for the whole pass). Returns the
/// auth if found and how many bytes were read. Stops early on `cancel`.
fn scan_ranges(pid: u32, ranges: &[MemRegion], cancel: &AtomicBool) -> (Option<String>, u64) {
    #[cfg(target_os = "windows")]
    {
        let Some(handle) = win::open_for_read(pid) else { return (None, 0) };
        let mut buf = vec![0u8; CHUNK as usize];
        let stride = CHUNK - OVERLAP as u64;
        let mut read_total = 0u64;
        for region in ranges {
            if cancel.load(Ordering::Relaxed) { break; }
            let total = region.end - region.start;
            let mut offset = 0u64;
            while offset < total {
                let want = (total - offset).min(CHUNK) as usize;
                let got = win::read(handle, region.start + offset, &mut buf[..want]);
                if got == 0 { break; }
                read_total += got as u64;
                if let Some(auth) = scan_chunk_for_auth(&buf, got) {
                    if let Ok(mut c) = AUTH_LOCATION.lock() {
                        *c = Some(MemRegion { start: region.start, end: region.end });
                    }
                    win::close(handle);
                    return (Some(auth), read_total);
                }
                if got < want { break; }
                offset += stride;
            }
        }
        win::close(handle);
        (None, read_total)
    }
    #[cfg(target_os = "linux")]
    {
        let Ok(mem_file) = fs::File::open(format!("/proc/{pid}/mem")) else { return (None, 0) };
        for region in ranges {
            if cancel.load(Ordering::Relaxed) { break; }
            if let Some(auth) = scan_region_linux(&mem_file, region) {
                if let Ok(mut c) = AUTH_LOCATION.lock() {
                    *c = Some(MemRegion { start: region.start, end: region.end });
                }
                return (Some(auth), total_bytes(ranges));
            }
        }
        (None, total_bytes(ranges))
    }
    #[cfg(not(any(target_os = "linux", target_os = "windows")))]
    {
        let _ = (pid, ranges, cancel);
        (None, 0)
    }
}

fn set_background_priority(on: bool) {
    #[cfg(target_os = "windows")]
    {
        win::set_background(on);
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = on;
    }
}

/// Pages of the game that are in RAM right now, merged into address ranges.
#[cfg(target_os = "windows")]
fn resident_ranges(pid: u32) -> Option<Vec<MemRegion>> {
    let mut pages = win::working_set_pages(pid)?;
    pages.sort_unstable();
    let mut out: Vec<MemRegion> = Vec::new();
    for p in pages {
        match out.last_mut() {
            Some(last) if last.end == p => last.end = p + 4096,
            Some(last) if last.end > p => {}
            _ => out.push(MemRegion { start: p, end: p + 4096 }),
        }
    }
    Some(out)
}

#[cfg(target_os = "windows")]
mod win {
    type HANDLE = *mut std::ffi::c_void;
    const PROCESS_QUERY_INFORMATION: u32 = 0x0400;
    const PROCESS_VM_READ: u32 = 0x0010;
    const ERROR_BAD_LENGTH: u32 = 24;
    const THREAD_MODE_BACKGROUND_BEGIN: i32 = 0x0001_0000;
    const THREAD_MODE_BACKGROUND_END: i32 = 0x0002_0000;

    extern "system" {
        fn OpenProcess(access: u32, inherit: i32, pid: u32) -> HANDLE;
        fn CloseHandle(h: HANDLE) -> i32;
        fn ReadProcessMemory(h: HANDLE, addr: *const std::ffi::c_void, buf: *mut std::ffi::c_void, size: usize, read: *mut usize) -> i32;
        fn K32QueryWorkingSet(h: HANDLE, buf: *mut std::ffi::c_void, size: u32) -> i32;
        fn GetLastError() -> u32;
        fn GetCurrentThread() -> HANDLE;
        fn SetThreadPriority(h: HANDLE, priority: i32) -> i32;
    }

    pub(super) fn open_for_read(pid: u32) -> Option<HANDLE> {
        let h = unsafe { OpenProcess(PROCESS_VM_READ, 0, pid) };
        if h.is_null() { None } else { Some(h) }
    }

    pub(super) fn close(h: HANDLE) {
        unsafe { CloseHandle(h); }
    }

    /// Bytes read (0 on failure).
    pub(super) fn read(h: HANDLE, addr: u64, buf: &mut [u8]) -> usize {
        let mut got = 0usize;
        let ok = unsafe {
            ReadProcessMemory(h, addr as *const _, buf.as_mut_ptr() as *mut _, buf.len(), &mut got)
        };
        if ok == 0 { 0 } else { got }
    }

    pub(super) fn set_background(on: bool) {
        let mode = if on { THREAD_MODE_BACKGROUND_BEGIN } else { THREAD_MODE_BACKGROUND_END };
        unsafe { SetThreadPriority(GetCurrentThread(), mode); }
    }

    /// Base addresses of the private pages in the process's working set.
    pub(super) fn working_set_pages(pid: u32) -> Option<Vec<u64>> {
        let h = unsafe { OpenProcess(PROCESS_QUERY_INFORMATION | PROCESS_VM_READ, 0, pid) };
        if h.is_null() { return None; }
        // Layout: [NumberOfEntries, entry, entry, ...], one usize each.
        let mut cap: usize = 1 << 18;
        let result = loop {
            let mut buf = vec![0usize; cap + 1];
            let bytes = (buf.len() * std::mem::size_of::<usize>()) as u32;
            let ok = unsafe { K32QueryWorkingSet(h, buf.as_mut_ptr() as *mut _, bytes) };
            if ok != 0 {
                let n = buf[0].min(cap);
                let pages = buf[1..=n]
                    .iter()
                    .filter(|&&e| e & 0x100 == 0) // skip shared pages
                    .map(|&e| (e as u64) & !0xFFF)
                    .collect::<Vec<u64>>();
                break Some(pages);
            }
            let err = unsafe { GetLastError() };
            if err != ERROR_BAD_LENGTH || cap >= (1 << 26) {
                break None;
            }
            cap = (buf[0].max(cap) as f64 * 1.25) as usize + 4096;
        };
        unsafe { CloseHandle(h); }
        result
    }
}

/// Quick one-region scan used by the auth location cache fast path.
fn scan_single_region(pid: u32, region: &MemRegion) -> Option<String> {
    #[cfg(target_os = "linux")]
    {
        let mem_file = fs::File::open(format!("/proc/{pid}/mem")).ok()?;
        scan_region_linux(&mem_file, region)
    }
    #[cfg(target_os = "windows")]
    {
        scan_region_windows(pid, region)
    }
    #[cfg(not(any(target_os = "linux", target_os = "windows")))]
    { let _ = (pid, region); None }
}

// ── Shared chunk scanning logic ─────────────────────────────────────────────
// Both platforms call scan_chunk_for_auth with the raw bytes read from a chunk,
// avoiding duplication of the pattern-matching and extraction logic.

fn scan_chunk_for_auth(buf: &[u8], search_end: usize) -> Option<String> {
    let hay = &buf[..search_end];
    for i in memchr::memmem::find_iter(hay, NEEDLE) {
        let acct_start = i + NEEDLE.len();
        let acct_end = acct_start + 24;
        if acct_end > search_end {
            continue;
        }
        if !buf[acct_start..acct_end].iter().all(|&b| b.is_ascii_hexdigit()) {
            continue;
        }
        let account_id = match std::str::from_utf8(&buf[acct_start..acct_end]) {
            Ok(s) => s,
            Err(_) => continue,
        };

        let remaining = &buf[acct_end..search_end];
        let nonce_pos = match remaining.windows(NONCE_PREFIX.len()).position(|w| w == NONCE_PREFIX) {
            Some(p) => p,
            None => continue,
        };
        let nonce_start = acct_end + nonce_pos + NONCE_PREFIX.len();
        let nonce_end = nonce_start
            + remaining[nonce_pos + NONCE_PREFIX.len()..]
                .iter()
                .position(|&b| !b.is_ascii_alphanumeric())
                .unwrap_or(0);
        let nonce = match std::str::from_utf8(&buf[nonce_start..nonce_end]) {
            Ok(s) => s,
            Err(_) => continue,
        };
        if nonce.is_empty() {
            continue;
        }

        let mut auth = format!("?accountId={account_id}&nonce={nonce}");

        let session_search_end = (nonce_end + SESSION_SEARCH_RANGE).min(search_end);
        let session_region = &buf[nonce_end..session_search_end];
        if let Some(sess_pos) = session_region.windows(SESSION_PREFIX.len()).position(|w| w == SESSION_PREFIX) {
            let sess_start = nonce_end + sess_pos + SESSION_PREFIX.len();
            let sess_end = sess_start
                + session_region[sess_pos + SESSION_PREFIX.len()..]
                    .iter()
                    .position(|&b| !b.is_ascii_hexdigit())
                    .unwrap_or(0);
            if sess_end > sess_start {
                if let Ok(session_id) = std::str::from_utf8(&buf[sess_start..sess_end]) {
                    if !session_id.is_empty() {
                        auth.push_str("&sessionId=");
                        auth.push_str(session_id);
                    }
                }
            }
        }

        return Some(auth);
    }
    None
}

// ── Linux: /proc/<pid>/maps + /proc/<pid>/mem ───────────────────────────────

#[cfg(target_os = "linux")]
pub(crate) fn readable_anonymous_regions(pid: u32) -> Option<Vec<MemRegion>> {
    let maps = fs::read_to_string(format!("/proc/{pid}/maps")).ok()?;
    let mut regions = Vec::new();
    for line in maps.lines() {
        let mut cols = line.split_whitespace();
        let range = cols.next()?;
        let perms = cols.next()?;
        if !perms.starts_with('r') {
            continue;
        }
        let _ = (cols.next(), cols.next(), cols.next());
        let path = cols.next().unwrap_or("");
        let is_anon = path.is_empty() || path.starts_with('[');
        let is_writable = perms.contains('w');
        if !is_anon && !is_writable {
            continue;
        }
        let (s, e) = range.split_once('-')?;
        let start = u64::from_str_radix(s, 16).ok()?;
        let end = u64::from_str_radix(e, 16).ok()?;
        regions.push(MemRegion { start, end });
    }
    Some(regions)
}

#[cfg(target_os = "linux")]
fn scan_region_linux(mem_file: &fs::File, region: &MemRegion) -> Option<String> {
    use std::os::unix::fs::FileExt;

    let total = (region.end - region.start) as usize;
    let mut buf = vec![0u8; CHUNK as usize];
    let stride = CHUNK - OVERLAP as u64;
    let mut offset = 0u64;

    while offset < total as u64 {
        let want = (total as u64 - offset).min(CHUNK) as usize;
        if mem_file.read_at(&mut buf[..want], region.start + offset).ok()? < want {
            break;
        }
        if let Some(auth) = scan_chunk_for_auth(&buf, want) {
            return Some(auth);
        }
        if want < CHUNK as usize {
            break;
        }
        offset += stride;
    }

    None
}

// ── Windows: VirtualQueryEx + ReadProcessMemory ─────────────────────────────

#[cfg(target_os = "windows")]
pub(crate) fn readable_anonymous_regions(pid: u32) -> Option<Vec<MemRegion>> {
    type HANDLE = *mut std::ffi::c_void;
    type BOOL = i32;
    type DWORD = u32;
    type LPCVOID = *const std::ffi::c_void;
    type SizeT = usize;

    const PROCESS_QUERY_INFORMATION: DWORD = 0x0400;
    const PROCESS_VM_READ: DWORD = 0x0010;
    const MEM_COMMIT: DWORD = 0x1000;
    const MEM_PRIVATE: DWORD = 0x20000;
    const PAGE_READONLY: DWORD = 0x02;
    const PAGE_READWRITE: DWORD = 0x04;
    const PAGE_EXECUTE_READ: DWORD = 0x20;
    const PAGE_EXECUTE_READWRITE: DWORD = 0x40;

    #[repr(C)]
    struct MEMORY_BASIC_INFORMATION {
        base_address: LPCVOID,
        allocation_base: LPCVOID,
        allocation_protect: DWORD,
        region_size: SizeT,
        state: DWORD,
        protect: DWORD,
        type_: DWORD,
    }

    extern "system" {
        fn OpenProcess(dwDesiredAccess: DWORD, bInheritHandle: BOOL, dwProcessId: DWORD) -> HANDLE;
        fn VirtualQueryEx(hProcess: HANDLE, lpAddress: LPCVOID, lpBuffer: *mut MEMORY_BASIC_INFORMATION, dwLength: SizeT) -> SizeT;
        fn CloseHandle(hObject: HANDLE) -> BOOL;
    }

    let handle = unsafe { OpenProcess(PROCESS_QUERY_INFORMATION | PROCESS_VM_READ, 0, pid) };
    if handle.is_null() {
        return None;
    }

    let mut regions = Vec::new();
    let mut address: u64 = 0;
    loop {
        let mut mbi = MEMORY_BASIC_INFORMATION {
            base_address: std::ptr::null(),
            allocation_base: std::ptr::null(),
            allocation_protect: 0,
            region_size: 0,
            state: 0,
            protect: 0,
            type_: 0,
        };
        let ret = unsafe {
            VirtualQueryEx(
                handle,
                address as LPCVOID,
                &mut mbi,
                std::mem::size_of::<MEMORY_BASIC_INFORMATION>(),
            )
        };
        if ret == 0 {
            break;
        }
        if mbi.region_size > 0 {
            let is_readable = (mbi.protect
                & (PAGE_READONLY | PAGE_READWRITE | PAGE_EXECUTE_READ | PAGE_EXECUTE_READWRITE))
                != 0;
            let is_anon = mbi.type_ == MEM_PRIVATE;
            if is_readable && is_anon && mbi.state == MEM_COMMIT {
                regions.push(MemRegion {
                    start: address,
                    end: address + mbi.region_size as u64,
                });
            }
            address += mbi.region_size as u64;
        } else {
            break;
        }
    }

    unsafe { CloseHandle(handle); }
    if regions.is_empty() { None } else { Some(regions) }
}

#[cfg(target_os = "windows")]
fn scan_region_windows(pid: u32, region: &MemRegion) -> Option<String> {
    type HANDLE = *mut std::ffi::c_void;
    type BOOL = i32;
    type DWORD = u32;
    type LPCVOID = *const std::ffi::c_void;
    type LPVOID = *mut std::ffi::c_void;
    type SizeT = usize;
    type LpsizeT = *mut usize;

    const PROCESS_VM_READ: DWORD = 0x0010;

    extern "system" {
        fn OpenProcess(dwDesiredAccess: DWORD, bInheritHandle: BOOL, dwProcessId: DWORD) -> HANDLE;
        fn ReadProcessMemory(
            hProcess: HANDLE,
            lpBaseAddress: LPCVOID,
            lpBuffer: LPVOID,
            nSize: SizeT,
            lpNumberOfBytesRead: LpsizeT,
        ) -> BOOL;
        fn CloseHandle(hObject: HANDLE) -> BOOL;
    }

    let handle = unsafe { OpenProcess(PROCESS_VM_READ, 0, pid) };
    if handle.is_null() {
        return None;
    }

    let total = (region.end - region.start) as usize;
    let mut buf = vec![0u8; CHUNK as usize];
    let stride = CHUNK - OVERLAP as u64;
    let mut offset = 0u64;

    while offset < total as u64 {
        let want = (total as u64 - offset).min(CHUNK) as usize;
        let mut bytes_read: SizeT = 0;
        let ok = unsafe {
            ReadProcessMemory(
                handle,
                (region.start + offset) as LPCVOID,
                buf.as_mut_ptr() as LPVOID,
                want,
                &mut bytes_read as LpsizeT,
            )
        };
        if ok == 0 || bytes_read == 0 {
            break;
        }
        if let Some(auth) = scan_chunk_for_auth(&buf, bytes_read) {
            unsafe { CloseHandle(handle); }
            return Some(auth);
        }
        if bytes_read < CHUNK as usize {
            break;
        }
        offset += stride;
    }

    unsafe { CloseHandle(handle); }
    None
}

/// Score a buffer slice for EE.log-like content: lines starting with a
/// timestamp and containing known log channel tags.
fn ee_log_score(buf: &[u8]) -> usize {
    buf.split(|&b| b == b'\n')
        .filter(|l| l.len() > 12 && l[0].is_ascii_digit())
        .filter(|l| {
            let s = std::str::from_utf8(l).unwrap_or("");
            s.contains("EE [Info]: ")
                || s.contains("Sys [Info]: ")
                || s.contains("Script [Info]: ")
                || s.contains("Net [Info]: ")
                || s.contains("Game [Info]: ")
        })
        .count()
}

/// One-shot discovery: scan all anonymous readable regions for EE.log ring
/// buffer content.  Returns the VA + size of the best-scoring candidate,
/// or None if no region scores above the threshold.
///
/// `buffer_size` is set to the full discovered region size (capped at 1MB
/// as a safety ceiling  -  real ring buffer allocations are typically
/// 128 KB - 512 KB).  This matters because the delta-diff cycle reads
/// exactly `buffer_size` bytes every poll; if the read window is smaller
/// than the actual ring buffer, log lines written outside the window are
/// invisible until the write cursor wraps around, producing the "hella
/// delayed" riven overlay symptom.
pub fn discover_ring_buffer(pid: u32) -> Option<(u64, usize)> {
    const MIN_LOG_SCORE: usize = 3;
    const SCORE_OVERLAP: u64 = 256;
    const MAX_READ_SIZE: usize = 1024 * 1024;

    // The game writes to its log all the time, so the log buffer is always in
    // active memory: score only active pages (never pulls swapped-out game
    // memory back into RAM), but size the read by the whole region.
    let full_regions = readable_anonymous_regions(pid)?;
    let regions = plan_scan(pid, ScanMode::Active).unwrap_or_default();

    #[cfg(target_os = "linux")]
    {
        use std::os::unix::fs::FileExt;
        let mem_file = fs::File::open(format!("/proc/{pid}/mem")).ok()?;
        let mut best_score: usize = 0;
        let mut best_va: u64 = 0;
        let mut best_end: u64 = 0;
        let mut buf = vec![0u8; CHUNK as usize];
        let stride = CHUNK - SCORE_OVERLAP;

        for region in &regions {
            let total = region.end - region.start;
            let mut offset = 0u64;
            while offset < total {
                let want = (total - offset).min(CHUNK) as usize;
                if mem_file.read_at(&mut buf[..want], region.start + offset).is_err() {
                    break;
                }
                let score = ee_log_score(&buf[..want]);
                if score > best_score {
                    best_score = score;
                    best_va = region.start + offset;
                    best_end = region.end;
                }
                if want < CHUNK as usize {
                    break;
                }
                offset += stride;
            }
        }

        if best_score < MIN_LOG_SCORE {
            return None;
        }
        let read_size = (best_end.saturating_sub(best_va)).min(MAX_READ_SIZE as u64) as usize;
        Some((best_va, read_size))
    }

    #[cfg(target_os = "windows")]
    {
        type HANDLE = *mut std::ffi::c_void;
        type BOOL = i32;
        type DWORD = u32;
        type LPCVOID = *const std::ffi::c_void;
        type LPVOID = *mut std::ffi::c_void;
        type SizeT = usize;
        type LpsizeT = *mut usize;

        const PROCESS_VM_READ: DWORD = 0x0010;

        extern "system" {
            fn OpenProcess(dwDesiredAccess: DWORD, bInheritHandle: BOOL, dwProcessId: DWORD) -> HANDLE;
            fn ReadProcessMemory(
                hProcess: HANDLE,
                lpBaseAddress: LPCVOID,
                lpBuffer: LPVOID,
                nSize: SizeT,
                lpNumberOfBytesRead: LpsizeT,
            ) -> BOOL;
            fn CloseHandle(hObject: HANDLE) -> BOOL;
        }

        let handle = unsafe { OpenProcess(PROCESS_VM_READ, 0, pid) };
        if handle.is_null() {
            return None;
        }

        let mut best_score: usize = 0;
        let mut best_va: u64 = 0;
        let mut best_end: u64 = 0;
        let mut buf = vec![0u8; CHUNK as usize];
        let stride = CHUNK - SCORE_OVERLAP;

        for region in &regions {
            let total = region.end - region.start;
            let mut offset = 0u64;
            while offset < total {
                let want = (total - offset).min(CHUNK) as usize;
                let mut bytes_read: SizeT = 0;
                let ok = unsafe {
                    ReadProcessMemory(
                        handle,
                        (region.start + offset) as LPCVOID,
                        buf.as_mut_ptr() as LPVOID,
                        want,
                        &mut bytes_read as LpsizeT,
                    )
                };
                if ok == 0 || bytes_read == 0 {
                    break;
                }
                let score = ee_log_score(&buf[..bytes_read]);
                if score > best_score {
                    best_score = score;
                    best_va = region.start + offset;
                    best_end = region.end;
                }
                if bytes_read < CHUNK as usize {
                    break;
                }
                offset += stride;
            }
        }

        unsafe { CloseHandle(handle); }
        if best_score < MIN_LOG_SCORE {
            return None;
        }
        let best_end = full_regions.iter()
            .find(|r| r.start <= best_va && best_va < r.end)
            .map(|r| r.end)
            .unwrap_or(best_end);
        let read_size = (best_end.saturating_sub(best_va)).min(MAX_READ_SIZE as u64) as usize;
        Some((best_va, read_size))
    }

    #[cfg(not(any(target_os = "linux", target_os = "windows")))]
    { let _ = (regions, full_regions); None }
}

// ── macOS ───────────────────────────────────────────────────────────────────

#[cfg(target_os = "macos")]
pub(crate) fn readable_anonymous_regions(pid: u32) -> Option<Vec<MemRegion>> {
    let _ = pid;
    None
}
