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
import { useI18n } from '../i18n';
import type { SaveSlotMeta, SavesListResponse } from '../types';

interface SavesViewProps {
  serverRunning: boolean;
  savesDir: string;
  onNotify: (msg: string, isErr?: boolean) => void;
}

export const SavesView: React.FC<SavesViewProps> = ({ serverRunning, savesDir, onNotify }) => {
  const { t } = useI18n();
  const [data, setData] = useState<SavesListResponse | null>(null);
  const [busy, setBusy] = useState(false);

  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newNote, setNewNote] = useState('');
  const [includeConfig, setIncludeConfig] = useState(true);

  const [renaming, setRenaming] = useState<SaveSlotMeta | null>(null);
  const [renameName, setRenameName] = useState('');
  const [renameNote, setRenameNote] = useState('');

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
      onNotify(serverRunning ? t('saves.createdRestartedToast') : t('saves.createdToast'));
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
      onNotify(t('saves.restoredToast', { name: restoring.name }));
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
      onNotify(t('saves.renamedToast'));
      await refresh();
    } catch (e) {
      onNotify(String(e), true);
    }
  };

  const handleDelete = async (slot: SaveSlotMeta) => {
    if (!window.confirm(t('saves.deleteConfirm', { name: slot.name }))) return;
    try {
      await api.deleteSave(slot.id);
      onNotify(t('saves.deletedToast'));
      await refresh();
    } catch (e) {
      onNotify(String(e), true);
    }
  };

  const handleExport = async (slot: SaveSlotMeta) => {
    try {
      const dest = await save({
        title: t('saves.exportDialogTitle'),
        defaultPath: `${slot.id}.zip`,
        filters: [{ name: 'ZIP Archive', extensions: ['zip'] }],
      });
      if (!dest) return;
      await api.exportSaveZip(slot.id, dest);
      onNotify(t('saves.exportedToast'));
    } catch (e) {
      onNotify(String(e), true);
    }
  };

  const handleImport = async () => {
    try {
      const src = await open({
        title: t('saves.importDialogTitle'),
        multiple: false,
        filters: [{ name: 'ZIP Archive', extensions: ['zip'] }],
      });
      if (!src || Array.isArray(src)) return;
      await api.importSaveZip(src);
      onNotify(t('saves.importedToast'));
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
              {t('saves.liveTitle')}
              {serverRunning && (
                <span className="state-badge starting" style={{ marginLeft: 8 }}>
                  {t('saves.liveRunningBadge')}
                </span>
              )}
            </div>
            <div style={{ fontSize: 12, color: '#5c7199', marginTop: 2 }}>
              {data?.live.exists
                ? `${formatBytes(data.live.sizeBytes)} · ${t('saves.liveModified', { time: data.live.modifiedAt ?? '—' })}`
                : t('saves.liveMissing')}
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn primary" disabled={busy || !data?.live.exists} onClick={() => setShowCreate(true)}>
            <Plus size={14} /> {t('saves.newSave')}
          </button>
          <button className="btn" disabled={busy} onClick={handleImport}>
            <Upload size={14} /> {t('common.importZip')}
          </button>
          <button className="btn" onClick={() => api.openFolder(savesDir).catch((e) => onNotify(String(e), true))}>
            <FolderOpen size={14} /> {t('saves.openDir')}
          </button>
        </div>
      </div>

      <div className="saves-grid">
        {!data || data.slots.length === 0 ? (
          <div className="stella-card empty-state">{t('saves.empty')}</div>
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
                    ? t('saves.tagBeforeRestore')
                    : slot.autoKind === 'pre-gm'
                    ? t('saves.tagPreGm')
                    : slot.autoKind === 'stop'
                    ? t('saves.tagStop')
                    : slot.autoKind === 'start'
                    ? t('saves.tagStart')
                    : slot.isAuto
                    ? t('saves.tagAuto')
                    : t('saves.tagManual')}
                </span>
              </div>
              <div className="save-note">{slot.note || t('saves.noNote')}</div>
              <div className="save-meta">
                <div>{slot.createdAt} · {formatBytes(slot.sizeBytes)}</div>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginTop: 2 }}>
                  <ShieldCheck size={12} color="#13b89a" />
                  SHA-256: {slot.sha256.slice(0, 12)}…
                  {slot.includesConfig ? t('saves.includesConfig') : ''}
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
                  <RotateCcw size={12} /> {t('saves.restoreBtn')}
                </button>
                <button
                  className="btn sm"
                  onClick={() => {
                    setRenaming(slot);
                    setRenameName(slot.name);
                    setRenameNote(slot.note);
                  }}
                >
                  <Edit3 size={12} /> {t('common.edit')}
                </button>
                <button className="btn sm" onClick={() => handleExport(slot)}>
                  <Download size={12} /> {t('common.export')}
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
            <div className="modal-title">{t('saves.createModalTitle')}</div>
            <div className="field">
              <label>{t('saves.nameLabel')}</label>
              <input
                className="input"
                placeholder={t('saves.namePlaceholder')}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
            </div>
            <div className="field">
              <label>{t('saves.noteLabel')}</label>
              <input
                className="input"
                placeholder={t('saves.notePlaceholder')}
                value={newNote}
                onChange={(e) => setNewNote(e.target.value)}
              />
            </div>
            <label className="toggle-item">
              <span>{t('saves.includeConfigToggle')}</span>
              <input
                type="checkbox"
                checked={includeConfig}
                onChange={(e) => setIncludeConfig(e.target.checked)}
              />
            </label>
            {serverRunning && (
              <div style={{ fontSize: 12, color: '#b86f09', background: '#fff7e6', padding: '7px 10px', borderRadius: 8 }}>
                {t('saves.createRunningWarn')}
              </div>
            )}
            <div className="modal-actions">
              <button className="btn" onClick={() => setShowCreate(false)}>{t('common.cancel')}</button>
              <button className="btn primary" disabled={busy} onClick={handleCreate}>
                {busy ? t('saves.creatingBtn') : t('saves.confirmCreateBtn')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Restore Confirm Modal */}
      {restoring && (
        <div className="modal-backdrop" onClick={() => setRestoring(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">{t('saves.restoreModalTitle')}</div>
            <div style={{ fontSize: 13, color: '#334d7e', lineHeight: 1.55 }}>
              {t('saves.restoreDesc', { name: restoring.name })}
            </div>
            {restoring.includesConfig && (
              <label className="toggle-item">
                <span>{t('saves.restoreConfigToggle')}</span>
                <input
                  type="checkbox"
                  checked={restoreConfig}
                  onChange={(e) => setRestoreConfig(e.target.checked)}
                />
              </label>
            )}
            {serverRunning && (
              <div style={{ fontSize: 12, color: '#b86f09', background: '#fff7e6', padding: '7px 10px', borderRadius: 8 }}>
                {t('saves.restoreRunningWarn')}
              </div>
            )}
            <div className="modal-actions">
              <button className="btn" onClick={() => setRestoring(null)}>{t('common.cancel')}</button>
              <button className="btn primary" disabled={busy} onClick={handleRestore}>
                {busy ? t('saves.restoringBtn') : t('saves.confirmRestoreBtn')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rename Modal */}
      {renaming && (
        <div className="modal-backdrop" onClick={() => setRenaming(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">{t('saves.renameModalTitle')}</div>
            <div className="field">
              <label>{t('saves.nameLabel')}</label>
              <input
                className="input"
                value={renameName}
                onChange={(e) => setRenameName(e.target.value)}
              />
            </div>
            <div className="field">
              <label>{t('saves.noteLabel')}</label>
              <input
                className="input"
                value={renameNote}
                onChange={(e) => setRenameNote(e.target.value)}
              />
            </div>
            <div className="modal-actions">
              <button className="btn" onClick={() => setRenaming(null)}>{t('common.cancel')}</button>
              <button className="btn primary" onClick={handleRename}>{t('common.save')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
