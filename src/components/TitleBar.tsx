import React from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { Minus, Shield, X, PanelBottomClose } from 'lucide-react';
import type { RuntimeStatus } from '../types';

interface TitleBarProps {
  status: RuntimeStatus | null;
  dataVersion: number | null;
  region: string;
}

export const TitleBar: React.FC<TitleBarProps> = ({ status, dataVersion, region }) => {
  const win = getCurrentWindow();
  const net = status?.network;

  const httpClass = net?.http.conflict ? 'err' : net?.http.healthy ? 'ok' : net?.http.listening ? 'warn' : '';
  const dbClass = net?.db.conflict ? 'err' : net?.db.listening ? 'ok' : '';
  const proxyClass = status?.proxy.ready ? 'ok' : status?.proxy.running ? 'warn' : '';
  const bypassClass = net?.proxyOverrideOk ? 'ok' : 'warn';

  return (
    <header className="titlebar" data-tauri-drag-region>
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
          HTTP :{net?.http.port ?? 8082}
          {net?.http.conflict ? ' 冲突' : ''}
        </div>
        <div className={`pill ${dbClass}`} title={net?.db.conflict ? `被占用: ${net.db.processName} (PID ${net.db.pid})` : '内置 MongoDB'}>
          <span className="pill-dot" />
          DB :{net?.db.port ?? 27018}
        </div>
        <div className={`pill ${proxyClass}`} title="Mitmproxy 定向进程代理">
          <span className="pill-dot" />
          代理 {status?.proxy.ready ? '就绪' : status?.proxy.running ? '启动中' : '未启动'}
        </div>
        <div
          className={`pill ${bypassClass}`}
          title={net?.proxyOverrideOk ? 'ProxyOverride 已绕过游戏域名' : 'ProxyOverride 尚未包含全部游戏域名，启动代理时会自动补齐'}
        >
          <span className="pill-dot" />
          Clash {net?.clash.listening ? ':7890' : '离线'} · {net?.proxyOverrideOk ? '已绕过' : '待刷新'}
        </div>
      </div>

      <div className="win-controls">
        <button className="win-btn" title="最小化" onClick={() => win.minimize()}>
          <Minus size={15} />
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
