import { invoke } from '@tauri-apps/api/core';
import type {
  GmCatalog,
  LauncherConfig,
  LogEntry,
  RuntimeStatus,
  SaveSlotMeta,
  SavesListResponse,
  ServerConfigView,
} from './types';

export const api = {
  getLauncherConfig: () => invoke<LauncherConfig>('get_launcher_config'),
  saveLauncherConfig: (cfg: LauncherConfig) => invoke<void>('save_launcher_config', { cfg }),
  autoDetectConfig: (existingRoot?: string) =>
    invoke<LauncherConfig>('auto_detect_launcher_config', { existingRoot: existingRoot ?? null }),
  readWallpaperDataUrl: (path: string) => invoke<string>('read_wallpaper_data_url', { path }),
  getServerConfig: () => invoke<ServerConfigView>('get_server_config'),
  saveServerConfig: (patch: ServerConfigView, reloadAfter: boolean) =>
    invoke<void>('save_server_config', { patch, reloadAfter }),

  getRuntimeStatus: () => invoke<RuntimeStatus>('get_runtime_status'),
  getLogs: (channel: 'server' | 'proxy') => invoke<LogEntry[]>('get_logs', { channel }),
  clearLogs: (channel: 'server' | 'proxy' | 'all') => invoke<void>('clear_logs', { channel }),
  exportLogs: (channel: 'server' | 'proxy', destPath: string) =>
    invoke<void>('export_logs', { channel, destPath }),

  startServer: () => invoke<void>('start_server'),
  stopServer: () => invoke<void>('stop_server'),
  restartServer: () => invoke<void>('restart_server'),
  getGmCatalog: (lang?: string) => invoke<GmCatalog>('get_gm_catalog', { lang: lang ?? null }),
  executeGmCommand: (command: string, backupBefore: boolean) =>
    invoke<SaveSlotMeta | null>('execute_gm_command', { command, backupBefore }),
  sendServerCommand: (command: string) => invoke<void>('send_server_command', { command }),

  startProxy: () => invoke<void>('start_proxy'),
  stopProxy: () => invoke<void>('stop_proxy'),
  restartProxy: () => invoke<void>('restart_proxy'),

  startGame: () => invoke<number>('start_game'),
  stopGame: () => invoke<void>('stop_game'),

  launchAll: () => invoke<void>('launch_all'),
  stopAll: () => invoke<void>('stop_all'),
  killPortProcess: (pid: number) => invoke<void>('kill_port_process', { pid }),
  performCloseAction: (action: 'tray' | 'exit_stop' | 'exit_keep', remember: boolean) =>
    invoke<void>('perform_close_action', { action, remember }),
  openExternalUrl: (url: string) => invoke<void>('open_external_url', { url }),
  openFolder: (path: string) => invoke<void>('open_folder', { path }),

  listSaves: () => invoke<SavesListResponse>('list_saves'),
  createSave: (name: string, note: string, includeConfig: boolean, restartIfRunning: boolean) =>
    invoke<SaveSlotMeta>('create_save', { name, note, includeConfig, restartIfRunning }),
  restoreSave: (slotId: string, restoreConfig: boolean, restartIfRunning: boolean) =>
    invoke<SaveSlotMeta | null>('restore_save', { slotId, restoreConfig, restartIfRunning }),
  renameSave: (slotId: string, name: string, note: string) =>
    invoke<SaveSlotMeta>('rename_save', { slotId, name, note }),
  deleteSave: (slotId: string) => invoke<void>('delete_save', { slotId }),
  exportSaveZip: (slotId: string, destPath: string) =>
    invoke<void>('export_save_zip', { slotId, destPath }),
  importSaveZip: (srcPath: string) => invoke<SaveSlotMeta>('import_save_zip', { srcPath }),
};

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatUptime(secs: number): string {
  if (secs <= 0) return '—';
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
