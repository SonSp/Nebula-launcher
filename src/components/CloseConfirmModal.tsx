import React, { useEffect, useState } from 'react';
import { PanelBottomClose, Power, Loader2 } from 'lucide-react';
import { useI18n } from '../i18n';

interface CloseConfirmModalProps {
  open: boolean;
  hasRunningServices: boolean;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (action: 'tray' | 'exit_stop' | 'exit_keep', remember: boolean) => void;
}

export const CloseConfirmModal: React.FC<CloseConfirmModalProps> = ({
  open,
  hasRunningServices,
  busy,
  onCancel,
  onConfirm,
}) => {
  const { t } = useI18n();
  const [mode, setMode] = useState<'tray' | 'exit'>('tray');
  const [exitSub, setExitSub] = useState<'exit_stop' | 'exit_keep'>('exit_stop');
  const [remember, setRemember] = useState(false);

  useEffect(() => {
    if (open) {
      setMode('tray');
      setExitSub('exit_stop');
      setRemember(false);
    }
  }, [open]);

  if (!open) return null;

  const handleConfirm = () => {
    if (mode === 'tray') {
      onConfirm('tray', remember);
    } else {
      onConfirm(exitSub, remember);
    }
  };

  return (
    <div className="modal-backdrop" onClick={busy ? undefined : onCancel}>
      <div className="modal-box close-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-title">{t('close.title')}</div>

        <div className="close-choices">
          <label className={`close-choice ${mode === 'tray' ? 'selected' : ''}`}>
            <input
              type="radio"
              name="closeMode"
              checked={mode === 'tray'}
              onChange={() => setMode('tray')}
            />
            <div className="close-choice-body">
              <div className="close-choice-title">
                <PanelBottomClose size={15} color="#0ca99c" />
                <span>{t('close.trayOption')}</span>
              </div>
              <div className="close-choice-desc">{t('close.trayDesc')}</div>
            </div>
          </label>

          <label className={`close-choice ${mode === 'exit' ? 'selected' : ''}`}>
            <input
              type="radio"
              name="closeMode"
              checked={mode === 'exit'}
              onChange={() => setMode('exit')}
            />
            <div className="close-choice-body">
              <div className="close-choice-title">
                <Power size={15} color="#e5485f" />
                <span>{t('close.exitOption')}</span>
              </div>
              <div className="close-choice-desc">{t('close.exitDesc')}</div>
            </div>
          </label>

          {mode === 'exit' && hasRunningServices && (
            <div className="close-suboptions">
              <label className={`close-sub ${exitSub === 'exit_stop' ? 'selected' : ''}`}>
                <input
                  type="radio"
                  name="exitSub"
                  checked={exitSub === 'exit_stop'}
                  onChange={() => setExitSub('exit_stop')}
                />
                <div>
                  <div className="close-sub-title">{t('close.exitStop')}</div>
                  <div className="close-choice-desc">{t('close.exitStopDesc')}</div>
                </div>
              </label>

              <label className={`close-sub ${exitSub === 'exit_keep' ? 'selected' : ''}`}>
                <input
                  type="radio"
                  name="exitSub"
                  checked={exitSub === 'exit_keep'}
                  onChange={() => setExitSub('exit_keep')}
                />
                <div>
                  <div className="close-sub-title">{t('close.exitKeep')}</div>
                  <div className="close-choice-desc">{t('close.exitKeepDesc')}</div>
                </div>
              </label>
            </div>
          )}
        </div>

        <label className="close-remember">
          <input
            type="checkbox"
            checked={remember}
            onChange={(e) => setRemember(e.target.checked)}
          />
          <span>{t('close.remember')}</span>
        </label>
        <div className="gm-modal-hint" style={{ marginTop: -6 }}>
          {t('close.rememberHint')}
        </div>

        <div className="modal-actions">
          <button className="btn" disabled={busy} onClick={onCancel}>
            {t('common.cancel')}
          </button>
          <button className="btn primary" disabled={busy} onClick={handleConfirm}>
            {busy && <Loader2 size={13} className="spin" />}
            {busy ? t('close.confirming') : t('common.confirm')}
          </button>
        </div>
      </div>
    </div>
  );
};
