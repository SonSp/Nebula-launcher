# Nebula-launcher

A Tauri v2 desktop launcher and control center for local *Stella Sora* (`Nebula`) server instances.

## Features

- **Unified & Independent Controls**: One-click start/stop for the full stack, or manage the Nebula server, Mitmproxy (`local:xtlr.exe`), and game client individually.
- **Process Hosting**: Runs background services without console windows (`CREATE_NO_WINDOW`) and binds them to a Win32 Job Object for clean shutdown.
- **Privilege Handling**: Requests Administrator elevation once at startup for packet redirection and launches the game client with standard desktop privileges (`CreateProcessWithTokenW`).
- **Logs & GM Console**: Real-time log streams for server and proxy channels with search, level filtering, auto-scroll lock, export, and a GM command input bar with presets.
- **Port & Network Monitoring**: Periodically probes HTTP health, database port, local proxy bypass rules (`ProxyOverride`), and port conflicts with PID termination support.
- **Save Management**: Slot-based snapshots for `database.mv` (and optional `config.json`) with SHA-256 verification, pre-restore protection snapshots, configurable automatic backups on server start and stop, and ZIP import/export.
- **Configuration & Tray**: Visual editor for `server/data/config.json` (preserves unknown keys), custom local wallpaper support, and system tray integration.

## Usage

Place the compiled `Nebula-launcher.exe` in your server project root directory and launch it. On first run, the launcher detects available runtime paths and writes local settings to `launcher-config.json`.

## Build

```bat
build-launcher.bat
```
