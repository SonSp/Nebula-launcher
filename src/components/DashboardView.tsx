import React from 'react';
import {
  Server,
  ShieldCheck,
  Gamepad2,
  Play,
  RotateCw,
  Square,
  AlertTriangle,
  FolderOpen,
  ScrollText,
  Archive,
} from 'lucide-react';
import { api, formatUptime } from '../api';
import { useI18n } from '../i18n';
import type { LaunchProgress, LauncherConfig, LogEntry, RuntimeStatus, TabId } from '../types';
import { StarTerminalPanel } from './StarTerminalPanel';

interface DashboardViewProps {
  config: LauncherConfig;
  status: RuntimeStatus | null;
  recentLogs: LogEntry[];
  busy: boolean;
  progress: LaunchProgress | null;
  onAction: (fn: () => Promise<unknown>, okMsg: string) => void;
  onLaunchAll: () => void;
  onStopAll: () => void;
  onSwitchTab: (tab: TabId) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  config,
  status,
  recentLogs,
  busy,
  progress,
  onAction,
  onLaunchAll,
  onStopAll,
  onSwitchTab,
}) => {
  const { t } = useI18n();
  const net = status?.network;
  const gameExeName =
    config.gameExe.split(/[\\/]/).filter(Boolean).pop() || 'xtlr.exe';
  const conflicts: { label: string; port: number; pid: number; name: string }[] = [];
  if (net?.http.conflict && net.http.pid) {
    conflicts.push({
      label: t('dash.conflictHttp'),
      port: net.http.port,
      pid: net.http.pid,
      name: net.http.processName || t('common.unknownProcess'),
    });
  }
  if (net?.db.conflict && net.db.pid) {
    conflicts.push({
      label: t('dash.conflictDb'),
      port: net.db.port,
      pid: net.db.pid,
      name: net.db.processName || t('common.unknownProcess'),
    });
  }

  return (
    <div className="dashboard-grid">
      <div className="dashboard-left">
        <div className="section-header">
          <span>{t('dash.sectionTitle')}</span>
          <span className="hdr-sub">{t('dash.sectionSub')}</span>
        </div>

        {conflicts.map((c) => (
          <div className="conflict-banner" key={`${c.port}-${c.pid}`}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
              <AlertTriangle size={16} />
              {t('dash.conflictMsg', { label: c.label, port: c.port, name: c.name, pid: c.pid })}
            </span>
            <button
              className="btn danger sm"
              onClick={() =>
                onAction(() => api.killPortProcess(c.pid), t('dash.killedPid', { pid: c.pid }))
              }
            >
              {t('dash.killConflict')}
            </button>
          </div>
        ))}

        {/* Server Card */}
        <div className={`stella-card corner-brackets module-card ${status?.server.running ? 'running active' : ''}`}>
          <span className="cb-bl" />
          <span className="cb-br" />
          <div className="module-top">
            <div className="module-identity">
              <div className="module-icon">
                <Server size={22} />
              </div>
              <div>
                <div className="module-name">
                  {t('dash.serverName')}
                  <span
                    className={`state-badge ${
                      status?.server.ready ? 'on' : status?.server.running ? 'starting' : ''
                    }`}
                  >
                    {status?.server.ready
                      ? t('dash.stateRunning')
                      : status?.server.running
                      ? t('dash.stateStarting')
                      : t('dash.stateStopped')}
                  </span>
                </div>
                <div className="module-desc">{t('dash.serverDesc', { jar: config.serverJar })}</div>
              </div>
            </div>
            <div className="module-actions">
              {!status?.server.running ? (
                <button
                  className="btn primary sm"
                  onClick={() => onAction(api.startServer, t('dash.serverStartingToast'))}
                >
                  <Play size={13} fill="currentColor" /> {t('common.start')}
                </button>
              ) : (
                <>
                  <button
                    className="btn sm"
                    onClick={() => onAction(api.restartServer, t('dash.serverRestartingToast'))}
                  >
                    <RotateCw size={13} /> {t('common.restart')}
                  </button>
                  <button
                    className="btn danger sm"
                    onClick={() => onAction(api.stopServer, t('dash.serverStoppedToast'))}
                  >
                    <Square size={12} fill="currentColor" /> {t('common.stop')}
                  </button>
                </>
              )}
            </div>
          </div>
          <div className="module-meta">
            <span className="meta-chip">PID: {status?.server.pid ?? '—'}</span>
            <span className="meta-chip">{t('dash.uptime')}: {formatUptime(status?.server.uptimeSecs ?? 0)}</span>
            <span className="meta-chip">HTTP: :{net?.http.port ?? 80} {net?.http.healthy ? '✓' : '—'}</span>
            <span className="meta-chip">DB: :{net?.db.port ?? 27017} {net?.db.listening ? '✓' : '—'}</span>
          </div>
        </div>

        {/* Proxy Card */}
        <div className={`stella-card corner-brackets module-card ${status?.proxy.running ? 'running active' : ''}`}>
          <span className="cb-bl" />
          <span className="cb-br" />
          <div className="module-top">
            <div className="module-identity">
              <div className="module-icon">
                <ShieldCheck size={22} />
              </div>
              <div>
                <div className="module-name">
                  {t('dash.proxyName')}
                  <span
                    className={`state-badge ${
                      status?.proxy.ready ? 'on' : status?.proxy.running ? 'starting' : ''
                    }`}
                  >
                    {status?.proxy.ready
                      ? t('dash.stateReady')
                      : status?.proxy.running
                      ? t('dash.stateStarting')
                      : t('dash.stateStopped')}
                  </span>
                </div>
                <div className="module-desc">{t('dash.proxyDesc', { exe: gameExeName })}</div>
              </div>
            </div>
            <div className="module-actions">
              {!status?.proxy.running ? (
                <button
                  className="btn primary sm"
                  onClick={() => onAction(api.startProxy, t('dash.proxyStartingToast'))}
                >
                  <Play size={13} fill="currentColor" /> {t('common.start')}
                </button>
              ) : (
                <>
                  <button
                    className="btn sm"
                    onClick={() => onAction(api.restartProxy, t('dash.proxyRestartingToast'))}
                  >
                    <RotateCw size={13} /> {t('common.restart')}
                  </button>
                  <button
                    className="btn danger sm"
                    onClick={() => onAction(api.stopProxy, t('dash.proxyStoppedToast'))}
                  >
                    <Square size={12} fill="currentColor" /> {t('common.stop')}
                  </button>
                </>
              )}
            </div>
          </div>
          <div className="module-meta">
            <span className="meta-chip">PID: {status?.proxy.pid ?? '—'}</span>
            <span className="meta-chip">{t('dash.uptime')}: {formatUptime(status?.proxy.uptimeSecs ?? 0)}</span>
            <span className="meta-chip">
              {t('dash.caLabel')}:{' '}
              {net?.certTrusted === true
                ? t('dash.caTrusted')
                : net?.certTrusted === false
                ? t('dash.caUntrusted')
                : t('dash.caPending')}
            </span>
            <span className="meta-chip">
              {t('dash.bypassLabel')}:{' '}
              {net?.systemProxy.overrideOk ? t('dash.bypassOk') : t('dash.bypassPending')}
            </span>
          </div>
        </div>

        {/* Game Card */}
        <div className={`stella-card corner-brackets module-card ${status?.game.running ? 'running active' : ''}`}>
          <span className="cb-bl" />
          <span className="cb-br" />
          <div className="module-top">
            <div className="module-identity">
              <div className="module-icon">
                <Gamepad2 size={22} />
              </div>
              <div>
                <div className="module-name">
                  {t('dash.gameName')}
                  <span className={`state-badge ${status?.game.running ? 'on' : ''}`}>
                    {status?.game.running ? t('dash.stateRunning') : t('dash.stateNotStarted')}
                  </span>
                </div>
                <div className="module-desc">{t('dash.gameDesc', { exe: gameExeName })}</div>
              </div>
            </div>
            <div className="module-actions">
              {!status?.game.running ? (
                <button
                  className="btn navy sm"
                  onClick={() => onAction(api.startGame, t('dash.gameStartingToast'))}
                >
                  <Play size={13} fill="currentColor" /> {t('dash.startGame')}
                </button>
              ) : (
                <button
                  className="btn danger sm"
                  onClick={() => onAction(api.stopGame, t('dash.gameStoppedToast'))}
                >
                  <Square size={12} fill="currentColor" /> {t('dash.stopGame')}
                </button>
              )}
            </div>
          </div>
          <div className="module-meta">
            <span className="meta-chip">PID: {status?.game.pid ?? '—'}</span>
            <span className="meta-chip">{t('dash.gameMode')}</span>
          </div>
        </div>

        <div className="quick-strip">
          <button className="quick-tile" onClick={() => onSwitchTab('logs')}>
            <ScrollText size={16} color="#0ca99c" />
            <span>{t('dash.quickLogs')}</span>
          </button>
          <button className="quick-tile" onClick={() => onSwitchTab('saves')}>
            <Archive size={16} color="#0ca99c" />
            <span>{t('dash.quickSaves')}</span>
          </button>
          <button
            className="quick-tile"
            onClick={() =>
              onAction(() => api.openFolder(config.projectRoot), t('dash.folderOpenedToast'))
            }
          >
            <FolderOpen size={16} color="#0ca99c" />
            <span>{t('dash.quickFolder')}</span>
          </button>
        </div>
      </div>

      <StarTerminalPanel
        status={status}
        recentLogs={recentLogs}
        busy={busy}
        progress={progress}
        onLaunchAll={onLaunchAll}
        onStopAll={onStopAll}
      />
    </div>
  );
};
