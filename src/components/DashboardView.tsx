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
  const net = status?.network;
  const gameExeName =
    config.gameExe.split(/[\\/]/).filter(Boolean).pop() || 'xtlr.exe';
  const conflicts: { label: string; port: number; pid: number; name: string }[] = [];
  if (net?.http.conflict && net.http.pid) {
    conflicts.push({
      label: 'HTTP 端口',
      port: net.http.port,
      pid: net.http.pid,
      name: net.http.processName || '未知进程',
    });
  }
  if (net?.db.conflict && net.db.pid) {
    conflicts.push({
      label: 'DB 端口',
      port: net.db.port,
      pid: net.db.pid,
      name: net.db.processName || '未知进程',
    });
  }

  return (
    <div className="dashboard-grid">
      <div className="dashboard-left">
        <div className="section-header">
          <span>独立模块控制</span>
          <span className="hdr-sub">支持单独启停与实时端口监测</span>
        </div>

        {conflicts.map((c) => (
          <div className="conflict-banner" key={`${c.port}-${c.pid}`}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
              <AlertTriangle size={16} />
              {c.label} :{c.port} 被外部进程占用 — {c.name} (PID {c.pid})
            </span>
            <button
              className="btn danger sm"
              onClick={() => onAction(() => api.killPortProcess(c.pid), `已结束占用进程 PID ${c.pid}`)}
            >
              结束占用进程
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
                  Nebula 服务端
                  <span
                    className={`state-badge ${
                      status?.server.ready ? 'on' : status?.server.running ? 'starting' : ''
                    }`}
                  >
                    {status?.server.ready ? '运行中' : status?.server.running ? '启动中' : '已停止'}
                  </span>
                </div>
                <div className="module-desc">服务核心：{config.serverJar}</div>
              </div>
            </div>
            <div className="module-actions">
              {!status?.server.running ? (
                <button
                  className="btn primary sm"
                  onClick={() => onAction(api.startServer, '正在启动 Nebula 服务端...')}
                >
                  <Play size={13} fill="currentColor" /> 启动
                </button>
              ) : (
                <>
                  <button
                    className="btn sm"
                    onClick={() => onAction(api.restartServer, '正在重启 Nebula 服务端...')}
                  >
                    <RotateCw size={13} /> 重启
                  </button>
                  <button
                    className="btn danger sm"
                    onClick={() => onAction(api.stopServer, 'Nebula 服务端已停止')}
                  >
                    <Square size={12} fill="currentColor" /> 停止
                  </button>
                </>
              )}
            </div>
          </div>
          <div className="module-meta">
            <span className="meta-chip">PID: {status?.server.pid ?? '—'}</span>
            <span className="meta-chip">运行: {formatUptime(status?.server.uptimeSecs ?? 0)}</span>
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
                  Mitmproxy 定向代理
                  <span
                    className={`state-badge ${
                      status?.proxy.ready ? 'on' : status?.proxy.running ? 'starting' : ''
                    }`}
                  >
                    {status?.proxy.ready ? '就绪' : status?.proxy.running ? '启动中' : '已停止'}
                  </span>
                </div>
                <div className="module-desc">进程定向代理：local:{gameExeName}</div>
              </div>
            </div>
            <div className="module-actions">
              {!status?.proxy.running ? (
                <button
                  className="btn primary sm"
                  onClick={() => onAction(api.startProxy, '正在启动 Mitmproxy 代理...')}
                >
                  <Play size={13} fill="currentColor" /> 启动
                </button>
              ) : (
                <>
                  <button
                    className="btn sm"
                    onClick={() => onAction(api.restartProxy, '正在重启 Mitmproxy 代理...')}
                  >
                    <RotateCw size={13} /> 重启
                  </button>
                  <button
                    className="btn danger sm"
                    onClick={() => onAction(api.stopProxy, 'Mitmproxy 代理已停止')}
                  >
                    <Square size={12} fill="currentColor" /> 停止
                  </button>
                </>
              )}
            </div>
          </div>
          <div className="module-meta">
            <span className="meta-chip">PID: {status?.proxy.pid ?? '—'}</span>
            <span className="meta-chip">运行: {formatUptime(status?.proxy.uptimeSecs ?? 0)}</span>
            <span className="meta-chip">
              CA: {net?.certTrusted === true ? '已信任' : net?.certTrusted === false ? '未信任' : '待启动校验'}
            </span>
            <span className="meta-chip">
              绕过: {net?.systemProxy.overrideOk ? '正常' : '启动时刷新'}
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
                  星塔旅人客户端
                  <span className={`state-badge ${status?.game.running ? 'on' : ''}`}>
                    {status?.game.running ? '运行中' : '未启动'}
                  </span>
                </div>
                <div className="module-desc">启动游戏客户端：{gameExeName}</div>
              </div>
            </div>
            <div className="module-actions">
              {!status?.game.running ? (
                <button
                  className="btn navy sm"
                  onClick={() => onAction(api.startGame, '正在启动星塔旅人客户端...')}
                >
                  <Play size={13} fill="currentColor" /> 启动游戏
                </button>
              ) : (
                <button
                  className="btn danger sm"
                  onClick={() => onAction(api.stopGame, '已结束游戏客户端')}
                >
                  <Square size={12} fill="currentColor" /> 结束游戏
                </button>
              )}
            </div>
          </div>
          <div className="module-meta">
            <span className="meta-chip">PID: {status?.game.pid ?? '—'}</span>
            <span className="meta-chip">模式: 直启模式</span>
          </div>
        </div>

        <div className="quick-strip">
          <button className="quick-tile" onClick={() => onSwitchTab('logs')}>
            <ScrollText size={16} color="#0ca99c" />
            <span>查看实时日志 / GM</span>
          </button>
          <button className="quick-tile" onClick={() => onSwitchTab('saves')}>
            <Archive size={16} color="#0ca99c" />
            <span>时空存档管理</span>
          </button>
          <button
            className="quick-tile"
            onClick={() =>
              onAction(() => api.openFolder(config.projectRoot), '已打开项目目录')
            }
          >
            <FolderOpen size={16} color="#0ca99c" />
            <span>打开项目文件夹</span>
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
