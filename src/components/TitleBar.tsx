import React, { useEffect, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { Minus, Shield, X, PanelBottomClose, Square, Copy } from 'lucide-react';
import type { RuntimeStatus } from '../types';

interface TitleBarProps {
  status: RuntimeStatus | null;
  dataVersion: number | null;
  region: string;
}

export const TitleBar: React.FC<TitleBarProps> = ({ status, dataVersion, region }) => {
  const win = getCurrentWindow();
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    win.isMaximized().then(setMaximized).catch(() => {});
    const unlisten = win.onResized(() => {
      win.isMaximized().then(setMaximized).catch(() => {});
    });
    return () => {
      unlisten.then((f) => f());
    };
  }, [win]);

  const net = status?.network;
  const httpClass = net?.http.conflict ? 'err' : net?.http.healthy ? 'ok' : net?.http.listening ? 'warn' : '';
  const dbClass = net?.db.conflict ? 'err' : net?.db.listening ? 'ok' : '';
  const proxyClass = status?.proxy.ready ? 'ok' : status?.proxy.running ? 'warn' : '';
  const sysProxy = net?.systemProxy;
  const bypassClass = !sysProxy?.enabled ? 'ok' : sysProxy.overrideOk ? 'ok' : 'warn';

  const handleToggleMax = () => {
    win.toggleMaximize().catch(() => {});
  };

  return (
    <header className="titlebar" data-tauri-drag-region onDoubleClick={handleToggleMax}>
      <div className="brand-slant" data-tauri-drag-region>
        <div className="brand-shield">
          <Shield size={19} strokeWidth={2.4} />
        </div>
        <div>
          <div className="brand-title">NEBULA LAUNCHER</div>
          <div className="brand-sub">
            {region.toUpperCase()} {dataVersion ? `· v2.3.0.${dataVersion}` : ''} · 控制台
          </div>
        </div>
      </div>

      <div className="status-pills" data-tauri-drag-region>
        <div className={`pill ${httpClass}`} title={net?.http.conflict ? `被占用: ${net.http.processName} (PID ${net.http.pid})` : 'Nebula HTTP 探活'}>
          <span className="pill-dot" />
          HTTP :{net?.http.port ?? 80}
          {net?.http.conflict ? ' 冲突' : ''}
        </div>
        <div className={`pill ${dbClass}`} title={net?.db.conflict ? `被占用: ${net.db.processName} (PID ${net.db.pid})` : '内置 MongoDB'}>
          <span className="pill-dot" />
          DB :{net?.db.port ?? 27017}
        </div>
        <div className={`pill ${proxyClass}`} title="Mitmproxy 定向进程代理">
          <span className="pill-dot" />
          代理 {status?.proxy.ready ? '就绪' : status?.proxy.running ? '启动中' : '未启动'}
        </div>
        <div
          className={`pill ${bypassClass}`}
          title={
            !sysProxy?.enabled
              ? '未启用系统代理'
              : sysProxy.overrideOk
              ? `系统代理 ${sysProxy.server || ''} · 已绕过游戏域名`
              : `系统代理 ${sysProxy.server || ''} · 待刷新绕过规则`
          }
        >
          <span className="pill-dot" />
          {!sysProxy?.enabled
            ? '系统代理 · 未启用'
            : `系统代理 · ${sysProxy.overrideOk ? '已绕过' : '待刷新'}`}
        </div>
      </div>

      <div className="win-controls">
        <button className="win-btn" title="最小化" onClick={() => win.minimize()}>
          <Minus size={15} />
        </button>
        <button
          className="win-btn"
          title={maximized ? '还原窗口' : '最大化'}
          onClick={handleToggleMax}
        >
          {maximized ? <Copy size={12} /> : <Square size={12} />}
        </button>
        <button className="win-btn" title="隐藏到系统托盘" onClick={() => win.hide()}>
          <PanelBottomClose size={14} />
        </button>
        <button className="win-btn close" title="关闭（按设置缩至托盘或退出）" onClick={() => win.close()}>
          <X size={15} />
        </button>
      </div>
    </header>
  );
};
