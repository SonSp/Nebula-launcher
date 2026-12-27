use serde::Serialize;
use std::collections::BTreeMap;
use std::io::{Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::path::Path;
use std::time::Duration;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
use windows_sys::Win32::Foundation::{CloseHandle, FALSE, HANDLE};
#[cfg(target_os = "windows")]
use windows_sys::Win32::NetworkManagement::IpHelper::{
    GetExtendedTcpTable, MIB_TCPTABLE_OWNER_PID, TCP_TABLE_OWNER_PID_LISTENER,
};
#[cfg(target_os = "windows")]
use windows_sys::Win32::Networking::WinSock::AF_INET;
#[cfg(target_os = "windows")]
use windows_sys::Win32::Security::{
    DuplicateTokenEx, SecurityImpersonation, TokenPrimary, TOKEN_ALL_ACCESS, TOKEN_DUPLICATE,
    TOKEN_QUERY,
};
#[cfg(target_os = "windows")]
use windows_sys::Win32::System::Environment::{CreateEnvironmentBlock, DestroyEnvironmentBlock};
#[cfg(target_os = "windows")]
use windows_sys::Win32::System::JobObjects::{
    AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
    SetInformationJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
    JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
};
#[cfg(target_os = "windows")]
use windows_sys::Win32::System::Threading::{
    CreateProcessWithTokenW, OpenProcess, OpenProcessToken, QueryFullProcessImageNameW,
    TerminateProcess, CREATE_UNICODE_ENVIRONMENT, PROCESS_QUERY_LIMITED_INFORMATION,
    PROCESS_TERMINATE, PROCESS_INFORMATION, STARTUPINFOW,
};
#[cfg(target_os = "windows")]
use windows_sys::Win32::UI::WindowsAndMessaging::{GetShellWindow, GetWindowThreadProcessId};

pub const GAME_BYPASS_DOMAINS: [&str; 4] = [
    "*.yostar.cn",
    "*.stargazer-games.com",
    "*.yostarplat.com",
    "*.stellasora.global",
];

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PortInfo {
    pub port: u16,
    pub listening: bool,
    pub pid: Option<u32>,
    pub process_name: Option<String>,
    pub conflict: bool,
    pub healthy: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemProxyInfo {
    pub enabled: bool,
    pub server: String,
    pub override_ok: bool,
    pub override_raw: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkOverview {
    pub http: PortInfo,
    pub db: PortInfo,
    pub system_proxy: SystemProxyInfo,
    pub cert_trusted: Option<bool>,
    pub external_game_pid: Option<u32>,
}

pub struct JobObject {
    #[cfg(target_os = "windows")]
    handle: HANDLE,
}

unsafe impl Send for JobObject {}
unsafe impl Sync for JobObject {}

impl JobObject {
    pub fn new() -> Self {
        #[cfg(target_os = "windows")]
        unsafe {
            let handle = CreateJobObjectW(std::ptr::null(), std::ptr::null());
            if !handle.is_null() {
                let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
                info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
                SetInformationJobObject(
                    handle,
                    JobObjectExtendedLimitInformation,
                    &info as *const _ as *const std::ffi::c_void,
                    std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
                );
            }
            Self { handle }
        }
        #[cfg(not(target_os = "windows"))]
        Self {}
    }

    pub fn assign_pid(&self, pid: u32) {
        #[cfg(target_os = "windows")]
        unsafe {
            if self.handle.is_null() {
                return;
            }
            let proc_handle = OpenProcess(0x0001 | 0x0100, FALSE, pid); // TERMINATE | SET_QUOTA
            if !proc_handle.is_null() {
                AssignProcessToJobObject(self.handle, proc_handle);
                CloseHandle(proc_handle);
            }
        }
    }

    /// Clears JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE so child services remain running
    /// when the launcher exits intentionally in "keep running" mode.
    pub fn detach_on_exit(&self) {
        #[cfg(target_os = "windows")]
        unsafe {
            if self.handle.is_null() {
                return;
            }
            let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
            info.BasicLimitInformation.LimitFlags = 0;
            SetInformationJobObject(
                self.handle,
                JobObjectExtendedLimitInformation,
                &info as *const _ as *const std::ffi::c_void,
                std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
            );
        }
    }
}

impl Drop for JobObject {
    fn drop(&mut self) {
        #[cfg(target_os = "windows")]
        unsafe {
            if !self.handle.is_null() {
                CloseHandle(self.handle);
            }
        }
    }
}

#[cfg(target_os = "windows")]
fn to_wide_null(s: &str) -> Vec<u16> {
    use std::os::windows::ffi::OsStrExt;
    std::ffi::OsStr::new(s).encode_wide().chain(Some(0)).collect()
}

#[cfg(target_os = "windows")]
fn process_name_for_pid(pid: u32) -> Option<String> {
    unsafe {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid);
        if handle.is_null() {
            return None;
        }
        let mut buf = vec![0u16; 1024];
        let mut len = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(handle, 0, buf.as_mut_ptr(), &mut len);
        CloseHandle(handle);
        if ok == 0 || len == 0 {
            return None;
        }
        let path_str = String::from_utf16_lossy(&buf[..len as usize]);
        Path::new(&path_str)
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
    }
}

#[cfg(target_os = "windows")]
fn list_tcp_listeners() -> BTreeMap<u16, u32> {
    let mut map = BTreeMap::new();
    unsafe {
        let mut size: u32 = 0;
        let _ = GetExtendedTcpTable(
            std::ptr::null_mut(),
            &mut size,
            FALSE,
            AF_INET as u32,
            TCP_TABLE_OWNER_PID_LISTENER,
            0,
        );
        if size == 0 {
            return map;
        }
        let mut buf = vec![0u8; size as usize + 1024];
        size = buf.len() as u32;
        let ret = GetExtendedTcpTable(
            buf.as_mut_ptr() as *mut std::ffi::c_void,
            &mut size,
            FALSE,
            AF_INET as u32,
            TCP_TABLE_OWNER_PID_LISTENER,
            0,
        );
        if ret != 0 {
            return map;
        }
        let table = &*(buf.as_ptr() as *const MIB_TCPTABLE_OWNER_PID);
        let count = table.dwNumEntries as usize;
        let rows_ptr = table.table.as_ptr();
        for i in 0..count {
            let row = &*rows_ptr.add(i);
            let port = u16::from_be((row.dwLocalPort & 0xFFFF) as u16);
            map.entry(port).or_insert(row.dwOwningPid);
        }
    }
    map
}

pub fn probe_http_serverlist(port: u16) -> bool {
    let addr = SocketAddr::from(([127, 0, 0, 1], port));
    let Ok(mut stream) = TcpStream::connect_timeout(&addr, Duration::from_millis(350)) else {
        return false;
    };
    let _ = stream.set_read_timeout(Some(Duration::from_millis(450)));
    let _ = stream.set_write_timeout(Some(Duration::from_millis(350)));
    let req = format!(
        "GET /meta/serverlist.html HTTP/1.0\r\nHost: 127.0.0.1:{}\r\nConnection: close\r\n\r\n",
        port
    );
    if stream.write_all(req.as_bytes()).is_err() {
        return false;
    }
    let mut buf = [0u8; 64];
    let n = stream.read(&mut buf).unwrap_or(0);
    if n == 0 {
        return false;
    }
    let head = String::from_utf8_lossy(&buf[..n]);
    head.starts_with("HTTP/1.") && (head.contains(" 200 ") || head.contains(" 204 ") || head.contains(" 30"))
}

pub fn read_system_proxy_info() -> SystemProxyInfo {
    let mut cmd = std::process::Command::new("reg");
    cmd.args([
        "query",
        r"HKCU\Software\Microsoft\Windows\CurrentVersion\Internet Settings",
    ]);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(0x0800_0000);
    let Ok(out) = cmd.output() else {
        return SystemProxyInfo {
            enabled: false,
            server: String::new(),
            override_ok: false,
            override_raw: String::new(),
        };
    };
    let text = String::from_utf8_lossy(&out.stdout);
    let mut enabled = false;
    let mut server = String::new();
    let mut override_raw = String::new();

    for line in text.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with("ProxyEnable") {
            if let Some(idx) = trimmed.find("REG_DWORD") {
                let val = trimmed[idx + "REG_DWORD".len()..].trim();
                enabled = val.ends_with("1") || val == "0x1";
            }
        } else if trimmed.starts_with("ProxyServer") {
            if let Some(idx) = trimmed.find("REG_SZ") {
                server = trimmed[idx + "REG_SZ".len()..].trim().to_string();
            }
        } else if trimmed.starts_with("ProxyOverride") {
            if let Some(idx) = trimmed.find("REG_SZ") {
                override_raw = trimmed[idx + "REG_SZ".len()..].trim().to_string();
            }
        }
    }

    let lower = override_raw.to_lowercase();
    let override_ok = GAME_BYPASS_DOMAINS
        .iter()
        .all(|d| lower.contains(&d.to_lowercase()));

    SystemProxyInfo {
        enabled,
        server,
        override_ok,
        override_raw,
    }
}

pub fn find_running_process_pid(exe_name: &str) -> Option<u32> {
    let mut cmd = std::process::Command::new("tasklist");
    cmd.args(["/FI", &format!("IMAGENAME eq {}", exe_name), "/FO", "CSV", "/NH"]);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(0x0800_0000);
    let out = cmd.output().ok()?;
    let text = String::from_utf8_lossy(&out.stdout);
    for line in text.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with('"') {
            let cols: Vec<&str> = trimmed.split("\",\"").collect();
            if cols.len() >= 2 {
                let name = cols[0].trim_start_matches('"');
                if name.eq_ignore_ascii_case(exe_name) {
                    if let Ok(pid) = cols[1].trim_end_matches('"').parse::<u32>() {
                        return Some(pid);
                    }
                }
            }
        }
    }
    None
}

pub fn inspect_network(
    http_port: u16,
    db_port: u16,
    server_pid: Option<u32>,
    game_exe_name: &str,
    cert_trusted: Option<bool>,
) -> NetworkOverview {
    #[cfg(target_os = "windows")]
    let listeners = list_tcp_listeners();
    #[cfg(not(target_os = "windows"))]
    let listeners: BTreeMap<u16, u32> = BTreeMap::new();

    let build_info = |port: u16, check_conflict: bool, check_health: bool| -> PortInfo {
        let pid = listeners.get(&port).copied();
        #[cfg(target_os = "windows")]
        let process_name = pid.and_then(process_name_for_pid);
        #[cfg(not(target_os = "windows"))]
        let process_name: Option<String> = None;

        let conflict = if check_conflict {
            match (pid, server_pid) {
                (Some(owner), Some(expected)) => owner != expected,
                (Some(_), None) => true,
                _ => false,
            }
        } else {
            false
        };

        let healthy = if check_health && pid.is_some() {
            probe_http_serverlist(port)
        } else {
            pid.is_some()
        };

        PortInfo {
            port,
            listening: pid.is_some(),
            pid,
            process_name,
            conflict,
            healthy,
        }
    };

    let system_proxy = read_system_proxy_info();
    let external_game_pid = find_running_process_pid(game_exe_name);

    NetworkOverview {
        http: build_info(http_port, true, true),
        db: build_info(db_port, true, false),
        system_proxy,
        cert_trusted,
        external_game_pid,
    }
}

pub fn open_external_url(url: &str) -> Result<(), String> {
    if !url.starts_with("https://") {
        return Err("仅允许打开 HTTPS 链接".to_string());
    }
    #[cfg(target_os = "windows")]
    {
        let mut cmd = std::process::Command::new("cmd");
        cmd.args(["/C", "start", "", url]);
        cmd.creation_flags(0x0800_0000);
        cmd.spawn().map_err(|e| format!("打开链接失败: {}", e))?;
    }
    Ok(())
}

pub fn kill_process_by_pid(pid: u32) -> Result<(), String> {
    if pid == 0 {
        return Err("无效的 PID".to_string());
    }
    #[cfg(target_os = "windows")]
    unsafe {
        let handle = OpenProcess(PROCESS_TERMINATE, FALSE, pid);
        if handle.is_null() {
            return Err(format!("无法打开进程 {}（可能已退出或权限不足）", pid));
        }
        let ok = TerminateProcess(handle, 1);
        CloseHandle(handle);
        if ok == 0 {
            return Err(format!("结束进程 {} 失败", pid));
        }
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    Err("仅支持 Windows".to_string())
}

/// Builds a case-insensitively sorted UTF-16 environment block combining existing
/// variables with overrides (used by CreateProcessWithTokenW).
#[cfg(target_os = "windows")]
fn build_env_block(base_ptr: *mut std::ffi::c_void, overrides: &[(&str, &str)]) -> Vec<u16> {
    let mut vars: BTreeMap<String, (String, String)> = BTreeMap::new();

    if !base_ptr.is_null() {
        unsafe {
            let mut ptr = base_ptr as *const u16;
            loop {
                if *ptr == 0 {
                    break;
                }
                let mut len = 0usize;
                while *ptr.add(len) != 0 {
                    len += 1;
                }
                let entry = String::from_utf16_lossy(std::slice::from_raw_parts(ptr, len));
                if let Some(eq) = entry.find('=') {
                    if eq > 0 {
                        let k = entry[..eq].to_string();
                        let v = entry[eq + 1..].to_string();
                        vars.insert(k.to_lowercase(), (k, v));
                    }
                }
                ptr = ptr.add(len + 1);
            }
        }
    } else {
        for (k, v) in std::env::vars() {
            vars.insert(k.to_lowercase(), (k, v));
        }
    }

    for (k, v) in overrides {
        vars.insert(k.to_lowercase(), ((*k).to_string(), (*v).to_string()));
    }

    let mut block: Vec<u16> = Vec::new();
    for (_, (k, v)) in vars {
        let entry = format!("{}={}", k, v);
        use std::os::windows::ffi::OsStrExt;
        block.extend(std::ffi::OsStr::new(&entry).encode_wide());
        block.push(0);
    }
    block.push(0);
    block
}

/// Spawns a GUI executable de-elevated using Explorer's desktop shell token so
/// the game client does not inherit Administrator privileges from the launcher.
pub fn spawn_de_elevated(
    exe: &Path,
    work_dir: &Path,
    extra_env: &[(&str, &str)],
) -> Result<(u32, bool), String> {
    #[cfg(target_os = "windows")]
    unsafe {
        let shell_hwnd = GetShellWindow();
        if !shell_hwnd.is_null() {
            let mut shell_pid: u32 = 0;
            GetWindowThreadProcessId(shell_hwnd, &mut shell_pid);
            if shell_pid != 0 {
                let shell_proc = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, shell_pid);
                if !shell_proc.is_null() {
                    let mut shell_token: HANDLE = std::ptr::null_mut();
                    let got_token = OpenProcessToken(shell_proc, TOKEN_DUPLICATE | TOKEN_QUERY, &mut shell_token);
                    CloseHandle(shell_proc);

                    if got_token != 0 && !shell_token.is_null() {
                        let mut primary_token: HANDLE = std::ptr::null_mut();
                        let dup_ok = DuplicateTokenEx(
                            shell_token,
                            TOKEN_ALL_ACCESS,
                            std::ptr::null(),
                            SecurityImpersonation,
                            TokenPrimary,
                            &mut primary_token,
                        );
                        CloseHandle(shell_token);

                        if dup_ok != 0 && !primary_token.is_null() {
                            let mut base_env: *mut std::ffi::c_void = std::ptr::null_mut();
                            let _ = CreateEnvironmentBlock(&mut base_env, primary_token, FALSE);
                            let env_block = build_env_block(base_env, extra_env);
                            if !base_env.is_null() {
                                DestroyEnvironmentBlock(base_env);
                            }

                            let exe_w = to_wide_null(&exe.to_string_lossy());
                            let mut cmd_w = to_wide_null(&format!("\"{}\"", exe.to_string_lossy()));
                            let cwd_w = to_wide_null(&work_dir.to_string_lossy());
                            let mut si: STARTUPINFOW = std::mem::zeroed();
                            si.cb = std::mem::size_of::<STARTUPINFOW>() as u32;
                            let mut pi: PROCESS_INFORMATION = std::mem::zeroed();

                            let created = CreateProcessWithTokenW(
                                primary_token,
                                0,
                                exe_w.as_ptr(),
                                cmd_w.as_mut_ptr(),
                                CREATE_UNICODE_ENVIRONMENT,
                                env_block.as_ptr() as *const std::ffi::c_void,
                                cwd_w.as_ptr(),
                                &si,
                                &mut pi,
                            );
                            CloseHandle(primary_token);

                            if created != 0 {
                                let pid = pi.dwProcessId;
                                CloseHandle(pi.hThread);
                                CloseHandle(pi.hProcess);
                                return Ok((pid, true));
                            }
                        }
                    }
                }
            }
        }
    }

    // Fallback: direct spawn with NO_PROXY environment variables
    let mut cmd = std::process::Command::new(exe);
    cmd.current_dir(work_dir);
    for (k, v) in extra_env {
        cmd.env(k, v);
    }
    let child = cmd.spawn().map_err(|e| format!("启动游戏失败: {}", e))?;
    Ok((child.id(), false))
}
