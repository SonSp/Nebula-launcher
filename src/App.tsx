import React, { useCallback, useEffect, useState } from 'react';
import { listen } from '@tauri-apps/api/event';
import { LayoutDashboard, ScrollText, Archive, Settings, Sparkles } from 'lucide-react';
import { api } from './api';
import type {
  LaunchProgress,
  LauncherConfig,
  LogEntry,
  RuntimeStatus,
  ServerConfigView,
  TabId,
} from './types';
import { TitleBar } from './components/TitleBar';
import { DashboardView } from './components/DashboardView';
import { LogsView } from './components/LogsView';
import { SavesView } from './components/SavesView';
import { SettingsView } from './components/SettingsView';

const MAX_UI_LOGS = 2000;

export default function App() {
  const [tab, setTab] = useState<TabId>('dashboard');
  const [launcherConfig, setLauncherConfig] = useState<LauncherConfig | null>(null);
  const [serverConfig, setServerConfig] = useState<ServerConfigView | null>(null);
  const [wallpaperUrl, setWallpaperUrl] = useState<string | null>(null);
  const [status, setStatus] = useState<RuntimeStatus | null>(null);
  const [serverLogs, setServerLogs] = useState<LogEntry[]>([]);
  const [proxyLogs, setProxyLogs] = useState<LogEntry[]>([]);
  const [busy, setBusy] = useState(false);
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
    api.getLauncherConfig().then(setLauncherConfig).catch((e) => notify(String(e), true));
    api.getServerConfig().then(setServerConfig).catch(() => {});
    api.getLogs('server').then(setServerLogs).catch(() => {});
    api.getLogs('proxy').then(setProxyLogs).catch(() => {});
    refreshStatus();

    const timer = setInterval(refreshStatus, 2000);
    return () => clearInterval(timer);
  }, [refreshStatus, notify]);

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

    return () => {
      unlistenLog.then((f) => f());
      unlistenProgress.then((f) => f());
    };
  }, []);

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
    setProgress({ step: 'init', message: '正在准备启动流水线...', done: false, error: null });
    try {
      await api.launchAll();
      notify('全部组件已启动完成！');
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
      notify('服务端与代理已安全停止');
      await refreshStatus();
    } catch (e) {
      notify(String(e), true);
    }
  };

  const combinedRecent = [...serverLogs.slice(-4), ...proxyLogs.slice(-4)].sort(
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
              <span>控制台</span>
            </button>
            <button
              className={`nav-tab ${tab === 'logs' ? 'active' : ''}`}
              onClick={() => setTab('logs')}
            >
              <ScrollText size={15} />
              <span>日志 &amp; GM</span>
            </button>
            <button
              className={`nav-tab ${tab === 'saves' ? 'active' : ''}`}
              onClick={() => setTab('saves')}
            >
              <Archive size={15} />
              <span>时空存档</span>
            </button>
            <button
              className={`nav-tab ${tab === 'settings' ? 'active' : ''}`}
              onClick={() => setTab('settings')}
            >
              <Settings size={15} />
              <span>系统设置</span>
            </button>
          </div>

          <div className="nav-right-hint">
            <Sparkles size={13} color="#0ca99c" />
            <span>管理员单次提权 · 游戏降权直启</span>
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
                api.getServerConfig().then(setServerConfig).catch(() => {});
              }}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      {toast && <div className={`toast ${toast.isErr ? 'err' : ''}`}>{toast.msg}</div>}
    </div>
  );
}
