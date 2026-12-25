import React, { useEffect, useMemo, useState } from 'react';
import {
  Send,
  RefreshCw,
  Search,
  Gift,
  Users,
  Mail,
  Wrench,
  ShieldAlert,
  Plus,
  X,
} from 'lucide-react';
import { api } from '../api';
import type { CatalogEntry, GmCatalog, GmRiskLevel, LogEntry, PendingGmAction } from '../types';

interface GmViewProps {
  serverRunning: boolean;
  serverLogs: LogEntry[];
  onRequestGm: (action: PendingGmAction) => void;
  onNotify: (msg: string, isErr?: boolean) => void;
}

type GmSubTab = 'items' | 'growth' | 'mail' | 'ops';

const QUICK_CURRENCIES: { id: number; name: string; defaultQty: number }[] = [
  { id: 1, name: '朵拉', defaultQty: 100000 },
  { id: 2, name: '星之砂', defaultQty: 1000 },
  { id: 3, name: '星之彩', defaultQty: 1600 },
  { id: 11, name: '辉光币', defaultQty: 1000 },
  { id: 12, name: '征途票根', defaultQty: 200 },
  { id: 502, name: '青空礼券', defaultQty: 10 },
  { id: 503, name: '萌芽礼券', defaultQty: 10 },
  { id: 801, name: '心钥点数', defaultQty: 10 },
  { id: 802, name: '曲调点数', defaultQty: 10 },
];

const ARENA_ELEMENTS = [
  { value: 'generic', label: '通用 (1)' },
  { value: 'ignis', label: '火 Ignis (2)' },
  { value: 'ventus', label: '风 Ventus (3)' },
  { value: 'lux', label: '光 Lux (4)' },
  { value: 'aqua', label: '水 Aqua (5)' },
  { value: 'terra', label: '地 Terra (6)' },
  { value: 'umbra', label: '暗 Umbra (7)' },
];

export function classifyRawGmRisk(raw: string): GmRiskLevel {
  const trimmed = raw.trim().toLowerCase().replace(/^[!/]/, '');
  if (!trimmed) return 'safe';
  const parts = trimmed.split(/\s+/);
  const label = parts[0];
  const arg1 = parts[1] ?? '';

  if (label === 'status' || label === 'reload' || label === 'help') return 'safe';
  if (label === 'account' && arg1 === 'list') return 'safe';
  if (label === 'arena' && !arg1) return 'safe';

  if (
    label === 'giveall' ||
    label === 'ga' ||
    label === 'clean' ||
    label === 'cl' ||
    label === 'clear' ||
    label === 'ban' ||
    (label === 'account' && arg1 === 'delete') ||
    (label === 'arena' && arg1 === 'clear') ||
    (label === 'finale' && arg1 === 'unlockall') ||
    ((label === 'char' || label === 'character' || label === 'c' || label === 'disc' || label === 'd') &&
      arg1 === 'all')
  ) {
    return 'confirm3';
  }
  return 'confirm2';
}

function formatUidSuffix(uid: string): string {
  const clean = uid.trim().replace(/^@/, '');
  return clean ? ` @${clean}` : '';
}

function filterCatalog(
  entries: CatalogEntry[],
  query: string,
  rarityFilter: number | 'all' = 'all',
  limit = 120
): CatalogEntry[] {
  const q = query.trim().toLowerCase();
  return entries
    .filter((e) => {
      if (rarityFilter !== 'all' && e.rarity !== rarityFilter) return false;
      if (q && !String(e.id).includes(q) && !e.name.toLowerCase().includes(q)) return false;
      return true;
    })
    .slice(0, limit);
}

export const GmView: React.FC<GmViewProps> = ({
  serverRunning,
  serverLogs,
  onRequestGm,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<GmSubTab>('items');
  const [catalog, setCatalog] = useState<GmCatalog>({ items: [], characters: [], discs: [] });
  const [targetUid, setTargetUid] = useState(() => localStorage.getItem('nebula_gm_uid') || '10001');

  // Items tab state
  const [quickQty, setQuickQty] = useState<number>(100);
  const [itemQuery, setItemQuery] = useState('');
  const [selectedItem, setSelectedItem] = useState<CatalogEntry | null>(null);
  const [itemQty, setItemQty] = useState<number>(10);
  const [gaLv, setGaLv] = useState('');
  const [gaAdv, setGaAdv] = useState('');
  const [gaSkill, setGaSkill] = useState('');
  const [gaTalent, setGaTalent] = useState('');

  // Growth tab state
  const [playerLv, setPlayerLv] = useState('30');
  const [bpMode, setBpMode] = useState<'free' | 'premium'>('premium');
  const [bpLv, setBpLv] = useState('50');
  const [charScope, setCharScope] = useState<'single' | 'all'>('single');
  const [charRarity, setCharRarity] = useState<number | 'all'>('all');
  const [charQuery, setCharQuery] = useState('');
  const [selectedChar, setSelectedChar] = useState<CatalogEntry | null>(null);
  const [charLv, setCharLv] = useState('');
  const [charAdv, setCharAdv] = useState('');
  const [charSkill, setCharSkill] = useState('');
  const [charTalent, setCharTalent] = useState('');
  const [charAffinity, setCharAffinity] = useState('');
  const [discScope, setDiscScope] = useState<'single' | 'all'>('single');
  const [discRarity, setDiscRarity] = useState<number | 'all'>('all');
  const [discQuery, setDiscQuery] = useState('');
  const [selectedDisc, setSelectedDisc] = useState<CatalogEntry | null>(null);
  const [discLv, setDiscLv] = useState('');
  const [discAdv, setDiscAdv] = useState('');
  const [discCre, setDiscCre] = useState('');

  // Mail tab state
  const [mailTitle, setMailTitle] = useState('');
  const [mailBody, setMailBody] = useState('');
  const [mailItemQuery, setMailItemQuery] = useState('');
  const [mailAttachQty, setMailAttachQty] = useState(1);
  const [mailAttachments, setMailAttachments] = useState<{ entry: CatalogEntry; qty: number }[]>([]);

  // Ops / Gameplay tab state
  const [finaleTickets, setFinaleTickets] = useState('5');
  const [arenaElement, setArenaElement] = useState('generic');
  const [arenaFloor, setArenaFloor] = useState('1');
  const [arenaLevel, setArenaLevel] = useState('1');
  const [abLv, setAbLv] = useState('40');
  const [abNoNote, setAbNoNote] = useState(false);
  const [abNoPot, setAbNoPot] = useState(false);
  const [cleanMode, setCleanMode] = useState<'all' | 'items' | 'resources' | 'custom'>('items');
  const [cleanCustomId, setCleanCustomId] = useState('');
  const [acctEmail, setAcctEmail] = useState('');
  const [acctUid, setAcctUid] = useState('');
  const [banMode, setBanMode] = useState<'uid' | 'all' | 'ip'>('uid');
  const [banTarget, setBanTarget] = useState('');
  const [banReason, setBanReason] = useState('');

  // Raw command bar + history
  const [rawCmd, setRawCmd] = useState('');
  const [history, setHistory] = useState<string[]>([]);
  const [histIdx, setHistIdx] = useState(-1);

  useEffect(() => {
    api
      .getGmCatalog()
      .then(setCatalog)
      .catch((e) => onNotify(`加载中文资源表失败: ${e}`, true));
  }, [onNotify]);

  useEffect(() => {
    localStorage.setItem('nebula_gm_uid', targetUid);
  }, [targetUid]);

  const parsedAccounts = useMemo(() => {
    const map = new Map<string, string>();
    for (const l of serverLogs) {
      const m = l.text.match(/^\s*(\d{3,})\s*:\s*(.+)$/);
      if (m) {
        map.set(m[1], m[2].trim());
      }
    }
    return Array.from(map.entries()).map(([uid, email]) => ({ uid, email }));
  }, [serverLogs]);

  const itemMatches = useMemo(() => filterCatalog(catalog.items, itemQuery, 'all', 120), [catalog.items, itemQuery]);
  const mailItemMatches = useMemo(() => filterCatalog(catalog.items, mailItemQuery, 'all', 40), [catalog.items, mailItemQuery]);
  const charMatches = useMemo(
    () => filterCatalog(catalog.characters, charQuery, charRarity, 500),
    [catalog.characters, charQuery, charRarity]
  );
  const discMatches = useMemo(
    () => filterCatalog(catalog.discs, discQuery, discRarity, 500),
    [catalog.discs, discQuery, discRarity]
  );

  const charCounts = useMemo(
    () => ({
      all: catalog.characters.length,
      s5: catalog.characters.filter((c) => c.rarity === 5).length,
      s4: catalog.characters.filter((c) => c.rarity === 4).length,
    }),
    [catalog.characters]
  );

  const discCounts = useMemo(
    () => ({
      all: catalog.discs.length,
      s5: catalog.discs.filter((d) => d.rarity === 5).length,
      s4: catalog.discs.filter((d) => d.rarity === 4).length,
      s3: catalog.discs.filter((d) => d.rarity === 3).length,
    }),
    [catalog.discs]
  );

  const ensureOnline = (): boolean => {
    if (!serverRunning) {
      onNotify('服务端未运行，请先启动 Nebula 服务端', true);
      return false;
    }
    return true;
  };

  const ensureUid = (): string | null => {
    const clean = targetUid.trim().replace(/^@/, '');
    if (!clean) {
      onNotify('请先在顶部输入目标 UID', true);
      return null;
    }
    return clean;
  };

  const submitAction = (title: string, summary: string, command: string, risk: GmRiskLevel) => {
    if (!ensureOnline()) return;
    onRequestGm({ title, summary, command, risk });
  };

  const sendSafeDirect = (cmd: string) => {
    if (!ensureOnline()) return;
    onRequestGm({ title: cmd, summary: '', command: cmd, risk: 'safe' });
  };

  const handleRawSubmit = () => {
    const cmd = rawCmd.trim();
    if (!cmd || !ensureOnline()) return;
    const risk = classifyRawGmRisk(cmd);
    setHistory((prev) => [cmd, ...prev.filter((h) => h !== cmd)].slice(0, 30));
    setHistIdx(-1);
    setRawCmd('');
    onRequestGm({
      title: risk === 'confirm3' ? '执行高危 GM 指令' : '执行 GM 指令',
      summary: risk === 'confirm3'
        ? '该指令属于全量或破坏性操作，请仔细核对后再执行。'
        : '该指令将修改服务端或玩家数据。',
      command: cmd,
      risk,
    });
  };

  const buildGiveAllMods = () => {
    const parts: string[] = [];
    if (gaLv.trim()) parts.push(`lv${gaLv.trim()}`);
    if (gaAdv.trim()) parts.push(`a${gaAdv.trim()}`);
    if (gaSkill.trim()) parts.push(`s${gaSkill.trim()}`);
    if (gaTalent.trim()) parts.push(`t${gaTalent.trim()}`);
    return parts.length ? ' ' + parts.join(' ') : '';
  };

  const sendGiveItem = (id: number, name: string, qty: number) => {
    const uid = ensureUid();
    if (!uid) return;
    const q = Math.max(1, Math.floor(qty) || 1);
    submitAction(
      '发放道具',
      `将通过系统邮件向 UID ${uid} 发放：${name} (ID: ${id}) × ${q}`,
      `!give ${id} x${q} @${uid}`,
      'confirm2'
    );
  };

  const sendGiveAll = (kind: 'materials' | 'characters' | 'discs' | 'skins', label: string) => {
    const uid = ensureUid();
    if (!uid) return;
    const mods = kind === 'characters' || kind === 'discs' ? buildGiveAllMods() : '';
    submitAction(
      `全量发放：${label}`,
      `将向 UID ${uid} 发放${label}，可能明显破坏仿官养成进度。`,
      `!giveall ${kind}${mods} @${uid}`,
      'confirm3'
    );
  };

  const recentEcho = serverLogs.slice(-6);

  return (
    <div className="stella-card gm-shell">
      {/* Global Target UID Bar */}
      <div className="gm-target-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span className="gm-target-label">目标 @UID</span>
          <input
            className="input"
            style={{ width: 105, fontFamily: 'var(--font-mono)' }}
            value={targetUid}
            onChange={(e) => setTargetUid(e.target.value)}
            placeholder="10001"
          />
          {parsedAccounts.length > 0 && (
            <select
              className="input"
              value={targetUid}
              onChange={(e) => setTargetUid(e.target.value)}
              style={{ maxWidth: 210 }}
            >
              {parsedAccounts.map((a) => (
                <option key={a.uid} value={a.uid}>
                  {a.uid} — {a.email}
                </option>
              ))}
            </select>
          )}
          <button
            className="btn sm"
            disabled={!serverRunning}
            onClick={() => sendSafeDirect('!account list')}
          >
            <RefreshCw size={12} /> 查询账号
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span className={`state-badge ${serverRunning ? 'on' : ''}`}>
            {serverRunning ? '服务端在线' : '服务端离线'}
          </span>
          <span style={{ fontSize: 11.5, color: '#5c7199' }}>
            词库: {catalog.items.length} 道具 / {catalog.characters.length} 旅人 / {catalog.discs.length} 秘纹
          </span>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="seg-group" style={{ alignSelf: 'flex-start' }}>
        <button className={`seg-btn ${subTab === 'items' ? 'active' : ''}`} onClick={() => setSubTab('items')}>
          <Gift size={13} style={{ verticalAlign: -2, marginRight: 5 }} />
          资源与道具
        </button>
        <button className={`seg-btn ${subTab === 'growth' ? 'active' : ''}`} onClick={() => setSubTab('growth')}>
          <Users size={13} style={{ verticalAlign: -2, marginRight: 5 }} />
          养成与等级
        </button>
        <button className={`seg-btn ${subTab === 'mail' ? 'active' : ''}`} onClick={() => setSubTab('mail')}>
          <Mail size={13} style={{ verticalAlign: -2, marginRight: 5 }} />
          系统邮件
        </button>
        <button className={`seg-btn ${subTab === 'ops' ? 'active' : ''}`} onClick={() => setSubTab('ops')}>
          <Wrench size={13} style={{ verticalAlign: -2, marginRight: 5 }} />
          玩法与运维
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="gm-body">
        {subTab === 'items' && (
          <>
            <div className="gm-section">
              <div className="gm-section-title">
                <span>常用货币与礼券</span>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontSize: 11.5, color: '#5c7199', fontWeight: 600 }}>覆盖数量</span>
                  <input
                    className="input"
                    type="number"
                    min={1}
                    style={{ width: 92, padding: '3px 7px' }}
                    value={quickQty}
                    onChange={(e) => setQuickQty(Number(e.target.value) || 1)}
                  />
                </div>
              </div>
              <div className="gm-chip-grid">
                {QUICK_CURRENCIES.map((c) => (
                  <button
                    key={c.id}
                    className="gm-quick-card"
                    disabled={!serverRunning}
                    onClick={() => sendGiveItem(c.id, c.name, quickQty || c.defaultQty)}
                  >
                    <strong>{c.name}</strong>
                    <span>ID {c.id}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="gm-section">
              <div className="gm-section-title">
                <span>中文搜索道具发放（!give）</span>
              </div>
              <div className="field-row">
                <div className="gm-search-wrap">
                  <Search size={14} className="gm-search-icon" />
                  <input
                    className="input"
                    style={{ width: '100%', paddingLeft: 30 }}
                    placeholder="输入中文名或道具 ID，例如：青空、朵拉、心钥、33001"
                    value={itemQuery}
                    onChange={(e) => setItemQuery(e.target.value)}
                  />
                </div>
                <input
                  className="input"
                  type="number"
                  min={1}
                  style={{ width: 92 }}
                  value={itemQty}
                  onChange={(e) => setItemQty(Number(e.target.value) || 1)}
                  title="发放数量"
                />
                <button
                  className="btn primary"
                  disabled={!serverRunning || !selectedItem}
                  onClick={() => selectedItem && sendGiveItem(selectedItem.id, selectedItem.name, itemQty)}
                >
                  发放选中
                </button>
              </div>
              <div className="gm-result-list">
                {itemMatches.map((entry) => (
                  <button
                    key={entry.id}
                    className={`gm-result-item ${selectedItem?.id === entry.id ? 'selected' : ''}`}
                    onClick={() => setSelectedItem(entry)}
                  >
                    <span className="gm-res-id">{entry.id}</span>
                    <span className="gm-res-name">{entry.name}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="gm-section gm-danger-zone">
              <div className="gm-section-title" style={{ color: '#b4233b' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <ShieldAlert size={15} /> 全量发放（高危 · 三次确认）
                </span>
              </div>
              <div className="form-grid" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
                <input className="input" placeholder="等级 lv (可选)" value={gaLv} onChange={(e) => setGaLv(e.target.value)} />
                <input className="input" placeholder="突破 a (0~8)" value={gaAdv} onChange={(e) => setGaAdv(e.target.value)} />
                <input className="input" placeholder="技能 s (1~10)" value={gaSkill} onChange={(e) => setGaSkill(e.target.value)} />
                <input className="input" placeholder="天赋/协奏 t (0~5)" value={gaTalent} onChange={(e) => setGaTalent(e.target.value)} />
              </div>
              <div className="gm-btn-row">
                <button className="btn danger sm" disabled={!serverRunning} onClick={() => sendGiveAll('materials', '全部材料')}>
                  全部材料
                </button>
                <button className="btn danger sm" disabled={!serverRunning} onClick={() => sendGiveAll('characters', '全部旅人')}>
                  全部旅人
                </button>
                <button className="btn danger sm" disabled={!serverRunning} onClick={() => sendGiveAll('discs', '全部秘纹')}>
                  全部秘纹
                </button>
                <button className="btn danger sm" disabled={!serverRunning} onClick={() => sendGiveAll('skins', '全部皮肤')}>
                  全部皮肤
                </button>
              </div>
            </div>
          </>
        )}

        {subTab === 'growth' && (
          <>
            <div className="form-grid">
              <div className="gm-section">
                <div className="gm-section-title">魔王权限等级（!level）</div>
                <div className="field-row">
                  <input
                    className="input"
                    type="number"
                    min={1}
                    max={90}
                    value={playerLv}
                    onChange={(e) => setPlayerLv(e.target.value)}
                  />
                  <button
                    className="btn primary"
                    disabled={!serverRunning}
                    onClick={() => {
                      const uid = ensureUid();
                      if (!uid) return;
                      submitAction(
                        '设置魔王等级',
                        `将 UID ${uid} 的权限等级设为 Lv.${playerLv}。`,
                        `!level ${playerLv} @${uid}`,
                        'confirm2'
                      );
                    }}
                  >
                    应用
                  </button>
                </div>
              </div>

              <div className="gm-section">
                <div className="gm-section-title">战令进度（!battlepass）</div>
                <div className="field-row">
                  <select
                    className="input"
                    value={bpMode}
                    onChange={(e) => setBpMode(e.target.value as 'free' | 'premium')}
                  >
                    <option value="free">免费档 (free)</option>
                    <option value="premium">高级档 (premium)</option>
                  </select>
                  <input
                    className="input"
                    type="number"
                    min={1}
                    max={50}
                    style={{ width: 80 }}
                    value={bpLv}
                    onChange={(e) => setBpLv(e.target.value)}
                  />
                  <button
                    className="btn primary"
                    disabled={!serverRunning}
                    onClick={() => {
                      const uid = ensureUid();
                      if (!uid) return;
                      submitAction(
                        '设置战令',
                        `将 UID ${uid} 的战令设为 ${bpMode} Lv.${bpLv}。`,
                        `!battlepass ${bpMode} lv${bpLv} @${uid}`,
                        'confirm2'
                      );
                    }}
                  >
                    应用
                  </button>
                </div>
              </div>
            </div>

            <div className={`gm-section ${charScope === 'all' ? 'gm-danger-zone' : ''}`}>
              <div className="gm-section-title">
                <span>旅人养成（!char）</span>
                <div className="seg-group">
                  <button className={`seg-btn ${charScope === 'single' ? 'active' : ''}`} onClick={() => setCharScope('single')}>
                    指定旅人
                  </button>
                  <button className={`seg-btn ${charScope === 'all' ? 'active' : ''}`} onClick={() => setCharScope('all')}>
                    全部旅人（三次确认）
                  </button>
                </div>
              </div>
              {charScope === 'single' && (
                <>
                  <div className="field-row" style={{ alignItems: 'center', flexWrap: 'wrap' }}>
                    <div className="seg-group">
                      <button
                        className={`seg-btn ${charRarity === 'all' ? 'active' : ''}`}
                        onClick={() => setCharRarity('all')}
                      >
                        全部 ({charCounts.all})
                      </button>
                      <button
                        className={`seg-btn ${charRarity === 5 ? 'active' : ''}`}
                        onClick={() => setCharRarity(5)}
                      >
                        5★ ({charCounts.s5})
                      </button>
                      <button
                        className={`seg-btn ${charRarity === 4 ? 'active' : ''}`}
                        onClick={() => setCharRarity(4)}
                      >
                        4★ ({charCounts.s4})
                      </button>
                    </div>
                    <input
                      className="input"
                      style={{ flex: 1, minWidth: 160 }}
                      placeholder="搜索旅人中文名或 ID..."
                      value={charQuery}
                      onChange={(e) => setCharQuery(e.target.value)}
                    />
                  </div>
                  <div className="gm-result-list compact">
                    {charMatches.map((entry) => (
                      <button
                        key={entry.id}
                        className={`gm-result-item ${entry.rarity ? `star-${entry.rarity}` : ''} ${selectedChar?.id === entry.id ? 'selected' : ''}`}
                        onClick={() => setSelectedChar(entry)}
                      >
                        <span className="gm-res-id">{entry.id}</span>
                        <span className="gm-res-name">{entry.name}</span>
                        {entry.extra && <span className="gm-star-badge">{entry.extra}</span>}
                      </button>
                    ))}
                  </div>
                </>
              )}
              <div className="form-grid" style={{ gridTemplateColumns: 'repeat(5, minmax(0, 1fr))' }}>
                <input className="input" placeholder="等级 lv" value={charLv} onChange={(e) => setCharLv(e.target.value)} />
                <input className="input" placeholder="突破 a" value={charAdv} onChange={(e) => setCharAdv(e.target.value)} />
                <input className="input" placeholder="技能 s" value={charSkill} onChange={(e) => setCharSkill(e.target.value)} />
                <input className="input" placeholder="天赋 t" value={charTalent} onChange={(e) => setCharTalent(e.target.value)} />
                <input className="input" placeholder="好感 f" value={charAffinity} onChange={(e) => setCharAffinity(e.target.value)} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  className={`btn ${charScope === 'all' ? 'danger' : 'primary'} sm`}
                  disabled={!serverRunning || (charScope === 'single' && !selectedChar)}
                  onClick={() => {
                    const uid = ensureUid();
                    if (!uid) return;
                    const mods = [
                      charLv.trim() && `lv${charLv.trim()}`,
                      charAdv.trim() && `a${charAdv.trim()}`,
                      charSkill.trim() && `s${charSkill.trim()}`,
                      charTalent.trim() && `t${charTalent.trim()}`,
                      charAffinity.trim() && `f${charAffinity.trim()}`,
                    ].filter(Boolean);
                    if (!mods.length) {
                      onNotify('请至少填写一项养成参数（等级/突破/技能/天赋/好感）', true);
                      return;
                    }
                    const target = charScope === 'all' ? 'all' : String(selectedChar!.id);
                    const label = charScope === 'all' ? '全部已拥有旅人' : `${selectedChar!.name} (${selectedChar!.id})`;
                    submitAction(
                      charScope === 'all' ? '批量修改全部旅人' : '修改旅人属性',
                      `将修改 UID ${uid} 的 ${label}：${mods.join(' ')}`,
                      `!char ${target} ${mods.join(' ')} @${uid}`,
                      charScope === 'all' ? 'confirm3' : 'confirm2'
                    );
                  }}
                >
                  应用旅人修改
                </button>
              </div>
            </div>

            <div className={`gm-section ${discScope === 'all' ? 'gm-danger-zone' : ''}`}>
              <div className="gm-section-title">
                <span>秘纹养成（!disc）</span>
                <div className="seg-group">
                  <button className={`seg-btn ${discScope === 'single' ? 'active' : ''}`} onClick={() => setDiscScope('single')}>
                    指定秘纹
                  </button>
                  <button className={`seg-btn ${discScope === 'all' ? 'active' : ''}`} onClick={() => setDiscScope('all')}>
                    全部秘纹（三次确认）
                  </button>
                </div>
              </div>
              {discScope === 'single' && (
                <>
                  <div className="field-row" style={{ alignItems: 'center', flexWrap: 'wrap' }}>
                    <div className="seg-group">
                      <button
                        className={`seg-btn ${discRarity === 'all' ? 'active' : ''}`}
                        onClick={() => setDiscRarity('all')}
                      >
                        全部 ({discCounts.all})
                      </button>
                      <button
                        className={`seg-btn ${discRarity === 5 ? 'active' : ''}`}
                        onClick={() => setDiscRarity(5)}
                      >
                        5★ ({discCounts.s5})
                      </button>
                      <button
                        className={`seg-btn ${discRarity === 4 ? 'active' : ''}`}
                        onClick={() => setDiscRarity(4)}
                      >
                        4★ ({discCounts.s4})
                      </button>
                      <button
                        className={`seg-btn ${discRarity === 3 ? 'active' : ''}`}
                        onClick={() => setDiscRarity(3)}
                      >
                        3★ ({discCounts.s3})
                      </button>
                    </div>
                    <input
                      className="input"
                      style={{ flex: 1, minWidth: 160 }}
                      placeholder="搜索秘纹中文名或 ID..."
                      value={discQuery}
                      onChange={(e) => setDiscQuery(e.target.value)}
                    />
                  </div>
                  <div className="gm-result-list compact">
                    {discMatches.map((entry) => (
                      <button
                        key={entry.id}
                        className={`gm-result-item ${entry.rarity ? `star-${entry.rarity}` : ''} ${selectedDisc?.id === entry.id ? 'selected' : ''}`}
                        onClick={() => setSelectedDisc(entry)}
                      >
                        <span className="gm-res-id">{entry.id}</span>
                        <span className="gm-res-name">{entry.name}</span>
                        {entry.extra && <span className="gm-star-badge">{entry.extra}</span>}
                      </button>
                    ))}
                  </div>
                </>
              )}
              <div className="form-grid" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
                <input className="input" placeholder="等级 lv" value={discLv} onChange={(e) => setDiscLv(e.target.value)} />
                <input className="input" placeholder="突破 a" value={discAdv} onChange={(e) => setDiscAdv(e.target.value)} />
                <input className="input" placeholder="协奏 c (0~5)" value={discCre} onChange={(e) => setDiscCre(e.target.value)} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  className={`btn ${discScope === 'all' ? 'danger' : 'primary'} sm`}
                  disabled={!serverRunning || (discScope === 'single' && !selectedDisc)}
                  onClick={() => {
                    const uid = ensureUid();
                    if (!uid) return;
                    const mods = [
                      discLv.trim() && `lv${discLv.trim()}`,
                      discAdv.trim() && `a${discAdv.trim()}`,
                      discCre.trim() && `c${discCre.trim()}`,
                    ].filter(Boolean);
                    if (!mods.length) {
                      onNotify('请至少填写一项秘纹参数（等级/突破/协奏）', true);
                      return;
                    }
                    const target = discScope === 'all' ? 'all' : String(selectedDisc!.id);
                    const label = discScope === 'all' ? '全部已拥有秘纹' : `${selectedDisc!.name} (${selectedDisc!.id})`;
                    submitAction(
                      discScope === 'all' ? '批量修改全部秘纹' : '修改秘纹属性',
                      `将修改 UID ${uid} 的 ${label}：${mods.join(' ')}`,
                      `!disc ${target} ${mods.join(' ')} @${uid}`,
                      discScope === 'all' ? 'confirm3' : 'confirm2'
                    );
                  }}
                >
                  应用秘纹修改
                </button>
              </div>
            </div>
          </>
        )}

        {subTab === 'mail' && (
          <div className="gm-section">
            <div className="gm-section-title">发送系统邮件（!mail）</div>
            <div className="field">
              <label>邮件标题</label>
              <input
                className="input"
                placeholder="例如：系统补偿"
                value={mailTitle}
                onChange={(e) => setMailTitle(e.target.value)}
              />
            </div>
            <div className="field">
              <label>邮件正文</label>
              <textarea
                className="input"
                rows={3}
                style={{ resize: 'vertical' }}
                placeholder="输入邮件内容..."
                value={mailBody}
                onChange={(e) => setMailBody(e.target.value)}
              />
            </div>
            <div className="field">
              <label>附件列表（可选）</label>
              {mailAttachments.length > 0 && (
                <div className="gm-attach-row">
                  {mailAttachments.map((a, idx) => (
                    <span key={`${a.entry.id}-${idx}`} className="gm-attach-chip">
                      {a.entry.name} ({a.entry.id}) × {a.qty}
                      <button
                        className="gm-attach-del"
                        onClick={() => setMailAttachments((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        <X size={11} />
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <div className="field-row">
                <input
                  className="input"
                  placeholder="搜索道具名称或 ID 添加为附件..."
                  value={mailItemQuery}
                  onChange={(e) => setMailItemQuery(e.target.value)}
                />
                <input
                  className="input"
                  type="number"
                  min={1}
                  style={{ width: 90 }}
                  value={mailAttachQty}
                  onChange={(e) => setMailAttachQty(Number(e.target.value) || 1)}
                />
              </div>
              <div className="gm-result-list compact">
                {mailItemMatches.map((entry) => (
                  <button
                    key={entry.id}
                    className="gm-result-item"
                    onClick={() =>
                      setMailAttachments((prev) => [
                        ...prev,
                        { entry, qty: Math.max(1, mailAttachQty || 1) },
                      ])
                    }
                  >
                    <Plus size={11} />
                    <span className="gm-res-id">{entry.id}</span>
                    <span className="gm-res-name">{entry.name}</span>
                  </button>
                ))}
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                className="btn primary"
                disabled={!serverRunning || !mailTitle.trim() || !mailBody.trim()}
                onClick={() => {
                  const uid = ensureUid();
                  if (!uid) return;
                  const safeTitle = mailTitle.replace(/"/g, "'");
                  const safeBody = mailBody.replace(/"/g, "'").replace(/\n/g, ' ');
                  const att = mailAttachments.map((a) => `${a.entry.id}:${a.qty}`).join(' ');
                  const cmd = `!mail "${safeTitle}" "${safeBody}"${att ? ' ' + att : ''} @${uid}`;
                  submitAction(
                    '发送系统邮件',
                    `向 UID ${uid} 发送邮件「${safeTitle}」，共 ${mailAttachments.length} 项附件。`,
                    cmd,
                    'confirm2'
                  );
                }}
              >
                <Mail size={13} /> 发送邮件
              </button>
            </div>
          </div>
        )}

        {subTab === 'ops' && (
          <>
            <div className="gm-section">
              <div className="gm-section-title">运维与只读查询（免确认直发）</div>
              <div className="gm-btn-row">
                <button className="btn sm" disabled={!serverRunning} onClick={() => sendSafeDirect('!status')}>
                  查看状态 !status
                </button>
                <button className="btn sm" disabled={!serverRunning} onClick={() => sendSafeDirect('!reload')}>
                  热重载配置 !reload
                </button>
                <button className="btn sm" disabled={!serverRunning} onClick={() => sendSafeDirect('!account list')}>
                  账号列表 !account list
                </button>
                <button className="btn sm" disabled={!serverRunning} onClick={() => sendSafeDirect('!help')}>
                  指令列表 !help
                </button>
              </div>
            </div>

            <div className="form-grid">
              <div className="gm-section">
                <div className="gm-section-title">终焉绝响门票（!finale tickets）</div>
                <div className="field-row">
                  <input className="input" type="number" value={finaleTickets} onChange={(e) => setFinaleTickets(e.target.value)} />
                  <button
                    className="btn primary sm"
                    disabled={!serverRunning}
                    onClick={() => {
                      const uid = ensureUid();
                      if (!uid) return;
                      submitAction(
                        '调整终焉绝响门票',
                        `设置 UID ${uid} 终焉绝响门票数量为 ${finaleTickets}。`,
                        `!finale tickets ${finaleTickets} @${uid}`,
                        'confirm2'
                      );
                    }}
                  >
                    应用
                  </button>
                </div>
              </div>

              <div className="gm-section">
                <div className="gm-section-title">心危擂台进度（!arena）</div>
                <div className="field-row">
                  <select className="input" value={arenaElement} onChange={(e) => setArenaElement(e.target.value)}>
                    {ARENA_ELEMENTS.map((el) => (
                      <option key={el.value} value={el.value}>{el.label}</option>
                    ))}
                  </select>
                  <input className="input" style={{ width: 64 }} type="number" min={1} value={arenaFloor} onChange={(e) => setArenaFloor(e.target.value)} title="层数" />
                  <input className="input" style={{ width: 64 }} type="number" min={1} value={arenaLevel} onChange={(e) => setArenaLevel(e.target.value)} title="难度" />
                  <button
                    className="btn primary sm"
                    disabled={!serverRunning}
                    onClick={() => {
                      const uid = ensureUid();
                      if (!uid) return;
                      submitAction(
                        '设置心危擂台进度',
                        `将 UID ${uid} 的 ${arenaElement} 擂台设为第 ${arenaFloor} 层 / 难度 ${arenaLevel}（需重登生效）。`,
                        `!arena ${arenaElement} ${arenaFloor} ${arenaLevel} @${uid}`,
                        'confirm2'
                      );
                    }}
                  >
                    应用
                  </button>
                </div>
              </div>
            </div>

            <div className="gm-section">
              <div className="gm-section-title">自动生成星塔记录（!autobuild）</div>
              <div className="field-row" style={{ alignItems: 'center', flexWrap: 'wrap' }}>
                <span style={{ fontSize: 12, color: '#5c7199' }}>记录等级</span>
                <input className="input" style={{ width: 80 }} type="number" min={1} value={abLv} onChange={(e) => setAbLv(e.target.value)} />
                <label className="gm-inline-check">
                  <input type="checkbox" checked={abNoNote} onChange={(e) => setAbNoNote(e.target.checked)} />
                  跳过音符 (-nn)
                </label>
                <label className="gm-inline-check">
                  <input type="checkbox" checked={abNoPot} onChange={(e) => setAbNoPot(e.target.checked)} />
                  跳过潜能 (-np)
                </label>
                <button
                  className="btn primary sm"
                  style={{ marginLeft: 'auto' }}
                  disabled={!serverRunning}
                  onClick={() => {
                    const uid = ensureUid();
                    if (!uid) return;
                    const flags = [abNoNote && '-nn', abNoPot && '-np'].filter(Boolean).join(' ');
                    submitAction(
                      '自动生成星塔记录',
                      `为 UID ${uid} 生成 Lv.${abLv} 的随机星塔记录。`,
                      `!autobuild lv${abLv}${flags ? ' ' + flags : ''} @${uid}`,
                      'confirm2'
                    );
                  }}
                >
                  生成记录
                </button>
              </div>
            </div>

            <div className="gm-section gm-danger-zone">
              <div className="gm-section-title" style={{ color: '#b4233b' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <ShieldAlert size={15} /> 高危与账号管理（三次确认）
                </span>
              </div>

              <div className="gm-btn-row">
                <button
                  className="btn danger sm"
                  disabled={!serverRunning}
                  onClick={() => {
                    const uid = ensureUid();
                    if (!uid) return;
                    submitAction(
                      '终焉绝响全难度解锁',
                      `解锁 UID ${uid} 终焉绝响全部难度。`,
                      `!finale unlockall @${uid}`,
                      'confirm3'
                    );
                  }}
                >
                  解锁终焉绝响全难度
                </button>
                <button
                  className="btn danger sm"
                  disabled={!serverRunning}
                  onClick={() => {
                    const uid = ensureUid();
                    if (!uid) return;
                    submitAction(
                      '清空心危擂台',
                      `清空 UID ${uid} 全部心危擂台进度（不可逆）。`,
                      `!arena clear @${uid}`,
                      'confirm3'
                    );
                  }}
                >
                  清空心危擂台
                </button>
              </div>

              <div className="field-row">
                <select
                  className="input"
                  value={cleanMode}
                  onChange={(e) => setCleanMode(e.target.value as 'all' | 'items' | 'resources' | 'custom')}
                >
                  <option value="items">清理全部道具 (items)</option>
                  <option value="resources">清理全部资源 (resources)</option>
                  <option value="all">清理全部道具与资源 (all)</option>
                  <option value="custom">按指定道具 ID</option>
                </select>
                {cleanMode === 'custom' && (
                  <input
                    className="input"
                    placeholder="道具 ID（空格分隔）"
                    value={cleanCustomId}
                    onChange={(e) => setCleanCustomId(e.target.value)}
                  />
                )}
                <button
                  className="btn danger sm"
                  disabled={!serverRunning || (cleanMode === 'custom' && !cleanCustomId.trim())}
                  onClick={() => {
                    const uid = ensureUid();
                    if (!uid) return;
                    const arg = cleanMode === 'custom' ? cleanCustomId.trim() : cleanMode;
                    submitAction(
                      '清理背包',
                      `将清理 UID ${uid} 的背包数据（${arg}），不可逆！`,
                      `!clean ${arg} @${uid}`,
                      'confirm3'
                    );
                  }}
                >
                  执行清理
                </button>
              </div>

              <div className="field-row">
                <input className="input" placeholder="账号邮箱/手机号" value={acctEmail} onChange={(e) => setAcctEmail(e.target.value)} />
                <input className="input" style={{ width: 110 }} placeholder="预留UID(可选)" value={acctUid} onChange={(e) => setAcctUid(e.target.value)} />
                <button
                  className="btn sm"
                  disabled={!serverRunning || !acctEmail.trim()}
                  onClick={() =>
                    submitAction(
                      '创建账号',
                      `创建本地账号 ${acctEmail.trim()}`,
                      `!account create ${acctEmail.trim()}${acctUid.trim() ? ' ' + acctUid.trim() : ''}`,
                      'confirm2'
                    )
                  }
                >
                  创建账号
                </button>
                <button
                  className="btn danger sm"
                  disabled={!serverRunning || !acctEmail.trim()}
                  onClick={() =>
                    submitAction(
                      '删除账号',
                      `永久删除账号 ${acctEmail.trim()} 及其关联数据！`,
                      `!account delete ${acctEmail.trim()}`,
                      'confirm3'
                    )
                  }
                >
                  删除账号
                </button>
              </div>

              <div className="field-row">
                <select className="input" style={{ width: 96 }} value={banMode} onChange={(e) => setBanMode(e.target.value as 'uid' | 'all' | 'ip')}>
                  <option value="uid">UID</option>
                  <option value="all">UID+IP</option>
                  <option value="ip">IP</option>
                </select>
                <input className="input" style={{ width: 130 }} placeholder="目标 UID / IP" value={banTarget} onChange={(e) => setBanTarget(e.target.value)} />
                <input className="input" placeholder="原因（可选）" value={banReason} onChange={(e) => setBanReason(e.target.value)} />
                <button
                  className="btn danger sm"
                  disabled={!serverRunning || !banTarget.trim()}
                  onClick={() =>
                    submitAction(
                      '封禁目标',
                      `封禁 ${banMode}: ${banTarget.trim()}`,
                      `!ban ${banMode} ${banTarget.trim()}${banReason.trim() ? ' ' + banReason.trim() : ''}`,
                      'confirm3'
                    )
                  }
                >
                  封禁
                </button>
                <button
                  className="btn sm"
                  disabled={!serverRunning || !banTarget.trim()}
                  onClick={() =>
                    submitAction(
                      '解封目标',
                      `解封 ${banMode}: ${banTarget.trim()}`,
                      `!unban ${banMode} ${banTarget.trim()}`,
                      'confirm2'
                    )
                  }
                >
                  解封
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Bottom Raw Command Input + Mini Echo */}
      <div className="gm-footer">
        <div className="gm-echo">
          {recentEcho.length === 0 ? (
            <div style={{ color: '#6f88b5' }}>指令回显区：执行后在此显示最新服务端输出</div>
          ) : (
            recentEcho.map((l) => (
              <div key={l.id} className="mini-log-line" style={{ color: l.level === 'error' ? '#ff8e9e' : l.level === 'gm' ? '#5ef2e3' : '#cfe0ff' }}>
                {l.text}
              </div>
            ))
          )}
        </div>
        <div className="field-row">
          <input
            className="input"
            style={{ fontFamily: 'var(--font-mono)' }}
            placeholder={
              serverRunning
                ? `手动指令（支持 ↑/↓ 历史），示例：!status 或 !give 1 x1000${formatUidSuffix(targetUid)}`
                : '服务端未运行'
            }
            disabled={!serverRunning}
            value={rawCmd}
            onChange={(e) => setRawCmd(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleRawSubmit();
              else if (e.key === 'ArrowUp' && history.length > 0) {
                e.preventDefault();
                const next = Math.min(history.length - 1, histIdx + 1);
                setHistIdx(next);
                setRawCmd(history[next]);
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                const next = histIdx - 1;
                setHistIdx(next);
                setRawCmd(next >= 0 ? history[next] : '');
              }
            }}
          />
          <button className="btn navy" disabled={!serverRunning || !rawCmd.trim()} onClick={handleRawSubmit}>
            <Send size={13} /> 发送
          </button>
        </div>
      </div>
    </div>
  );
};
