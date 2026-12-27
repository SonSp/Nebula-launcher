export interface GmPreset {
  label: string;
  command: string;
  description: string;
}

export interface LauncherConfig {
  projectRoot: string;
  javaExe: string;
  serverJar: string;
  mitmdumpExe: string;
  mitmConfDir: string;
  proxyScript: string;
  gameExe: string;
  savesDir: string;
  closeToTray: boolean;
  closeAction: 'ask' | 'tray' | 'exit_stop' | 'exit_keep';
  autoBackupOnStart: boolean;
  autoBackupOnStop: boolean;
  gameLaunchDelayMs: number;
  uiLanguage: string;
  maxAutoBackups: number;
  wallpaperPath: string | null;
  wallpaperBlur: number;
  wallpaperOpacity: number;
  gmPresets: GmPreset[];
}

export interface ServerConfigView {
  customDataVersion: number;
  region: string;
  language: string;
  httpPort: number;
  dbPort: number;
  expRate: number;
  autoCreateAccount: boolean;
  skipIntro: boolean;
  unlockInstances: boolean;
  unlockAllStoryCgs: boolean;
  showAllSkinInMall: boolean;
  finaleEchoingForceOpen: boolean;
  finaleEchoingUnlockAll: boolean;
  welcomeMailEnabled: boolean;
}

export interface PortInfo {
  port: number;
  listening: boolean;
  pid: number | null;
  processName: string | null;
  conflict: boolean;
  healthy: boolean;
}

export interface SystemProxyInfo {
  enabled: boolean;
  server: string;
  overrideOk: boolean;
  overrideRaw: string;
}

export interface NetworkOverview {
  http: PortInfo;
  db: PortInfo;
  systemProxy: SystemProxyInfo;
  certTrusted: boolean | null;
  externalGamePid: number | null;
}

export interface ModuleStatus {
  running: boolean;
  ready: boolean;
  pid: number | null;
  uptimeSecs: number;
}

export interface RuntimeStatus {
  server: ModuleStatus;
  proxy: ModuleStatus;
  game: ModuleStatus;
  network: NetworkOverview;
}

export interface LogEntry {
  id: number;
  channel: 'server' | 'proxy';
  level: 'info' | 'warn' | 'error' | 'gm' | 'system';
  timestamp: string;
  text: string;
}

export interface LaunchProgress {
  step: string;
  message: string;
  done: boolean;
  error: string | null;
}

export interface SaveSlotMeta {
  id: string;
  name: string;
  note: string;
  createdAt: string;
  sizeBytes: number;
  sha256: string;
  includesConfig: boolean;
  isAuto: boolean;
  autoKind?: string | null;
}

export interface LiveSaveInfo {
  exists: boolean;
  path: string;
  sizeBytes: number;
  modifiedAt: string | null;
}

export interface SavesListResponse {
  live: LiveSaveInfo;
  slots: SaveSlotMeta[];
}

export interface CatalogEntry {
  id: number;
  name: string;
  extra: string | null;
  rarity: number | null;
}

export interface GmCatalog {
  items: CatalogEntry[];
  characters: CatalogEntry[];
  discs: CatalogEntry[];
}

export type GmRiskLevel = 'safe' | 'confirm2' | 'confirm3';

export interface PendingGmAction {
  title: string;
  summary: string;
  command: string;
  risk: GmRiskLevel;
}

export type TabId = 'dashboard' | 'logs' | 'gm' | 'saves' | 'settings';
