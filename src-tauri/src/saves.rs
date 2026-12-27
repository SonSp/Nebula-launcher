use crate::config::{live_database_path, saves_root_dir, server_config_path, LauncherConfig};
use chrono::Local;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs::{self, File};
use std::io::{self, Read, Write};
use std::path::Path;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveSlotMeta {
    pub id: String,
    pub name: String,
    pub note: String,
    pub created_at: String,
    pub size_bytes: u64,
    pub sha256: String,
    pub includes_config: bool,
    pub is_auto: bool,
    #[serde(default)]
    pub auto_kind: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LiveSaveInfo {
    pub exists: bool,
    pub path: String,
    pub size_bytes: u64,
    pub modified_at: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SavesListResponse {
    pub live: LiveSaveInfo,
    pub slots: Vec<SaveSlotMeta>,
}

pub fn compute_sha256(path: &Path) -> Result<String, String> {
    let mut f = File::open(path).map_err(|e| format!("打开文件计算校验和失败: {}", e))?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 64 * 1024];
    loop {
        let n = f.read(&mut buf).map_err(|e| format!("读取文件失败: {}", e))?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Ok(hex::encode(hasher.finalize()))
}

fn format_mtime(path: &Path) -> Option<String> {
    let meta = fs::metadata(path).ok()?;
    let modified = meta.modified().ok()?;
    let dt: chrono::DateTime<Local> = modified.into();
    Some(dt.format("%Y-%m-%d %H:%M:%S").to_string())
}

fn safe_slot_id(prefix: &str) -> String {
    let ts = Local::now().format("%Y%m%d-%H%M%S-%3f");
    format!("{}-{}", prefix, ts)
}

fn sanitize_slot_dir_name(id: &str) -> Result<String, String> {
    if id.is_empty() || id.contains('/') || id.contains('\\') || id.contains("..") {
        return Err("非法的存档槽位 ID".to_string());
    }
    Ok(id.to_string())
}

pub fn list_saves(cfg: &LauncherConfig) -> Result<SavesListResponse, String> {
    let live_path = live_database_path(cfg);
    let live = if live_path.is_file() {
        let size = fs::metadata(&live_path).map(|m| m.len()).unwrap_or(0);
        LiveSaveInfo {
            exists: true,
            path: live_path.to_string_lossy().to_string(),
            size_bytes: size,
            modified_at: format_mtime(&live_path),
        }
    } else {
        LiveSaveInfo {
            exists: false,
            path: live_path.to_string_lossy().to_string(),
            size_bytes: 0,
            modified_at: None,
        }
    };

    let root = saves_root_dir(cfg);
    let mut slots: Vec<SaveSlotMeta> = Vec::new();
    if root.is_dir() {
        if let Ok(entries) = fs::read_dir(&root) {
            for entry in entries.flatten() {
                let p = entry.path();
                if !p.is_dir() {
                    continue;
                }
                let meta_path = p.join("meta.json");
                let db_path = p.join("database.mv");
                if !meta_path.is_file() || !db_path.is_file() {
                    continue;
                }
                if let Ok(raw) = fs::read_to_string(&meta_path) {
                    if let Ok(meta) = serde_json::from_str::<SaveSlotMeta>(&raw) {
                        slots.push(meta);
                    }
                }
            }
        }
    }
    slots.sort_by(|a, b| b.created_at.cmp(&a.created_at));
    Ok(SavesListResponse { live, slots })
}

fn split_volume_and_relpath(path: &Path) -> Result<(String, String), String> {
    let canonical = fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
    let s = canonical.to_string_lossy();
    let stripped = s.strip_prefix(r"\\?\").unwrap_or(&s);
    let bytes = stripped.as_bytes();
    if bytes.len() >= 3 && bytes[0].is_ascii_alphabetic() && bytes[1] == b':' && (bytes[2] == b'\\' || bytes[2] == b'/') {
        let vol = format!("{}:\\", stripped.chars().next().unwrap().to_ascii_uppercase());
        let rel = stripped[3..].replace('/', "\\");
        return Ok((vol, rel));
    }
    Err(format!("无法从路径解析卷标: {}", stripped))
}

#[cfg(target_os = "windows")]
fn copy_file_via_vss(src: &Path, dst: &Path) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    let (volume, rel_path) = split_volume_and_relpath(src)?;
    let vol_esc = volume.replace('\'', "''");
    let ps_create = format!(
        "$ErrorActionPreference='Stop'; $r=Invoke-CimMethod -ClassName Win32_ShadowCopy -MethodName Create -Arguments @{{ Volume='{vol_esc}'; Context='ClientAccessible' }}; if ($r.ReturnValue -ne 0 -or -not $r.ShadowID) {{ throw ('VSS ReturnValue=' + $r.ReturnValue) }}; $s=Get-CimInstance Win32_ShadowCopy | Where-Object {{ $_.ID -eq $r.ShadowID }}; if (-not $s) {{ throw 'Shadow copy not found' }}; Write-Output ($s.ID + '|' + $s.DeviceObject)"
    );

    let out = std::process::Command::new("powershell")
        .args(["-NoProfile", "-Command", &ps_create])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("调用 VSS 快照失败: {}", e))?;

    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
        return Err(format!("创建卷影快照 (VSS) 失败: {}", err));
    }

    let stdout = String::from_utf8_lossy(&out.stdout);
    let line = stdout
        .lines()
        .rev()
        .find(|l| l.contains('|'))
        .ok_or_else(|| "VSS 返回信息格式异常".to_string())?;
    let mut parts = line.splitn(2, '|');
    let shadow_id = parts.next().unwrap_or("").trim().to_string();
    let device_obj = parts.next().unwrap_or("").trim().to_string();

    let shadow_src = format!("{}\\{}", device_obj.trim_end_matches('\\'), rel_path);
    let copy_res = fs::copy(&shadow_src, dst)
        .map(|_| ())
        .map_err(|e| format!("从 VSS 快照复制失败: {}", e));

    // Clean up temporary shadow copy asynchronously so GM command returns promptly
    if !shadow_id.is_empty() {
        let id_esc = shadow_id.replace('\'', "''");
        std::thread::spawn(move || {
            let ps_delete = format!(
                "Get-CimInstance Win32_ShadowCopy | Where-Object {{ $_.ID -eq '{id_esc}' }} | Remove-CimInstance -ErrorAction SilentlyContinue"
            );
            let _ = std::process::Command::new("powershell")
                .args(["-NoProfile", "-Command", &ps_delete])
                .creation_flags(CREATE_NO_WINDOW)
                .output();
        });
    }

    copy_res
}

fn is_win_lock_error(err: &io::Error) -> bool {
    matches!(err.raw_os_error(), Some(32) | Some(33))
}

fn copy_file_shared(src: &Path, dst: &Path) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    let open_res = {
        use std::os::windows::fs::OpenOptionsExt;
        // FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE
        fs::OpenOptions::new()
            .read(true)
            .share_mode(0x01 | 0x02 | 0x04)
            .open(src)
    };
    #[cfg(not(target_os = "windows"))]
    let open_res = File::open(src);

    match open_res {
        Ok(mut reader) => {
            let mut writer = File::create(dst).map_err(|e| format!("创建 {} 失败: {}", dst.display(), e))?;
            match io::copy(&mut reader, &mut writer) {
                Ok(_) => {
                    writer.flush().map_err(|e| format!("刷新文件失败: {}", e))?;
                    Ok(())
                }
                Err(e) => {
                    drop(writer);
                    drop(reader);
                    #[cfg(target_os = "windows")]
                    if is_win_lock_error(&e) {
                        return copy_file_via_vss(src, dst);
                    }
                    Err(format!("复制文件失败: {}", e))
                }
            }
        }
        Err(e) => {
            #[cfg(target_os = "windows")]
            if is_win_lock_error(&e) {
                return copy_file_via_vss(src, dst);
            }
            Err(format!("打开 {} 失败: {}", src.display(), e))
        }
    }
}

fn create_save_internal(
    cfg: &LauncherConfig,
    id: String,
    name: String,
    note: String,
    include_config: bool,
    is_auto: bool,
    auto_kind: Option<String>,
) -> Result<SaveSlotMeta, String> {
    let live_db = live_database_path(cfg);
    if !live_db.is_file() {
        return Err(format!("未找到当前存档文件: {}", live_db.display()));
    }
    let root = saves_root_dir(cfg);
    let slot_dir = root.join(&id);
    fs::create_dir_all(&slot_dir).map_err(|e| format!("创建存档目录失败: {}", e))?;

    let result = (|| -> Result<SaveSlotMeta, String> {
        let dst_db = slot_dir.join("database.mv");
        copy_file_shared(&live_db, &dst_db).map_err(|e| format!("备份 database.mv 失败: {}", e))?;
        let size_bytes = fs::metadata(&dst_db).map(|m| m.len()).unwrap_or(0);
        let sha256 = compute_sha256(&dst_db)?;

        let mut actually_has_config = false;
        if include_config {
            let live_cfg = server_config_path(cfg);
            if live_cfg.is_file() {
                fs::copy(&live_cfg, slot_dir.join("config.json"))
                    .map_err(|e| format!("备份 config.json 失败: {}", e))?;
                actually_has_config = true;
            }
        }

        let meta = SaveSlotMeta {
            id,
            name,
            note,
            created_at: Local::now().format("%Y-%m-%d %H:%M:%S").to_string(),
            size_bytes,
            sha256,
            includes_config: actually_has_config,
            is_auto,
            auto_kind,
        };

        let meta_json = serde_json::to_string_pretty(&meta).map_err(|e| format!("序列化存档元数据失败: {}", e))?;
        fs::write(slot_dir.join("meta.json"), meta_json).map_err(|e| format!("写入 meta.json 失败: {}", e))?;
        Ok(meta)
    })();

    if result.is_err() {
        let _ = fs::remove_dir_all(&slot_dir);
    }
    result
}

pub fn create_save(
    cfg: &LauncherConfig,
    name: String,
    note: String,
    include_config: bool,
) -> Result<SaveSlotMeta, String> {
    let trimmed_name = if name.trim().is_empty() {
        format!("手动存档 {}", Local::now().format("%m-%d %H:%M"))
    } else {
        name.trim().to_string()
    };
    create_save_internal(
        cfg,
        safe_slot_id("save"),
        trimmed_name,
        note.trim().to_string(),
        include_config,
        false,
        None,
    )
}

pub fn create_pre_gm_backup(cfg: &LauncherConfig, command_summary: &str) -> Result<SaveSlotMeta, String> {
    let trimmed: String = command_summary.trim().chars().take(120).collect();
    create_save_internal(
        cfg,
        safe_slot_id("pre-gm"),
        format!("GM前备份 {}", Local::now().format("%m-%d %H:%M")),
        format!("执行前备份: {}", trimmed),
        false,
        true,
        Some("pre-gm".to_string()),
    )
}

pub fn create_rolling_auto_backup(cfg: &LauncherConfig, kind: &str) -> Result<Option<SaveSlotMeta>, String> {
    let live_db = live_database_path(cfg);
    if !live_db.is_file() {
        return Ok(None);
    }
    let (prefix, label, note, auto_kind) = if kind == "stop" {
        (
            "auto-stop",
            format!("停服自动备份 {}", Local::now().format("%m-%d %H:%M")),
            "停止服务端后自动生成".to_string(),
            "stop".to_string(),
        )
    } else {
        (
            "auto-start",
            format!("启动自动备份 {}", Local::now().format("%m-%d %H:%M")),
            "启动服务端前自动生成".to_string(),
            "start".to_string(),
        )
    };

    let meta = create_save_internal(
        cfg,
        safe_slot_id(prefix),
        label,
        note,
        false,
        true,
        Some(auto_kind),
    )?;

    // Prune oldest rolling auto backups ("start" / "stop") beyond max_auto_backups.
    // Manual saves and "before-restore" safety snapshots are never pruned.
    let keep = cfg.max_auto_backups.max(1);
    if let Ok(list) = list_saves(cfg) {
        let rolling: Vec<SaveSlotMeta> = list
            .slots
            .into_iter()
            .filter(|s| {
                s.is_auto && matches!(s.auto_kind.as_deref(), Some("start") | Some("stop"))
            })
            .collect();
        if rolling.len() > keep {
            for old in &rolling[keep..] {
                let _ = delete_save(cfg, &old.id);
            }
        }
    }
    Ok(Some(meta))
}

pub fn restore_save(
    cfg: &LauncherConfig,
    slot_id: &str,
    restore_config: bool,
) -> Result<Option<SaveSlotMeta>, String> {
    let id = sanitize_slot_dir_name(slot_id)?;
    let slot_dir = saves_root_dir(cfg).join(&id);
    let src_db = slot_dir.join("database.mv");
    let meta_path = slot_dir.join("meta.json");
    if !src_db.is_file() || !meta_path.is_file() {
        return Err("目标存档不存在或已损坏".to_string());
    }
    let meta: SaveSlotMeta = serde_json::from_str(
        &fs::read_to_string(&meta_path).map_err(|e| format!("读取存档信息失败: {}", e))?,
    )
    .map_err(|e| format!("解析存档元数据失败: {}", e))?;

    // Verify integrity before touching live database
    if !meta.sha256.is_empty() {
        let actual = compute_sha256(&src_db)?;
        if actual != meta.sha256 {
            return Err("存档校验失败（SHA-256 不匹配），已中止读档以保护当前进度".to_string());
        }
    }

    // Mandatory safety backup of current live save
    let safety_backup = if live_database_path(cfg).is_file() {
        Some(create_save_internal(
            cfg,
            safe_slot_id("auto-before-restore"),
            format!("读档前自动保护 {}", Local::now().format("%m-%d %H:%M")),
            format!("还原槽位「{}」前自动备份", meta.name),
            restore_config && slot_dir.join("config.json").is_file(),
            true,
            Some("before-restore".to_string()),
        )?)
    } else {
        None
    };

    // Replace live database.mv
    let live_db = live_database_path(cfg);
    if let Some(parent) = live_db.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建数据目录失败: {}", e))?;
    }
    fs::copy(&src_db, &live_db).map_err(|e| format!("覆盖还原 database.mv 失败: {}", e))?;

    if restore_config {
        let src_cfg = slot_dir.join("config.json");
        if src_cfg.is_file() {
            fs::copy(&src_cfg, server_config_path(cfg))
                .map_err(|e| format!("还原 config.json 失败: {}", e))?;
        }
    }

    Ok(safety_backup)
}

pub fn rename_save(cfg: &LauncherConfig, slot_id: &str, name: String, note: String) -> Result<SaveSlotMeta, String> {
    let id = sanitize_slot_dir_name(slot_id)?;
    let meta_path = saves_root_dir(cfg).join(&id).join("meta.json");
    let mut meta: SaveSlotMeta = serde_json::from_str(
        &fs::read_to_string(&meta_path).map_err(|e| format!("读取存档元数据失败: {}", e))?,
    )
    .map_err(|e| format!("解析存档元数据失败: {}", e))?;
    if !name.trim().is_empty() {
        meta.name = name.trim().to_string();
    }
    meta.note = note.trim().to_string();
    let json = serde_json::to_string_pretty(&meta).map_err(|e| format!("序列化失败: {}", e))?;
    fs::write(&meta_path, json).map_err(|e| format!("保存元数据失败: {}", e))?;
    Ok(meta)
}

pub fn delete_save(cfg: &LauncherConfig, slot_id: &str) -> Result<(), String> {
    let id = sanitize_slot_dir_name(slot_id)?;
    let slot_dir = saves_root_dir(cfg).join(&id);
    if slot_dir.is_dir() {
        fs::remove_dir_all(&slot_dir).map_err(|e| format!("删除存档失败: {}", e))?;
    }
    Ok(())
}

pub fn export_save_zip(cfg: &LauncherConfig, slot_id: &str, dest_zip: &Path) -> Result<(), String> {
    let id = sanitize_slot_dir_name(slot_id)?;
    let slot_dir = saves_root_dir(cfg).join(&id);
    if !slot_dir.is_dir() {
        return Err("存档槽位不存在".to_string());
    }
    if let Some(parent) = dest_zip.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建导出目录失败: {}", e))?;
    }
    let file = File::create(dest_zip).map_err(|e| format!("创建 ZIP 文件失败: {}", e))?;
    let mut zip = ZipWriter::new(file);
    let opts = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);

    for name in ["meta.json", "database.mv", "config.json"] {
        let p = slot_dir.join(name);
        if p.is_file() {
            zip.start_file(name, opts).map_err(|e| format!("写入 ZIP 条目失败: {}", e))?;
            let mut src = File::open(&p).map_err(|e| format!("读取 {} 失败: {}", name, e))?;
            io::copy(&mut src, &mut zip).map_err(|e| format!("压缩 {} 失败: {}", name, e))?;
        }
    }
    zip.finish().map_err(|e| format!("完成 ZIP 归档失败: {}", e))?;
    Ok(())
}

pub fn import_save_zip(cfg: &LauncherConfig, src_zip: &Path) -> Result<SaveSlotMeta, String> {
    let file = File::open(src_zip).map_err(|e| format!("打开 ZIP 文件失败: {}", e))?;
    let mut archive = ZipArchive::new(file).map_err(|e| format!("解析 ZIP 文件失败: {}", e))?;

    let id = safe_slot_id("import");
    let slot_dir = saves_root_dir(cfg).join(&id);
    fs::create_dir_all(&slot_dir).map_err(|e| format!("创建导入槽位失败: {}", e))?;

    let mut extracted_db = false;
    let mut extracted_cfg = false;
    for i in 0..archive.len() {
        let mut entry = archive.by_index(i).map_err(|e| format!("读取 ZIP 条目失败: {}", e))?;
        let name = entry.name().to_string();
        if matches!(name.as_str(), "meta.json" | "database.mv" | "config.json") {
            let mut out = File::create(slot_dir.join(&name))
                .map_err(|e| format!("解压 {} 失败: {}", name, e))?;
            io::copy(&mut entry, &mut out).map_err(|e| format!("写入 {} 失败: {}", name, e))?;
            if name == "database.mv" {
                extracted_db = true;
            } else if name == "config.json" {
                extracted_cfg = true;
            }
        }
    }

    if !extracted_db {
        let _ = fs::remove_dir_all(&slot_dir);
        return Err("ZIP 文件中缺少 database.mv".to_string());
    }

    let db_path = slot_dir.join("database.mv");
    let size_bytes = fs::metadata(&db_path).map(|m| m.len()).unwrap_or(0);
    let sha256 = compute_sha256(&db_path)?;

    let meta_path = slot_dir.join("meta.json");
    let mut meta = if meta_path.is_file() {
        serde_json::from_str::<SaveSlotMeta>(&fs::read_to_string(&meta_path).unwrap_or_default())
            .unwrap_or(SaveSlotMeta {
                id: id.clone(),
                name: format!("导入存档 {}", Local::now().format("%m-%d %H:%M")),
                note: String::new(),
                created_at: Local::now().format("%Y-%m-%d %H:%M:%S").to_string(),
                size_bytes,
                sha256: sha256.clone(),
                includes_config: extracted_cfg,
                is_auto: false,
                auto_kind: None,
            })
    } else {
        SaveSlotMeta {
            id: id.clone(),
            name: format!("导入存档 {}", Local::now().format("%m-%d %H:%M")),
            note: String::new(),
            created_at: Local::now().format("%Y-%m-%d %H:%M:%S").to_string(),
            size_bytes,
            sha256: sha256.clone(),
            includes_config: extracted_cfg,
            is_auto: false,
            auto_kind: None,
        }
    };

    // Always assign new slot id & verify fresh checksum
    if !meta.sha256.is_empty() && meta.sha256 != sha256 {
        let _ = fs::remove_dir_all(&slot_dir);
        return Err("导入的 ZIP 存档 SHA-256 校验失败".to_string());
    }
    meta.id = id;
    meta.size_bytes = size_bytes;
    meta.sha256 = sha256;
    meta.includes_config = extracted_cfg;
    meta.is_auto = false;
    meta.auto_kind = None;

    let mut out = File::create(&meta_path).map_err(|e| format!("写入 meta.json 失败: {}", e))?;
    out.write_all(serde_json::to_string_pretty(&meta).unwrap().as_bytes())
        .map_err(|e| format!("保存元数据失败: {}", e))?;
    Ok(meta)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn temp_cfg(tag: &str) -> (PathBuf, LauncherConfig) {
        let root = std::env::temp_dir().join(format!("nebula_saves_test_{}_{}", tag, std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(root.join("server").join("data")).unwrap();
        fs::write(root.join("server").join("data").join("database.mv"), b"save-v1").unwrap();
        fs::write(root.join("server").join("data").join("config.json"), b"{\"customDataVersion\":157}").unwrap();
        let mut cfg = LauncherConfig::default();
        cfg.project_root = root.to_string_lossy().to_string();
        cfg.saves_dir = root.join("saves").to_string_lossy().to_string();
        cfg.max_auto_backups = 2;
        (root, cfg)
    }

    #[test]
    fn create_verify_tamper_restore_and_zip_roundtrip() {
        let (root, cfg) = temp_cfg("full");

        // Create manual save v1 with config
        let s1 = create_save(&cfg, "Initial".into(), "note1".into(), true).unwrap();
        assert!(s1.includes_config);
        assert_eq!(s1.size_bytes, 7);

        // Export to zip
        let zip_path = root.join("export.zip");
        export_save_zip(&cfg, &s1.id, &zip_path).unwrap();
        assert!(zip_path.is_file());

        // Change live save to v2
        fs::write(live_database_path(&cfg), b"save-v2-modified").unwrap();

        // Restore v1 -> creates safety backup of v2 and restores v1
        let safety = restore_save(&cfg, &s1.id, true).unwrap().unwrap();
        assert_eq!(safety.auto_kind.as_deref(), Some("before-restore"));
        assert_eq!(fs::read(live_database_path(&cfg)).unwrap(), b"save-v1");
        let safety_db = saves_root_dir(&cfg).join(&safety.id).join("database.mv");
        assert_eq!(fs::read(safety_db).unwrap(), b"save-v2-modified");

        // Import zip back into a new slot
        let imported = import_save_zip(&cfg, &zip_path).unwrap();
        assert_ne!(imported.id, s1.id);
        assert_eq!(imported.sha256, s1.sha256);
        assert!(imported.includes_config);

        // Tamper detection
        fs::write(saves_root_dir(&cfg).join(&s1.id).join("database.mv"), b"corrupted").unwrap();
        assert!(restore_save(&cfg, &s1.id, false).is_err());

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn rolling_auto_backup_prunes_start_and_stop_slots_only() {
        let (root, cfg) = temp_cfg("prune");
        let manual = create_save(&cfg, "KeepMe".into(), "".into(), false).unwrap();

        for i in 0..2 {
            fs::write(live_database_path(&cfg), format!("run-start-{}", i)).unwrap();
            std::thread::sleep(std::time::Duration::from_millis(15));
            let m = create_rolling_auto_backup(&cfg, "start").unwrap().unwrap();
            assert_eq!(m.auto_kind.as_deref(), Some("start"));
        }
        for i in 0..2 {
            fs::write(live_database_path(&cfg), format!("run-stop-{}", i)).unwrap();
            std::thread::sleep(std::time::Duration::from_millis(15));
            let m = create_rolling_auto_backup(&cfg, "stop").unwrap().unwrap();
            assert_eq!(m.auto_kind.as_deref(), Some("stop"));
        }

        let list = list_saves(&cfg).unwrap();
        let rolling: Vec<_> = list
            .slots
            .iter()
            .filter(|s| matches!(s.auto_kind.as_deref(), Some("start") | Some("stop")))
            .collect();
        assert_eq!(rolling.len(), 2);
        assert!(list.slots.iter().any(|s| s.id == manual.id));

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn pre_gm_backup_is_verified_and_not_pruned() {
        let (root, cfg) = temp_cfg("pregm");
        let pre = create_pre_gm_backup(&cfg, "!give 1 x1000 @10001").unwrap();
        assert_eq!(pre.auto_kind.as_deref(), Some("pre-gm"));
        assert!(pre.is_auto);
        let db_path = saves_root_dir(&cfg).join(&pre.id).join("database.mv");
        assert_eq!(compute_sha256(&db_path).unwrap(), pre.sha256);

        for i in 0..4 {
            fs::write(live_database_path(&cfg), format!("start-{}", i)).unwrap();
            std::thread::sleep(std::time::Duration::from_millis(12));
            create_rolling_auto_backup(&cfg, "start").unwrap();
        }

        let list = list_saves(&cfg).unwrap();
        assert!(list.slots.iter().any(|s| s.id == pre.id));

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn split_volume_and_relpath_parses_windows_drive_path() {
        let (vol, rel) = split_volume_and_relpath(Path::new(r"F:\Game\Example\server\data\database.mv")).unwrap();
        assert_eq!(vol, "F:\\");
        assert_eq!(rel, r"Game\Example\server\data\database.mv");
    }
}
