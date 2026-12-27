import React, { useEffect, useState } from 'react';
import { AlertTriangle, ShieldAlert, Archive, Play, Loader2 } from 'lucide-react';
import { useI18n } from '../i18n';
import type { PendingGmAction } from '../types';

interface ConfirmGmModalProps {
  action: PendingGmAction | null;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (backupBefore: boolean) => void;
}

export const ConfirmGmModal: React.FC<ConfirmGmModalProps> = ({
  action,
  busy,
  onCancel,
  onConfirm,
}) => {
  const { t } = useI18n();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [typed, setTyped] = useState('');

  useEffect(() => {
    setStep(1);
    setTyped('');
  }, [action]);

  if (!action) return null;

  const isHighRisk = action.risk === 'confirm3';
  const confirmPhrase = t('gm.confirmPhrase');

  if (!isHighRisk) {
    return (
      <div className="modal-backdrop" onClick={busy ? undefined : onCancel}>
        <div className="modal-box gm-modal" onClick={(e) => e.stopPropagation()}>
          <div className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <AlertTriangle size={18} color="#f09c26" />
            <span>{action.title}</span>
          </div>
          <div className="gm-modal-summary">{action.summary}</div>
          <div className="gm-cmd-preview">{action.command}</div>
          <div className="gm-modal-hint">{t('gm.confirm2Hint')}</div>
          <div className="modal-actions">
            <button className="btn" disabled={busy} onClick={onCancel}>
              {t('common.cancel')}
            </button>
            <button className="btn" disabled={busy} onClick={() => onConfirm(false)}>
              {busy ? <Loader2 size={13} className="spin" /> : <Play size={13} />}
              {t('gm.execDirect')}
            </button>
            <button className="btn primary" disabled={busy} onClick={() => onConfirm(true)}>
              {busy ? <Loader2 size={13} className="spin" /> : <Archive size={13} />}
              {t('gm.execWithBackup')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="modal-backdrop" onClick={busy ? undefined : onCancel}>
      <div className="modal-box gm-modal gm-modal-danger" onClick={(e) => e.stopPropagation()}>
        <div className="gm-step-bar">
          <span className={`gm-step ${step >= 1 ? 'active' : ''}`}>{t('gm.step1')}</span>
          <span className={`gm-step ${step >= 2 ? 'active' : ''}`}>{t('gm.step2')}</span>
          <span className={`gm-step ${step >= 3 ? 'active' : ''}`}>{t('gm.step3')}</span>
        </div>

        <div className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#b4233b' }}>
          <ShieldAlert size={19} />
          <span>{t('gm.highRiskPrefix', { title: action.title })}</span>
        </div>

        <div className="gm-danger-banner">{action.summary}</div>
        <div className="gm-cmd-preview">{action.command}</div>

        {step === 1 && (
          <>
            <div className="gm-modal-hint">{t('gm.step1Hint')}</div>
            <div className="modal-actions">
              <button className="btn" onClick={onCancel}>{t('common.cancel')}</button>
              <button className="btn danger" onClick={() => setStep(2)}>
                {t('gm.step1Btn')}
              </button>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <div className="field">
              <label>
                {t('gm.step2Label', { phrase: confirmPhrase })}
              </label>
              <input
                className="input"
                autoFocus
                placeholder={confirmPhrase}
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
              />
            </div>
            <div className="modal-actions">
              <button className="btn" onClick={() => setStep(1)}>{t('common.back')}</button>
              <button className="btn" onClick={onCancel}>{t('common.cancel')}</button>
              <button
                className="btn danger"
                disabled={typed.trim() !== confirmPhrase}
                onClick={() => setStep(3)}
              >
                {t('gm.step2Btn')}
              </button>
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <div className="gm-modal-hint">{t('gm.step3Hint')}</div>
            <div className="modal-actions">
              <button className="btn" disabled={busy} onClick={() => setStep(2)}>{t('common.back')}</button>
              <button className="btn danger" disabled={busy} onClick={() => onConfirm(false)}>
                {busy ? <Loader2 size={13} className="spin" /> : <Play size={13} />}
                {t('gm.execDirect3')}
              </button>
              <button className="btn primary" disabled={busy} onClick={() => onConfirm(true)}>
                {busy ? <Loader2 size={13} className="spin" /> : <Archive size={13} />}
                {t('gm.execWithBackupRec')}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
