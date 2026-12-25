import React, { useEffect, useState } from 'react';
import { Play, Square, Sparkles, Radio, Loader2 } from 'lucide-react';
import type { LaunchProgress, LogEntry, RuntimeStatus } from '../types';

interface StarTerminalPanelProps {
  status: RuntimeStatus | null;
  recentLogs: LogEntry[];
  busy: boolean;
  progress: LaunchProgress | null;
  onLaunchAll: () => void;
  onStopAll: () => void;
}

export const StarTerminalPanel: React.FC<StarTerminalPanelProps> = ({
  status,
  recentLogs,
  busy,
  progress,
  onLaunchAll,
  onStopAll,
}) => {
  const [clock, setClock] = useState(() => new Date());

  useEffect(() => {
    const t = setInterval(() => setClock(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  const anyBackendRunning = Boolean(status?.server.running || status?.proxy.running);
  const allReady = Boolean(status?.server.ready && status?.proxy.running);

  const hh = String(clock.getHours()).padStart(2, '0');
  const mm = String(clock.getMinutes()).padStart(2, '0');

  return (
    <aside className="terminal-phone">
      <div className="phone-screen">
        <div className="phone-statusbar">
          <span>{hh}:{mm}</span>
          <span style={{ color: '#18d4c4' }}>✦</span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11 }}>
            <Radio size={12} color={allReady ? '#13b89a' : '#8aa0c4'} />
            {allReady ? '在线' : '待机'}
          </span>
        </div>

        <div className="phone-hero">
          <div className="hero-label">STELLA SORA · NEBULA</div>
          <div className="hero-title">
            {allReady ? '私服已就绪' : anyBackendRunning ? '部分组件运行中' : '准备启程'}
          </div>
          <div className="hero-sub">
            无黑框后台托管 · 关闭自动回收进程
          </div>
        </div>

        <div className="pipeline-list">
          <div className={`pipeline-item ${status?.server.ready ? 'ok' : status?.server.running ? 'wait' : ''}`}>
            <span className="left">
              <span className="dot" />
              1. Nebula 服务端
            </span>
            <span style={{ fontSize: 11, color: '#5c7199' }}>
              {status?.server.ready ? '就绪' : status?.server.running ? '启动中' : '未启动'}
            </span>
          </div>
          <div className={`pipeline-item ${status?.proxy.running ? 'ok' : ''}`}>
            <span className="left">
              <span className="dot" />
              2. Mitmproxy 代理
            </span>
            <span style={{ fontSize: 11, color: '#5c7199' }}>
              {status?.proxy.running ? '拦截中' : '未启动'}
            </span>
          </div>
          <div className={`pipeline-item ${status?.game.running ? 'ok' : ''}`}>
            <span className="left">
              <span className="dot" />
              3. 星塔旅人客户端
            </span>
            <span style={{ fontSize: 11, color: '#5c7199' }}>
              {status?.game.running ? '运行中' : '未启动'}
            </span>
          </div>
        </div>

        <div className="mini-log">
          {recentLogs.length === 0 ? (
            <div style={{ color: '#6e86b3', textAlign: 'center', margin: 'auto' }}>
              <Sparkles size={14} style={{ verticalAlign: 'middle', marginRight: 4 }} />
              等待日志流...
            </div>
          ) : (
            recentLogs.slice(-6).map((l) => (
              <div
                key={l.id}
                className="mini-log-line"
                style={{
                  color:
                    l.level === 'error'
                      ? '#ff8e9e'
                      : l.level === 'warn'
                      ? '#ffd37d'
                      : l.level === 'gm'
                      ? '#5ef2e3'
                      : l.level === 'system'
                      ? '#96c2ff'
                      : '#d6e4ff',
                }}
              >
                [{l.timestamp}] {l.text}
              </div>
            ))
          )}
        </div>

        {progress && (
          <div className={`launch-progress-note ${progress.error ? 'err' : ''}`}>
            {progress.message}
          </div>
        )}

        {anyBackendRunning && !busy ? (
          <button className="cta-launch stop" onClick={onStopAll}>
            <Square size={16} fill="currentColor" />
            安全停止全部
          </button>
        ) : (
          <button className="cta-launch" disabled={busy} onClick={onLaunchAll}>
            {busy ? <Loader2 size={18} className="spin" /> : <Play size={18} fill="currentColor" />}
            {busy ? '正在启动...' : '一键启动'}
          </button>
        )}
      </div>
    </aside>
  );
};
