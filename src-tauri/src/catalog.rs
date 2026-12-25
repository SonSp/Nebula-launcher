use crate::config::{server_dir, LauncherConfig};
use serde::Serialize;
use serde_json::Value;
use std::collections::HashMap;
use std::fs;
use std::path::Path;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogEntry {
    pub id: u32,
    pub name: String,
    pub extra: Option<String>,
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct GmCatalog {
    pub items: Vec<CatalogEntry>,
    pub characters: Vec<CatalogEntry>,
    pub discs: Vec<CatalogEntry>,
}

fn read_json_object(path: &Path) -> Option<serde_json::Map<String, Value>> {
    let raw = fs::read_to_string(path).ok()?;
    let val: Value = serde_json::from_str(&raw).ok()?;
    match val {
        Value::Object(map) => Some(map),
        _ => None,
    }
}

fn load_lang_map(path: &Path) -> HashMap<String, String> {
    let mut map = HashMap::new();
    if let Some(obj) = read_json_object(path) {
        for (k, v) in obj {
            if let Some(s) = v.as_str() {
                map.insert(k, s.to_string());
            }
        }
    }
    map
}

pub fn load_gm_catalog(cfg: &LauncherConfig) -> GmCatalog {
    let res_dir = server_dir(cfg).join("resources");
    let bin_dir = res_dir.join("bin");
    let lang_dir = res_dir.join("language").join("zh_CN");

    let item_lang = load_lang_map(&lang_dir.join("Item.json"));
    let char_lang = load_lang_map(&lang_dir.join("Character.json"));

    let mut items = Vec::new();
    if let Some(obj) = read_json_object(&bin_dir.join("Item.json")) {
        for (key, _val) in obj {
            let Ok(id) = key.parse::<u32>() else {
                continue;
            };
            let lang_key = format!("Item.{}.1", id);
            let Some(name) = item_lang.get(&lang_key) else {
                continue;
            };
            let trimmed = name.trim();
            if trimmed.is_empty() || trimmed.contains("【废弃】") {
                continue;
            }
            items.push(CatalogEntry {
                id,
                name: trimmed.replace('\n', " "),
                extra: None,
            });
        }
        items.sort_by_key(|e| e.id);
    }

    let mut characters = Vec::new();
    if let Some(obj) = read_json_object(&bin_dir.join("Character.json")) {
        for (key, val) in obj {
            let Ok(id) = key.parse::<u32>() else {
                continue;
            };
            let visible = val.get("Visible").and_then(Value::as_bool).unwrap_or(false);
            let available = val.get("Available").and_then(Value::as_bool).unwrap_or(false);
            if !visible && !available {
                continue;
            }
            let name_key = val
                .get("Name")
                .and_then(Value::as_str)
                .map(str::to_string)
                .unwrap_or_else(|| format!("Character.{}.1", id));
            let name = char_lang
                .get(&name_key)
                .or_else(|| char_lang.get(&format!("Character.{}.1", id)))
                .map(|s| s.trim().to_string())
                .unwrap_or_else(|| format!("旅人 {}", id));
            if name.is_empty() {
                continue;
            }
            let grade = val.get("Grade").and_then(Value::as_u64).map(|g| format!("{}★", g));
            characters.push(CatalogEntry {
                id,
                name,
                extra: grade,
            });
        }
        characters.sort_by_key(|e| e.id);
    }

    let mut discs = Vec::new();
    if let Some(obj) = read_json_object(&bin_dir.join("Disc.json")) {
        for (key, val) in obj {
            let Ok(id) = key.parse::<u32>() else {
                continue;
            };
            let visible = val.get("Visible").and_then(Value::as_bool).unwrap_or(false);
            let available = val.get("Available").and_then(Value::as_bool).unwrap_or(false);
            if !visible && !available {
                continue;
            }
            let name = item_lang
                .get(&format!("Item.{}.1", id))
                .map(|s| s.trim().to_string())
                .unwrap_or_else(|| format!("秘纹 {}", id));
            if name.is_empty() || name.contains("【废弃】") {
                continue;
            }
            discs.push(CatalogEntry {
                id,
                name,
                extra: None,
            });
        }
        discs.sort_by_key(|e| e.id);
    }

    GmCatalog {
        items,
        characters,
        discs,
    }
}
