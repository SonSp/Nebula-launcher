use base64::Engine;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::fs;
use std::path::{Path, PathBuf};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GmPreset {
    pub label: String,
    pub command: String,
    pub description: String,
}

fn default_true() -> bool {
    true
}

fn default_game_launch_delay_ms() -> u64 {
    3000
}

fn default_ui_language() -> String {
    "zh-CN".to_string()
}

fn default_close_action() -> String {
    "ask".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LauncherConfig {
    pub project_root: String,
    pub java_exe: String,
    pub server_jar: String,
    pub mitmdump_exe: String,
    pub mitm_conf_dir: String,
    pub proxy_script: String,
    pub game_exe: String,
    pub saves_dir: String,
    pub close_to_tray: bool,
    #[serde(default = "default_close_action")]
    pub close_action: String,
    pub auto_backup_on_start: bool,
    #[serde(default = "default_true")]
    pub auto_backup_on_stop: bool,
    #[serde(default = "default_game_launch_delay_ms")]
    pub game_launch_delay_ms: u64,
    #[serde(default = "default_ui_language")]
    pub ui_language: String,
    pub max_auto_backups: usize,
    pub wallpaper_path: Option<String>,
    pub wallpaper_blur: u32,
    pub wallpaper_opacity: f32,
    pub gm_presets: Vec<GmPreset>,
}

impl Default for LauncherConfig {
    fn default() -> Self {
        Self {
            project_root: String::new(),
            java_exe: String::new(),
            server_jar: "Nebula.jar".to_string(),
            mitmdump_exe: String::new(),
            mitm_conf_dir: String::new(),
            proxy_script: String::new(),
            game_exe: String::new(),
            saves_dir: String::new(),
            close_to_tray: true,
            close_action: default_close_action(),
            auto_backup_on_start: true,
            auto_backup_on_stop: true,
            game_launch_delay_ms: 3000,
            ui_language: default_ui_language(),
            max_auto_backups: 5,
            wallpaper_path: None,
            wallpaper_blur: 6,
            wallpaper_opacity: 0.38,
            gm_presets: default_gm_presets(),
        }
    }
}

pub fn default_gm_presets() -> Vec<GmPreset> {
    vec![
        GmPreset {
            label: "状态 !status".to_string(),
            command: "!status".to_string(),
            description: "查看服务端当前在线与运行状态".to_string(),
        },
        GmPreset {
            label: "重载 !reload".to_string(),
            command: "!reload".to_string(),
            description: "热重载 server/data/config.json 配置".to_string(),
        },
        GmPreset {
            label: "账号列表".to_string(),
            command: "!account list".to_string(),
            description: "列出已注册的本地账号与 UID".to_string(),
        },
    ]
}

fn is_valid_project_root(dir: &Path) -> bool {
    let server = dir.join("server");
    server.join("Nebula-patched.jar").is_file()
        || server.join("Nebula.jar").is_file()
        || server.join("data").join("config.json").is_file()
}

pub fn detect_project_root() -> Option<PathBuf> {
    if let Ok(exe) = std::env::current_exe() {
        for ancestor in exe.ancestors() {
            if is_valid_project_root(ancestor) {
                return Some(ancestor.to_path_buf());
            }
        }
    }
    if let Ok(cwd) = std::env::current_dir() {
        for ancestor in cwd.ancestors() {
            if is_valid_project_root(ancestor) {
                return Some(ancestor.to_path_buf());
            }
        }
    }
    None
}

pub fn config_file_path() -> PathBuf {
    if let Ok(exe) = std::env::current_exe() {
        let exe_str = exe.to_string_lossy().to_lowercase();
        let in_target = exe_str.contains("\\target\\debug\\") || exe_str.contains("\\target\\release\\");
        if in_target {
            if let Some(root) = detect_project_root() {
                return root.join("launcher-config.json");
            }
        }
        if let Some(parent) = exe.parent() {
            return parent.join("launcher-config.json");
        }
    }
    PathBuf::from("launcher-config.json")
}

fn java_is_21_or_newer(java_exe: &Path) -> bool {
    let mut cmd = std::process::Command::new(java_exe);
    cmd.arg("-version");
    #[cfg(target_os = "windows")]
    cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    let Ok(output) = cmd.output() else {
        return false;
    };
    let text = format!(
        "{}\n{}",
        String::from_utf8_lossy(&output.stdout),
        String::from_utf8_lossy(&output.stderr)
    );
    for line in text.lines() {
        if let Some(start) = line.find('"') {
            if let Some(end) = line[start + 1..].find('"') {
                let ver = &line[start + 1..start + 1 + end];
                let major_str = ver.split('.').next().unwrap_or("0");
                if let Ok(major) = major_str.parse::<u32>() {
                    return major >= 21;
                }
            }
        }
    }
    false
}

pub fn detect_java_21() -> Option<String> {
    let mut candidates: Vec<PathBuf> = Vec::new();

    if let Ok(java_home) = std::env::var("JAVA_HOME") {
        candidates.push(PathBuf::from(java_home).join("bin").join("java.exe"));
    }

    // Standard Windows JDK install locations across common drives
    for drive in ['C', 'D', 'E', 'F'] {
        let base = PathBuf::from(format!("{}:\\", drive));
        if !base.exists() {
            continue;
        }
        for sub in ["Program Files\\Java", "Program Files\\Eclipse Adoptium", "Program Files\\Microsoft", "Java"] {
            let dir = base.join(sub);
            if let Ok(entries) = fs::read_dir(&dir) {
                for entry in entries.flatten() {
                    let p = entry.path().join("bin").join("java.exe");
                    if p.is_file() {
                        candidates.push(p);
                    }
                }
            }
        }
    }

    // PATH fallback
    candidates.push(PathBuf::from("java"));

    // Bundled runtime fallback (if installed)
    if let Ok(appdata) = std::env::var("APPDATA") {
        let mc_runtime = PathBuf::from(appdata).join(".minecraft").join("runtime");
        for name in ["java-runtime-delta", "java-runtime-epsilon"] {
            candidates.push(mc_runtime.join(name).join("bin").join("java.exe"));
        }
    }

    for c in &candidates {
        if (c.as_os_str() == "java" || c.is_file()) && java_is_21_or_newer(c) {
            return Some(c.to_string_lossy().to_string());
        }
    }

    // Any existing candidate fallback
    for c in candidates {
        if c.is_file() {
            return Some(c.to_string_lossy().to_string());
        }
    }
    None
}

pub fn detect_mitmdump() -> Option<String> {
    let mut cmd = std::process::Command::new("where");
    cmd.arg("mitmdump.exe");
    #[cfg(target_os = "windows")]
    cmd.creation_flags(0x0800_0000);
    if let Ok(out) = cmd.output() {
        if out.status.success() {
            if let Some(first) = String::from_utf8_lossy(&out.stdout).lines().next() {
                let trimmed = first.trim();
                if !trimmed.is_empty() && Path::new(trimmed).is_file() {
                    return Some(trimmed.to_string());
                }
            }
        }
    }

    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        let p = PathBuf::from(local).join("Programs").join("mitmproxy").join("bin").join("mitmdump.exe");
        if p.is_file() {
            return Some(p.to_string_lossy().to_string());
        }
    }

    for drive in ['C', 'D', 'E', 'F'] {
        for sub in ["Program Files\\mitmproxy\\bin\\mitmdump.exe", "mitmproxy\\bin\\mitmdump.exe"] {
            let p = PathBuf::from(format!("{}:\\{}", drive, sub));
            if p.is_file() {
                return Some(p.to_string_lossy().to_string());
            }
        }
    }
    None
}

pub fn detect_mitm_conf_dir() -> Option<String> {
    if let Ok(profile) = std::env::var("USERPROFILE") {
        let p = PathBuf::from(profile).join(".mitmproxy");
        if p.exists() {
            return Some(p.to_string_lossy().to_string());
        }
        return Some(p.to_string_lossy().to_string());
    }
    None
}

pub fn detect_game_exe(project_root: &Path) -> Option<String> {
    for exe_name in ["xtlr.exe", "StellaSora.exe"] {
        let direct = project_root.join(exe_name);
        if direct.is_file() {
            return Some(direct.to_string_lossy().to_string());
        }
    }
    let yostar = project_root.join("YostarGames");
    if let Ok(entries) = fs::read_dir(&yostar) {
        for entry in entries.flatten() {
            for exe_name in ["xtlr.exe", "StellaSora.exe"] {
                let candidate = entry.path().join(exe_name);
                if candidate.is_file() {
                    return Some(candidate.to_string_lossy().to_string());
                }
            }
        }
    }
    None
}

pub fn game_exe_filename(cfg: &LauncherConfig) -> String {
    Path::new(&cfg.game_exe)
        .file_name()
        .and_then(|s| s.to_str())
        .filter(|s| !s.trim().is_empty())
        .unwrap_or("xtlr.exe")
        .to_string()
}

pub fn auto_detect_config(existing_root: Option<&str>) -> LauncherConfig {
    let mut cfg = LauncherConfig::default();

    let root = existing_root
        .filter(|s| !s.trim().is_empty())
        .map(PathBuf::from)
        .filter(|p| is_valid_project_root(p))
        .or_else(detect_project_root);

    if let Some(root_path) = root {
        cfg.project_root = root_path.to_string_lossy().to_string();

        let server_dir = root_path.join("server");
        if server_dir.join("Nebula-patched.jar").is_file() {
            cfg.server_jar = "Nebula-patched.jar".to_string();
        } else if server_dir.join("Nebula.jar").is_file() {
            cfg.server_jar = "Nebula.jar".to_string();
        }

        let proxy_py = root_path.join("proxy").join("proxy.py");
        if proxy_py.is_file() {
            cfg.proxy_script = proxy_py.to_string_lossy().to_string();
        }

        if let Some(game) = detect_game_exe(&root_path) {
            cfg.game_exe = game;
        }

        cfg.saves_dir = root_path.join("saves").to_string_lossy().to_string();
    }

    if let Some(java) = detect_java_21() {
        cfg.java_exe = java;
    }
    if let Some(mitm) = detect_mitmdump() {
        cfg.mitmdump_exe = mitm;
    }
    if let Some(conf) = detect_mitm_conf_dir() {
        cfg.mitm_conf_dir = conf;
    }

    cfg
}

pub fn load_launcher_config() -> LauncherConfig {
    let path = config_file_path();
    if let Ok(raw) = fs::read_to_string(&path) {
        if let Ok(mut cfg) = serde_json::from_str::<LauncherConfig>(&raw) {
            if cfg.gm_presets.is_empty() {
                cfg.gm_presets = default_gm_presets();
            }
            if cfg.project_root.trim().is_empty() {
                let detected = auto_detect_config(None);
                cfg.project_root = detected.project_root;
            }
            return cfg;
        }
    }
    let cfg = auto_detect_config(None);
    let _ = save_launcher_config(&cfg);
    cfg
}

pub fn save_launcher_config(cfg: &LauncherConfig) -> Result<(), String> {
    let path = config_file_path();
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("无法创建配置目录: {}", e))?;
    }
    let content = serde_json::to_string_pretty(cfg).map_err(|e| format!("序列化配置失败: {}", e))?;
    fs::write(&path, content).map_err(|e| format!("写入 launcher-config.json 失败: {}", e))
}

pub fn server_dir(cfg: &LauncherConfig) -> PathBuf {
    PathBuf::from(&cfg.project_root).join("server")
}

pub fn server_data_dir(cfg: &LauncherConfig) -> PathBuf {
    server_dir(cfg).join("data")
}

pub fn server_config_path(cfg: &LauncherConfig) -> PathBuf {
    server_data_dir(cfg).join("config.json")
}

pub fn live_database_path(cfg: &LauncherConfig) -> PathBuf {
    server_data_dir(cfg).join("database.mv")
}

pub fn saves_root_dir(cfg: &LauncherConfig) -> PathBuf {
    if cfg.saves_dir.trim().is_empty() {
        PathBuf::from(&cfg.project_root).join("saves")
    } else {
        PathBuf::from(&cfg.saves_dir)
    }
}

pub fn read_wallpaper_data_url(path: &str) -> Result<String, String> {
    let p = Path::new(path);
    if !p.is_file() {
        return Err("背景图片文件不存在".to_string());
    }
    let bytes = fs::read(p).map_err(|e| format!("读取图片失败: {}", e))?;
    if bytes.len() > 20 * 1024 * 1024 {
        return Err("背景图片不能超过 20 MB".to_string());
    }
    let ext = p
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("png")
        .to_lowercase();
    let mime = match ext.as_str() {
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "gif" => "image/gif",
        "bmp" => "image/bmp",
        _ => "image/png",
    };
    let b64 = base64::engine::general_purpose::STANDARD.encode(bytes);
    Ok(format!("data:{};base64,{}", mime, b64))
}

// --- Server config.json view & patcher (preserves unknown keys) ---

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerConfigView {
    pub custom_data_version: u64,
    pub region: String,
    pub language: String,
    pub http_port: u16,
    pub db_port: u16,
    pub exp_rate: f64,
    pub auto_create_account: bool,
    pub skip_intro: bool,
    pub unlock_instances: bool,
    pub unlock_all_story_cgs: bool,
    pub show_all_skin_in_mall: bool,
    pub finale_echoing_force_open: bool,
    pub finale_echoing_unlock_all: bool,
    pub welcome_mail_enabled: bool,
}

fn read_u16_at(root: &Value, keys: &[&str], default_val: u16) -> u16 {
    let mut cur = root;
    for k in keys {
        match cur.get(*k) {
            Some(v) => cur = v,
            None => return default_val,
        }
    }
    cur.as_u64().and_then(|n| u16::try_from(n).ok()).unwrap_or(default_val)
}

fn read_bool_at(root: &Value, keys: &[&str], default_val: bool) -> bool {
    let mut cur = root;
    for k in keys {
        match cur.get(*k) {
            Some(v) => cur = v,
            None => return default_val,
        }
    }
    cur.as_bool().unwrap_or(default_val)
}

fn set_value_at(root: &mut Value, keys: &[&str], new_val: Value) {
    if keys.is_empty() {
        return;
    }
    let mut cur = root;
    for k in &keys[..keys.len() - 1] {
        if !cur.is_object() {
            *cur = Value::Object(serde_json::Map::new());
        }
        let map = cur.as_object_mut().unwrap();
        cur = map
            .entry((*k).to_string())
            .or_insert_with(|| Value::Object(serde_json::Map::new()));
    }
    if let Some(map) = cur.as_object_mut() {
        map.insert(keys[keys.len() - 1].to_string(), new_val);
    }
}

pub fn read_server_config_from_path(path: &Path) -> Result<ServerConfigView, String> {
    let raw = fs::read_to_string(path).map_err(|e| format!("读取 config.json 失败: {}", e))?;
    let v: Value = serde_json::from_str(&raw).map_err(|e| format!("解析 config.json 失败: {}", e))?;

    let welcome_mail_enabled = v
        .get("serverOptions")
        .and_then(|o| o.get("welcomeMail"))
        .map(|m| !m.is_null())
        .unwrap_or(false);

    Ok(ServerConfigView {
        custom_data_version: v.get("customDataVersion").and_then(Value::as_u64).unwrap_or(157),
        region: v.get("region").and_then(Value::as_str).unwrap_or("cn").to_string(),
        language: v.get("language").and_then(Value::as_str).unwrap_or("zh_CN").to_string(),
        http_port: read_u16_at(&v, &["httpServer", "bindPort"], 80),
        db_port: read_u16_at(&v, &["internalMongoServer", "port"], 27017),
        exp_rate: v
            .get("serverRates")
            .and_then(|r| r.get("exp"))
            .and_then(Value::as_f64)
            .unwrap_or(1.0),
        auto_create_account: read_bool_at(&v, &["serverOptions", "autoCreateAccount"], true),
        skip_intro: read_bool_at(&v, &["serverOptions", "skipIntro"], false),
        unlock_instances: read_bool_at(&v, &["serverOptions", "unlockInstances"], false),
        unlock_all_story_cgs: read_bool_at(&v, &["serverOptions", "unlockAllStoryCGs"], false),
        show_all_skin_in_mall: read_bool_at(&v, &["serverOptions", "showAllSkinInMall"], true),
        finale_echoing_force_open: read_bool_at(&v, &["serverOptions", "finaleEchoingForceOpen"], true),
        finale_echoing_unlock_all: read_bool_at(&v, &["serverOptions", "finaleEchoingUnlockAll"], false),
        welcome_mail_enabled,
    })
}

pub fn write_server_config_to_path(path: &Path, patch: &ServerConfigView) -> Result<(), String> {
    let raw = fs::read_to_string(path).map_err(|e| format!("读取 config.json 失败: {}", e))?;
    let mut v: Value = serde_json::from_str(&raw).map_err(|e| format!("解析 config.json 失败: {}", e))?;

    set_value_at(&mut v, &["customDataVersion"], Value::from(patch.custom_data_version));
    set_value_at(&mut v, &["region"], Value::from(patch.region.clone()));
    set_value_at(&mut v, &["language"], Value::from(patch.language.clone()));

    set_value_at(&mut v, &["httpServer", "bindPort"], Value::from(patch.http_port));
    set_value_at(&mut v, &["httpServer", "publicPort"], Value::from(patch.http_port));
    set_value_at(&mut v, &["gameServer", "bindPort"], Value::from(patch.http_port));
    set_value_at(&mut v, &["gameServer", "publicPort"], Value::from(patch.http_port));

    set_value_at(&mut v, &["internalMongoServer", "port"], Value::from(patch.db_port));
    let db_uri = format!("mongodb://127.0.0.1:{}", patch.db_port);
    set_value_at(&mut v, &["accountDatabase", "uri"], Value::from(db_uri.clone()));
    set_value_at(&mut v, &["gameDatabase", "uri"], Value::from(db_uri));

    set_value_at(&mut v, &["serverRates", "exp"], Value::from(patch.exp_rate));

    set_value_at(&mut v, &["serverOptions", "autoCreateAccount"], Value::from(patch.auto_create_account));
    set_value_at(&mut v, &["serverOptions", "skipIntro"], Value::from(patch.skip_intro));
    set_value_at(&mut v, &["serverOptions", "unlockInstances"], Value::from(patch.unlock_instances));
    set_value_at(&mut v, &["serverOptions", "unlockAllStoryCGs"], Value::from(patch.unlock_all_story_cgs));
    set_value_at(&mut v, &["serverOptions", "showAllSkinInMall"], Value::from(patch.show_all_skin_in_mall));
    set_value_at(
        &mut v,
        &["serverOptions", "finaleEchoingForceOpen"],
        Value::from(patch.finale_echoing_force_open),
    );
    set_value_at(
        &mut v,
        &["serverOptions", "finaleEchoingUnlockAll"],
        Value::from(patch.finale_echoing_unlock_all),
    );
    if !patch.welcome_mail_enabled {
        set_value_at(&mut v, &["serverOptions", "welcomeMail"], Value::Null);
    }

    let formatted = serde_json::to_string_pretty(&v).map_err(|e| format!("序列化 config.json 失败: {}", e))?;
    fs::write(path, formatted).map_err(|e| format!("写入 config.json 失败: {}", e))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn server_config_preserves_unknown_keys() {
        let dir = std::env::temp_dir().join(format!("nebula_cfg_test_{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let file = dir.join("config.json");
        let sample = serde_json::json!({
            "customDataVersion": 157,
            "region": "cn",
            "language": "zh_CN",
            "httpServer": { "bindAddress": "127.0.0.1", "bindPort": 8082, "publicPort": 8082 },
            "gameServer": { "bindAddress": "127.0.0.1", "bindPort": 8082, "publicPort": 8082 },
            "internalMongoServer": { "address": "127.0.0.1", "port": 27018, "filePath": "./data/database.mv" },
            "accountDatabase": { "uri": "mongodb://127.0.0.1:27018", "useInternal": true },
            "gameDatabase": { "uri": "mongodb://127.0.0.1:27018", "useInternal": true },
            "serverOptions": { "autoCreateAccount": true, "welcomeMail": null },
            "serverRates": { "exp": 1.0 },
            "customUnknownKey": { "keepMe": 42 }
        });
        fs::write(&file, serde_json::to_string_pretty(&sample).unwrap()).unwrap();

        let mut view = read_server_config_from_path(&file).unwrap();
        assert_eq!(view.http_port, 8082);
        assert_eq!(view.db_port, 27018);
        view.custom_data_version = 160;
        view.exp_rate = 1.5;
        view.http_port = 8090;
        write_server_config_to_path(&file, &view).unwrap();

        let raw: Value = serde_json::from_str(&fs::read_to_string(&file).unwrap()).unwrap();
        assert_eq!(raw["customUnknownKey"]["keepMe"], 42);
        assert_eq!(raw["customDataVersion"], 160);
        assert_eq!(raw["httpServer"]["bindPort"], 8090);
        assert_eq!(raw["gameServer"]["publicPort"], 8090);
        assert_eq!(raw["serverRates"]["exp"], 1.5);
        assert!(raw["serverOptions"]["welcomeMail"].is_null());

        let _ = fs::remove_dir_all(&dir);
    }
}
