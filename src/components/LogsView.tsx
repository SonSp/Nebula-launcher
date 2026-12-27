import React, { useEffect, useMemo, useRef, useState } from 'react';
import { save } from '@tauri-apps/plugin-dialog';
import { Download, Send, Trash2, Lock, Unlock } from 'lucide-react';
import { api } from '../api';
import { useI18n } from '../i18n';
import type { GmPreset, LogEntry, PendingGmAction } from '../types';
import { classifyRawGmRisk } from './GmView';

interface LogsViewProps {
  serverLogs: LogEntry[];
  proxyLogs: LogEntry[];
  serverRunning: boolean;
  gmPresets: GmPreset[];
  onClearLocal: (channel: 'server' | 'proxy') => void;
  onRequestGm: (action: PendingGmAction) => void;
  onNotify: (msg: string, isErr?: boolean) => void;
}

export const LogsView: React.FC<LogsViewProps> = ({
  serverLogs,
  proxyLogs,
  serverRunning,
  gmPresets,
  onClearLocal,
  onRequestGm,
  onNotify,
}) => {
  const { t } = useI18n();
  const [channel, setChannel] = useState<'server' | 'proxy'>('server');
  const [search, setSearch] = useState('');
  const [levelFilter, setLevelFilter] = useState<'all' | 'info' | 'warn' | 'error'>('all');
  const [autoScroll, setAutoScroll] = useState(true);
  const [gmInput, setGmInput] = useState('');
  const consoleRef = useRef<HTMLDivElement>(null);

  const rawLogs = channel === 'server' ? serverLogs : proxyLogs;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rawLogs.filter((l) => {
      if (levelFilter === 'error' && l.level !== 'error') return false;
      if (levelFilter === 'warn' && l.level !== 'warn' && l.level !== 'error') return false;
      if (q && !l.text.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [rawLogs, search, levelFilter]);

  useEffect(() => {
    if (autoScroll && consoleRef.current) {
      consoleRef.current.scrollTop = consoleRef.current.scrollHeight;
    }
  }, [filtered.length, autoScroll, channel]);

  const handleClear = async () => {
    await api.clearLogs(channel);
    onClearLocal(channel);
    onNotify(t('logs.clearedToast'));
  };

  const handleExport = async () => {
    try {
      const dest = await save({
        title: t('logs.exportTitle'),
        defaultPath: `nebula-${channel}-logs.log`,
        filters: [{ name: 'Log Files', extensions: ['log', 'txt'] }],
      });
      if (!dest) return;
      await api.exportLogs(channel, dest);
      onNotify(t('logs.exportedToast', { path: dest }));
    } catch (e) {
      onNotify(String(e), true);
    }
  };

  const handleSendGm = (cmdOverride?: string) => {
    const cmd = (cmdOverride ?? gmInput).trim();
    if (!cmd) return;
    const risk = classifyRawGmRisk(cmd);
    if (!cmdOverride) setGmInput('');
    onRequestGm({
      title: risk === 'confirm3' ? t('gm.rawTitleDanger') : t('gm.rawTitleNormal'),
      summary: risk === 'confirm3' ? t('gm.rawSummaryDanger') : t('gm.rawSummaryNormal'),
      command: cmd,
      risk,
    });
  };

  return (
    <div className="stella-card logs-shell">
      <div className="logs-toolbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div className="seg-group">
            <button
              className={`seg-btn ${channel === 'server' ? 'active' : ''}`}
              onClick={() => setChannel('server')}
            >
              {t('logs.serverTab', { count: serverLogs.length })}
            </button>
            <button
              className={`seg-btn ${channel === 'proxy' ? 'active' : ''}`}
              onClick={() => setChannel('proxy')}
            >
              {t('logs.proxyTab', { count: proxyLogs.length })}
            </button>
          </div>

          <div className="seg-group">
            {(['all', 'warn', 'error'] as const).map((lv) => (
              <button
                key={lv}
                className={`seg-btn ${levelFilter === lv ? 'active' : ''}`}
                onClick={() => setLevelFilter(lv)}
              >
                {lv === 'all'
                  ? t('logs.levelAll')
                  : lv === 'warn'
                  ? t('logs.levelWarn')
                  : t('logs.levelError')}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <input
            className="input"
            style={{ width: 185 }}
            placeholder={t('logs.searchPlaceholder')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <button
            className={`btn sm ${autoScroll ? 'primary' : ''}`}
            onClick={() => setAutoScroll((v) => !v)}
          >
            {autoScroll ? <Lock size={12} /> : <Unlock size={12} />}
            {autoScroll ? t('logs.autoScroll') : t('logs.scrollPaused')}
          </button>
          <button className="btn sm" onClick={handleExport}>
            <Download size={12} /> {t('common.export')}
          </button>
          <button className="btn sm" onClick={handleClear}>
            <Trash2 size={12} /> {t('common.clear')}
          </button>
        </div>
      </div>

      <div className="log-console" ref={consoleRef}>
        {filtered.length === 0 ? (
          <div style={{ color: '#6f88b5', padding: 20, textAlign: 'center' }}>
            {t('logs.empty')}
          </div>
        ) : (
          filtered.map((l) => {
            const body = l.text.replace(/^\[\d{2}:\d{2}:\d{2}\]\s*/, '');
            return (
              <div key={l.id} className={`log-row ${l.level}`}>
                <span className="log-ts">[{l.timestamp}]</span>
                <span className="log-msg">{body}</span>
              </div>
            );
          })
        )}
      </div>

      {channel === 'server' && (
        <div className="gm-bar">
          <div className="gm-presets">
            <span style={{ fontSize: 11.5, fontWeight: 800, color: '#253c6b' }}>
              {t('logs.gmLabel')}
            </span>
            {gmPresets.map((p) => (
              <button
                key={p.command}
                className="gm-chip"
                title={p.command}
                disabled={!serverRunning}
                onClick={() => handleSendGm(p.command)}
              >
                {p.command}
              </button>
            ))}
          </div>
          <div className="field-row">
            <input
              className="input"
              style={{ fontFamily: 'var(--font-mono)' }}
              placeholder={
                serverRunning
                  ? t('logs.gmPlaceholderOnline')
                  : t('logs.gmPlaceholderOffline')
              }
              disabled={!serverRunning}
              value={gmInput}
              onChange={(e) => setGmInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSendGm();
              }}
            />
            <button
              className="btn navy"
              disabled={!serverRunning || !gmInput.trim()}
              onClick={() => handleSendGm()}
            >
              <Send size={13} /> {t('common.send')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
