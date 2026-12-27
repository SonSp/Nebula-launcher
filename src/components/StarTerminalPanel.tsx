import React, { useEffect, useRef, useState } from 'react';
import { Play, Square, Sparkles, Radio, Loader2 } from 'lucide-react';
import { useI18n } from '../i18n';
import type { LaunchProgress, LogEntry, RuntimeStatus } from '../types';

interface StarTerminalPanelProps {
  status: RuntimeStatus | null;
  recentLogs: LogEntry[];
  busy: boolean;
  progress: LaunchProgress | null;
  onLaunchAll: () => void;
  onStopAll: () => void;
}

const LOG_TS_PREFIX = /^\[\d{2}:\d{2}:\d{2}\]\s*/;

export const StarTerminalPanel: React.FC<StarTerminalPanelProps> = ({
  status,
  recentLogs,
  busy,
  progress,
  onLaunchAll,
  onStopAll,
}) => {
  const { t } = useI18n();
  const [clock, setClock] = useState(() => new Date());
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timer = setInterval(() => setClock(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const visibleLogs = recentLogs.slice(-14);

  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [visibleLogs.length]);

  const anyBackendRunning = Boolean(status?.server.running || status?.proxy.running);
  const allReady = Boolean(status?.server.ready && status?.proxy.ready);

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
            {allReady ? t('term.online') : t('term.standby')}
          </span>
        </div>

        <div className="phone-hero">
          <div className="hero-label">STELLA SORA · NEBULA</div>
          <div className="hero-title">
            {allReady
              ? t('term.heroRunning')
              : anyBackendRunning
              ? t('term.heroPartial')
              : t('term.heroStandby')}
          </div>
          <div className="hero-sub">{t('term.heroSub')}</div>
        </div>

        <div className="pipeline-list">
          <div className={`pipeline-item ${status?.server.ready ? 'ok' : status?.server.running ? 'wait' : ''}`}>
            <span className="left">
              <span className="dot" />
              {t('term.stepServer')}
            </span>
            <span style={{ fontSize: 11, color: '#5c7199' }}>
              {status?.server.ready
                ? t('dash.stateReady')
                : status?.server.running
                ? t('dash.stateStarting')
                : t('dash.stateNotStarted')}
            </span>
          </div>
          <div className={`pipeline-item ${status?.proxy.ready ? 'ok' : status?.proxy.running ? 'wait' : ''}`}>
            <span className="left">
              <span className="dot" />
              {t('term.stepProxy')}
            </span>
            <span style={{ fontSize: 11, color: '#5c7199' }}>
              {status?.proxy.ready
                ? t('dash.stateReady')
                : status?.proxy.running
                ? t('dash.stateStarting')
                : t('dash.stateNotStarted')}
            </span>
          </div>
          <div className={`pipeline-item ${status?.game.running ? 'ok' : ''}`}>
            <span className="left">
              <span className="dot" />
              {t('term.stepGame')}
            </span>
            <span style={{ fontSize: 11, color: '#5c7199' }}>
              {status?.game.running ? t('dash.stateRunning') : t('dash.stateNotStarted')}
            </span>
          </div>
        </div>

        <div className="mini-log-wrap">
          <div className="mini-log-hdr">{t('term.logHeader')}</div>
          <div className="mini-log" ref={logRef}>
            {visibleLogs.length === 0 ? (
              <div style={{ color: '#6e86b3', textAlign: 'center', margin: 'auto' }}>
                <Sparkles size={14} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                {t('term.logEmpty')}
              </div>
            ) : (
              visibleLogs.map((l) => {
                const body = l.text.replace(LOG_TS_PREFIX, '');
                return (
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
                    [{l.timestamp}] {body}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {progress && (
          <div className={`launch-progress-note ${progress.error ? 'err' : ''}`}>
            {progress.message}
          </div>
        )}

        {anyBackendRunning && !busy ? (
          <button className="cta-launch stop" onClick={onStopAll}>
            <Square size={16} fill="currentColor" />
            {t('term.stopAll')}
          </button>
        ) : (
          <button className="cta-launch" disabled={busy} onClick={onLaunchAll}>
            {busy ? <Loader2 size={18} className="spin" /> : <Play size={18} fill="currentColor" />}
            {busy ? t('term.launching') : t('term.launchAll')}
          </button>
        )}

        <div className="phone-home-bar" />
      </div>
    </aside>
  );
};
