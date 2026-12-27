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
import { useI18n, type TranslationKey } from '../i18n';
import type { CatalogEntry, GmCatalog, GmRiskLevel, LogEntry, PendingGmAction } from '../types';

interface GmViewProps {
  serverRunning: boolean;
  serverLogs: LogEntry[];
  onRequestGm: (action: PendingGmAction) => void;
  onNotify: (msg: string, isErr?: boolean) => void;
}

type GmSubTab = 'items' | 'growth' | 'mail' | 'ops';

const QUICK_CURRENCIES: { id: number; nameKey: TranslationKey; defaultQty: number }[] = [
  { id: 1, nameKey: 'cur.1', defaultQty: 100000 },
  { id: 2, nameKey: 'cur.2', defaultQty: 1000 },
  { id: 3, nameKey: 'cur.3', defaultQty: 1600 },
  { id: 11, nameKey: 'cur.11', defaultQty: 1000 },
  { id: 12, nameKey: 'cur.12', defaultQty: 200 },
  { id: 502, nameKey: 'cur.502', defaultQty: 10 },
  { id: 503, nameKey: 'cur.503', defaultQty: 10 },
  { id: 801, nameKey: 'cur.801', defaultQty: 10 },
  { id: 802, nameKey: 'cur.802', defaultQty: 10 },
];

const ARENA_ELEMENTS: { value: string; labelKey: TranslationKey }[] = [
  { value: 'generic', labelKey: 'gm.elGeneric' },
  { value: 'ignis', labelKey: 'gm.elIgnis' },
  { value: 'ventus', labelKey: 'gm.elVentus' },
  { value: 'lux', labelKey: 'gm.elLux' },
  { value: 'aqua', labelKey: 'gm.elAqua' },
  { value: 'terra', labelKey: 'gm.elTerra' },
  { value: 'umbra', labelKey: 'gm.elUmbra' },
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
  const { locale, t } = useI18n();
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
      .getGmCatalog(locale)
      .then(setCatalog)
      .catch((e) => onNotify(t('gm.catalogLoadError', { err: String(e) }), true));
  }, [locale, onNotify, t]);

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
      onNotify(t('gm.serverOfflineToast'), true);
      return false;
    }
    return true;
  };

  const ensureUid = (): string | null => {
    const clean = targetUid.trim().replace(/^@/, '');
    if (!clean) {
      onNotify(t('gm.uidRequiredToast'), true);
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
      title: risk === 'confirm3' ? t('gm.rawTitleDanger') : t('gm.rawTitleNormal'),
      summary: risk === 'confirm3' ? t('gm.rawSummaryDanger') : t('gm.rawSummaryNormal'),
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
      t('gm.giveTitle'),
      t('gm.giveSummary', { uid, name, id, qty: q }),
      `!give ${id} x${q} @${uid}`,
      'confirm2'
    );
  };

  const sendGiveAll = (kind: 'materials' | 'characters' | 'discs' | 'skins', label: string) => {
    const uid = ensureUid();
    if (!uid) return;
    const mods = kind === 'characters' || kind === 'discs' ? buildGiveAllMods() : '';
    submitAction(
      t('gm.giveAllConfirmTitle', { label }),
      t('gm.giveAllConfirmSummary', { uid, label }),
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
          <span className="gm-target-label">{t('gm.targetUid')}</span>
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
            <RefreshCw size={12} /> {t('gm.queryAccounts')}
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span className={`state-badge ${serverRunning ? 'on' : ''}`}>
            {serverRunning ? t('gm.serverOnline') : t('gm.serverOffline')}
          </span>
          <span style={{ fontSize: 11.5, color: '#5c7199' }}>
            {t('gm.catalogCount', {
              items: catalog.items.length,
              chars: catalog.characters.length,
              discs: catalog.discs.length,
            })}
          </span>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="seg-group" style={{ alignSelf: 'flex-start' }}>
        <button className={`seg-btn ${subTab === 'items' ? 'active' : ''}`} onClick={() => setSubTab('items')}>
          <Gift size={13} style={{ verticalAlign: -2, marginRight: 5 }} />
          {t('gm.subItems')}
        </button>
        <button className={`seg-btn ${subTab === 'growth' ? 'active' : ''}`} onClick={() => setSubTab('growth')}>
          <Users size={13} style={{ verticalAlign: -2, marginRight: 5 }} />
          {t('gm.subGrowth')}
        </button>
        <button className={`seg-btn ${subTab === 'mail' ? 'active' : ''}`} onClick={() => setSubTab('mail')}>
          <Mail size={13} style={{ verticalAlign: -2, marginRight: 5 }} />
          {t('gm.subMail')}
        </button>
        <button className={`seg-btn ${subTab === 'ops' ? 'active' : ''}`} onClick={() => setSubTab('ops')}>
          <Wrench size={13} style={{ verticalAlign: -2, marginRight: 5 }} />
          {t('gm.subOps')}
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="gm-body">
        {subTab === 'items' && (
          <>
            <div className="gm-section">
              <div className="gm-section-title">
                <span>{t('gm.quickCurrencyTitle')}</span>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontSize: 11.5, color: '#5c7199', fontWeight: 600 }}>
                    {t('gm.overrideQty')}
                  </span>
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
                {QUICK_CURRENCIES.map((c) => {
                  const name = t(c.nameKey);
                  return (
                    <button
                      key={c.id}
                      className="gm-quick-card"
                      disabled={!serverRunning}
                      onClick={() => sendGiveItem(c.id, name, quickQty || c.defaultQty)}
                    >
                      <strong>{name}</strong>
                      <span>ID {c.id}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="gm-section">
              <div className="gm-section-title">
                <span>{t('gm.searchItemTitle')}</span>
              </div>
              <div className="field-row">
                <div className="gm-search-wrap">
                  <Search size={14} className="gm-search-icon" />
                  <input
                    className="input"
                    style={{ width: '100%', paddingLeft: 30 }}
                    placeholder={t('gm.searchItemPlaceholder')}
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
                  title={t('gm.qtyTitle')}
                />
                <button
                  className="btn primary"
                  disabled={!serverRunning || !selectedItem}
                  onClick={() => selectedItem && sendGiveItem(selectedItem.id, selectedItem.name, itemQty)}
                >
                  {t('gm.giveSelected')}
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
                  <ShieldAlert size={15} /> {t('gm.giveAllTitle')}
                </span>
              </div>
              <div className="form-grid" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
                <input className="input" placeholder={t('gm.modLv')} value={gaLv} onChange={(e) => setGaLv(e.target.value)} />
                <input className="input" placeholder={t('gm.modAdv')} value={gaAdv} onChange={(e) => setGaAdv(e.target.value)} />
                <input className="input" placeholder={t('gm.modSkill')} value={gaSkill} onChange={(e) => setGaSkill(e.target.value)} />
                <input className="input" placeholder={t('gm.modTalent')} value={gaTalent} onChange={(e) => setGaTalent(e.target.value)} />
              </div>
              <div className="gm-btn-row">
                <button className="btn danger sm" disabled={!serverRunning} onClick={() => sendGiveAll('materials', t('gm.giveAllMaterials'))}>
                  {t('gm.giveAllMaterials')}
                </button>
                <button className="btn danger sm" disabled={!serverRunning} onClick={() => sendGiveAll('characters', t('gm.giveAllChars'))}>
                  {t('gm.giveAllChars')}
                </button>
                <button className="btn danger sm" disabled={!serverRunning} onClick={() => sendGiveAll('discs', t('gm.giveAllDiscs'))}>
                  {t('gm.giveAllDiscs')}
                </button>
                <button className="btn danger sm" disabled={!serverRunning} onClick={() => sendGiveAll('skins', t('gm.giveAllSkins'))}>
                  {t('gm.giveAllSkins')}
                </button>
              </div>
            </div>
          </>
        )}

        {subTab === 'growth' && (
          <>
            <div className="form-grid">
              <div className="gm-section">
                <div className="gm-section-title">{t('gm.playerLvTitle')}</div>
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
                        t('gm.playerLvConfirmTitle'),
                        t('gm.playerLvConfirmSummary', { uid, lv: playerLv }),
                        `!level ${playerLv} @${uid}`,
                        'confirm2'
                      );
                    }}
                  >
                    {t('common.apply')}
                  </button>
                </div>
              </div>

              <div className="gm-section">
                <div className="gm-section-title">{t('gm.bpTitle')}</div>
                <div className="field-row">
                  <select
                    className="input"
                    value={bpMode}
                    onChange={(e) => setBpMode(e.target.value as 'free' | 'premium')}
                  >
                    <option value="free">{t('gm.bpFree')}</option>
                    <option value="premium">{t('gm.bpPremium')}</option>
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
                        t('gm.bpConfirmTitle'),
                        t('gm.bpConfirmSummary', { uid, mode: bpMode, lv: bpLv }),
                        `!battlepass ${bpMode} lv${bpLv} @${uid}`,
                        'confirm2'
                      );
                    }}
                  >
                    {t('common.apply')}
                  </button>
                </div>
              </div>
            </div>

            <div className={`gm-section ${charScope === 'all' ? 'gm-danger-zone' : ''}`}>
              <div className="gm-section-title">
                <span>{t('gm.charTitle')}</span>
                <div className="seg-group">
                  <button className={`seg-btn ${charScope === 'single' ? 'active' : ''}`} onClick={() => setCharScope('single')}>
                    {t('gm.scopeSingle')}
                  </button>
                  <button className={`seg-btn ${charScope === 'all' ? 'active' : ''}`} onClick={() => setCharScope('all')}>
                    {t('gm.scopeAllChars')}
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
                        {t('common.all')} ({charCounts.all})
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
                      placeholder={t('gm.searchCharPlaceholder')}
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
                <input className="input" placeholder={t('gm.phLv')} value={charLv} onChange={(e) => setCharLv(e.target.value)} />
                <input className="input" placeholder={t('gm.phAdv')} value={charAdv} onChange={(e) => setCharAdv(e.target.value)} />
                <input className="input" placeholder={t('gm.phSkill')} value={charSkill} onChange={(e) => setCharSkill(e.target.value)} />
                <input className="input" placeholder={t('gm.phTalent')} value={charTalent} onChange={(e) => setCharTalent(e.target.value)} />
                <input className="input" placeholder={t('gm.phAffinity')} value={charAffinity} onChange={(e) => setCharAffinity(e.target.value)} />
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
                      onNotify(t('gm.needCharParam'), true);
                      return;
                    }
                    const target = charScope === 'all' ? 'all' : String(selectedChar!.id);
                    const label = charScope === 'all' ? t('gm.charAllLabel') : `${selectedChar!.name} (${selectedChar!.id})`;
                    submitAction(
                      charScope === 'all' ? t('gm.charConfirmTitleAll') : t('gm.charConfirmTitleSingle'),
                      t('gm.modifySummary', { uid, label, mods: mods.join(' ') }),
                      `!char ${target} ${mods.join(' ')} @${uid}`,
                      charScope === 'all' ? 'confirm3' : 'confirm2'
                    );
                  }}
                >
                  {t('gm.applyChar')}
                </button>
              </div>
            </div>

            <div className={`gm-section ${discScope === 'all' ? 'gm-danger-zone' : ''}`}>
              <div className="gm-section-title">
                <span>{t('gm.discTitle')}</span>
                <div className="seg-group">
                  <button className={`seg-btn ${discScope === 'single' ? 'active' : ''}`} onClick={() => setDiscScope('single')}>
                    {t('gm.scopeSingle')}
                  </button>
                  <button className={`seg-btn ${discScope === 'all' ? 'active' : ''}`} onClick={() => setDiscScope('all')}>
                    {t('gm.scopeAllDiscs')}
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
                        {t('common.all')} ({discCounts.all})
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
                      placeholder={t('gm.searchDiscPlaceholder')}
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
                <input className="input" placeholder={t('gm.phLv')} value={discLv} onChange={(e) => setDiscLv(e.target.value)} />
                <input className="input" placeholder={t('gm.phAdv')} value={discAdv} onChange={(e) => setDiscAdv(e.target.value)} />
                <input className="input" placeholder={t('gm.phCrescendo')} value={discCre} onChange={(e) => setDiscCre(e.target.value)} />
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
                      onNotify(t('gm.needDiscParam'), true);
                      return;
                    }
                    const target = discScope === 'all' ? 'all' : String(selectedDisc!.id);
                    const label = discScope === 'all' ? t('gm.discAllLabel') : `${selectedDisc!.name} (${selectedDisc!.id})`;
                    submitAction(
                      discScope === 'all' ? t('gm.discConfirmTitleAll') : t('gm.discConfirmTitleSingle'),
                      t('gm.modifySummary', { uid, label, mods: mods.join(' ') }),
                      `!disc ${target} ${mods.join(' ')} @${uid}`,
                      discScope === 'all' ? 'confirm3' : 'confirm2'
                    );
                  }}
                >
                  {t('gm.applyDisc')}
                </button>
              </div>
            </div>
          </>
        )}

        {subTab === 'mail' && (
          <div className="gm-section">
            <div className="gm-section-title">{t('gm.mailSectionTitle')}</div>
            <div className="field">
              <label>{t('gm.mailTitleLabel')}</label>
              <input
                className="input"
                placeholder={t('gm.mailTitlePlaceholder')}
                value={mailTitle}
                onChange={(e) => setMailTitle(e.target.value)}
              />
            </div>
            <div className="field">
              <label>{t('gm.mailBodyLabel')}</label>
              <textarea
                className="input"
                rows={3}
                style={{ resize: 'vertical' }}
                placeholder={t('gm.mailBodyPlaceholder')}
                value={mailBody}
                onChange={(e) => setMailBody(e.target.value)}
              />
            </div>
            <div className="field">
              <label>{t('gm.mailAttachLabel')}</label>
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
                  placeholder={t('gm.mailAttachSearch')}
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
                    t('gm.mailConfirmTitle'),
                    t('gm.mailConfirmSummary', { uid, title: safeTitle, count: mailAttachments.length }),
                    cmd,
                    'confirm2'
                  );
                }}
              >
                <Mail size={13} /> {t('gm.mailSendBtn')}
              </button>
            </div>
          </div>
        )}

        {subTab === 'ops' && (
          <>
            <div className="gm-section">
              <div className="gm-section-title">{t('gm.opsReadonlyTitle')}</div>
              <div className="gm-btn-row">
                <button className="btn sm" disabled={!serverRunning} onClick={() => sendSafeDirect('!status')}>
                  {t('gm.opsStatus')}
                </button>
                <button className="btn sm" disabled={!serverRunning} onClick={() => sendSafeDirect('!reload')}>
                  {t('gm.opsReload')}
                </button>
                <button className="btn sm" disabled={!serverRunning} onClick={() => sendSafeDirect('!account list')}>
                  {t('gm.opsAccountList')}
                </button>
                <button className="btn sm" disabled={!serverRunning} onClick={() => sendSafeDirect('!help')}>
                  {t('gm.opsHelp')}
                </button>
              </div>
            </div>

            <div className="form-grid">
              <div className="gm-section">
                <div className="gm-section-title">{t('gm.finaleTicketsTitle')}</div>
                <div className="field-row">
                  <input className="input" type="number" value={finaleTickets} onChange={(e) => setFinaleTickets(e.target.value)} />
                  <button
                    className="btn primary sm"
                    disabled={!serverRunning}
                    onClick={() => {
                      const uid = ensureUid();
                      if (!uid) return;
                      submitAction(
                        t('gm.finaleTicketsConfirmTitle'),
                        t('gm.finaleTicketsConfirmSummary', { uid, count: finaleTickets }),
                        `!finale tickets ${finaleTickets} @${uid}`,
                        'confirm2'
                      );
                    }}
                  >
                    {t('common.apply')}
                  </button>
                </div>
              </div>

              <div className="gm-section">
                <div className="gm-section-title">{t('gm.arenaTitle')}</div>
                <div className="field-row">
                  <select className="input" value={arenaElement} onChange={(e) => setArenaElement(e.target.value)}>
                    {ARENA_ELEMENTS.map((el) => (
                      <option key={el.value} value={el.value}>{t(el.labelKey)}</option>
                    ))}
                  </select>
                  <input className="input" style={{ width: 64 }} type="number" min={1} value={arenaFloor} onChange={(e) => setArenaFloor(e.target.value)} title={t('gm.arenaFloorTitle')} />
                  <input className="input" style={{ width: 64 }} type="number" min={1} value={arenaLevel} onChange={(e) => setArenaLevel(e.target.value)} title={t('gm.arenaLevelTitle')} />
                  <button
                    className="btn primary sm"
                    disabled={!serverRunning}
                    onClick={() => {
                      const uid = ensureUid();
                      if (!uid) return;
                      submitAction(
                        t('gm.arenaConfirmTitle'),
                        t('gm.arenaConfirmSummary', {
                          uid,
                          element: arenaElement,
                          floor: arenaFloor,
                          level: arenaLevel,
                        }),
                        `!arena ${arenaElement} ${arenaFloor} ${arenaLevel} @${uid}`,
                        'confirm2'
                      );
                    }}
                  >
                    {t('common.apply')}
                  </button>
                </div>
              </div>
            </div>

            <div className="gm-section">
              <div className="gm-section-title">{t('gm.abTitle')}</div>
              <div className="field-row" style={{ alignItems: 'center', flexWrap: 'wrap' }}>
                <span style={{ fontSize: 12, color: '#5c7199' }}>{t('gm.abLevel')}</span>
                <input className="input" style={{ width: 80 }} type="number" min={1} value={abLv} onChange={(e) => setAbLv(e.target.value)} />
                <label className="gm-inline-check">
                  <input type="checkbox" checked={abNoNote} onChange={(e) => setAbNoNote(e.target.checked)} />
                  {t('gm.abNoNote')}
                </label>
                <label className="gm-inline-check">
                  <input type="checkbox" checked={abNoPot} onChange={(e) => setAbNoPot(e.target.checked)} />
                  {t('gm.abNoPot')}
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
                      t('gm.abConfirmTitle'),
                      t('gm.abConfirmSummary', { uid, lv: abLv }),
                      `!autobuild lv${abLv}${flags ? ' ' + flags : ''} @${uid}`,
                      'confirm2'
                    );
                  }}
                >
                  {t('gm.abRun')}
                </button>
              </div>
            </div>

            <div className="gm-section gm-danger-zone">
              <div className="gm-section-title" style={{ color: '#b4233b' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <ShieldAlert size={15} /> {t('gm.dangerTitle')}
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
                      t('gm.finaleUnlockAll'),
                      t('gm.finaleUnlockAllSummary', { uid }),
                      `!finale unlockall @${uid}`,
                      'confirm3'
                    );
                  }}
                >
                  {t('gm.finaleUnlockAll')}
                </button>
                <button
                  className="btn danger sm"
                  disabled={!serverRunning}
                  onClick={() => {
                    const uid = ensureUid();
                    if (!uid) return;
                    submitAction(
                      t('gm.arenaClear'),
                      t('gm.arenaClearSummary', { uid }),
                      `!arena clear @${uid}`,
                      'confirm3'
                    );
                  }}
                >
                  {t('gm.arenaClear')}
                </button>
              </div>

              <div className="field-row">
                <select
                  className="input"
                  value={cleanMode}
                  onChange={(e) => setCleanMode(e.target.value as 'all' | 'items' | 'resources' | 'custom')}
                >
                  <option value="items">{t('gm.cleanItems')}</option>
                  <option value="resources">{t('gm.cleanResources')}</option>
                  <option value="all">{t('gm.cleanAll')}</option>
                  <option value="custom">{t('gm.cleanCustom')}</option>
                </select>
                {cleanMode === 'custom' && (
                  <input
                    className="input"
                    placeholder={t('gm.cleanCustomPlaceholder')}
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
                      t('gm.cleanConfirmTitle'),
                      t('gm.cleanConfirmSummary', { uid, arg }),
                      `!clean ${arg} @${uid}`,
                      'confirm3'
                    );
                  }}
                >
                  {t('gm.cleanBtn')}
                </button>
              </div>

              <div className="field-row">
                <input className="input" placeholder={t('gm.acctPlaceholder')} value={acctEmail} onChange={(e) => setAcctEmail(e.target.value)} />
                <input className="input" style={{ width: 110 }} placeholder={t('gm.acctUidPlaceholder')} value={acctUid} onChange={(e) => setAcctUid(e.target.value)} />
                <button
                  className="btn sm"
                  disabled={!serverRunning || !acctEmail.trim()}
                  onClick={() =>
                    submitAction(
                      t('gm.acctCreate'),
                      t('gm.acctCreateSummary', { email: acctEmail.trim() }),
                      `!account create ${acctEmail.trim()}${acctUid.trim() ? ' ' + acctUid.trim() : ''}`,
                      'confirm2'
                    )
                  }
                >
                  {t('gm.acctCreate')}
                </button>
                <button
                  className="btn danger sm"
                  disabled={!serverRunning || !acctEmail.trim()}
                  onClick={() =>
                    submitAction(
                      t('gm.acctDelete'),
                      t('gm.acctDeleteSummary', { email: acctEmail.trim() }),
                      `!account delete ${acctEmail.trim()}`,
                      'confirm3'
                    )
                  }
                >
                  {t('gm.acctDelete')}
                </button>
              </div>

              <div className="field-row">
                <select className="input" style={{ width: 96 }} value={banMode} onChange={(e) => setBanMode(e.target.value as 'uid' | 'all' | 'ip')}>
                  <option value="uid">UID</option>
                  <option value="all">UID+IP</option>
                  <option value="ip">IP</option>
                </select>
                <input className="input" style={{ width: 130 }} placeholder={t('gm.banTargetPlaceholder')} value={banTarget} onChange={(e) => setBanTarget(e.target.value)} />
                <input className="input" placeholder={t('gm.banReasonPlaceholder')} value={banReason} onChange={(e) => setBanReason(e.target.value)} />
                <button
                  className="btn danger sm"
                  disabled={!serverRunning || !banTarget.trim()}
                  onClick={() =>
                    submitAction(
                      t('gm.banConfirmTitle'),
                      t('gm.banConfirmSummary', { mode: banMode, target: banTarget.trim() }),
                      `!ban ${banMode} ${banTarget.trim()}${banReason.trim() ? ' ' + banReason.trim() : ''}`,
                      'confirm3'
                    )
                  }
                >
                  {t('gm.banBtn')}
                </button>
                <button
                  className="btn sm"
                  disabled={!serverRunning || !banTarget.trim()}
                  onClick={() =>
                    submitAction(
                      t('gm.unbanConfirmTitle'),
                      t('gm.unbanConfirmSummary', { mode: banMode, target: banTarget.trim() }),
                      `!unban ${banMode} ${banTarget.trim()}`,
                      'confirm2'
                    )
                  }
                >
                  {t('gm.unbanBtn')}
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
            <div style={{ color: '#6f88b5' }}>{t('gm.echoEmpty')}</div>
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
                ? t('gm.rawPlaceholderOnline', { uid: formatUidSuffix(targetUid) })
                : t('gm.rawPlaceholderOffline')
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
            <Send size={13} /> {t('common.send')}
          </button>
        </div>
      </div>
    </div>
  );
};
