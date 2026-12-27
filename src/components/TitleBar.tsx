import React, { useEffect, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { Minus, Shield, X, PanelBottomClose, Square, Copy } from 'lucide-react';
import { useI18n } from '../i18n';
import type { RuntimeStatus } from '../types';

interface TitleBarProps {
  status: RuntimeStatus | null;
  dataVersion: number | null;
  region: string;
}

export const TitleBar: React.FC<TitleBarProps> = ({ status, dataVersion, region }) => {
  const { t } = useI18n();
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
            {region.toUpperCase()} {dataVersion ? `· v2.3.0.${dataVersion}` : ''} · {t('title.console')}
          </div>
        </div>
      </div>

      <div className="status-pills" data-tauri-drag-region>
        <div
          className={`pill ${httpClass}`}
          title={
            net?.http.conflict
              ? t('title.httpConflictTip', {
                  name: net.http.processName || t('common.unknownProcess'),
                  pid: net.http.pid ?? 0,
                })
              : t('title.httpProbeTip')
          }
        >
          <span className="pill-dot" />
          HTTP :{net?.http.port ?? 80}
          {net?.http.conflict ? ` ${t('title.httpConflict')}` : ''}
        </div>
        <div
          className={`pill ${dbClass}`}
          title={
            net?.db.conflict
              ? t('title.httpConflictTip', {
                  name: net.db.processName || t('common.unknownProcess'),
                  pid: net.db.pid ?? 0,
                })
              : t('title.dbTip')
          }
        >
          <span className="pill-dot" />
          DB :{net?.db.port ?? 27017}
        </div>
        <div className={`pill ${proxyClass}`} title={t('title.proxyTip')}>
          <span className="pill-dot" />
          {status?.proxy.ready
            ? t('title.proxyReady')
            : status?.proxy.running
            ? t('title.proxyStarting')
            : t('title.proxyStopped')}
        </div>
        <div
          className={`pill ${bypassClass}`}
          title={
            !sysProxy?.enabled
              ? t('title.sysProxyOffTip')
              : sysProxy.overrideOk
              ? t('title.sysProxyOkTip', { server: sysProxy.server || '' })
              : t('title.sysProxyPendingTip', { server: sysProxy.server || '' })
          }
        >
          <span className="pill-dot" />
          {!sysProxy?.enabled
            ? t('title.sysProxyOff')
            : sysProxy.overrideOk
            ? t('title.sysProxyOk')
            : t('title.sysProxyPending')}
        </div>
      </div>

      <div className="win-controls">
        <button className="win-btn" title={t('title.minimize')} onClick={() => win.minimize()}>
          <Minus size={15} />
        </button>
        <button
          className="win-btn"
          title={maximized ? t('title.restore') : t('title.maximize')}
          onClick={handleToggleMax}
        >
          {maximized ? <Copy size={12} /> : <Square size={12} />}
        </button>
        <button className="win-btn" title={t('title.hideTray')} onClick={() => win.hide()}>
          <PanelBottomClose size={14} />
        </button>
        <button className="win-btn close" title={t('title.close')} onClick={() => win.close()}>
          <X size={15} />
        </button>
      </div>
    </header>
  );
};
