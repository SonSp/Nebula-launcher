import React, { useEffect, useMemo, useRef, useState } from 'react';
import { save } from '@tauri-apps/plugin-dialog';
import { Download, Send, Trash2, Lock, Unlock } from 'lucide-react';
import { api } from '../api';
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
    onNotify('已清空当前日志视图');
  };

  const handleExport = async () => {
    try {
      const dest = await save({
        title: '导出日志',
        defaultPath: `nebula-${channel}-logs.log`,
        filters: [{ name: 'Log Files', extensions: ['log', 'txt'] }],
      });
      if (!dest) return;
      await api.exportLogs(channel, dest);
      onNotify(`日志已导出至 ${dest}`);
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
      title: risk === 'confirm3' ? '执行高危 GM 指令' : '执行 GM 指令',
      summary:
        risk === 'confirm3'
          ? '该指令属于全量或破坏性操作，请核对后再执行。'
          : '该指令将修改服务端或玩家数据。',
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
              Nebula 服务端 ({serverLogs.length})
            </button>
            <button
              className={`seg-btn ${channel === 'proxy' ? 'active' : ''}`}
              onClick={() => setChannel('proxy')}
            >
              Mitmproxy 代理 ({proxyLogs.length})
            </button>
          </div>

          <div className="seg-group">
            {(['all', 'warn', 'error'] as const).map((lv) => (
              <button
                key={lv}
                className={`seg-btn ${levelFilter === lv ? 'active' : ''}`}
                onClick={() => setLevelFilter(lv)}
              >
                {lv === 'all' ? '全部' : lv === 'warn' ? '警告+' : '错误'}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <input
            className="input"
            style={{ width: 185 }}
            placeholder="关键词过滤..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <button
            className={`btn sm ${autoScroll ? 'primary' : ''}`}
            onClick={() => setAutoScroll((v) => !v)}
            title="自动滚到底部"
          >
            {autoScroll ? <Lock size={12} /> : <Unlock size={12} />}
            {autoScroll ? '自动滚动' : '已暂停滚动'}
          </button>
          <button className="btn sm" onClick={handleExport}>
            <Download size={12} /> 导出
          </button>
          <button className="btn sm" onClick={handleClear}>
            <Trash2 size={12} /> 清空
          </button>
        </div>
      </div>

      <div className="log-console" ref={consoleRef}>
        {filtered.length === 0 ? (
          <div style={{ color: '#6f88b5', padding: 20, textAlign: 'center' }}>
            暂无匹配的日志记录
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
            <span style={{ fontSize: 11.5, fontWeight: 800, color: '#253c6b' }}>GM 命令：</span>
            {gmPresets.map((p) => (
              <button
                key={p.command}
                className="gm-chip"
                title={p.description}
                disabled={!serverRunning}
                onClick={() => handleSendGm(p.command)}
              >
                {p.label}
              </button>
            ))}
          </div>
          <div className="field-row">
            <input
              className="input"
              style={{ fontFamily: 'var(--font-mono)' }}
              placeholder={
                serverRunning
                  ? '输入 Nebula 控制台命令，例如 !status / !reload / !give 1 x1000 @10001'
                  : '启动 Nebula 服务端后可发送 GM 命令'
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
              <Send size={13} /> 发送
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
