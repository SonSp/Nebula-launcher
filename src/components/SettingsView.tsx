import React, { useEffect, useState } from 'react';
import { open } from '@tauri-apps/plugin-dialog';
import { Save, RotateCw, RefreshCw, Image as ImageIcon, X, ExternalLink, Github, Tag, Server } from 'lucide-react';
import { api } from '../api';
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
      onLauncherConfigSaved(lCfg);
      onNotify('启动器设置已保存');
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
        autoBackupOnStart: lCfg.autoBackupOnStart,
        autoBackupOnStop: lCfg.autoBackupOnStop,
        gameLaunchDelayMs: lCfg.gameLaunchDelayMs,
        maxAutoBackups: lCfg.maxAutoBackups,
      });
      onNotify('已重新自动探测本机路径（请点击保存生效）');
    } catch (e) {
      onNotify(String(e), true);
    }
  };

  const handleSaveServer = async (reloadAfter: boolean) => {
    if (!sCfg) return;
    try {
      await api.saveServerConfig(sCfg, reloadAfter);
      onNotify(
        reloadAfter && serverRunning
          ? 'config.json 已保存并发送 !reload 热重载'
          : 'config.json 已保存（端口改动需重启服务端）'
      );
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
            服务端配置（config.json）
          </button>
          <button
            className={`seg-btn ${subTab === 'launcher' ? 'active' : ''}`}
            onClick={() => setSubTab('launcher')}
          >
            启动器路径与外观
          </button>
        </div>

        {subTab === 'server' ? (
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn" disabled={!sCfg} onClick={() => handleSaveServer(false)}>
              <Save size={13} /> 保存配置
            </button>
            <button className="btn primary" disabled={!sCfg} onClick={() => handleSaveServer(true)}>
              <RotateCw size={13} /> 保存并 !reload
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn" onClick={handleAutoDetect}>
              <RefreshCw size={13} /> 自动检测路径
            </button>
            <button className="btn primary" onClick={handleSaveLauncher}>
              <Save size={13} /> 保存设置
            </button>
          </div>
        )}
      </div>

      <div className="settings-scroll">
        {subTab === 'server' && sCfg && (
          <>
            <div className="form-grid">
              <div className="field">
                <label>客户端资源版本号 (customDataVersion)</label>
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
                <label>经验倍率 (serverRates.exp)</label>
                <input
                  className="input"
                  type="number"
                  step="0.1"
                  value={sCfg.expRate}
                  onChange={(e) => setSCfg({ ...sCfg, expRate: Number(e.target.value) || 1 })}
                />
              </div>
              <div className="field">
                <label>区服 (region)</label>
                <select
                  className="input"
                  value={sCfg.region}
                  onChange={(e) => setSCfg({ ...sCfg, region: e.target.value })}
                >
                  <option value="cn">cn（国服）</option>
                  <option value="jp">jp（日服）</option>
                  <option value="en">en（国际服）</option>
                </select>
              </div>
              <div className="field">
                <label>语言 (language)</label>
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
                <label>HTTP / 游戏网关端口（需重启生效）</label>
                <input
                  className="input"
                  type="number"
                  value={sCfg.httpPort}
                  onChange={(e) => setSCfg({ ...sCfg, httpPort: Number(e.target.value) || 80 })}
                />
              </div>
              <div className="field">
                <label>内置 MongoDB 端口（需重启生效）</label>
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
                <span>自动建号 (autoCreateAccount)</span>
                <input
                  type="checkbox"
                  checked={sCfg.autoCreateAccount}
                  onChange={(e) => setSCfg({ ...sCfg, autoCreateAccount: e.target.checked })}
                />
              </label>
              <label className="toggle-item">
                <span>跳过序章引导 (skipIntro)</span>
                <input
                  type="checkbox"
                  checked={sCfg.skipIntro}
                  onChange={(e) => setSCfg({ ...sCfg, skipIntro: e.target.checked })}
                />
              </label>
              <label className="toggle-item">
                <span>全解锁副本 (unlockInstances)</span>
                <input
                  type="checkbox"
                  checked={sCfg.unlockInstances}
                  onChange={(e) => setSCfg({ ...sCfg, unlockInstances: e.target.checked })}
                />
              </label>
              <label className="toggle-item">
                <span>商城常驻全皮肤 (showAllSkinInMall)</span>
                <input
                  type="checkbox"
                  checked={sCfg.showAllSkinInMall}
                  onChange={(e) => setSCfg({ ...sCfg, showAllSkinInMall: e.target.checked })}
                />
              </label>
              <label className="toggle-item">
                <span>终章绝响强制开启 (finaleEchoingForceOpen)</span>
                <input
                  type="checkbox"
                  checked={sCfg.finaleEchoingForceOpen}
                  onChange={(e) => setSCfg({ ...sCfg, finaleEchoingForceOpen: e.target.checked })}
                />
              </label>
              <label className="toggle-item">
                <span>终章绝响全难度解锁 (finaleEchoingUnlockAll)</span>
                <input
                  type="checkbox"
                  checked={sCfg.finaleEchoingUnlockAll}
                  onChange={(e) => setSCfg({ ...sCfg, finaleEchoingUnlockAll: e.target.checked })}
                />
              </label>
              <label className="toggle-item">
                <span>全解锁剧情 CG (unlockAllStoryCGs)</span>
                <input
                  type="checkbox"
                  checked={sCfg.unlockAllStoryCgs}
                  onChange={(e) => setSCfg({ ...sCfg, unlockAllStoryCgs: e.target.checked })}
                />
              </label>
              <label className="toggle-item">
                <span>关闭欢迎邮件（设为 null）</span>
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
          <div className="empty-state">
            未找到 server/data/config.json，请先在「启动器路径与外观」中确认项目根目录。
          </div>
        )}

        {subTab === 'launcher' && (
          <>
            <div className="form-grid">
              <div className="field full">
                <label>项目根目录</label>
                <div className="field-row">
                  <input
                    className="input"
                    value={lCfg.projectRoot}
                    onChange={(e) => setLCfg({ ...lCfg, projectRoot: e.target.value })}
                  />
                  <button
                    className="btn"
                    onClick={() => pickDir('选择项目根目录', (p) => setLCfg({ ...lCfg, projectRoot: p }))}
                  >
                    浏览
                  </button>
                </div>
              </div>

              <div className="field full">
                <label>Java 21 可执行文件</label>
                <div className="field-row">
                  <input
                    className="input"
                    value={lCfg.javaExe}
                    onChange={(e) => setLCfg({ ...lCfg, javaExe: e.target.value })}
                  />
                  <button
                    className="btn"
                    onClick={() => pickFile('选择 java.exe', ['exe'], (p) => setLCfg({ ...lCfg, javaExe: p }))}
                  >
                    浏览
                  </button>
                </div>
              </div>

              <div className="field">
                <label>服务端 JAR 文件名</label>
                <input
                  className="input"
                  value={lCfg.serverJar}
                  onChange={(e) => setLCfg({ ...lCfg, serverJar: e.target.value })}
                />
              </div>

              <div className="field">
                <label>存档根目录</label>
                <div className="field-row">
                  <input
                    className="input"
                    value={lCfg.savesDir}
                    onChange={(e) => setLCfg({ ...lCfg, savesDir: e.target.value })}
                  />
                  <button
                    className="btn"
                    onClick={() => pickDir('选择存档目录', (p) => setLCfg({ ...lCfg, savesDir: p }))}
                  >
                    浏览
                  </button>
                </div>
              </div>

              <div className="field full">
                <label>mitmdump.exe 路径</label>
                <div className="field-row">
                  <input
                    className="input"
                    value={lCfg.mitmdumpExe}
                    onChange={(e) => setLCfg({ ...lCfg, mitmdumpExe: e.target.value })}
                  />
                  <button
                    className="btn"
                    onClick={() =>
                      pickFile('选择 mitmdump.exe', ['exe'], (p) => setLCfg({ ...lCfg, mitmdumpExe: p }))
                    }
                  >
                    浏览
                  </button>
                </div>
              </div>

              <div className="field full">
                <label>proxy.py 路径</label>
                <div className="field-row">
                  <input
                    className="input"
                    value={lCfg.proxyScript}
                    onChange={(e) => setLCfg({ ...lCfg, proxyScript: e.target.value })}
                  />
                  <button
                    className="btn"
                    onClick={() => pickFile('选择 proxy.py', ['py'], (p) => setLCfg({ ...lCfg, proxyScript: p }))}
                  >
                    浏览
                  </button>
                </div>
              </div>

              <div className="field full">
                <label>游戏主程序 (xtlr.exe)</label>
                <div className="field-row">
                  <input
                    className="input"
                    value={lCfg.gameExe}
                    onChange={(e) => setLCfg({ ...lCfg, gameExe: e.target.value })}
                  />
                  <button
                    className="btn"
                    onClick={() => pickFile('选择 xtlr.exe', ['exe'], (p) => setLCfg({ ...lCfg, gameExe: p }))}
                  >
                    浏览
                  </button>
                </div>
              </div>
            </div>

            <div className="toggle-grid">
              <label className="toggle-item">
                <span>关闭窗口时最小化到系统托盘</span>
                <input
                  type="checkbox"
                  checked={lCfg.closeToTray}
                  onChange={(e) => setLCfg({ ...lCfg, closeToTray: e.target.checked })}
                />
              </label>
              <label className="toggle-item">
                <span>启动服务端前自动备份</span>
                <input
                  type="checkbox"
                  checked={lCfg.autoBackupOnStart}
                  onChange={(e) => setLCfg({ ...lCfg, autoBackupOnStart: e.target.checked })}
                />
              </label>
              <label className="toggle-item">
                <span>停止服务端时自动备份</span>
                <input
                  type="checkbox"
                  checked={lCfg.autoBackupOnStop}
                  onChange={(e) => setLCfg({ ...lCfg, autoBackupOnStop: e.target.checked })}
                />
              </label>
            </div>

            <div className="form-grid">
              <div className="field full">
                <label>自定义背景图片</label>
                <div className="field-row">
                  <input
                    className="input"
                    readOnly
                    placeholder="默认星塔冰蓝几何背景"
                    value={lCfg.wallpaperPath ?? ''}
                  />
                  <button
                    className="btn"
                    onClick={() =>
                      pickFile('选择背景图片', ['png', 'jpg', 'jpeg', 'webp'], (p) =>
                        setLCfg({ ...lCfg, wallpaperPath: p })
                      )
                    }
                  >
                    <ImageIcon size={13} /> 选择图片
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
                <label>背景模糊度: {lCfg.wallpaperBlur}px</label>
                <input
                  type="range"
                  min={0}
                  max={24}
                  value={lCfg.wallpaperBlur}
                  onChange={(e) => setLCfg({ ...lCfg, wallpaperBlur: Number(e.target.value) })}
                />
              </div>

              <div className="field">
                <label>背景不透明度: {Math.round(lCfg.wallpaperOpacity * 100)}%</label>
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
                <label>自动备份保留数量</label>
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
                <label>代理就绪后启动游戏延迟（秒）</label>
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
                    <span className="about-badge">v0.1.0</span>
                    <span className="about-badge license">GPL-3.0</span>
                  </div>
                  <div className="about-desc">
                    开源桌面控制台（基于 Tauri v2），兼容 Nebula 服务端生态。
                  </div>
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
                  <Github size={13} /> GitHub 仓库 <ExternalLink size={11} />
                </button>
                <button
                  className="btn sm"
                  onClick={() =>
                    api
                      .openExternalUrl('https://github.com/SonSp/Nebula-launcher/releases')
                      .catch((e) => onNotify(String(e), true))
                  }
                >
                  <Tag size={13} /> Releases 下载 <ExternalLink size={11} />
                </button>
                <button
                  className="btn sm"
                  onClick={() =>
                    api
                      .openExternalUrl('https://github.com/Melledy/Nebula')
                      .catch((e) => onNotify(String(e), true))
                  }
                >
                  <Server size={13} /> 上游 Nebula <ExternalLink size={11} />
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
