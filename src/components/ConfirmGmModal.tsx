import React, { useEffect, useState } from 'react';
import { AlertTriangle, ShieldAlert, Archive, Play, Loader2 } from 'lucide-react';
import type { PendingGmAction } from '../types';

interface ConfirmGmModalProps {
  action: PendingGmAction | null;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (backupBefore: boolean) => void;
}

const CONFIRM_PHRASE = '确认执行';

export const ConfirmGmModal: React.FC<ConfirmGmModalProps> = ({
  action,
  busy,
  onCancel,
  onConfirm,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [typed, setTyped] = useState('');

  useEffect(() => {
    setStep(1);
    setTyped('');
  }, [action]);

  if (!action) return null;

  const isHighRisk = action.risk === 'confirm3';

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
          <div className="gm-modal-hint">
            选择「先存档再执行」将在发送指令前自动生成一份「GM前备份」快照（不会被启动/停服滚动清理）。
          </div>
          <div className="modal-actions">
            <button className="btn" disabled={busy} onClick={onCancel}>
              取消
            </button>
            <button className="btn" disabled={busy} onClick={() => onConfirm(false)}>
              {busy ? <Loader2 size={13} className="spin" /> : <Play size={13} />}
              直接执行
            </button>
            <button className="btn primary" disabled={busy} onClick={() => onConfirm(true)}>
              {busy ? <Loader2 size={13} className="spin" /> : <Archive size={13} />}
              先存档再执行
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
          <span className={`gm-step ${step >= 1 ? 'active' : ''}`}>1 风险提示</span>
          <span className={`gm-step ${step >= 2 ? 'active' : ''}`}>2 输入确认</span>
          <span className={`gm-step ${step >= 3 ? 'active' : ''}`}>3 最终执行</span>
        </div>

        <div className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#b4233b' }}>
          <ShieldAlert size={19} />
          <span>高危指令：{action.title}</span>
        </div>

        <div className="gm-danger-banner">
          {action.summary}
        </div>
        <div className="gm-cmd-preview">{action.command}</div>

        {step === 1 && (
          <>
            <div className="gm-modal-hint">
              此操作属于高危或全量变更，执行后无法通过指令直接撤销。建议在最终步骤选择「先存档再执行」。
            </div>
            <div className="modal-actions">
              <button className="btn" onClick={onCancel}>取消</button>
              <button className="btn danger" onClick={() => setStep(2)}>
                已知晓风险，继续 (1/3)
              </button>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <div className="field">
              <label>
                请输入 <code>{CONFIRM_PHRASE}</code> 以解锁最终确认
              </label>
              <input
                className="input"
                autoFocus
                placeholder={CONFIRM_PHRASE}
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
              />
            </div>
            <div className="modal-actions">
              <button className="btn" onClick={() => setStep(1)}>上一步</button>
              <button className="btn" onClick={onCancel}>取消</button>
              <button
                className="btn danger"
                disabled={typed.trim() !== CONFIRM_PHRASE}
                onClick={() => setStep(3)}
              >
                进入最终确认 (2/3)
              </button>
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <div className="gm-modal-hint">
              最后一步：请确认目标 UID 与指令无误后执行。
            </div>
            <div className="modal-actions">
              <button className="btn" disabled={busy} onClick={() => setStep(2)}>上一步</button>
              <button className="btn danger" disabled={busy} onClick={() => onConfirm(false)}>
                {busy ? <Loader2 size={13} className="spin" /> : <Play size={13} />}
                直接执行 (3/3)
              </button>
              <button className="btn primary" disabled={busy} onClick={() => onConfirm(true)}>
                {busy ? <Loader2 size={13} className="spin" /> : <Archive size={13} />}
                先存档再执行（推荐）
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
