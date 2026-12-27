use crate::config::{self, LauncherConfig};
use crate::saves;
use crate::win_proc::{self, JobObject, NetworkOverview};
use chrono::Local;
use serde::Serialize;
use std::collections::VecDeque;
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

const MAX_LOG_LINES: usize = 2000;
const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const NO_PROXY_LIST: &str = "*.yostar.cn,*.stargazer-games.com,*.yostarplat.com,*.stellasora.global,127.0.0.1,localhost";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LogEntry {
    pub id: u64,
    pub channel: String, // "server" | "proxy"
    pub level: String,   // "info" | "warn" | "error" | "gm" | "system"
    pub timestamp: String,
    pub text: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModuleStatus {
    pub running: bool,
    pub ready: bool,
    pub pid: Option<u32>,
    pub uptime_secs: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeStatus {
    pub server: ModuleStatus,
    pub proxy: ModuleStatus,
    pub game: ModuleStatus,
    pub network: NetworkOverview,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LaunchProgress {
    pub step: String,
    pub message: String,
    pub done: bool,
    pub error: Option<String>,
}

struct ManagedProcess {
    child: Child,
    stdin: Option<ChildStdin>,
    pid: u32,
    started_at: Instant,
    ready: bool,
}

pub struct ProcessManager {
    pub config: LauncherConfig,
    server: Option<ManagedProcess>,
    proxy: Option<ManagedProcess>,
    game_pid: Option<u32>,
    server_logs: VecDeque<LogEntry>,
    proxy_logs: VecDeque<LogEntry>,
    next_log_id: u64,
    cert_trusted: Option<bool>,
    job: JobObject,
}

impl ProcessManager {
    pub fn new(config: LauncherConfig) -> Self {
        Self {
            config,
            server: None,
            proxy: None,
            game_pid: None,
            server_logs: VecDeque::with_capacity(MAX_LOG_LINES),
            proxy_logs: VecDeque::with_capacity(MAX_LOG_LINES),
            next_log_id: 1,
            cert_trusted: None,
            job: JobObject::new(),
        }
    }

    pub fn refresh_exited(&mut self) {
        if let Some(ref mut proc) = self.server {
            if let Ok(Some(_)) = proc.child.try_wait() {
                self.server = None;
            }
        }
        if let Some(ref mut proc) = self.proxy {
            if let Ok(Some(_)) = proc.child.try_wait() {
                self.proxy = None;
            }
        }
    }

    pub fn is_server_running(&mut self) -> bool {
        self.refresh_exited();
        self.server.is_some()
    }

    pub fn is_proxy_running(&mut self) -> bool {
        self.refresh_exited();
        self.proxy.is_some()
    }

    pub fn detach_on_exit(&self) {
        self.job.detach_on_exit();
    }

    pub fn get_logs(&self, channel: &str) -> Vec<LogEntry> {
        match channel {
            "proxy" => self.proxy_logs.iter().cloned().collect(),
            _ => self.server_logs.iter().cloned().collect(),
        }
    }

    pub fn clear_logs(&mut self, channel: &str) {
        match channel {
            "proxy" => self.proxy_logs.clear(),
            "all" => {
                self.server_logs.clear();
                self.proxy_logs.clear();
            }
            _ => self.server_logs.clear(),
        }
    }

    pub fn push_log(&mut self, app: Option<&AppHandle>, channel: &str, level: &str, text: String) {
        let id = self.next_log_id;
        self.next_log_id += 1;
        let entry = LogEntry {
            id,
            channel: channel.to_string(),
            level: level.to_string(),
            timestamp: Local::now().format("%H:%M:%S").to_string(),
            text,
        };
        let buf = if channel == "proxy" {
            &mut self.proxy_logs
        } else {
            &mut self.server_logs
        };
        if buf.len() >= MAX_LOG_LINES {
            buf.pop_front();
        }
        buf.push_back(entry.clone());
        if let Some(handle) = app {
            let _ = handle.emit("log-line", &entry);
        }
    }
}

pub type SharedState = Arc<Mutex<ProcessManager>>;

/// Collects runtime status without holding the ProcessManager mutex during
/// disk/registry/subprocess/TCP inspection so the UI thread stays responsive.
pub fn collect_status(state: &SharedState) -> RuntimeStatus {
    let (cfg, server_pid, server_ready, server_uptime, proxy_pid, proxy_ready, proxy_uptime, cert_trusted) = {
        let mut g = state.lock().unwrap();
        g.refresh_exited();
        let (sp, sr, su) = match &g.server {
            Some(p) => (Some(p.pid), p.ready, p.started_at.elapsed().as_secs()),
            None => (None, false, 0),
        };
        let (pp, pr, pu) = match &g.proxy {
            Some(p) => (Some(p.pid), p.ready, p.started_at.elapsed().as_secs()),
            None => (None, false, 0),
        };
        (g.config.clone(), sp, sr, su, pp, pr, pu, g.cert_trusted)
    };

    let (http_port, db_port) = config::read_server_config_from_path(&config::server_config_path(&cfg))
        .map(|c| (c.http_port, c.db_port))
        .unwrap_or((80, 27017));

    let game_exe_name = config::game_exe_filename(&cfg);
    let network = win_proc::inspect_network(
        http_port,
        db_port,
        server_pid,
        &game_exe_name,
        cert_trusted,
    );

    let active_game_pid = network.external_game_pid;
    {
        let mut g = state.lock().unwrap();
        g.game_pid = active_game_pid;
    }

    RuntimeStatus {
        server: ModuleStatus {
            running: server_pid.is_some(),
            ready: server_pid.is_some() && (server_ready || network.http.healthy),
            pid: server_pid,
            uptime_secs: server_uptime,
        },
        proxy: ModuleStatus {
            running: proxy_pid.is_some(),
            ready: proxy_pid.is_some() && proxy_ready,
            pid: proxy_pid,
            uptime_secs: proxy_uptime,
        },
        game: ModuleStatus {
            running: active_game_pid.is_some(),
            ready: active_game_pid.is_some(),
            pid: active_game_pid,
            uptime_secs: 0,
        },
        network,
    }
}

fn classify_log_level(line: &str, is_stderr: bool) -> &'static str {
    let lower = line.to_lowercase();
    if is_stderr
        || lower.contains("exception")
        || lower.contains("error")
        || lower.contains("failed")
        || lower.contains("fatal")
        || lower.contains("severe")
    {
        "error"
    } else if lower.contains("warn") || lower.contains("timeout") {
        "warn"
    } else {
        "info"
    }
}

fn spawn_pipe_reader<R: std::io::Read + Send + 'static>(
    reader: R,
    state: SharedState,
    app: AppHandle,
    channel: &'static str,
    is_stderr: bool,
) {
    std::thread::spawn(move || {
        let buf = BufReader::new(reader);
        for line_res in buf.lines() {
            let Ok(line) = line_res else {
                break;
            };
            let level = classify_log_level(&line, is_stderr);
            let mut guard = state.lock().unwrap();
            if channel == "server"
                && (line.contains("Http Server started on")
                    || line.contains("Nebula is ready")
                    || line.contains("Game Server started"))
            {
                if let Some(ref mut srv) = guard.server {
                    srv.ready = true;
                }
            }
            if channel == "proxy" {
                let lower = line.to_lowercase();
                if line.contains("[Nebula PROXY READY]")
                    || lower.contains("local redirector")
                    || lower.contains("listening")
                {
                    if let Some(ref mut prx) = guard.proxy {
                        prx.ready = true;
                    }
                }
            }
            guard.push_log(Some(&app), channel, level, line);
        }
    });
}

pub fn start_server(app: &AppHandle, state: &SharedState) -> Result<(), String> {
    let cfg = {
        let mut guard = state.lock().unwrap();
        if guard.is_server_running() {
            return Ok(());
        }
        guard.config.clone()
    };

    let server_dir = config::server_dir(&cfg);
    if !server_dir.is_dir() {
        return Err(format!("服务端目录不存在: {}", server_dir.display()));
    }
    if cfg.java_exe.trim().is_empty() || !Path::new(&cfg.java_exe).is_file() {
        return Err("未找到有效的 Java 21 可执行文件，请在「系统设置」中配置".to_string());
    }

    let jar_name = if cfg.server_jar.trim().is_empty() {
        "Nebula.jar"
    } else {
        cfg.server_jar.trim()
    };

    // Apply staged update jar if present (<server_jar>.new -> <server_jar>)
    let staged_new = server_dir.join(format!("{}.new", jar_name));
    let target_jar = server_dir.join(jar_name);
    if staged_new.is_file() {
        if let Err(e) = std::fs::rename(&staged_new, &target_jar) {
            let mut g = state.lock().unwrap();
            g.push_log(
                Some(app),
                "server",
                "warn",
                format!("[Launcher] 应用 {}.new 失败: {}", jar_name, e),
            );
        } else {
            let mut g = state.lock().unwrap();
            g.push_log(
                Some(app),
                "server",
                "system",
                format!("[Launcher] 已应用待更新服务端包: {}.new -> {}", jar_name, jar_name),
            );
        }
    }

    // Rolling auto-backup BEFORE starting Java so database.mv is unlocked and consistent
    if cfg.auto_backup_on_start {
        match saves::create_rolling_auto_backup(&cfg, "start") {
            Ok(Some(meta)) => {
                let mut g = state.lock().unwrap();
                g.push_log(
                    Some(app),
                    "server",
                    "system",
                    format!("[Launcher] 已生成启动前自动备份: {}", meta.name),
                );
            }
            Ok(None) => {}
            Err(e) => {
                let mut g = state.lock().unwrap();
                g.push_log(
                    Some(app),
                    "server",
                    "warn",
                    format!("[Launcher] 启动前自动备份跳过: {}", e),
                );
            }
        }
    }

    let jar_path = server_dir.join(jar_name);
    if !jar_path.is_file() {
        return Err(format!("未找到服务端 JAR: {}", jar_path.display()));
    }

    let mut cmd = Command::new(&cfg.java_exe);
    cmd.arg("-jar")
        .arg(jar_name)
        .current_dir(&server_dir)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let mut child = cmd.spawn().map_err(|e| format!("启动 Nebula 服务端失败: {}", e))?;
    let pid = child.id();
    let stdin = child.stdin.take();
    let stdout = child.stdout.take();
    let stderr = child.stderr.take();

    {
        let mut g = state.lock().unwrap();
        g.job.assign_pid(pid);
        g.server = Some(ManagedProcess {
            child,
            stdin,
            pid,
            started_at: Instant::now(),
            ready: false,
        });
        g.push_log(
            Some(app),
            "server",
            "system",
            format!("[Launcher] 已启动 Nebula 服务端 (PID: {}, JAR: {})", pid, jar_name),
        );
    }

    if let Some(out) = stdout {
        spawn_pipe_reader(out, state.clone(), app.clone(), "server", false);
    }
    if let Some(err) = stderr {
        spawn_pipe_reader(err, state.clone(), app.clone(), "server", true);
    }
    Ok(())
}

pub fn stop_server(app: &AppHandle, state: &SharedState, allow_auto_backup: bool) -> Result<(), String> {
    let (maybe_proc, cfg) = {
        let mut g = state.lock().unwrap();
        g.refresh_exited();
        (g.server.take(), g.config.clone())
    };

    let Some(mut proc) = maybe_proc else {
        return Ok(());
    };

    {
        let mut g = state.lock().unwrap();
        g.push_log(
            Some(app),
            "server",
            "system",
            format!("[Launcher] 正在停止 Nebula 服务端 (PID: {})...", proc.pid),
        );
    }

    // Attempt graceful shutdown via stdin command first
    if let Some(mut stdin) = proc.stdin.take() {
        let _ = stdin.write_all(b"stop\n");
        let _ = stdin.flush();
    }

    let deadline = Instant::now() + Duration::from_millis(2800);
    let mut exited = false;
    while Instant::now() < deadline {
        if let Ok(Some(_)) = proc.child.try_wait() {
            exited = true;
            break;
        }
        std::thread::sleep(Duration::from_millis(120));
    }

    if !exited {
        let _ = proc.child.kill();
        let _ = proc.child.wait();
    }

    {
        let mut g = state.lock().unwrap();
        g.push_log(
            Some(app),
            "server",
            "system",
            "[Launcher] Nebula 服务端已停止。".to_string(),
        );
    }

    if allow_auto_backup && cfg.auto_backup_on_stop {
        match saves::create_rolling_auto_backup(&cfg, "stop") {
            Ok(Some(meta)) => {
                let mut g = state.lock().unwrap();
                g.push_log(
                    Some(app),
                    "server",
                    "system",
                    format!("[Launcher] 已生成停服自动备份: {}", meta.name),
                );
            }
            Ok(None) => {}
            Err(e) => {
                let mut g = state.lock().unwrap();
                g.push_log(
                    Some(app),
                    "server",
                    "warn",
                    format!("[Launcher] 停服自动备份跳过: {}", e),
                );
            }
        }
    }
    Ok(())
}

pub fn send_server_command(app: &AppHandle, state: &SharedState, raw_cmd: &str) -> Result<(), String> {
    let cmd = raw_cmd.trim();
    if cmd.is_empty() {
        return Ok(());
    }
    let mut g = state.lock().unwrap();
    g.refresh_exited();
    let Some(ref mut srv) = g.server else {
        return Err("服务端未运行，无法发送 GM 命令".to_string());
    };
    let Some(ref mut stdin) = srv.stdin else {
        return Err("服务端 stdin 管道不可用".to_string());
    };
    stdin
        .write_all(format!("{}\n", cmd).as_bytes())
        .map_err(|e| format!("发送命令失败: {}", e))?;
    stdin.flush().map_err(|e| format!("刷新管道失败: {}", e))?;
    g.push_log(Some(app), "server", "gm", format!("[GM] > {}", cmd));
    Ok(())
}

fn ensure_cert_and_proxy_override(app: &AppHandle, state: &SharedState, cfg: &LauncherConfig) {
    let cert_path = Path::new(&cfg.mitm_conf_dir).join("mitmproxy-ca-cert.cer");
    if cert_path.is_file() {
        let cert_escaped = cert_path.to_string_lossy().replace('\'', "''");
        let ps_cert = format!(
            "$c = New-Object System.Security.Cryptography.X509Certificates.X509Certificate2('{}'); $tp = $c.Thumbprint; if (Test-Path ('Cert:\\LocalMachine\\Root\\' + $tp)) {{ Write-Output ('OK:' + $tp); exit 0 }} else {{ certutil -addstore -f Root '{}' | Out-Null; if ($LASTEXITCODE -eq 0) {{ Write-Output ('IMPORTED:' + $tp); exit 0 }} else {{ Write-Output ('FAIL:' + $tp); exit 1 }} }}",
            cert_escaped, cert_escaped
        );
        let mut cmd = Command::new("powershell");
        cmd.args(["-NoProfile", "-Command", &ps_cert]);
        #[cfg(target_os = "windows")]
        cmd.creation_flags(CREATE_NO_WINDOW);

        if let Ok(out) = cmd.output() {
            let stdout = String::from_utf8_lossy(&out.stdout).trim().to_string();
            let ok = out.status.success();
            let mut g = state.lock().unwrap();
            g.cert_trusted = Some(ok);
            g.push_log(
                Some(app),
                "proxy",
                if ok { "system" } else { "error" },
                format!("[证书] CA 校验结果: {}", if stdout.is_empty() { "已完成" } else { &stdout }),
            );
        }
    } else {
        let mut g = state.lock().unwrap();
        g.cert_trusted = Some(false);
        g.push_log(
            Some(app),
            "proxy",
            "warn",
            format!("[证书] 未找到 mitmproxy CA 证书: {}", cert_path.display()),
        );
    }

    // Refresh ProxyOverride to bypass game domains past system HTTP proxy
    let ps_override = r#"$reg='HKCU:\Software\Microsoft\Windows\CurrentVersion\Internet Settings'; $add=@('*.yostar.cn','*.stargazer-games.com','*.yostarplat.com','*.stellasora.global'); $cur=(Get-ItemProperty -Path $reg -Name ProxyOverride -ErrorAction SilentlyContinue).ProxyOverride; $parts=@(); if($cur){$parts=$cur -split ';'|Where-Object{$_ -and $_.Trim() -ne ''}|ForEach-Object{$_.Trim()}}; $seen=New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::OrdinalIgnoreCase); $out=New-Object 'System.Collections.Generic.List[string]'; foreach($p in ($parts+$add)){if($seen.Add($p)){$out.Add($p)}}; Set-ItemProperty -Path $reg -Name ProxyOverride -Value ($out -join ';'); Add-Type -TypeDefinition 'using System;using System.Runtime.InteropServices;public class W{[DllImport("wininet.dll")]public static extern bool InternetSetOption(IntPtr h,int o,IntPtr b,int l);}'; [W]::InternetSetOption([IntPtr]::Zero,39,[IntPtr]::Zero,0)|Out-Null; [W]::InternetSetOption([IntPtr]::Zero,37,[IntPtr]::Zero,0)|Out-Null; Write-Output 'OK'"#;
    let mut ov_cmd = Command::new("powershell");
    ov_cmd.args(["-NoProfile", "-Command", ps_override]);
    #[cfg(target_os = "windows")]
    ov_cmd.creation_flags(CREATE_NO_WINDOW);
    if let Ok(out) = ov_cmd.output() {
        let mut g = state.lock().unwrap();
        if out.status.success() {
            g.push_log(
                Some(app),
                "proxy",
                "system",
                "[绕过] 已校验并刷新 ProxyOverride（游戏域名绕过系统代理）。".to_string(),
            );
        } else {
            g.push_log(
                Some(app),
                "proxy",
                "warn",
                "[绕过] ProxyOverride 刷新失败。".to_string(),
            );
        }
    }
}

pub fn start_proxy(app: &AppHandle, state: &SharedState) -> Result<(), String> {
    let cfg = {
        let mut g = state.lock().unwrap();
        if g.is_proxy_running() {
            return Ok(());
        }
        g.config.clone()
    };

    if cfg.mitmdump_exe.trim().is_empty() || !Path::new(&cfg.mitmdump_exe).is_file() {
        return Err("未找到 mitmdump.exe，请在「系统设置」中配置".to_string());
    }
    let script_path = if cfg.proxy_script.trim().is_empty() {
        PathBuf::from(&cfg.project_root).join("proxy").join("proxy.py")
    } else {
        PathBuf::from(&cfg.proxy_script)
    };
    if !script_path.is_file() {
        return Err(format!("未找到代理脚本: {}", script_path.display()));
    }
    let proxy_dir = script_path
        .parent()
        .map(Path::to_path_buf)
        .unwrap_or_else(|| PathBuf::from(&cfg.project_root));

    ensure_cert_and_proxy_override(app, state, &cfg);

    let game_exe_name = config::game_exe_filename(&cfg);
    let mut cmd = Command::new(&cfg.mitmdump_exe);
    cmd.args([
        "-k",
        "--set",
        &format!("confdir={}", cfg.mitm_conf_dir),
        "--mode",
        &format!("local:{}", game_exe_name),
        "--set",
        "stream_large_bodies=3m",
        "--set",
        "block_global=false",
        "-s",
    ])
    .arg(&script_path)
    .current_dir(&proxy_dir)
    .env("PYTHONUNBUFFERED", "1")
    .stdout(Stdio::piped())
    .stderr(Stdio::piped());
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let mut child = cmd.spawn().map_err(|e| format!("启动 mitmdump 失败: {}", e))?;
    let pid = child.id();
    let stdout = child.stdout.take();
    let stderr = child.stderr.take();

    {
        let mut g = state.lock().unwrap();
        g.job.assign_pid(pid);
        g.proxy = Some(ManagedProcess {
            child,
            stdin: None,
            pid,
            started_at: Instant::now(),
            ready: false,
        });
        g.push_log(
            Some(app),
            "proxy",
            "system",
            format!("[Launcher] 已启动 Mitmproxy 代理 (PID: {})", pid),
        );
    }

    if let Some(out) = stdout {
        spawn_pipe_reader(out, state.clone(), app.clone(), "proxy", false);
    }
    if let Some(err) = stderr {
        spawn_pipe_reader(err, state.clone(), app.clone(), "proxy", true);
    }
    Ok(())
}

pub fn stop_proxy(app: &AppHandle, state: &SharedState) -> Result<(), String> {
    let maybe_proc = {
        let mut g = state.lock().unwrap();
        g.refresh_exited();
        g.proxy.take()
    };
    let Some(mut proc) = maybe_proc else {
        return Ok(());
    };
    let _ = proc.child.kill();
    let _ = proc.child.wait();
    let mut g = state.lock().unwrap();
    g.push_log(
        Some(app),
        "proxy",
        "system",
        format!("[Launcher] Mitmproxy 代理已停止 (PID: {})", proc.pid),
    );
    Ok(())
}

pub fn start_game(app: &AppHandle, state: &SharedState) -> Result<u32, String> {
    let cfg = {
        let g = state.lock().unwrap();
        g.config.clone()
    };
    let exe = Path::new(&cfg.game_exe);
    if cfg.game_exe.trim().is_empty() || !exe.is_file() {
        return Err("未找到游戏主程序 xtlr.exe，请在「系统设置」中配置".to_string());
    }
    let work_dir = exe.parent().unwrap_or_else(|| Path::new(&cfg.project_root));

    let (pid, de_elevated) = win_proc::spawn_de_elevated(
        exe,
        work_dir,
        &[("NO_PROXY", NO_PROXY_LIST), ("no_proxy", NO_PROXY_LIST)],
    )?;

    let mut g = state.lock().unwrap();
    g.game_pid = Some(pid);
    g.push_log(
        Some(app),
        "proxy",
        "system",
        format!(
            "[Launcher] 已启动游戏客户端 xtlr.exe (PID: {}, {})",
            pid,
            if de_elevated { "标准权限" } else { "默认权限" }
        ),
    );
    Ok(pid)
}

pub fn stop_game(app: &AppHandle, state: &SharedState) -> Result<(), String> {
    let game_exe_name = {
        let g = state.lock().unwrap();
        config::game_exe_filename(&g.config)
    };
    let pid = win_proc::find_running_process_pid(&game_exe_name);
    let Some(pid) = pid else {
        return Ok(());
    };
    win_proc::kill_process_by_pid(pid)?;
    let mut g = state.lock().unwrap();
    g.game_pid = None;
    g.push_log(
        Some(app),
        "proxy",
        "system",
        format!("[Launcher] 已结束游戏进程 {} (PID: {})", game_exe_name, pid),
    );
    Ok(())
}

pub fn launch_all(app: &AppHandle, state: &SharedState) -> Result<(), String> {
    let emit = |step: &str, message: &str, done: bool, error: Option<String>| {
        let _ = app.emit(
            "launch-progress",
            LaunchProgress {
                step: step.to_string(),
                message: message.to_string(),
                done,
                error,
            },
        );
    };

    // 1. Start Nebula Server
    emit("server", "正在启动 Nebula 服务端...", false, None);
    if let Err(e) = start_server(app, state) {
        emit("server", &e, true, Some(e.clone()));
        return Err(e);
    }

    let (http_port, game_exe_name) = {
        let g = state.lock().unwrap();
        let port = config::read_server_config_from_path(&config::server_config_path(&g.config))
            .map(|c| c.http_port)
            .unwrap_or(80);
        (port, config::game_exe_filename(&g.config))
    };

    // Wait up to 30s until HTTP port responds or ready log appears
    let deadline = Instant::now() + Duration::from_secs(30);
    let mut ready = false;
    while Instant::now() < deadline {
        {
            let mut g = state.lock().unwrap();
            if !g.is_server_running() {
                let err = "Nebula 服务端提前退出，请检查日志".to_string();
                emit("server", &err, true, Some(err.clone()));
                return Err(err);
            }
            if g.server.as_ref().map(|s| s.ready).unwrap_or(false) {
                ready = true;
            }
        }
        if ready || win_proc::probe_http_serverlist(http_port) {
            ready = true;
            break;
        }
        std::thread::sleep(Duration::from_millis(450));
    }

    if !ready {
        let err = format!("等待服务端端口 {} 就绪超时，请查看日志排查", http_port);
        emit("server", &err, true, Some(err.clone()));
        return Err(err);
    }

    // 2. Start Mitmproxy and wait for local redirector readiness
    emit("proxy", "正在校验 CA 证书并启动定向代理...", false, None);
    if let Err(e) = start_proxy(app, state) {
        emit("proxy", &e, true, Some(e.clone()));
        return Err(e);
    }

    let proxy_deadline = Instant::now() + Duration::from_secs(15);
    let mut proxy_ready = false;
    while Instant::now() < proxy_deadline {
        {
            let mut g = state.lock().unwrap();
            if !g.is_proxy_running() {
                let err = "Mitmproxy 代理启动后立即退出，请检查代理日志".to_string();
                emit("proxy", &err, true, Some(err.clone()));
                return Err(err);
            }
            if g.proxy.as_ref().map(|p| p.ready).unwrap_or(false) {
                proxy_ready = true;
                break;
            }
        }
        std::thread::sleep(Duration::from_millis(250));
    }

    if !proxy_ready {
        let mut g = state.lock().unwrap();
        g.push_log(
            Some(app),
            "proxy",
            "warn",
            "[Launcher] 未检测到明确就绪日志，将继续执行稳定延迟后启动游戏。".to_string(),
        );
    }

    let delay_ms = {
        let g = state.lock().unwrap();
        g.config.game_launch_delay_ms.min(15_000)
    };
    if delay_ms > 0 {
        emit(
            "proxy",
            &format!("代理已就绪，等待 {:.1}s 稳定后启动游戏...", delay_ms as f64 / 1000.0),
            false,
            None,
        );
        std::thread::sleep(Duration::from_millis(delay_ms));
    }

    {
        let mut g = state.lock().unwrap();
        if !g.is_proxy_running() {
            let err = "Mitmproxy 代理在稳定等待期间退出，请检查代理日志".to_string();
            emit("proxy", &err, true, Some(err.clone()));
            return Err(err);
        }
    }

    // 3. Launch Game Client (de-elevated with NO_PROXY)
    emit("game", "正在启动游戏客户端...", false, None);
    if win_proc::find_running_process_pid(&game_exe_name).is_none() {
        if let Err(e) = start_game(app, state) {
            emit("game", &e, true, Some(e.clone()));
            return Err(e);
        }
    }

    emit("done", "全部组件已启动就绪！", true, None);
    Ok(())
}

pub fn stop_all(app: &AppHandle, state: &SharedState) -> Result<(), String> {
    let _ = stop_proxy(app, state);
    let _ = stop_server(app, state, true);
    Ok(())
}
