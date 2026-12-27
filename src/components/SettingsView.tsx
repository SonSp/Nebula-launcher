import React, { useEffect, useState } from 'react';
import { open } from '@tauri-apps/plugin-dialog';
import { Save, RotateCw, RefreshCw, Image as ImageIcon, X, ExternalLink, Github, Tag, Server } from 'lucide-react';
import { api } from '../api';
import { UI_LOCALES, normalizeLocale, useI18n } from '../i18n';
import type { LauncherConfig, ServerConfigView } from '../types';

interface SettingsViewProps {
  launcherConfig: LauncherConfig;
  serverRunning: boolean;
  onLauncherConfigSaved: (cfg: LauncherConfig) => void;
  onNotify: (msg: string, isErr?: boolean) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  launcherConfig,
  serverRunning,
  onLauncherConfigSaved,
  onNotify,
}) => {
  const { setLocale, t } = useI18n();
  const [subTab, setSubTab] = useState<'server' | 'launcher'>('server');
  const [lCfg, setLCfg] = useState<LauncherConfig>(launcherConfig);
  const [sCfg, setSCfg] = useState<ServerConfigView | null>(null);

  useEffect(() => {
    setLCfg(launcherConfig);
  }, [launcherConfig]);

  useEffect(() => {
    api
      .getServerConfig()
      .then(setSCfg)
      .catch(() => setSCfg(null));
  }, [launcherConfig.projectRoot]);

  const pickFile = async (title: string, exts: string[], onPick: (val: string) => void) => {
    const res = await open({
      title,
      multiple: false,
      filters: [{ name: title, extensions: exts }],
    });
    if (res && !Array.isArray(res)) onPick(res);
  };

  const pickDir = async (title: string, onPick: (val: string) => void) => {
    const res = await open({ title, directory: true, multiple: false });
    if (res && !Array.isArray(res)) onPick(res);
  };

  const handleSaveLauncher = async () => {
    try {
      await api.saveLauncherConfig(lCfg);
      setLocale(normalizeLocale(lCfg.uiLanguage));
      onLauncherConfigSaved(lCfg);
      onNotify(t('set.launcherSavedToast'));
    } catch (e) {
      onNotify(String(e), true);
    }
  };

  const handleAutoDetect = async () => {
    try {
      const detected = await api.autoDetectConfig(lCfg.projectRoot || undefined);
      setLCfg({
        ...detected,
        wallpaperPath: lCfg.wallpaperPath,
        wallpaperBlur: lCfg.wallpaperBlur,
        wallpaperOpacity: lCfg.wallpaperOpacity,
        closeToTray: lCfg.closeToTray,
        closeAction: lCfg.closeAction,
        autoBackupOnStart: lCfg.autoBackupOnStart,
        autoBackupOnStop: lCfg.autoBackupOnStop,
        gameLaunchDelayMs: lCfg.gameLaunchDelayMs,
        uiLanguage: lCfg.uiLanguage,
        maxAutoBackups: lCfg.maxAutoBackups,
      });
      onNotify(t('set.autoDetectedToast'));
    } catch (e) {
      onNotify(String(e), true);
    }
  };

  const handleSaveServer = async (reloadAfter: boolean) => {
    if (!sCfg) return;
    try {
      await api.saveServerConfig(sCfg, reloadAfter);
      onNotify(reloadAfter && serverRunning ? t('set.serverSavedReloadToast') : t('set.serverSavedToast'));
    } catch (e) {
      onNotify(String(e), true);
    }
  };

  return (
    <div className="stella-card settings-shell">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div className="seg-group">
          <button
            className={`seg-btn ${subTab === 'server' ? 'active' : ''}`}
            onClick={() => setSubTab('server')}
          >
            {t('set.tabServer')}
          </button>
          <button
            className={`seg-btn ${subTab === 'launcher' ? 'active' : ''}`}
            onClick={() => setSubTab('launcher')}
          >
            {t('set.tabLauncher')}
          </button>
        </div>

        {subTab === 'server' ? (
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn" disabled={!sCfg} onClick={() => handleSaveServer(false)}>
              <Save size={13} /> {t('set.saveConfig')}
            </button>
            <button className="btn primary" disabled={!sCfg} onClick={() => handleSaveServer(true)}>
              <RotateCw size={13} /> {t('set.saveAndReload')}
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn" onClick={handleAutoDetect}>
              <RefreshCw size={13} /> {t('set.autoDetect')}
            </button>
            <button className="btn primary" onClick={handleSaveLauncher}>
              <Save size={13} /> {t('set.saveLauncher')}
            </button>
          </div>
        )}
      </div>

      <div className="settings-scroll">
        {subTab === 'server' && sCfg && (
          <>
            <div className="form-grid">
              <div className="field">
                <label>{t('set.dataVersion')}</label>
                <input
                  className="input"
                  type="number"
                  value={sCfg.customDataVersion}
                  onChange={(e) =>
                    setSCfg({ ...sCfg, customDataVersion: Number(e.target.value) || 0 })
                  }
                />
              </div>
              <div className="field">
                <label>{t('set.expRate')}</label>
                <input
                  className="input"
                  type="number"
                  step="0.1"
                  value={sCfg.expRate}
                  onChange={(e) => setSCfg({ ...sCfg, expRate: Number(e.target.value) || 1 })}
                />
              </div>
              <div className="field">
                <label>{t('set.region')}</label>
                <select
                  className="input"
                  value={sCfg.region}
                  onChange={(e) => setSCfg({ ...sCfg, region: e.target.value })}
                >
                  <option value="cn">{t('set.regionCn')}</option>
                  <option value="jp">{t('set.regionJp')}</option>
                  <option value="en">{t('set.regionEn')}</option>
                </select>
              </div>
              <div className="field">
                <label>{t('set.language')}</label>
                <select
                  className="input"
                  value={sCfg.language}
                  onChange={(e) => setSCfg({ ...sCfg, language: e.target.value })}
                >
                  <option value="zh_CN">zh_CN（简体中文）</option>
                  <option value="zh_TW">zh_TW（繁体中文）</option>
                  <option value="ja_JP">ja_JP（日本語）</option>
                  <option value="en_US">en_US（English）</option>
                </select>
              </div>
              <div className="field">
                <label>{t('set.httpPort')}</label>
                <input
                  className="input"
                  type="number"
                  value={sCfg.httpPort}
                  onChange={(e) => setSCfg({ ...sCfg, httpPort: Number(e.target.value) || 80 })}
                />
              </div>
              <div className="field">
                <label>{t('set.dbPort')}</label>
                <input
                  className="input"
                  type="number"
                  value={sCfg.dbPort}
                  onChange={(e) => setSCfg({ ...sCfg, dbPort: Number(e.target.value) || 27017 })}
                />
              </div>
            </div>

            <div className="toggle-grid">
              <label className="toggle-item">
                <span>{t('set.autoCreateAccount')}</span>
                <input
                  type="checkbox"
                  checked={sCfg.autoCreateAccount}
                  onChange={(e) => setSCfg({ ...sCfg, autoCreateAccount: e.target.checked })}
                />
              </label>
              <label className="toggle-item">
                <span>{t('set.skipIntro')}</span>
                <input
                  type="checkbox"
                  checked={sCfg.skipIntro}
                  onChange={(e) => setSCfg({ ...sCfg, skipIntro: e.target.checked })}
                />
              </label>
              <label className="toggle-item">
                <span>{t('set.unlockInstances')}</span>
                <input
                  type="checkbox"
                  checked={sCfg.unlockInstances}
                  onChange={(e) => setSCfg({ ...sCfg, unlockInstances: e.target.checked })}
                />
              </label>
              <label className="toggle-item">
                <span>{t('set.showAllSkinInMall')}</span>
                <input
                  type="checkbox"
                  checked={sCfg.showAllSkinInMall}
                  onChange={(e) => setSCfg({ ...sCfg, showAllSkinInMall: e.target.checked })}
                />
              </label>
              <label className="toggle-item">
                <span>{t('set.finaleForceOpen')}</span>
                <input
                  type="checkbox"
                  checked={sCfg.finaleEchoingForceOpen}
                  onChange={(e) => setSCfg({ ...sCfg, finaleEchoingForceOpen: e.target.checked })}
                />
              </label>
              <label className="toggle-item">
                <span>{t('set.finaleUnlockAll')}</span>
                <input
                  type="checkbox"
                  checked={sCfg.finaleEchoingUnlockAll}
                  onChange={(e) => setSCfg({ ...sCfg, finaleEchoingUnlockAll: e.target.checked })}
                />
              </label>
              <label className="toggle-item">
                <span>{t('set.unlockStoryCgs')}</span>
                <input
                  type="checkbox"
                  checked={sCfg.unlockAllStoryCgs}
                  onChange={(e) => setSCfg({ ...sCfg, unlockAllStoryCgs: e.target.checked })}
                />
              </label>
              <label className="toggle-item">
                <span>{t('set.disableWelcomeMail')}</span>
                <input
                  type="checkbox"
                  checked={!sCfg.welcomeMailEnabled}
                  onChange={(e) => setSCfg({ ...sCfg, welcomeMailEnabled: !e.target.checked })}
                />
              </label>
            </div>
          </>
        )}

        {subTab === 'server' && !sCfg && (
          <div className="empty-state">{t('set.serverMissing')}</div>
        )}

        {subTab === 'launcher' && (
          <>
            <div className="form-grid">
              <div className="field">
                <label>{t('set.uiLanguage')}</label>
                <select
                  className="input"
                  value={normalizeLocale(lCfg.uiLanguage)}
                  onChange={(e) => {
                    const next = normalizeLocale(e.target.value);
                    setLCfg({ ...lCfg, uiLanguage: next });
                    setLocale(next);
                  }}
                >
                  {UI_LOCALES.map((item) => (
                    <option key={item.code} value={item.code}>
                      {item.label} ({item.code})
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label>{t('set.serverJar')}</label>
                <input
                  className="input"
                  value={lCfg.serverJar}
                  onChange={(e) => setLCfg({ ...lCfg, serverJar: e.target.value })}
                />
              </div>

              <div className="field full">
                <label>{t('set.projectRoot')}</label>
                <div className="field-row">
                  <input
                    className="input"
                    value={lCfg.projectRoot}
                    onChange={(e) => setLCfg({ ...lCfg, projectRoot: e.target.value })}
                  />
                  <button
                    className="btn"
                    onClick={() => pickDir(t('set.projectRoot'), (p) => setLCfg({ ...lCfg, projectRoot: p }))}
                  >
                    {t('common.browse')}
                  </button>
                </div>
              </div>

              <div className="field full">
                <label>{t('set.javaExe')}</label>
                <div className="field-row">
                  <input
                    className="input"
                    value={lCfg.javaExe}
                    onChange={(e) => setLCfg({ ...lCfg, javaExe: e.target.value })}
                  />
                  <button
                    className="btn"
                    onClick={() => pickFile('java.exe', ['exe'], (p) => setLCfg({ ...lCfg, javaExe: p }))}
                  >
                    {t('common.browse')}
                  </button>
                </div>
              </div>

              <div className="field full">
                <label>{t('set.savesDir')}</label>
                <div className="field-row">
                  <input
                    className="input"
                    value={lCfg.savesDir}
                    onChange={(e) => setLCfg({ ...lCfg, savesDir: e.target.value })}
                  />
                  <button
                    className="btn"
                    onClick={() => pickDir(t('set.savesDir'), (p) => setLCfg({ ...lCfg, savesDir: p }))}
                  >
                    {t('common.browse')}
                  </button>
                </div>
              </div>

              <div className="field full">
                <label>{t('set.mitmdumpExe')}</label>
                <div className="field-row">
                  <input
                    className="input"
                    value={lCfg.mitmdumpExe}
                    onChange={(e) => setLCfg({ ...lCfg, mitmdumpExe: e.target.value })}
                  />
                  <button
                    className="btn"
                    onClick={() =>
                      pickFile('mitmdump.exe', ['exe'], (p) => setLCfg({ ...lCfg, mitmdumpExe: p }))
                    }
                  >
                    {t('common.browse')}
                  </button>
                </div>
              </div>

              <div className="field full">
                <label>{t('set.proxyScript')}</label>
                <div className="field-row">
                  <input
                    className="input"
                    value={lCfg.proxyScript}
                    onChange={(e) => setLCfg({ ...lCfg, proxyScript: e.target.value })}
                  />
                  <button
                    className="btn"
                    onClick={() => pickFile('proxy.py', ['py'], (p) => setLCfg({ ...lCfg, proxyScript: p }))}
                  >
                    {t('common.browse')}
                  </button>
                </div>
              </div>

              <div className="field full">
                <label>{t('set.gameExe')}</label>
                <div className="field-row">
                  <input
                    className="input"
                    value={lCfg.gameExe}
                    onChange={(e) => setLCfg({ ...lCfg, gameExe: e.target.value })}
                  />
                  <button
                    className="btn"
                    onClick={() => pickFile('game.exe', ['exe'], (p) => setLCfg({ ...lCfg, gameExe: p }))}
                  >
                    {t('common.browse')}
                  </button>
                </div>
              </div>
            </div>

            <div className="toggle-grid">
              <div className="field">
                <label>{t('set.closeAction')}</label>
                <select
                  className="input"
                  value={lCfg.closeAction ?? 'ask'}
                  onChange={(e) => {
                    const next = e.target.value as 'ask' | 'tray' | 'exit_stop' | 'exit_keep';
                    setLCfg({
                      ...lCfg,
                      closeAction: next,
                      closeToTray: next === 'tray',
                    });
                  }}
                >
                  <option value="ask">{t('set.closeAsk')}</option>
                  <option value="tray">{t('set.closeTray')}</option>
                  <option value="exit_stop">{t('set.closeExitStop')}</option>
                  <option value="exit_keep">{t('set.closeExitKeep')}</option>
                </select>
              </div>
              <label className="toggle-item">
                <span>{t('set.autoBackupStart')}</span>
                <input
                  type="checkbox"
                  checked={lCfg.autoBackupOnStart}
                  onChange={(e) => setLCfg({ ...lCfg, autoBackupOnStart: e.target.checked })}
                />
              </label>
              <label className="toggle-item">
                <span>{t('set.autoBackupStop')}</span>
                <input
                  type="checkbox"
                  checked={lCfg.autoBackupOnStop}
                  onChange={(e) => setLCfg({ ...lCfg, autoBackupOnStop: e.target.checked })}
                />
              </label>
            </div>

            <div className="form-grid">
              <div className="field full">
                <label>{t('set.wallpaper')}</label>
                <div className="field-row">
                  <input
                    className="input"
                    readOnly
                    placeholder={t('set.wallpaperPlaceholder')}
                    value={lCfg.wallpaperPath ?? ''}
                  />
                  <button
                    className="btn"
                    onClick={() =>
                      pickFile('Image', ['png', 'jpg', 'jpeg', 'webp'], (p) =>
                        setLCfg({ ...lCfg, wallpaperPath: p })
                      )
                    }
                  >
                    <ImageIcon size={13} /> {t('set.pickImage')}
                  </button>
                  {lCfg.wallpaperPath && (
                    <button
                      className="btn danger"
                      onClick={() => setLCfg({ ...lCfg, wallpaperPath: null })}
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
              </div>

              <div className="field">
                <label>{t('set.wallpaperBlur', { val: lCfg.wallpaperBlur })}</label>
                <input
                  type="range"
                  min={0}
                  max={24}
                  value={lCfg.wallpaperBlur}
                  onChange={(e) => setLCfg({ ...lCfg, wallpaperBlur: Number(e.target.value) })}
                />
              </div>

              <div className="field">
                <label>{t('set.wallpaperOpacity', { val: Math.round(lCfg.wallpaperOpacity * 100) })}</label>
                <input
                  type="range"
                  min={0.1}
                  max={0.95}
                  step={0.05}
                  value={lCfg.wallpaperOpacity}
                  onChange={(e) => setLCfg({ ...lCfg, wallpaperOpacity: Number(e.target.value) })}
                />
              </div>

              <div className="field">
                <label>{t('set.maxAutoBackups')}</label>
                <input
                  className="input"
                  type="number"
                  min={1}
                  max={30}
                  value={lCfg.maxAutoBackups}
                  onChange={(e) =>
                    setLCfg({ ...lCfg, maxAutoBackups: Math.max(1, Number(e.target.value) || 5) })
                  }
                />
              </div>

              <div className="field">
                <label>{t('set.gameDelay')}</label>
                <input
                  className="input"
                  type="number"
                  min={0}
                  max={10}
                  step={0.5}
                  value={(lCfg.gameLaunchDelayMs ?? 3000) / 1000}
                  onChange={(e) => {
                    const secs = Math.max(0, Math.min(10, Number(e.target.value) || 0));
                    setLCfg({ ...lCfg, gameLaunchDelayMs: Math.round(secs * 1000) });
                  }}
                />
              </div>
            </div>

            <div className="about-card">
              <div className="about-header">
                <div>
                  <div className="about-title">
                    Nebula-launcher
                    <span className="about-badge">v0.2.1</span>
                    <span className="about-badge license">GPL-3.0</span>
                  </div>
                  <div className="about-desc">{t('set.aboutDesc')}</div>
                </div>
              </div>
              <div className="about-links">
                <button
                  className="btn sm"
                  onClick={() =>
                    api
                      .openExternalUrl('https://github.com/SonSp/Nebula-launcher')
                      .catch((e) => onNotify(String(e), true))
                  }
                >
                  <Github size={13} /> {t('set.aboutRepo')} <ExternalLink size={11} />
                </button>
                <button
                  className="btn sm"
                  onClick={() =>
                    api
                      .openExternalUrl('https://github.com/SonSp/Nebula-launcher/releases')
                      .catch((e) => onNotify(String(e), true))
                  }
                >
                  <Tag size={13} /> {t('set.aboutReleases')} <ExternalLink size={11} />
                </button>
                <button
                  className="btn sm"
                  onClick={() =>
                    api
                      .openExternalUrl('https://github.com/Melledy/Nebula')
                      .catch((e) => onNotify(String(e), true))
                  }
                >
                  <Server size={13} /> {t('set.aboutUpstream')} <ExternalLink size={11} />
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
