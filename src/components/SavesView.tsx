import React, { useEffect, useState } from 'react';
import { open, save } from '@tauri-apps/plugin-dialog';
import {
  Plus,
  RotateCcw,
  Trash2,
  Download,
  Upload,
  FolderOpen,
  Edit3,
  ShieldCheck,
  Database,
} from 'lucide-react';
import { api, formatBytes } from '../api';
import type { SaveSlotMeta, SavesListResponse } from '../types';

interface SavesViewProps {
  serverRunning: boolean;
  savesDir: string;
  onNotify: (msg: string, isErr?: boolean) => void;
}

export const SavesView: React.FC<SavesViewProps> = ({ serverRunning, savesDir, onNotify }) => {
  const [data, setData] = useState<SavesListResponse | null>(null);
  const [busy, setBusy] = useState(false);

  // Create modal
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newNote, setNewNote] = useState('');
  const [includeConfig, setIncludeConfig] = useState(true);

  // Rename modal
  const [renaming, setRenaming] = useState<SaveSlotMeta | null>(null);
  const [renameName, setRenameName] = useState('');
  const [renameNote, setRenameNote] = useState('');

  // Restore confirm modal
  const [restoring, setRestoring] = useState<SaveSlotMeta | null>(null);
  const [restoreConfig, setRestoreConfig] = useState(false);

  const refresh = async () => {
    try {
      const res = await api.listSaves();
      setData(res);
    } catch (e) {
      onNotify(String(e), true);
    }
  };

  useEffect(() => {
    refresh();
  }, []);

  const handleCreate = async () => {
    setBusy(true);
    try {
      await api.createSave(newName, newNote, includeConfig, serverRunning);
      setShowCreate(false);
      setNewName('');
      setNewNote('');
      onNotify(serverRunning ? '已停服安全备份并自动重开服务端' : '存档备份已创建');
      await refresh();
    } catch (e) {
      onNotify(String(e), true);
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async () => {
    if (!restoring) return;
    setBusy(true);
    try {
      await api.restoreSave(restoring.id, restoreConfig, serverRunning);
      onNotify(`已还原「${restoring.name}」，并自动保留还原前保护备份`);
      setRestoring(null);
      await refresh();
    } catch (e) {
      onNotify(String(e), true);
    } finally {
      setBusy(false);
    }
  };

  const handleRename = async () => {
    if (!renaming) return;
    try {
      await api.renameSave(renaming.id, renameName, renameNote);
      setRenaming(null);
      onNotify('存档信息已更新');
      await refresh();
    } catch (e) {
      onNotify(String(e), true);
    }
  };

  const handleDelete = async (slot: SaveSlotMeta) => {
    if (!window.confirm(`确定删除存档「${slot.name}」吗？此操作无法撤销。`)) return;
    try {
      await api.deleteSave(slot.id);
      onNotify('已删除存档');
      await refresh();
    } catch (e) {
      onNotify(String(e), true);
    }
  };

  const handleExport = async (slot: SaveSlotMeta) => {
    try {
      const dest = await save({
        title: '导出存档 ZIP',
        defaultPath: `${slot.id}.zip`,
        filters: [{ name: 'ZIP Archive', extensions: ['zip'] }],
      });
      if (!dest) return;
      await api.exportSaveZip(slot.id, dest);
      onNotify('存档已导出为 ZIP');
    } catch (e) {
      onNotify(String(e), true);
    }
  };

  const handleImport = async () => {
    try {
      const src = await open({
        title: '导入存档 ZIP',
        multiple: false,
        filters: [{ name: 'ZIP Archive', extensions: ['zip'] }],
      });
      if (!src || Array.isArray(src)) return;
      await api.importSaveZip(src);
      onNotify('存档已成功导入');
      await refresh();
    } catch (e) {
      onNotify(String(e), true);
    }
  };

  return (
    <div className="saves-shell">
      <div className="stella-card live-save-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div className="module-icon">
            <Database size={22} />
          </div>
          <div>
            <div style={{ fontSize: 14.5, fontWeight: 800, color: '#253c6b' }}>
              当前活跃存档（database.mv）
              {serverRunning && (
                <span className="state-badge starting" style={{ marginLeft: 8 }}>
                  服务端运行中 · 存取将自动安全停服重开
                </span>
              )}
            </div>
            <div style={{ fontSize: 12, color: '#5c7199', marginTop: 2 }}>
              {data?.live.exists
                ? `${formatBytes(data.live.sizeBytes)} · 最近写入: ${data.live.modifiedAt ?? '—'}`
                : '尚未生成 database.mv'}
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn primary" disabled={busy || !data?.live.exists} onClick={() => setShowCreate(true)}>
            <Plus size={14} /> 新建存档
          </button>
          <button className="btn" disabled={busy} onClick={handleImport}>
            <Upload size={14} /> 导入 ZIP
          </button>
          <button className="btn" onClick={() => api.openFolder(savesDir).catch((e) => onNotify(String(e), true))}>
            <FolderOpen size={14} /> 存档目录
          </button>
        </div>
      </div>

      <div className="saves-grid">
        {!data || data.slots.length === 0 ? (
          <div className="stella-card empty-state">
            还没有任何存档槽位，点击右上角「新建存档」即可创建 SHA-256 校验快照。
          </div>
        ) : (
          data.slots.map((slot) => (
            <div key={slot.id} className="stella-card corner-brackets save-card">
              <span className="cb-bl" />
              <span className="cb-br" />
              <div className="save-title">
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {slot.name}
                </span>
                <span className={`save-tag ${slot.isAuto ? 'auto' : ''}`}>
                  {slot.autoKind === 'before-restore'
                    ? '还原保护'
                    : slot.autoKind === 'pre-gm'
                    ? 'GM前备份'
                    : slot.autoKind === 'stop'
                    ? '停服备份'
                    : slot.autoKind === 'start'
                    ? '启动备份'
                    : slot.isAuto
                    ? '自动备份'
                    : '手动存档'}
                </span>
              </div>
              <div className="save-note">{slot.note || '无备注'}</div>
              <div className="save-meta">
                <div>{slot.createdAt} · {formatBytes(slot.sizeBytes)}</div>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginTop: 2 }}>
                  <ShieldCheck size={12} color="#13b89a" />
                  SHA-256: {slot.sha256.slice(0, 12)}…
                  {slot.includesConfig ? ' · 含 config' : ''}
                </div>
              </div>
              <div className="save-actions">
                <button
                  className="btn primary sm"
                  disabled={busy}
                  onClick={() => {
                    setRestoring(slot);
                    setRestoreConfig(slot.includesConfig);
                  }}
                >
                  <RotateCcw size={12} /> 读档
                </button>
                <button
                  className="btn sm"
                  onClick={() => {
                    setRenaming(slot);
                    setRenameName(slot.name);
                    setRenameNote(slot.note);
                  }}
                >
                  <Edit3 size={12} /> 编辑
                </button>
                <button className="btn sm" onClick={() => handleExport(slot)}>
                  <Download size={12} /> 导出
                </button>
                <button className="btn danger sm" onClick={() => handleDelete(slot)}>
                  <Trash2 size={12} />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Create Save Modal */}
      {showCreate && (
        <div className="modal-backdrop" onClick={() => setShowCreate(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">新建时空存档</div>
            <div className="field">
              <label>存档名称</label>
              <input
                className="input"
                placeholder="例如：主线第1章通关 / 抽卡前快照"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
            </div>
            <div className="field">
              <label>备注（可选）</label>
              <input
                className="input"
                placeholder="记录当前进度或重要说明"
                value={newNote}
                onChange={(e) => setNewNote(e.target.value)}
              />
            </div>
            <label className="toggle-item">
              <span>同时备份 config.json</span>
              <input
                type="checkbox"
                checked={includeConfig}
                onChange={(e) => setIncludeConfig(e.target.checked)}
              />
            </label>
            {serverRunning && (
              <div style={{ fontSize: 12, color: '#b86f09', background: '#fff7e6', padding: '7px 10px', borderRadius: 8 }}>
                服务端运行中，将执行「停止服务 → 备份 → 重启服务」。
              </div>
            )}
            <div className="modal-actions">
              <button className="btn" onClick={() => setShowCreate(false)}>取消</button>
              <button className="btn primary" disabled={busy} onClick={handleCreate}>
                {busy ? '正在备份...' : '确认存档'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Restore Confirm Modal */}
      {restoring && (
        <div className="modal-backdrop" onClick={() => setRestoring(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">确认读档还原</div>
            <div style={{ fontSize: 13, color: '#334d7e', lineHeight: 1.55 }}>
              即将还原存档 <strong>「{restoring.name}」</strong>。
              还原前系统会校验 SHA-256，并<strong>自动把当前进度备份到「保护备份」槽位</strong>，避免误操作丢档。
            </div>
            {restoring.includesConfig && (
              <label className="toggle-item">
                <span>同时还原存档内附带的 config.json</span>
                <input
                  type="checkbox"
                  checked={restoreConfig}
                  onChange={(e) => setRestoreConfig(e.target.checked)}
                />
              </label>
            )}
            {serverRunning && (
              <div style={{ fontSize: 12, color: '#b86f09', background: '#fff7e6', padding: '7px 10px', borderRadius: 8 }}>
                服务端运行中，将执行「停止服务 → 保护备份 → 校验还原 → 重启服务」。
              </div>
            )}
            <div className="modal-actions">
              <button className="btn" onClick={() => setRestoring(null)}>取消</button>
              <button className="btn primary" disabled={busy} onClick={handleRestore}>
                {busy ? '正在还原...' : '确认还原'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rename Modal */}
      {renaming && (
        <div className="modal-backdrop" onClick={() => setRenaming(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">编辑存档信息</div>
            <div className="field">
              <label>存档名称</label>
              <input
                className="input"
                value={renameName}
                onChange={(e) => setRenameName(e.target.value)}
              />
            </div>
            <div className="field">
              <label>备注</label>
              <input
                className="input"
                value={renameNote}
                onChange={(e) => setRenameNote(e.target.value)}
              />
            </div>
            <div className="modal-actions">
              <button className="btn" onClick={() => setRenaming(null)}>取消</button>
              <button className="btn primary" onClick={handleRename}>保存</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
