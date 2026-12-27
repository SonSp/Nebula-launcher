import React, { useCallback, useEffect, useState } from 'react';
import { listen } from '@tauri-apps/api/event';
import { LayoutDashboard, ScrollText, Archive, Settings, Terminal, Globe } from 'lucide-react';
import { api } from './api';
import { UI_LOCALES, normalizeLocale, useI18n, type UiLocale } from './i18n';
import type {
  LaunchProgress,
  LauncherConfig,
  LogEntry,
  PendingGmAction,
  RuntimeStatus,
  ServerConfigView,
  TabId,
} from './types';
import { TitleBar } from './components/TitleBar';
import { DashboardView } from './components/DashboardView';
import { LogsView } from './components/LogsView';
import { GmView } from './components/GmView';
import { SavesView } from './components/SavesView';
import { SettingsView } from './components/SettingsView';
import { ConfirmGmModal } from './components/ConfirmGmModal';
import { CloseConfirmModal } from './components/CloseConfirmModal';

const MAX_UI_LOGS = 2000;

export default function App() {
  const { locale, setLocale, t } = useI18n();
  const [tab, setTab] = useState<TabId>('dashboard');
  const [launcherConfig, setLauncherConfig] = useState<LauncherConfig | null>(null);
  const [serverConfig, setServerConfig] = useState<ServerConfigView | null>(null);
  const [wallpaperUrl, setWallpaperUrl] = useState<string | null>(null);
  const [status, setStatus] = useState<RuntimeStatus | null>(null);
  const [serverLogs, setServerLogs] = useState<LogEntry[]>([]);
  const [proxyLogs, setProxyLogs] = useState<LogEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const [gmBusy, setGmBusy] = useState(false);
  const [showCloseModal, setShowCloseModal] = useState(false);
  const [closeBusy, setCloseBusy] = useState(false);
  const [pendingGm, setPendingGm] = useState<PendingGmAction | null>(null);
  const [progress, setProgress] = useState<LaunchProgress | null>(null);
  const [toast, setToast] = useState<{ msg: string; isErr: boolean } | null>(null);

  const notify = useCallback((msg: string, isErr = false) => {
    setToast({ msg, isErr });
    setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 3200);
  }, []);

  const refreshStatus = useCallback(async () => {
    try {
      const s = await api.getRuntimeStatus();
      setStatus(s);
    } catch {
      // ignore transient poll error
    }
  }, []);

  useEffect(() => {
    api
      .getLauncherConfig()
      .then((cfg) => {
        setLauncherConfig(cfg);
        setLocale(normalizeLocale(cfg.uiLanguage));
      })
      .catch((e) => notify(String(e), true));
    api.getServerConfig().then(setServerConfig).catch(() => {});
    api.getLogs('server').then(setServerLogs).catch(() => {});
    api.getLogs('proxy').then(setProxyLogs).catch(() => {});
    refreshStatus();

    const timer = setInterval(refreshStatus, 2000);
    return () => clearInterval(timer);
  }, [refreshStatus, notify, setLocale]);

  useEffect(() => {
    if (launcherConfig?.wallpaperPath) {
      api
        .readWallpaperDataUrl(launcherConfig.wallpaperPath)
        .then(setWallpaperUrl)
        .catch(() => setWallpaperUrl(null));
    } else {
      setWallpaperUrl(null);
    }
  }, [launcherConfig?.wallpaperPath]);

  useEffect(() => {
    const unlistenLog = listen<LogEntry>('log-line', (event) => {
      const entry = event.payload;
      if (entry.channel === 'proxy') {
        setProxyLogs((prev) => {
          const next = [...prev, entry];
          return next.length > MAX_UI_LOGS ? next.slice(-MAX_UI_LOGS) : next;
        });
      } else {
        setServerLogs((prev) => {
          const next = [...prev, entry];
          return next.length > MAX_UI_LOGS ? next.slice(-MAX_UI_LOGS) : next;
        });
      }
    });

    const unlistenProgress = listen<LaunchProgress>('launch-progress', (event) => {
      setProgress(event.payload);
      if (event.payload.done) {
        setBusy(false);
        setTimeout(() => {
          setProgress((p) => (p?.done ? null : p));
        }, 4000);
      }
    });

    const unlistenClose = listen('request-close', () => {
      setShowCloseModal(true);
    });

    return () => {
      unlistenLog.then((f) => f());
      unlistenProgress.then((f) => f());
      unlistenClose.then((f) => f());
    };
  }, []);

  const handleChangeLocale = useCallback(
    async (next: UiLocale) => {
      setLocale(next);
      if (!launcherConfig) return;
      const updated = { ...launcherConfig, uiLanguage: next };
      setLauncherConfig(updated);
      try {
        await api.saveLauncherConfig(updated);
      } catch (e) {
        notify(String(e), true);
      }
    },
    [launcherConfig, notify, setLocale]
  );

  const handleRequestGm = useCallback(
    async (action: PendingGmAction) => {
      if (action.risk === 'safe') {
        try {
          await api.executeGmCommand(action.command, false);
          notify(t('gm.sentToast', { cmd: action.command }));
        } catch (e) {
          notify(String(e), true);
        }
        return;
      }
      setPendingGm(action);
    },
    [notify, t]
  );

  const handleConfirmGm = useCallback(
    async (backupBefore: boolean) => {
      if (!pendingGm) return;
      setGmBusy(true);
      try {
        const meta = await api.executeGmCommand(pendingGm.command, backupBefore);
        notify(
          meta
            ? t('gm.executedWithBackupToast', { name: meta.name, cmd: pendingGm.command })
            : t('gm.executedToast', { cmd: pendingGm.command })
        );
        setPendingGm(null);
      } catch (e) {
        notify(String(e), true);
      } finally {
        setGmBusy(false);
      }
    },
    [pendingGm, notify, t]
  );

  const handleConfirmClose = useCallback(
    async (action: 'tray' | 'exit_stop' | 'exit_keep', remember: boolean) => {
      setCloseBusy(true);
      try {
        if (remember && launcherConfig) {
          setLauncherConfig({
            ...launcherConfig,
            closeAction: action,
            closeToTray: action === 'tray',
          });
        }
        await api.performCloseAction(action, remember);
        if (action === 'tray') {
          setShowCloseModal(false);
        }
      } catch (e) {
        notify(String(e), true);
      } finally {
        setCloseBusy(false);
      }
    },
    [launcherConfig, notify]
  );

  const handleAction = async (fn: () => Promise<unknown>, okMsg: string) => {
    try {
      await fn();
      notify(okMsg);
      await refreshStatus();
    } catch (e) {
      notify(String(e), true);
    }
  };

  const handleLaunchAll = async () => {
    setBusy(true);
    setProgress({ step: 'init', message: t('term.preparing'), done: false, error: null });
    try {
      await api.launchAll();
      notify(t('term.allStartedToast'));
    } catch (e) {
      notify(String(e), true);
    } finally {
      setBusy(false);
      await refreshStatus();
    }
  };

  const handleStopAll = async () => {
    try {
      await api.stopAll();
      notify(t('term.allStoppedToast'));
      await refreshStatus();
    } catch (e) {
      notify(String(e), true);
    }
  };

  const combinedRecent = [...serverLogs.slice(-10), ...proxyLogs.slice(-10)].sort(
    (a, b) => a.id - b.id
  );

  return (
    <div className="app-shell">
      {wallpaperUrl && (
        <div
          className="bg-wallpaper"
          style={{
            backgroundImage: `url("${wallpaperUrl}")`,
            filter: `blur(${launcherConfig?.wallpaperBlur ?? 6}px)`,
            opacity: launcherConfig?.wallpaperOpacity ?? 0.38,
          }}
        />
      )}
      <div className="bg-pattern" />

      <div className="app-chrome">
        <TitleBar
          status={status}
          dataVersion={serverConfig?.customDataVersion ?? null}
          region={serverConfig?.region ?? 'cn'}
        />

        <nav className="nav-bar">
          <div className="nav-tabs">
            <button
              className={`nav-tab ${tab === 'dashboard' ? 'active' : ''}`}
              onClick={() => setTab('dashboard')}
            >
              <LayoutDashboard size={15} />
              <span>{t('nav.dashboard')}</span>
            </button>
            <button
              className={`nav-tab ${tab === 'logs' ? 'active' : ''}`}
              onClick={() => setTab('logs')}
            >
              <ScrollText size={15} />
              <span>{t('nav.logs')}</span>
            </button>
            <button
              className={`nav-tab ${tab === 'gm' ? 'active' : ''}`}
              onClick={() => setTab('gm')}
            >
              <Terminal size={15} />
              <span>{t('nav.gm')}</span>
            </button>
            <button
              className={`nav-tab ${tab === 'saves' ? 'active' : ''}`}
              onClick={() => setTab('saves')}
            >
              <Archive size={15} />
              <span>{t('nav.saves')}</span>
            </button>
            <button
              className={`nav-tab ${tab === 'settings' ? 'active' : ''}`}
              onClick={() => setTab('settings')}
            >
              <Settings size={15} />
              <span>{t('nav.settings')}</span>
            </button>
          </div>

          <div className="lang-switcher" title="UI Language / 界面语言 / 表示言語">
            <Globe size={13} color="#0ca99c" />
            {UI_LOCALES.map((item) => (
              <button
                key={item.code}
                className={`lang-btn ${locale === item.code ? 'active' : ''}`}
                title={item.label}
                onClick={() => handleChangeLocale(item.code)}
              >
                {item.short}
              </button>
            ))}
          </div>
        </nav>

        <main className="main-content">
          {launcherConfig && tab === 'dashboard' && (
            <DashboardView
              config={launcherConfig}
              status={status}
              recentLogs={combinedRecent}
              busy={busy}
              progress={progress}
              onAction={handleAction}
              onLaunchAll={handleLaunchAll}
              onStopAll={handleStopAll}
              onSwitchTab={setTab}
            />
          )}

          {launcherConfig && tab === 'logs' && (
            <LogsView
              serverLogs={serverLogs}
              proxyLogs={proxyLogs}
              serverRunning={Boolean(status?.server.running)}
              gmPresets={launcherConfig.gmPresets}
              onClearLocal={(ch) => (ch === 'proxy' ? setProxyLogs([]) : setServerLogs([]))}
              onRequestGm={handleRequestGm}
              onNotify={notify}
            />
          )}

          {launcherConfig && tab === 'gm' && (
            <GmView
              serverRunning={Boolean(status?.server.running)}
              serverLogs={serverLogs}
              onRequestGm={handleRequestGm}
              onNotify={notify}
            />
          )}

          {launcherConfig && tab === 'saves' && (
            <SavesView
              serverRunning={Boolean(status?.server.running)}
              savesDir={launcherConfig.savesDir}
              onNotify={notify}
            />
          )}

          {launcherConfig && tab === 'settings' && (
            <SettingsView
              launcherConfig={launcherConfig}
              serverRunning={Boolean(status?.server.running)}
              onLauncherConfigSaved={(cfg) => {
                setLauncherConfig(cfg);
                setLocale(normalizeLocale(cfg.uiLanguage));
                api.getServerConfig().then(setServerConfig).catch(() => {});
              }}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      <CloseConfirmModal
        open={showCloseModal}
        hasRunningServices={Boolean(status?.server.running || status?.proxy.running)}
        busy={closeBusy}
        onCancel={() => setShowCloseModal(false)}
        onConfirm={handleConfirmClose}
      />

      <ConfirmGmModal
        action={pendingGm}
        busy={gmBusy}
        onCancel={() => setPendingGm(null)}
        onConfirm={handleConfirmGm}
      />

      {toast && <div className={`toast ${toast.isErr ? 'err' : ''}`}>{toast.msg}</div>}
    </div>
  );
}
