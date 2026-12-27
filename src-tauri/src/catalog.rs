use crate::config::{server_dir, LauncherConfig};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogEntry {
    pub id: u32,
    pub name: String,
    pub extra: Option<String>,
    pub rarity: Option<u8>,
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct GmCatalog {
    pub items: Vec<CatalogEntry>,
    pub characters: Vec<CatalogEntry>,
    pub discs: Vec<CatalogEntry>,
}

#[derive(Debug, Deserialize)]
struct LocalizedName {
    #[serde(default)]
    zh: String,
    #[serde(default)]
    ja: String,
    #[serde(default)]
    en: String,
}

#[derive(Debug, Deserialize, Default)]
struct EmbeddedNames {
    #[serde(default)]
    characters: HashMap<String, LocalizedName>,
    #[serde(default)]
    discs: HashMap<String, LocalizedName>,
}

fn load_embedded_names() -> EmbeddedNames {
    serde_json::from_str(include_str!("catalog_i18n.json")).unwrap_or_default()
}

fn pick_embedded<'a>(entry: Option<&'a LocalizedName>, ui_lang: &str) -> Option<&'a str> {
    let e = entry?;
    let primary = match ui_lang {
        "ja-JP" | "ja_JP" | "ja" => e.ja.as_str(),
        "en-US" | "en_US" | "en" => e.en.as_str(),
        _ => e.zh.as_str(),
    };
    if !primary.trim().is_empty() {
        return Some(primary.trim());
    }
    for fallback in [e.zh.as_str(), e.en.as_str(), e.ja.as_str()] {
        if !fallback.trim().is_empty() {
            return Some(fallback.trim());
        }
    }
    None
}

/// Game data tables encode rarity/grade in descending order:
/// 1 = 5-star, 2 = 4-star, 3 = 3-star, 4 = 2-star, 5 = 1-star.
fn map_table_rarity_to_stars(raw: u64) -> Option<u8> {
    match raw {
        1 => Some(5),
        2 => Some(4),
        3 => Some(3),
        4 => Some(2),
        5 => Some(1),
        _ => None,
    }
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

fn exact_server_lang_code(ui_lang: &str) -> &'static str {
    match ui_lang {
        "ja-JP" | "ja_JP" | "ja" => "ja_JP",
        "en-US" | "en_US" | "en" => "en_US",
        _ => "zh_CN",
    }
}

fn resolve_lang_dir(lang_root: &Path, preferred_ui_lang: Option<&str>) -> PathBuf {
    let candidates: [&str; 3] = match preferred_ui_lang.unwrap_or("zh-CN") {
        "ja-JP" | "ja_JP" | "ja" => ["ja_JP", "zh_CN", "en_US"],
        "en-US" | "en_US" | "en" => ["en_US", "zh_CN", "ja_JP"],
        _ => ["zh_CN", "en_US", "ja_JP"],
    };

    for code in candidates {
        let dir = lang_root.join(code);
        if dir.join("Item.json").is_file() {
            return dir;
        }
    }

    if let Ok(entries) = fs::read_dir(lang_root) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p.is_dir() && p.join("Item.json").is_file() {
                return p;
            }
        }
    }

    lang_root.join("zh_CN")
}

pub fn load_gm_catalog(cfg: &LauncherConfig, ui_lang: Option<&str>) -> GmCatalog {
    let lang_pref = ui_lang.unwrap_or("zh-CN");
    let res_dir = server_dir(cfg).join("resources");
    let bin_dir = res_dir.join("bin");
    let lang_root = res_dir.join("language");
    let lang_dir = resolve_lang_dir(&lang_root, Some(lang_pref));
    let has_exact_pack = lang_dir
        .file_name()
        .and_then(|s| s.to_str())
        .map(|name| name == exact_server_lang_code(lang_pref))
        .unwrap_or(false);

    let item_lang = load_lang_map(&lang_dir.join("Item.json"));
    let char_lang = load_lang_map(&lang_dir.join("Character.json"));
    let bin_items = read_json_object(&bin_dir.join("Item.json"));
    let embedded = load_embedded_names();

    let mut items = Vec::new();
    if let Some(ref obj) = bin_items {
        for (key, val) in obj {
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
            let rarity = val
                .get("Rarity")
                .and_then(Value::as_u64)
                .and_then(map_table_rarity_to_stars);
            items.push(CatalogEntry {
                id,
                name: trimmed.replace('\n', " "),
                extra: rarity.map(|s| format!("{}★", s)),
                rarity,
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
            let server_name = char_lang
                .get(&name_key)
                .or_else(|| char_lang.get(&format!("Character.{}.1", id)))
                .map(|s| s.trim())
                .filter(|s| !s.is_empty());
            let embedded_name = pick_embedded(embedded.characters.get(&key), lang_pref);
            let name = if has_exact_pack {
                server_name.or(embedded_name)
            } else {
                embedded_name.or(server_name)
            }
            .map(str::to_string)
            .unwrap_or_else(|| format!("Character {}", id));
            if name.is_empty() {
                continue;
            }
            let rarity = val
                .get("Grade")
                .and_then(Value::as_u64)
                .and_then(map_table_rarity_to_stars);
            characters.push(CatalogEntry {
                id,
                name,
                extra: rarity.map(|s| format!("{}★", s)),
                rarity,
            });
        }
        characters.sort_by(|a, b| b.rarity.unwrap_or(0).cmp(&a.rarity.unwrap_or(0)).then(a.id.cmp(&b.id)));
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
            let server_name = item_lang
                .get(&format!("Item.{}.1", id))
                .map(|s| s.trim())
                .filter(|s| !s.is_empty());
            let embedded_name = pick_embedded(embedded.discs.get(&key), lang_pref);
            let name = if has_exact_pack {
                server_name.or(embedded_name)
            } else {
                embedded_name.or(server_name)
            }
            .map(str::to_string)
            .unwrap_or_else(|| format!("Disc {}", id));
            if name.is_empty() || name.contains("【废弃】") {
                continue;
            }
            let rarity = bin_items
                .as_ref()
                .and_then(|m| m.get(&key))
                .and_then(|it| it.get("Rarity"))
                .and_then(Value::as_u64)
                .and_then(map_table_rarity_to_stars);
            discs.push(CatalogEntry {
                id,
                name,
                extra: rarity.map(|s| format!("{}★", s)),
                rarity,
            });
        }
        discs.sort_by(|a, b| b.rarity.unwrap_or(0).cmp(&a.rarity.unwrap_or(0)).then(a.id.cmp(&b.id)));
    }

    GmCatalog {
        items,
        characters,
        discs,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rarity_mapping_matches_game_table_convention() {
        assert_eq!(map_table_rarity_to_stars(1), Some(5));
        assert_eq!(map_table_rarity_to_stars(2), Some(4));
        assert_eq!(map_table_rarity_to_stars(3), Some(3));
        assert_eq!(map_table_rarity_to_stars(4), Some(2));
        assert_eq!(map_table_rarity_to_stars(5), Some(1));
        assert_eq!(map_table_rarity_to_stars(0), None);
    }

    #[test]
    fn resolve_lang_dir_prefers_requested_locale_with_fallback() {
        let root = std::env::temp_dir().join(format!("nebula_lang_test_{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(root.join("zh_CN")).unwrap();
        fs::create_dir_all(root.join("ja_JP")).unwrap();
        fs::write(root.join("zh_CN").join("Item.json"), b"{}").unwrap();
        fs::write(root.join("ja_JP").join("Item.json"), b"{}").unwrap();

        assert_eq!(resolve_lang_dir(&root, Some("ja-JP")), root.join("ja_JP"));
        assert_eq!(resolve_lang_dir(&root, Some("zh-CN")), root.join("zh_CN"));
        // en_US missing -> falls back to zh_CN
        assert_eq!(resolve_lang_dir(&root, Some("en-US")), root.join("zh_CN"));

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn embedded_i18n_provides_zh_ja_en_character_and_disc_names() {
        let embedded = load_embedded_names();
        assert_eq!(embedded.characters.len(), 44);
        assert_eq!(embedded.discs.len(), 116);
        assert_eq!(pick_embedded(embedded.characters.get("103"), "zh-CN"), Some("琥珀"));
        assert_eq!(pick_embedded(embedded.characters.get("103"), "ja-JP"), Some("コハク"));
        assert_eq!(pick_embedded(embedded.characters.get("103"), "en-US"), Some("Amber"));
        assert_eq!(pick_embedded(embedded.discs.get("211001"), "zh-CN"), Some("朝霭"));
        assert_eq!(pick_embedded(embedded.discs.get("211001"), "ja-JP"), Some("朝靄"));
        assert_eq!(pick_embedded(embedded.discs.get("211001"), "en-US"), Some("Crisp Morning"));
    }
}
