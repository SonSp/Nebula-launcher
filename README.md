# Nebula-launcher

A Tauri v2 desktop launcher and control center for local *Stella Sora* / `Nebula` servers.

## Features
- **One-click Start / Stop All** and **independent start/restart/stop** for Nebula server, Mitmproxy (`local:xtlr.exe`), and the game client.
- **Hidden console execution** (`CREATE_NO_WINDOW`) with Win32 Job Object cleanup.
- **Single UAC prompt** (`requireAdministrator`) with de-elevated game launching (`CreateProcessWithTokenW` + `NO_PROXY`).
- **Live log viewer** for Nebula & Mitmproxy with search, level filtering, auto-scroll lock, export, and an extensible **GM command bar**.
- **Port & network monitoring** (HTTP `/meta/serverlist.html` probe, DB port, Clash `:7890`, `ProxyOverride`, foreign PID conflict killer).
- **Safe save/load manager** with SHA-256 verification, automatic stop/backup/restart flow, mandatory pre-restore safety snapshot, rolling startup backups, and ZIP import/export.
- **Visual `config.json` editor** (preserves unknown keys) and optional **local wallpaper** picker.
- **System tray** integration.

## Build

```bat
build-launcher.bat
```

## Notes
- `launcher-config.json` is generated locally at first run and ignored by Git.
- No personal paths, accounts, or local configs are committed to this repository.
