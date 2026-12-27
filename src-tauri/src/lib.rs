mod catalog;
mod config;
mod process_mgr;
mod saves;
mod win_proc;

use catalog::GmCatalog;
use config::{LauncherConfig, ServerConfigView};
use process_mgr::{LogEntry, ProcessManager, RuntimeStatus, SharedState};
use saves::{SaveSlotMeta, SavesListResponse};
use std::path::Path;
use std::sync::{Arc, Mutex};
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, State, WindowEvent};

// --- Config commands ---

#[tauri::command]
fn get_launcher_config(state: State<'_, SharedState>) -> LauncherConfig {
    state.lock().unwrap().config.clone()
}

#[tauri::command]
fn save_launcher_config(state: State<'_, SharedState>, cfg: LauncherConfig) -> Result<(), String> {
    config::save_launcher_config(&cfg)?;
    state.lock().unwrap().config = cfg;
    Ok(())
}

#[tauri::command]
async fn auto_detect_launcher_config(existing_root: Option<String>) -> Result<LauncherConfig, String> {
    tauri::async_runtime::spawn_blocking(move || config::auto_detect_config(existing_root.as_deref()))
        .await
        .map_err(|e| format!("任务执行异常: {}", e))
}

#[tauri::command]
async fn read_wallpaper_data_url(path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || config::read_wallpaper_data_url(&path))
        .await
        .map_err(|e| format!("任务执行异常: {}", e))?
}

#[tauri::command]
fn get_server_config(state: State<'_, SharedState>) -> Result<ServerConfigView, String> {
    let cfg = state.lock().unwrap().config.clone();
    config::read_server_config_from_path(&config::server_config_path(&cfg))
}

#[tauri::command]
fn save_server_config(
    app: AppHandle,
    state: State<'_, SharedState>,
    patch: ServerConfigView,
    reload_after: bool,
) -> Result<(), String> {
    let cfg = state.lock().unwrap().config.clone();
    config::write_server_config_to_path(&config::server_config_path(&cfg), &patch)?;
    if reload_after {
        let is_running = state.lock().unwrap().is_server_running();
        if is_running {
            let _ = process_mgr::send_server_command(&app, state.inner(), "!reload");
        }
    }
    Ok(())
}

// --- Process & monitoring commands ---

#[tauri::command]
async fn get_runtime_status(state: State<'_, SharedState>) -> Result<RuntimeStatus, String> {
    let st = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || process_mgr::collect_status(&st))
        .await
        .map_err(|e| format!("任务执行异常: {}", e))
}

#[tauri::command]
fn get_logs(state: State<'_, SharedState>, channel: String) -> Vec<LogEntry> {
    state.lock().unwrap().get_logs(&channel)
}

#[tauri::command]
fn clear_logs(state: State<'_, SharedState>, channel: String) {
    state.lock().unwrap().clear_logs(&channel);
}

#[tauri::command]
fn export_logs(state: State<'_, SharedState>, channel: String, dest_path: String) -> Result<(), String> {
    let logs = state.lock().unwrap().get_logs(&channel);
    let mut out = String::new();
    for entry in logs {
        out.push_str(&format!("[{}][{}] {}\n", entry.timestamp, entry.level.to_uppercase(), entry.text));
    }
    std::fs::write(&dest_path, out).map_err(|e| format!("导出日志失败: {}", e))
}

#[tauri::command]
async fn start_server(app: AppHandle, state: State<'_, SharedState>) -> Result<(), String> {
    let st = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || process_mgr::start_server(&app, &st))
        .await
        .map_err(|e| format!("任务执行异常: {}", e))?
}

#[tauri::command]
async fn stop_server(app: AppHandle, state: State<'_, SharedState>) -> Result<(), String> {
    let st = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || process_mgr::stop_server(&app, &st, true))
        .await
        .map_err(|e| format!("任务执行异常: {}", e))?
}

#[tauri::command]
async fn restart_server(app: AppHandle, state: State<'_, SharedState>) -> Result<(), String> {
    let st = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        process_mgr::stop_server(&app, &st, true)?;
        process_mgr::start_server(&app, &st)
    })
    .await
    .map_err(|e| format!("任务执行异常: {}", e))?
}

#[tauri::command]
async fn get_gm_catalog(state: State<'_, SharedState>, lang: Option<String>) -> Result<GmCatalog, String> {
    let cfg = state.lock().unwrap().config.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let effective = lang
            .as_deref()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or(&cfg.ui_language);
        catalog::load_gm_catalog(&cfg, Some(effective))
    })
    .await
    .map_err(|e| format!("任务执行异常: {}", e))
}

#[tauri::command]
async fn execute_gm_command(
    app: AppHandle,
    state: State<'_, SharedState>,
    command: String,
    backup_before: bool,
) -> Result<Option<SaveSlotMeta>, String> {
    let st = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let (is_running, cfg) = {
            let mut g = st.lock().unwrap();
            (g.is_server_running(), g.config.clone())
        };
        if !is_running {
            return Err("服务端未运行，无法执行 GM 指令".to_string());
        }
        let mut backup_meta = None;
        if backup_before {
            let meta = saves::create_pre_gm_backup(&cfg, &command)?;
            {
                let mut g = st.lock().unwrap();
                g.push_log(
                    Some(&app),
                    "server",
                    "system",
                    format!("[Launcher] 已生成 GM 前存档: {}", meta.name),
                );
            }
            backup_meta = Some(meta);
        }
        process_mgr::send_server_command(&app, &st, &command)?;
        Ok(backup_meta)
    })
    .await
    .map_err(|e| format!("任务执行异常: {}", e))?
}

#[tauri::command]
fn send_server_command(
    app: AppHandle,
    state: State<'_, SharedState>,
    command: String,
) -> Result<(), String> {
    process_mgr::send_server_command(&app, state.inner(), &command)
}

#[tauri::command]
async fn start_proxy(app: AppHandle, state: State<'_, SharedState>) -> Result<(), String> {
    let st = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || process_mgr::start_proxy(&app, &st))
        .await
        .map_err(|e| format!("任务执行异常: {}", e))?
}

#[tauri::command]
async fn stop_proxy(app: AppHandle, state: State<'_, SharedState>) -> Result<(), String> {
    let st = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || process_mgr::stop_proxy(&app, &st))
        .await
        .map_err(|e| format!("任务执行异常: {}", e))?
}

#[tauri::command]
async fn restart_proxy(app: AppHandle, state: State<'_, SharedState>) -> Result<(), String> {
    let st = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        process_mgr::stop_proxy(&app, &st)?;
        process_mgr::start_proxy(&app, &st)
    })
    .await
    .map_err(|e| format!("任务执行异常: {}", e))?
}

#[tauri::command]
async fn start_game(app: AppHandle, state: State<'_, SharedState>) -> Result<u32, String> {
    let st = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || process_mgr::start_game(&app, &st))
        .await
        .map_err(|e| format!("任务执行异常: {}", e))?
}

#[tauri::command]
async fn stop_game(app: AppHandle, state: State<'_, SharedState>) -> Result<(), String> {
    let st = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || process_mgr::stop_game(&app, &st))
        .await
        .map_err(|e| format!("任务执行异常: {}", e))?
}

#[tauri::command]
async fn launch_all(app: AppHandle, state: State<'_, SharedState>) -> Result<(), String> {
    let st = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || process_mgr::launch_all(&app, &st))
        .await
        .map_err(|e| format!("任务执行异常: {}", e))?
}

#[tauri::command]
async fn stop_all(app: AppHandle, state: State<'_, SharedState>) -> Result<(), String> {
    let st = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || process_mgr::stop_all(&app, &st))
        .await
        .map_err(|e| format!("任务执行异常: {}", e))?
}

#[tauri::command]
fn kill_port_process(pid: u32) -> Result<(), String> {
    win_proc::kill_process_by_pid(pid)
}

#[tauri::command]
async fn perform_close_action(
    app: AppHandle,
    state: State<'_, SharedState>,
    action: String,
    remember: bool,
) -> Result<(), String> {
    if remember {
        let mut cfg = state.lock().unwrap().config.clone();
        cfg.close_action = action.clone();
        cfg.close_to_tray = action == "tray";
        config::save_launcher_config(&cfg)?;
        state.lock().unwrap().config = cfg;
    }

    match action.as_str() {
        "tray" => {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.hide();
            }
            Ok(())
        }
        "exit_keep" => {
            state.lock().unwrap().detach_on_exit();
            app.exit(0);
            Ok(())
        }
        _ => {
            let st = state.inner().clone();
            let app_c = app.clone();
            tauri::async_runtime::spawn_blocking(move || {
                let _ = process_mgr::stop_all(&app_c, &st);
            })
            .await
            .map_err(|e| format!("任务执行异常: {}", e))?;
            app.exit(0);
            Ok(())
        }
    }
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    win_proc::open_external_url(&url)
}

#[tauri::command]
fn open_folder(path: String) -> Result<(), String> {
    let p = Path::new(&path);
    if !p.exists() {
        return Err("目录不存在".to_string());
    }
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer")
            .arg(p)
            .spawn()
            .map_err(|e| format!("打开目录失败: {}", e))?;
    }
    Ok(())
}

// --- Save / Load commands ---

#[tauri::command]
async fn list_saves(state: State<'_, SharedState>) -> Result<SavesListResponse, String> {
    let cfg = state.lock().unwrap().config.clone();
    tauri::async_runtime::spawn_blocking(move || saves::list_saves(&cfg))
        .await
        .map_err(|e| format!("任务执行异常: {}", e))?
}

#[tauri::command]
async fn create_save(
    app: AppHandle,
    state: State<'_, SharedState>,
    name: String,
    note: String,
    include_config: bool,
    restart_if_running: bool,
) -> Result<SaveSlotMeta, String> {
    let st = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let (was_running, cfg) = {
            let mut g = st.lock().unwrap();
            (g.is_server_running(), g.config.clone())
        };
        if was_running && !restart_if_running {
            return Err("SERVER_RUNNING".to_string());
        }
        if was_running {
            process_mgr::stop_server(&app, &st, false)?;
        }
        let result = saves::create_save(&cfg, name, note, include_config);
        if was_running {
            let _ = process_mgr::start_server(&app, &st);
        }
        result
    })
    .await
    .map_err(|e| format!("任务执行异常: {}", e))?
}

#[tauri::command]
async fn restore_save(
    app: AppHandle,
    state: State<'_, SharedState>,
    slot_id: String,
    restore_config: bool,
    restart_if_running: bool,
) -> Result<Option<SaveSlotMeta>, String> {
    let st = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let (was_running, cfg) = {
            let mut g = st.lock().unwrap();
            (g.is_server_running(), g.config.clone())
        };
        if was_running && !restart_if_running {
            return Err("SERVER_RUNNING".to_string());
        }
        if was_running {
            process_mgr::stop_server(&app, &st, false)?;
        }
        let result = saves::restore_save(&cfg, &slot_id, restore_config);
        if was_running {
            let _ = process_mgr::start_server(&app, &st);
        }
        result
    })
    .await
    .map_err(|e| format!("任务执行异常: {}", e))?
}

#[tauri::command]
fn rename_save(
    state: State<'_, SharedState>,
    slot_id: String,
    name: String,
    note: String,
) -> Result<SaveSlotMeta, String> {
    let cfg = state.lock().unwrap().config.clone();
    saves::rename_save(&cfg, &slot_id, name, note)
}

#[tauri::command]
fn delete_save(state: State<'_, SharedState>, slot_id: String) -> Result<(), String> {
    let cfg = state.lock().unwrap().config.clone();
    saves::delete_save(&cfg, &slot_id)
}

#[tauri::command]
async fn export_save_zip(
    state: State<'_, SharedState>,
    slot_id: String,
    dest_path: String,
) -> Result<(), String> {
    let cfg = state.lock().unwrap().config.clone();
    tauri::async_runtime::spawn_blocking(move || saves::export_save_zip(&cfg, &slot_id, Path::new(&dest_path)))
        .await
        .map_err(|e| format!("任务执行异常: {}", e))?
}

#[tauri::command]
async fn import_save_zip(state: State<'_, SharedState>, src_path: String) -> Result<SaveSlotMeta, String> {
    let cfg = state.lock().unwrap().config.clone();
    tauri::async_runtime::spawn_blocking(move || saves::import_save_zip(&cfg, Path::new(&src_path)))
        .await
        .map_err(|e| format!("任务执行异常: {}", e))?
}

fn setup_tray(app: &AppHandle, shared: SharedState, ui_lang: &str) -> tauri::Result<()> {
    let (lbl_show, lbl_launch, lbl_stop, lbl_quit, tooltip) = match ui_lang {
        "ja-JP" | "ja_JP" | "ja" => (
            "Nebula Launcher を表示",
            "一括起動",
            "サーバーとプロキシを停止",
            "終了",
            "Nebula Launcher — Stella Sora 管理コンソール",
        ),
        "en-US" | "en_US" | "en" => (
            "Show Nebula Launcher",
            "Launch All",
            "Stop Server & Proxy",
            "Quit",
            "Nebula Launcher — Stella Sora Control Center",
        ),
        _ => (
            "显示 Nebula Launcher",
            "一键启动全部",
            "安全停止服务端与代理",
            "退出程序",
            "Nebula Launcher — 星塔旅人私服控制台",
        ),
    };

    let show_i = MenuItem::with_id(app, "show", lbl_show, true, None::<&str>)?;
    let launch_i = MenuItem::with_id(app, "launch_all", lbl_launch, true, None::<&str>)?;
    let stop_i = MenuItem::with_id(app, "stop_all", lbl_stop, true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let quit_i = MenuItem::with_id(app, "quit", lbl_quit, true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&show_i, &launch_i, &stop_i, &sep, &quit_i])?;

    let mut builder = TrayIconBuilder::new()
        .menu(&menu)
        .tooltip(tooltip)
        .show_menu_on_left_click(false)
        .on_menu_event(move |app, event| {
            let st = shared.clone();
            match event.id.as_ref() {
                "show" => {
                    if let Some(w) = app.get_webview_window("main") {
                        let _ = w.show();
                        let _ = w.unminimize();
                        let _ = w.set_focus();
                    }
                }
                "launch_all" => {
                    let app_c = app.clone();
                    tauri::async_runtime::spawn_blocking(move || {
                        let _ = process_mgr::launch_all(&app_c, &st);
                    });
                }
                "stop_all" => {
                    let app_c = app.clone();
                    tauri::async_runtime::spawn_blocking(move || {
                        let _ = process_mgr::stop_all(&app_c, &st);
                    });
                }
                "quit" => {
                    let _ = process_mgr::stop_all(app, &st);
                    app.exit(0);
                }
                _ => {}
            }
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                let app = tray.app_handle();
                if let Some(w) = app.get_webview_window("main") {
                    let _ = w.show();
                    let _ = w.unminimize();
                    let _ = w.set_focus();
                }
            }
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let initial_cfg = config::load_launcher_config();
    let initial_lang = initial_cfg.ui_language.clone();
    let shared: SharedState = Arc::new(Mutex::new(ProcessManager::new(initial_cfg)));
    let tray_state = shared.clone();
    let close_state = shared.clone();

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(shared)
        .setup(move |app| {
            let _ = setup_tray(app.handle(), tray_state, &initial_lang);
            Ok(())
        })
        .on_window_event(move |window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let close_action = close_state.lock().unwrap().config.close_action.clone();
                match close_action.as_str() {
                    "tray" => {
                        let _ = window.hide();
                    }
                    "exit_keep" => {
                        close_state.lock().unwrap().detach_on_exit();
                        window.app_handle().exit(0);
                    }
                    "exit_stop" => {
                        let st = close_state.clone();
                        let app_c = window.app_handle().clone();
                        tauri::async_runtime::spawn_blocking(move || {
                            let _ = process_mgr::stop_all(&app_c, &st);
                            app_c.exit(0);
                        });
                    }
                    _ => {
                        let _ = window.emit("request-close", ());
                    }
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_launcher_config,
            save_launcher_config,
            auto_detect_launcher_config,
            read_wallpaper_data_url,
            get_server_config,
            save_server_config,
            get_runtime_status,
            get_logs,
            clear_logs,
            export_logs,
            start_server,
            stop_server,
            restart_server,
            get_gm_catalog,
            execute_gm_command,
            send_server_command,
            start_proxy,
            stop_proxy,
            restart_proxy,
            start_game,
            stop_game,
            launch_all,
            stop_all,
            kill_port_process,
            perform_close_action,
            open_external_url,
            open_folder,
            list_saves,
            create_save,
            restore_save,
            rename_save,
            delete_save,
            export_save_zip,
            import_save_zip,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Nebula-launcher");
}
