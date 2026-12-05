import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Palette, Save, Copy, RotateCcw, RotateCw, Upload, Download, Play, AlertTriangle, Check, SlidersHorizontal, Eye, Monitor, ShieldCheck } from 'lucide-react';
import { ScorebugOverlay } from '../components/broadcast/ScorebugOverlay.js';
import { ScaledStage } from '../components/broadcast/ScaledStage.js';
import { Button } from '../components/ui/Button.js';
import { Card } from '../components/ui/Card.js';
import { Input, Label, Select } from '../components/ui/Input.js';
import { UrlUploadInput } from '../components/ui/UrlUploadInput.js';
import { useAuth } from '../contexts/AuthContext.js';
import { useCurrentMatch } from '../contexts/CurrentMatchContext.js';
import { useNotification } from '../contexts/NotificationContext.js';
import { useUnsavedChangesGuard, UnsavedChangesDialog } from '../hooks/useUnsavedChangesGuard.js';
import { broadcastApi, scorebugThemeApi } from '../services/api.js';
import { cn } from '../utils/cn.js';
import {
  BUILTIN_SCOREBUG_THEMES,
  ScorebugThemeConfig,
  SCOREBUG_FONT_OPTIONS,
  defaultScorebugThemeConfig,
  getBuiltinScorebugTheme,
  sanitizeScorebugThemeConfig,
  TEAM_COLOR_PLACEMENT_VALUES,
  type TeamColorPlacement,
} from '@qwesie/shared';

type ThemeRec = { id: string; name: string; description?: string | null; config: ScorebugThemeConfig; isDefault?: boolean; competitionId?: string | null; isBuiltIn?: boolean; readOnly?: boolean; version?: number };

const SCENARIOS: Record<string, any> = {
  '0-0': { current_set: 1, max_sets: 5, server: 'A', competitionName: 'National League', competitionLogoUrl: null, round: 'Pool A', match_no: 'M12', court: 'Court 1', teams: { A: { name: 'HOME TEAM', shortName: 'HOME', score: 0, sets: 0, timeoutsUsed: 0, timeoutsPerSet: 2, logoUrl: null }, B: { name: 'AWAY TEAM', shortName: 'AWAY', score: 0, sets: 0, timeoutsUsed: 0, timeoutsPerSet: 2, logoUrl: null } }, setHistory: [], flags: {} },
  'mid-set': { current_set: 2, max_sets: 5, server: 'B', competitionName: 'National League', competitionLogoUrl: null, round: 'Semifinal', match_no: 'M12', court: 'Court 1', teams: { A: { name: 'ELWAK WINGS', shortName: 'ELW', score: 18, sets: 1, timeoutsUsed: 1, timeoutsPerSet: 2, logoUrl: '/uploads/teams/elwak-wings.svg' }, B: { name: 'GHANA NAVY', shortName: 'NAVY', score: 16, sets: 0, timeoutsUsed: 0, timeoutsPerSet: 2, logoUrl: '/uploads/teams/ghana-navy.svg' } }, setHistory: [{ number: 1, scoreA: 25, scoreB: 20, winner: 'A' }], flags: {} },
  'set-point': { current_set: 3, max_sets: 5, server: 'A', competitionName: 'National League', competitionLogoUrl: null, round: 'Final', match_no: 'M12', court: 'Court 1', teams: { A: { name: 'ELWAK WINGS', shortName: 'ELW', score: 24, sets: 1, timeoutsUsed: 1, timeoutsPerSet: 2, logoUrl: null }, B: { name: 'GHANA NAVY', shortName: 'NAVY', score: 22, sets: 1, timeoutsUsed: 0, timeoutsPerSet: 2, logoUrl: null } }, setHistory: [{ number: 1, scoreA: 25, scoreB: 20, winner: 'A' }, { number: 2, scoreA: 22, scoreB: 25, winner: 'B' }], flags: { setPoint: 'A' } },
  'match-point': { current_set: 4, max_sets: 5, server: 'A', competitionName: 'National League', competitionLogoUrl: null, round: 'Final', match_no: 'M12', court: 'Court 1', teams: { A: { name: 'ELWAK WINGS', shortName: 'ELW', score: 24, sets: 2, timeoutsUsed: 1, timeoutsPerSet: 2, logoUrl: null }, B: { name: 'GHANA NAVY', shortName: 'NAVY', score: 23, sets: 1, timeoutsUsed: 2, timeoutsPerSet: 2, logoUrl: null } }, setHistory: [{ number: 1, scoreA: 25, scoreB: 20, winner: 'A' }, { number: 2, scoreA: 22, scoreB: 25, winner: 'B' }, { number: 3, scoreA: 25, scoreB: 19, winner: 'A' }], flags: { matchPoint: 'A', setPoint: 'A' } },
  'timeout': { current_set: 2, max_sets: 5, server: 'B', competitionName: 'National League', competitionLogoUrl: null, round: 'Semifinal', match_no: 'M12', court: 'Court 1', teams: { A: { name: 'ELWAK WINGS', shortName: 'ELW', score: 18, sets: 1, timeoutsUsed: 1, timeoutsPerSet: 2, logoUrl: null }, B: { name: 'GHANA NAVY', shortName: 'NAVY', score: 16, sets: 0, timeoutsUsed: 1, timeoutsPerSet: 2, logoUrl: null } }, setHistory: [{ number: 1, scoreA: 25, scoreB: 20, winner: 'A' }], flags: {}, lastEvent: { action: 'TIMEOUT_CALLED', team: 'B', payload: { type: 'TIMEOUT_CALLED', teamSide: 'AWAY' } } },
  'deciding-set': { current_set: 5, max_sets: 5, server: 'A', competitionName: 'National League', competitionLogoUrl: null, round: 'Final', match_no: 'M12', court: 'Court 1', teams: { A: { name: 'ELWAK WINGS', shortName: 'ELW', score: 8, sets: 2, timeoutsUsed: 0, timeoutsPerSet: 2, logoUrl: null }, B: { name: 'GHANA NAVY', shortName: 'NAVY', score: 6, sets: 2, timeoutsUsed: 1, timeoutsPerSet: 2, logoUrl: null } }, setHistory: [{ number: 1, scoreA: 25, scoreB: 20, winner: 'A' }, { number: 2, scoreA: 22, scoreB: 25, winner: 'B' }, { number: 3, scoreA: 25, scoreB: 19, winner: 'A' }, { number: 4, scoreA: 20, scoreB: 25, winner: 'B' }], flags: { isDecidingSet: true } },
  'long-names': { current_set: 1, max_sets: 5, server: 'A', competitionName: 'Greater Accra Metropolitan Volleyball Championship', competitionLogoUrl: null, round: 'Quarterfinal', match_no: 'M128', court: 'Main Arena Court 1', teams: { A: { name: 'GREATER ACCRA METROPOLITAN VOLLEYBALL CLUB', shortName: 'GAMVC', score: 23, sets: 0, timeoutsUsed: 0, timeoutsPerSet: 2, logoUrl: null }, B: { name: 'NORTHERN REGIONAL DEFENDERS UNITED', shortName: 'NRDU', score: 23, sets: 0, timeoutsUsed: 0, timeoutsPerSet: 2, logoUrl: null } }, setHistory: [], flags: {} },
  'strong-colors': { current_set: 3, max_sets: 5, server: 'A', competitionName: 'Metropolitan Volleyball League', competitionLogoUrl: null, round: 'Championship Semifinal', match_no: 'M204', court: 'Main Arena Court 1', teams: { A: { name: 'YELLOW SUBMARINE VOLLEYBALL CLUB', shortName: 'YSVC', score: 24, sets: 1, timeoutsUsed: 1, timeoutsPerSet: 2, primaryColor: '#facc15', textColor: '#1a1a1a', logoUrl: null }, B: { name: 'AMBER COAST DEFENDERS UNITED', shortName: 'ACDU', score: 22, sets: 1, timeoutsUsed: 2, timeoutsPerSet: 2, primaryColor: '#f59e0b', textColor: '#1a1a1a', logoUrl: null } }, setHistory: [{ number: 1, scoreA: 25, scoreB: 20, winner: 'A' }, { number: 2, scoreA: 21, scoreB: 25, winner: 'B' }], flags: { setPoint: 'A' } },
  'missing-logos': { current_set: 2, max_sets: 5, server: 'A', competitionName: 'National League', competitionLogoUrl: null, round: 'Pool B', match_no: 'M3', court: 'Court 2', teams: { A: { name: 'HOME TEAM', shortName: 'HOME', score: 12, sets: 1, timeoutsUsed: 0, timeoutsPerSet: 2, logoUrl: null }, B: { name: 'AWAY TEAM', shortName: 'AWAY', score: 10, sets: 0, timeoutsUsed: 0, timeoutsPerSet: 2, logoUrl: null } }, setHistory: [{ number: 1, scoreA: 25, scoreB: 18, winner: 'A' }], flags: {} },
  '3-digit': { current_set: 5, max_sets: 5, server: 'A', competitionName: 'National League', competitionLogoUrl: null, round: 'Final', match_no: 'M99', court: 'Court 1', teams: { A: { name: 'TEAM ALPHA', shortName: 'ALP', score: 132, sets: 2, timeoutsUsed: 1, timeoutsPerSet: 2, logoUrl: null }, B: { name: 'TEAM BRAVO', shortName: 'BRV', score: 130, sets: 2, timeoutsUsed: 2, timeoutsPerSet: 2, logoUrl: null } }, setHistory: [{ number: 1, scoreA: 25, scoreB: 20, winner: 'A' }, { number: 2, scoreA: 22, scoreB: 25, winner: 'B' }, { number: 3, scoreA: 25, scoreB: 19, winner: 'A' }, { number: 4, scoreA: 20, scoreB: 25, winner: 'B' }], flags: { setPoint: 'A', isDecidingSet: true } },
  'score-9': { current_set: 1, max_sets: 5, server: 'A', competitionName: 'National League', competitionLogoUrl: null, round: 'Pool A', match_no: 'M1', court: 'Court 1', teams: { A: { name: 'HOME TEAM', shortName: 'HOME', score: 9, sets: 0, timeoutsUsed: 0, timeoutsPerSet: 2, logoUrl: null }, B: { name: 'AWAY TEAM', shortName: 'AWAY', score: 8, sets: 0, timeoutsUsed: 0, timeoutsPerSet: 2, logoUrl: null } }, setHistory: [], flags: {} },
  'score-10': { current_set: 1, max_sets: 5, server: 'A', competitionName: 'National League', competitionLogoUrl: null, round: 'Pool A', match_no: 'M1', court: 'Court 1', teams: { A: { name: 'HOME TEAM', shortName: 'HOME', score: 10, sets: 0, timeoutsUsed: 0, timeoutsPerSet: 2, logoUrl: null }, B: { name: 'AWAY TEAM', shortName: 'AWAY', score: 8, sets: 0, timeoutsUsed: 0, timeoutsPerSet: 2, logoUrl: null } }, setHistory: [], flags: {} },
  'score-100': { current_set: 1, max_sets: 5, server: 'A', competitionName: 'National League', competitionLogoUrl: null, round: 'Pool A', match_no: 'M1', court: 'Court 1', teams: { A: { name: 'HOME TEAM', shortName: 'HOME', score: 100, sets: 0, timeoutsUsed: 0, timeoutsPerSet: 2, logoUrl: null }, B: { name: 'AWAY TEAM', shortName: 'AWAY', score: 98, sets: 0, timeoutsUsed: 0, timeoutsPerSet: 2, logoUrl: null } }, setHistory: [], flags: {} },
};

function hexToRgb(hex?: string | null) {
  if (!hex) return null;
  const h = String(hex).replace('#', '').trim();
  if (![3, 4, 6, 8].includes(h.length)) return null;
  const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h.slice(0, 6);
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return null;
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}
function relLum(rgb: {r:number;g:number;b:number}) {
  const f = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(rgb.r) + 0.7152 * f(rgb.g) + 0.0722 * f(rgb.b);
}
function contrastRatio(a?: string | null, b?: string | null) {
  const A = hexToRgb(a); const B = hexToRgb(b);
  if (!A || !B) return null;
  const L1 = relLum(A), L2 = relLum(B);
  const hi = Math.max(L1, L2), lo = Math.min(L1, L2);
  return (hi + 0.05) / (lo + 0.05);
}

function deepClone<T>(v: T): T { return JSON.parse(JSON.stringify(v)); }

function Section({ title, open, onToggle, children }: { title: string; open: boolean; onToggle: () => void; children: React.ReactNode }) {
  return (
    <div className="border border-border rounded-lg bg-surface overflow-hidden">
      <button type="button" onClick={onToggle} className="w-full flex items-center justify-between px-3 py-2 text-sm font-semibold text-fg hover:bg-surface-alt focus:outline-none focus-visible:ring-2 focus-visible:ring-focus">
        <span>{title}</span><span className="text-fg-muted">{open ? '−' : '+'}</span>
      </button>
      {open ? <div className="px-3 pb-3 pt-1 space-y-3 border-t border-border">{children}</div> : null}
    </div>
  );
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const safe = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(value) ? value : '#ffffff';
  return (
    <div>
      <Label>{label}</Label>
      <div className="flex items-center gap-2">
        <input aria-label={`${label} color`} type="color" value={safe} onChange={e => onChange(e.target.value)} className="h-9 w-12 rounded border border-border bg-surface-sunken" />
        <Input value={value} onChange={e => onChange(e.target.value)} />
      </div>
    </div>
  );
}

export const ScorebugDesignerPage: React.FC = () => {
  const nav = useNavigate();
  const [search] = useSearchParams();
  const notify = useNotification();
  const { user } = useAuth();
  const { currentMatchId, currentMatch } = useCurrentMatch();
  const isAdmin = user?.role === 'ADMIN';

  const [themes, setThemes] = useState<ThemeRec[]>(BUILTIN_SCOREBUG_THEMES as any);
  const [selectedId, setSelectedId] = useState<string>('builtin-classic');
  const [draft, setDraft] = useState<ScorebugThemeConfig>(defaultScorebugThemeConfig());
  const [savedConfig, setSavedConfig] = useState<ScorebugThemeConfig>(defaultScorebugThemeConfig());
  const [draftName, setDraftName] = useState('Classic');
  const [draftDesc, setDraftDesc] = useState('');
  const [scenario, setScenario] = useState(search.get('scenario') || 'mid-set');
  const [bg, setBg] = useState<'checker' | 'green' | 'video' | 'white'>('checker');
  const [previewFrame, setPreviewFrame] = useState<'1080p' | '720p' | 'vertical' | '21:9'>('1080p');
  const [open, setOpen] = useState<Record<string, boolean>>({ Layout: true, Placement: true, Sizing: true, Shape: true, Stacked: true, Colors: false, Typography: false, Content: false, Animation: false, Sponsor: false });
  const [liveEdit, setLiveEdit] = useState(false);
  const [applying, setApplying] = useState(false);
  const [saving, setSaving] = useState(false);
  const [matchId, setMatchId] = useState(search.get('matchId') || currentMatchId || '');
  const [previewBrand, setPreviewBrand] = useState<any>(null);
  const [history, setHistory] = useState<ScorebugThemeConfig[]>([]);
  const [future, setFuture] = useState<ScorebugThemeConfig[]>([]);

  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(savedConfig) || draftName !== (themes.find(t => t.id === selectedId)?.name || draftName), [draft, savedConfig, draftName, themes, selectedId]);
  const guard = useUnsavedChangesGuard(dirty);

  const loadThemes = useCallback(async () => {
    try {
      const rows = await scorebugThemeApi.list();
      setThemes(rows?.length ? rows : (BUILTIN_SCOREBUG_THEMES as any));
    } catch {
      setThemes(BUILTIN_SCOREBUG_THEMES as any);
    }
  }, []);

  useEffect(() => { void loadThemes(); }, [loadThemes]);
  useEffect(() => { if (currentMatchId && !matchId) setMatchId(currentMatchId); }, [currentMatchId, matchId]);

  // Resolve the brand the same way the live output does, so the designer
  // preview matches the console preview and OBS for the same match. Without
  // this, a competition stripe would only appear on air.
  useEffect(() => {
    const id = matchId.trim();
    if (!id) { setPreviewBrand(null); return; }
    let cancelled = false;
    const t = window.setTimeout(() => {
      broadcastApi.getSceneState(id)
        .then((scene) => { if (!cancelled) setPreviewBrand(scene?.brand ?? null); })
        .catch(() => { if (!cancelled) setPreviewBrand(null); });
    }, 250);
    return () => { cancelled = true; window.clearTimeout(t); };
  }, [matchId]);

  const selected = themes.find(t => t.id === selectedId) || themes[0] || (BUILTIN_SCOREBUG_THEMES[0] as any);

  const selectTheme = useCallback((t: ThemeRec) => {
    const cfg = sanitizeScorebugThemeConfig(t.config);
    setSelectedId(t.id);
    setDraft(cfg);
    setSavedConfig(deepClone(cfg));
    setDraftName(t.name);
    setDraftDesc(t.description || '');
    setHistory([]);
    setFuture([]);
  }, []);

  useEffect(() => {
    if (themes.length && !themes.find(t => t.id === selectedId)) selectTheme(themes[0] as any);
  }, [themes, selectedId, selectTheme]);

  const pushDraft = useCallback((next: ScorebugThemeConfig) => {
    setHistory(h => [...h.slice(-49), deepClone(draft)]);
    setFuture([]);
    setDraft(next);
  }, [draft]);

  const updateDraft = useCallback((path: string[], value: any) => {
    const next = deepClone(draft);
    let cur: any = next;
    for (let i = 0; i < path.length - 1; i++) cur = cur[path[i]];
    cur[path[path.length - 1]] = value;
    pushDraft(sanitizeScorebugThemeConfig(next));
  }, [draft, pushDraft]);

  const undo = () => {
    setHistory(h => {
      if (!h.length) return h;
      const prev = h[h.length - 1];
      setFuture(f => [deepClone(draft), ...f].slice(0, 50));
      setDraft(prev);
      return h.slice(0, -1);
    });
  };
  const redo = () => {
    setFuture(f => {
      if (!f.length) return f;
      const next = f[0];
      setHistory(h => [...h, deepClone(draft)].slice(-50));
      setDraft(next);
      return f.slice(1);
    });
  };

  const scenarioMatch = useMemo(() => {
    const s = SCENARIOS[scenario] || SCENARIOS['mid-set'];
    const live = currentMatch as any;
    const base = live ? {
      id: live.id || 'preview',
      status: live.status || 'LIVE',
      tournament: live.tournament || live.tournamentName || live.competitionName || 'Preview Tournament',
      court: live.court || 'Court 1',
      teams: {
        A: { ...(s.teams?.A || {}), name: live.teams?.A?.name || live.homeTeamName || s.teams?.A?.name, shortName: live.teams?.A?.shortName || live.homeTeamShortName || s.teams?.A?.shortName, logoUrl: live.teams?.A?.logoUrl || live.homeTeamLogoUrl || s.teams?.A?.logoUrl },
        B: { ...(s.teams?.B || {}), name: live.teams?.B?.name || live.awayTeamName || s.teams?.B?.name, shortName: live.teams?.B?.shortName || live.awayTeamShortName || s.teams?.B?.shortName, logoUrl: live.teams?.B?.logoUrl || live.awayTeamLogoUrl || s.teams?.B?.logoUrl },
      },
    } : {
      id: 'preview',
      status: 'LIVE',
      tournament: 'Preview Tournament',
      court: 'Court 1',
      teams: s.teams,
    };
    return { ...base, ...s, teams: base.teams, rules: { timeoutsPerSet: 2 } };
  }, [scenario, currentMatch]);
  const timeoutEndsAt = useMemo(() => scenario === 'timeout' ? new Date(Date.now() + 45_000).toISOString() : null, [scenario]);

  const previewSettings = useMemo(() => ({
    visible: true,
    variant: draft.layout.variant,
    position: draft.layout.anchor,
    scale: draft.layout.scale,
    showSetHistory: draft.content.showSetHistory,
    showPreMatch: true,
    showLogos: draft.content.showLogos,
    showTournament: draft.content.showTournament,
    tournamentLabel: draft.content.tournamentLabel,
    theme: draft,
  }), [draft]);

  const contrastWarnings = useMemo(() => {
    const warnings: string[] = [];
    const checks: Array<[string, string, string]> = [
      ['Score text', draft.colors.scoreText, draft.colors.scoreBackground],
      ['Sets text', draft.colors.setsText, draft.colors.setsBackground],
      ['Set badge', draft.colors.setBadgeText, draft.colors.setBadgeBackground],
    ];
    for (const [label, fg, bgc] of checks) {
      const r = contrastRatio(fg, bgc);
      if (r != null && r < 4.5) warnings.push(`${label} contrast ${r.toFixed(2)}:1 is below WCAG AA (4.5:1).`);
    }
    return warnings;
  }, [draft]);

  const saveAsNew = async () => {
    if (!isAdmin) return notify.error('Only admins can create themes');
    setSaving(true);
    try {
      const created = await scorebugThemeApi.create({ name: `${draftName || 'Theme'} Copy`, description: draftDesc, config: draft, competitionId: currentMatch?.competitionId || null });
      await loadThemes();
      selectTheme(created);
      notify.success('Theme saved as new');
    } catch (e: any) { notify.error(e?.message || 'Failed to save theme'); }
    finally { setSaving(false); }
  };

  const save = async () => {
    if (!isAdmin) return notify.error('Only admins can edit themes');
    if (selected?.isBuiltIn) return saveAsNew();
    setSaving(true);
    try {
      const updated = await scorebugThemeApi.update(selectedId, { name: draftName, description: draftDesc, config: draft });
      await loadThemes();
      selectTheme(updated);
      notify.success('Theme saved');
    } catch (e: any) { notify.error(e?.message || 'Failed to save theme'); }
    finally { setSaving(false); }
  };

  const duplicate = async () => {
    if (!isAdmin) return notify.error('Only admins can duplicate themes');
    try {
      const created = await scorebugThemeApi.duplicate(selectedId, `${draftName} Copy`);
      await loadThemes();
      selectTheme(created);
      notify.success('Theme duplicated');
    } catch (e: any) { notify.error(e?.message || 'Failed to duplicate'); }
  };

  const remove = async () => {
    if (!isAdmin) return notify.error('Only admins can delete themes');
    if (selected?.isBuiltIn) return;
    if (!confirm(`Delete theme "${selected?.name}"? Outputs using it will fall back to default.`)) return;
    try {
      await scorebugThemeApi.remove(selectedId);
      await loadThemes();
      selectTheme(BUILTIN_SCOREBUG_THEMES[0] as any);
      notify.success('Theme deleted');
    } catch (e: any) { notify.error(e?.message || 'Failed to delete'); }
  };

  const setDefault = async () => {
    if (!isAdmin) return notify.error('Only admins can set default');
    try {
      await scorebugThemeApi.setDefault(selectedId);
      await loadThemes();
      notify.success('Default theme updated');
    } catch (e: any) { notify.error(e?.message || 'Failed to set default'); }
  };

  const applyToOnAir = async () => {
    if (!matchId) return notify.error('Select a match first');
    setApplying(true);
    try {
      let themeId = selectedId;
      if (dirty || selected?.isBuiltIn) {
        // Save draft as new theme before applying if it's a draft/builtin edit
        if (isAdmin) {
          const created = await scorebugThemeApi.create({ name: dirty ? `${draftName || 'Custom'} (Applied)` : draftName, description: draftDesc, config: draft, competitionId: currentMatch?.competitionId || null });
          themeId = created.id;
          await loadThemes();
          selectTheme(created);
        } else {
          // SCORER cannot create; apply selected saved theme
          themeId = selectedId;
        }
      }
      await scorebugThemeApi.applyToMatch(matchId, themeId);
      notify.success('Theme applied to match output');
    } catch (e: any) { notify.error(e?.message || 'Failed to apply theme'); }
    finally { setApplying(false); }
  };

  const applyToCompetition = async () => {
    if (!isAdmin) return notify.error('Only admins can apply to competition');
    const compId = currentMatch?.competitionId;
    if (!compId) return notify.error('Current match has no competition');
    try {
      await scorebugThemeApi.applyToCompetition(compId, selectedId);
      notify.success('Theme applied to competition');
    } catch (e: any) { notify.error(e?.message || 'Failed to apply to competition'); }
  };

  const exportJson = () => {
    const payload = { name: draftName, description: draftDesc, config: draft, exportedAt: new Date().toISOString() };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${(draftName || 'scorebug-theme').replace(/[^a-z0-9-_]+/gi, '-')}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const importJson = async (file: File | null) => {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const cfg = sanitizeScorebugThemeConfig(parsed.config || parsed);
      setDraftName(parsed.name || 'Imported Theme');
      setDraftDesc(parsed.description || '');
      pushDraft(cfg);
      notify.success('Theme JSON imported as draft');
    } catch (e: any) { notify.error(e?.message || 'Invalid theme JSON'); }
  };

  useEffect(() => {
    if (!liveEdit || !dirty || !matchId) return;
    const t = setTimeout(() => { void applyToOnAir(); }, 700);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveEdit, draft, matchId]);

  const bgStyle = bg === 'checker'
    ? { backgroundImage: 'linear-gradient(45deg, #334155 25%, transparent 25%), linear-gradient(-45deg, #334155 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #334155 75%), linear-gradient(-45deg, transparent 75%, #334155 75%)', backgroundSize: '40px 40px', backgroundPosition: '0 0, 0 20px, 20px -20px, -20px 0px', backgroundColor: '#1e293b' }
    : bg === 'green' ? { background: '#00b140' }
    : bg === 'white' ? { background: '#f8fafc' }
    : { background: 'linear-gradient(180deg, #0f172a 0%, #1e293b 100%)' };

  return (
    <div className="space-y-4" data-testid="scorebug-designer-page">
      <UnsavedChangesDialog guard={guard} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-2xl font-bold text-fg font-display"><Palette className="w-6 h-6 text-accent" /> Scorebug Designer</div>
          <div className="text-sm text-fg-muted">Design, test, and apply scorebug themes. Draft changes do not affect OBS until you apply.</div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {dirty ? <span className="text-xs px-2 py-1 rounded-full border border-warning/40 bg-warning-subtle text-warning font-semibold">Unsaved changes</span> : <span className="text-xs px-2 py-1 rounded-full border border-border text-fg-muted">Saved</span>}
          <Button size="sm" variant="outline" onClick={undo} disabled={!history.length}><RotateCcw className="w-4 h-4" />Undo</Button>
          <Button size="sm" variant="outline" onClick={redo} disabled={!future.length}><RotateCw className="w-4 h-4" />Redo</Button>
          <label className="inline-flex items-center gap-2 text-xs text-fg-muted border border-border rounded-[10px] px-2 py-1.5 bg-surface">
            <input type="checkbox" checked={liveEdit} onChange={e => setLiveEdit(e.target.checked)} /> Live edit
          </label>
          <Button size="sm" variant="primary" onClick={applyToOnAir} disabled={applying || !matchId}><Play className="w-4 h-4" />{applying ? 'Applying...' : 'Apply to on-air'}</Button>
        </div>
      </div>

      {contrastWarnings.length > 0 && (
        <div className="rounded-lg border border-warning/40 bg-warning-subtle p-3 text-sm text-warning">
          <div className="font-semibold flex items-center gap-2"><AlertTriangle className="w-4 h-4" /> Contrast warnings</div>
          <ul className="list-disc pl-5 mt-1">{contrastWarnings.map(w => <li key={w}>{w}</li>)}</ul>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-[360px_minmax(0,1fr)_320px] gap-4">
        {/* Left: controls */}
        <div className="space-y-3 min-w-0">
          <Card className="!p-3 space-y-3">
            <div className="text-sm font-semibold text-fg">Theme</div>
            <div><Label>Name</Label><Input value={draftName} onChange={e => setDraftName(e.target.value)} /></div>
            <div><Label>Description</Label><Input value={draftDesc} onChange={e => setDraftDesc(e.target.value)} /></div>
          </Card>

          <Section title="Layout" open={!!open.Layout} onToggle={() => setOpen(o => ({ ...o, Layout: !o.Layout }))}>
            <div><Label>Variant</Label><Select value={draft.layout.variant} onChange={e => updateDraft(['layout','variant'], e.target.value)}><option value="classic">Classic</option><option value="compact">Compact</option><option value="wide">Wide</option><option value="stacked">Stacked</option><option value="mini">Mini</option><option value="pill">Pill</option><option value="set-table">Set Table</option><option value="bottom-bar">Bottom Bar</option><option value="top-bar">Top Bar</option><option value="side-panel">Side Panel</option></Select></div>
            <div><Label>Anchor</Label><Select value={draft.layout.anchor} onChange={e => updateDraft(['layout','anchor'], e.target.value)}>{['top-left','top-center','top-right','middle-left','middle-center','middle-right','bottom-left','bottom-center','bottom-right'].map(a => <option key={a} value={a}>{a}</option>)}</Select></div>
            <div><Label>Scale ({Math.round(draft.layout.scale*100)}%)</Label><input type="range" min={50} max={200} value={Math.round(draft.layout.scale*100)} onChange={e => updateDraft(['layout','scale'], Number(e.target.value)/100)} className="w-full" /></div>
            <div className="grid grid-cols-2 gap-2"><div><Label>Offset X</Label><Input type="number" value={draft.layout.offsetX} onChange={e => updateDraft(['layout','offsetX'], Number(e.target.value))} /></div><div><Label>Offset Y</Label><Input type="number" value={draft.layout.offsetY} onChange={e => updateDraft(['layout','offsetY'], Number(e.target.value))} /></div></div>
            <label className="inline-flex items-center gap-2 text-sm text-fg"><input type="checkbox" checked={draft.layout.safeAreaGuides} onChange={e => updateDraft(['layout','safeAreaGuides'], e.target.checked)} /> Safe-area guides</label>
          </Section>

          <Section title="Sizing" open={!!open.Sizing} onToggle={() => setOpen(o => ({ ...o, Sizing: !o.Sizing }))}>
            <div><Label>Width mode</Label><Select value={draft.sizing?.widthMode || 'auto'} onChange={e => updateDraft(['sizing','widthMode'], e.target.value)}><option value="auto">Auto</option><option value="fixed">Fixed px</option><option value="maxPercent">Max % of frame</option></Select></div>
            <div className="grid grid-cols-2 gap-2"><div><Label>Width px</Label><Input type="number" min={220} max={1920} value={draft.sizing?.widthPx ?? 1100} onChange={e => updateDraft(['sizing','widthPx'], Number(e.target.value))} /></div><div><Label>Max width %</Label><Input type="number" min={20} max={100} value={draft.sizing?.maxWidthPercent ?? 45} onChange={e => updateDraft(['sizing','maxWidthPercent'], Number(e.target.value))} /></div></div>
            <div className="grid grid-cols-2 gap-2"><div><Label>Row height</Label><Input type="number" min={44} max={120} value={draft.sizing?.rowHeight ?? 74} onChange={e => updateDraft(['sizing','rowHeight'], Number(e.target.value))} /></div><div><Label>Font scale ({Math.round((draft.sizing?.fontScale ?? 1)*100)}%)</Label><input type="range" min={70} max={160} value={Math.round((draft.sizing?.fontScale ?? 1)*100)} onChange={e => updateDraft(['sizing','fontScale'], Number(e.target.value)/100)} className="w-full" /></div></div>
            <div className="grid grid-cols-2 gap-2"><div><Label>Team block W</Label><Input type="number" min={160} max={700} value={draft.sizing?.teamBlockWidth ?? 400} onChange={e => updateDraft(['sizing','teamBlockWidth'], Number(e.target.value))} /></div><div><Label>Name W</Label><Input type="number" min={80} max={420} value={draft.sizing?.nameWidth ?? 200} onChange={e => updateDraft(['sizing','nameWidth'], Number(e.target.value))} /></div></div>
            <div className="grid grid-cols-3 gap-2"><div><Label>Logo</Label><Input type="number" min={20} max={96} value={draft.sizing?.logoSize ?? 40} onChange={e => updateDraft(['sizing','logoSize'], Number(e.target.value))} /></div><div><Label>Sets W</Label><Input type="number" min={40} max={140} value={draft.sizing?.setsBoxWidth ?? 72} onChange={e => updateDraft(['sizing','setsBoxWidth'], Number(e.target.value))} /></div><div><Label>Points W</Label><Input type="number" min={56} max={220} value={draft.sizing?.pointsBoxWidth ?? 124} onChange={e => updateDraft(['sizing','pointsBoxWidth'], Number(e.target.value))} /></div></div>
            <div className="grid grid-cols-3 gap-2"><div><Label>Set badge W</Label><Input type="number" min={60} max={220} value={draft.sizing?.setBadgeWidth ?? 132} onChange={e => updateDraft(['sizing','setBadgeWidth'], Number(e.target.value))} /></div><div><Label>Comp. W</Label><Input type="number" min={120} max={420} value={draft.sizing?.competitionWidth ?? 220} onChange={e => updateDraft(['sizing','competitionWidth'], Number(e.target.value))} /></div><div><Label>Padding</Label><Input type="number" min={0} max={32} value={draft.sizing?.padding ?? 12} onChange={e => updateDraft(['sizing','padding'], Number(e.target.value))} /></div></div>
            <div className="text-xs text-fg-muted">Default cap for non-bar variants is 45% of frame. Bar variants may span full width with safe margins.</div>
          </Section>

          <Section title="Shape" open={!!open.Shape} onToggle={() => setOpen(o => ({ ...o, Shape: !o.Shape }))}>
            <div><Label>Preset</Label><Select value={draft.shape.preset} onChange={e => updateDraft(['shape','preset'], e.target.value)}><option value="rectangular">Rectangular</option><option value="slanted">Slanted</option><option value="rounded">Rounded</option><option value="pill">Pill</option></Select></div>
            <div><Label>Corner radius</Label><Input type="number" min={0} max={48} value={draft.shape.cornerRadius} onChange={e => updateDraft(['shape','cornerRadius'], Number(e.target.value))} /></div>
            <div className="grid grid-cols-2 gap-2"><div><Label>Slant left</Label><Input type="number" min={0} max={40} value={draft.shape.slantLeft} onChange={e => updateDraft(['shape','slantLeft'], Number(e.target.value))} /></div><div><Label>Slant right</Label><Input type="number" min={0} max={40} value={draft.shape.slantRight} onChange={e => updateDraft(['shape','slantRight'], Number(e.target.value))} /></div></div>
            <div className="grid grid-cols-2 gap-2"><div><Label>Border width</Label><Input type="number" min={0} max={8} value={draft.shape.borderWidth} onChange={e => updateDraft(['shape','borderWidth'], Number(e.target.value))} /></div><div><Label>Block gap</Label><Input type="number" min={0} max={24} value={draft.shape.blockGap} onChange={e => updateDraft(['shape','blockGap'], Number(e.target.value))} /></div></div>
            <ColorField label="Border color" value={draft.shape.borderColor} onChange={v => updateDraft(['shape','borderColor'], v)} />
            <div><Label>Shadow</Label><Select value={draft.shape.shadow} onChange={e => updateDraft(['shape','shadow'], e.target.value)}><option value="none">None</option><option value="soft">Soft</option><option value="medium">Medium</option><option value="strong">Strong</option></Select></div>
          </Section>

          <Section title="Team color placement" open={!!open.Placement} onToggle={() => setOpen(o => ({ ...o, Placement: !o.Placement }))}>
            <div className="text-xs text-fg-muted">Brand colours fill the blocks; team colours appear only in slanted separator stripes (or edge/logo accents where the variant has no slant).</div>
            <div>
              <Label>Placement</Label>
              <Select value={draft.colors.teamColorPlacement} onChange={e => updateDraft(['colors','teamColorPlacement'], e.target.value as TeamColorPlacement)}>
                <option value="full">Full team colour block (legacy)</option>
                <option value="separatorStripe">Separator stripe (recommended)</option>
                <option value="leftBar">Outer edge bar</option>
                <option value="both">Outer bar + separator stripe</option>
                <option value="logoRing">Logo ring</option>
                <option value="underline">Underline</option>
                <option value="none">Brand surface only</option>
              </Select>
              <div className="text-[11px] text-fg-muted mt-1">Applies to every variant. Bar, pill, set-table and side-panel variants fall back to an edge bar when there is no slanted cut.</div>
            </div>
            <div>
              <Label>Stripe width ({draft.colors.stripeWidth}px)</Label>
              <input type="range" min={6} max={24} value={draft.colors.stripeWidth} onChange={e => updateDraft(['colors','stripeWidth'], Number(e.target.value))} className="w-full" />
            </div>
            <div>
              <Label>Stripe position</Label>
              <Select value={draft.colors.stripePosition} onChange={e => updateDraft(['colors','stripePosition'], e.target.value)}>
                <option value="inner">Inner (score cut)</option>
                <option value="outer">Outer edge</option>
                <option value="both">Both edges</option>
              </Select>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {TEAM_COLOR_PLACEMENT_VALUES.map(p => (
                <button key={p} type="button" onClick={() => updateDraft(['colors','teamColorPlacement'], p)} className={cn('px-2 py-1 rounded border text-[11px] font-semibold', draft.colors.teamColorPlacement === p ? 'border-accent bg-accent-subtle text-fg' : 'border-border bg-surface-sunken text-fg-muted hover:bg-surface-alt')}>{p}</button>
              ))}
            </div>
          </Section>

          <Section title="Stacked" open={!!open.Stacked} onToggle={() => setOpen(o => ({ ...o, Stacked: !o.Stacked }))}>
            <div><Label>Compactness</Label><Select value={draft.stacked.compactness} onChange={e => updateDraft(['stacked','compactness'], e.target.value)}><option value="ultra">Ultra compact</option><option value="standard">Standard</option><option value="large">Large</option></Select></div>
            <div className="grid grid-cols-2 gap-2"><div><Label>Row height ({draft.stacked.rowHeight}px)</Label><Input type="number" min={36} max={64} value={draft.stacked.rowHeight} onChange={e => updateDraft(['stacked','rowHeight'], Number(e.target.value))} /></div><div><Label>Width ({draft.stacked.width}px)</Label><Input type="number" min={280} max={560} value={draft.stacked.width} onChange={e => updateDraft(['stacked','width'], Number(e.target.value))} /></div></div>
            <div><Label>Info strip</Label><Select value={draft.stacked.infoStripPosition} onChange={e => updateDraft(['stacked','infoStripPosition'], e.target.value)}><option value="below">Below rows</option><option value="above">Above rows</option></Select></div>
            <div className="grid grid-cols-2 gap-2">
              <label className="flex items-center gap-2 text-sm text-fg"><input type="checkbox" checked={draft.stacked.showCompetitionLogo} onChange={e => updateDraft(['stacked','showCompetitionLogo'], e.target.checked)} /> Comp. logo</label>
              <label className="flex items-center gap-2 text-sm text-fg"><input type="checkbox" checked={draft.stacked.showCompetitionName} onChange={e => updateDraft(['stacked','showCompetitionName'], e.target.checked)} /> Comp. name</label>
              <label className="flex items-center gap-2 text-sm text-fg"><input type="checkbox" checked={draft.stacked.showSetLabel} onChange={e => updateDraft(['stacked','showSetLabel'], e.target.checked)} /> Set label</label>
              <label className="flex items-center gap-2 text-sm text-fg"><input type="checkbox" checked={draft.stacked.showRound} onChange={e => updateDraft(['stacked','showRound'], e.target.checked)} /> Round/stage</label>
              <label className="flex items-center gap-2 text-sm text-fg"><input type="checkbox" checked={draft.stacked.showCategoryDivision} onChange={e => updateDraft(['stacked','showCategoryDivision'], e.target.checked)} /> Category + division</label>
              <label className="flex items-center gap-2 text-sm text-fg"><input type="checkbox" checked={draft.stacked.showMatchNumber} onChange={e => updateDraft(['stacked','showMatchNumber'], e.target.checked)} /> Match no.</label>
              <label className="flex items-center gap-2 text-sm text-fg"><input type="checkbox" checked={draft.stacked.showCourt} onChange={e => updateDraft(['stacked','showCourt'], e.target.checked)} /> Court</label>
            </div>
            <div><Label>Previous sets</Label><Select value={draft.stacked.previousSets} onChange={e => updateDraft(['stacked','previousSets'], e.target.value)}><option value="pips">Pips</option><option value="columns">Columns</option><option value="none">None</option></Select></div>
            <div><Label>Serve indicator</Label><Select value={draft.stacked.serveIndicator} onChange={e => updateDraft(['stacked','serveIndicator'], e.target.value)}><option value="dot">Dot</option><option value="ball">Ball</option><option value="bar">Bar</option></Select></div>
            <div><Label>Team name style</Label><Select value={draft.stacked.teamNameStyle} onChange={e => updateDraft(['stacked','teamNameStyle'], e.target.value)}><option value="short">Short</option><option value="full">Full</option><option value="code">Code</option></Select></div>
            <div className="grid grid-cols-2 gap-2"><div><Label>Logo size</Label><Input type="number" min={20} max={56} value={draft.stacked.logoSize} onChange={e => updateDraft(['stacked','logoSize'], Number(e.target.value))} /></div><div><Label>Logo shape</Label><Select value={draft.stacked.logoShape} onChange={e => updateDraft(['stacked','logoShape'], e.target.value)}><option value="circle">Circle</option><option value="rounded">Rounded</option><option value="square">Square</option></Select></div></div>
            <div><Label>Team accent</Label><Select value={draft.stacked.teamAccent} onChange={e => updateDraft(['stacked','teamAccent'], e.target.value)}><option value="bar">Accent bar</option><option value="tint">Full-row tint</option></Select></div>
            <div className="grid grid-cols-2 gap-2"><div><Label>Text align</Label><Select value={draft.stacked.textAlign} onChange={e => updateDraft(['stacked','textAlign'], e.target.value)}><option value="left">Left</option><option value="center">Center</option></Select></div><div><Label>Anchor corner</Label><Select value={draft.stacked.anchorCorner} onChange={e => updateDraft(['stacked','anchorCorner'], e.target.value)}><option value="top-left">Top left</option><option value="top-right">Top right</option><option value="bottom-left">Bottom left</option><option value="bottom-right">Bottom right</option></Select></div></div>
            <label className="flex items-center gap-2 text-sm text-fg"><input type="checkbox" checked={draft.stacked.expandStripOnSetBreak} onChange={e => updateDraft(['stacked','expandStripOnSetBreak'], e.target.checked)} /> Expand strip into set summary during set breaks</label>
          </Section>

          <Section title="Colors" open={!!open.Colors} onToggle={() => setOpen(o => ({ ...o, Colors: !o.Colors }))}>
            <ColorField label="Background" value={draft.colors.background} onChange={v => updateDraft(['colors','background'], v)} />
            <div className="grid grid-cols-2 gap-2">
              <div><Label>Team A source</Label><Select value={draft.colors.teamA.source} onChange={e => updateDraft(['colors','teamA','source'], e.target.value)}><option value="team">Team color</option><option value="custom">Custom</option></Select></div>
              <div><Label>Team B source</Label><Select value={draft.colors.teamB.source} onChange={e => updateDraft(['colors','teamB','source'], e.target.value)}><option value="team">Team color</option><option value="custom">Custom</option></Select></div>
            </div>
            {draft.colors.teamA.source === 'custom' && <><ColorField label="Team A bg" value={draft.colors.teamA.customBackground} onChange={v => updateDraft(['colors','teamA','customBackground'], v)} /><ColorField label="Team A text" value={draft.colors.teamA.customText} onChange={v => updateDraft(['colors','teamA','customText'], v)} /></>}
            {draft.colors.teamB.source === 'custom' && <><ColorField label="Team B bg" value={draft.colors.teamB.customBackground} onChange={v => updateDraft(['colors','teamB','customBackground'], v)} /><ColorField label="Team B text" value={draft.colors.teamB.customText} onChange={v => updateDraft(['colors','teamB','customText'], v)} /></>}
            <ColorField label="Score background" value={draft.colors.scoreBackground} onChange={v => updateDraft(['colors','scoreBackground'], v)} />
            <ColorField label="Score text" value={draft.colors.scoreText} onChange={v => updateDraft(['colors','scoreText'], v)} />
            <ColorField label="Sets background" value={draft.colors.setsBackground} onChange={v => updateDraft(['colors','setsBackground'], v)} />
            <ColorField label="Sets text" value={draft.colors.setsText} onChange={v => updateDraft(['colors','setsText'], v)} />
            <ColorField label="Set badge bg" value={draft.colors.setBadgeBackground} onChange={v => updateDraft(['colors','setBadgeBackground'], v)} />
            <ColorField label="Set badge text" value={draft.colors.setBadgeText} onChange={v => updateDraft(['colors','setBadgeText'], v)} />
            <ColorField label="Point flash A" value={draft.colors.pointFlashA} onChange={v => updateDraft(['colors','pointFlashA'], v)} />
            <ColorField label="Point flash B" value={draft.colors.pointFlashB} onChange={v => updateDraft(['colors','pointFlashB'], v)} />
            <div><Label>Opacity ({Math.round(draft.colors.opacity*100)}%)</Label><input type="range" min={20} max={100} value={Math.round(draft.colors.opacity*100)} onChange={e => updateDraft(['colors','opacity'], Number(e.target.value)/100)} className="w-full" /></div>
          </Section>

          <Section title="Typography" open={!!open.Typography} onToggle={() => setOpen(o => ({ ...o, Typography: !o.Typography }))}>
            <div><Label>Font</Label><Select value={draft.typography.fontFamily} onChange={e => updateDraft(['typography','fontFamily'], e.target.value)}>{SCOREBUG_FONT_OPTIONS.map(f => <option key={f.id} value={f.family}>{f.label}</option>)}</Select></div>
            <div><Label>Weight</Label><Input type="number" min={400} max={900} step={100} value={draft.typography.weight} onChange={e => updateDraft(['typography','weight'], Number(e.target.value))} /></div>
            <div><Label>Case</Label><Select value={draft.typography.case} onChange={e => updateDraft(['typography','case'], e.target.value)}><option value="upper">UPPER</option><option value="lower">lower</option><option value="title">Title</option><option value="as-is">As is</option></Select></div>
            <div><Label>Letter spacing (em)</Label><Input type="number" step={0.01} min={-0.05} max={0.3} value={draft.typography.letterSpacing} onChange={e => updateDraft(['typography','letterSpacing'], Number(e.target.value))} /></div>
            <div className="grid grid-cols-2 gap-2"><div><Label>Name min</Label><Input type="number" value={draft.typography.nameMin} onChange={e => updateDraft(['typography','nameMin'], Number(e.target.value))} /></div><div><Label>Name max</Label><Input type="number" value={draft.typography.nameMax} onChange={e => updateDraft(['typography','nameMax'], Number(e.target.value))} /></div></div>
          </Section>

          <Section title="Content" open={!!open.Content} onToggle={() => setOpen(o => ({ ...o, Content: !o.Content }))}>
            {([['showLogos','Logos'],['showTournament','Tournament label'],['showSetHistory','Set history'],['showTimeoutPips','Timeout pips'],['showServeIndicator','Serve indicator'],['showServingPlayer','Serving player name']] as const).map(([k,label]) => (
              <label key={k} className="flex items-center gap-2 text-sm text-fg"><input type="checkbox" checked={(draft.content as any)[k]} onChange={e => updateDraft(['content',k], e.target.checked)} /> {label}</label>
            ))}
            <div><Label>Name display</Label><Select value={draft.content.nameDisplay} onChange={e => updateDraft(['content','nameDisplay'], e.target.value)}><option value="auto">Auto</option><option value="short">Short names</option><option value="full">Full names</option></Select></div>
            <div><Label>Tournament label override</Label><Input value={draft.content.tournamentLabel || ''} onChange={e => updateDraft(['content','tournamentLabel'], e.target.value || null)} /></div>
          </Section>

          <Section title="Animation" open={!!open.Animation} onToggle={() => setOpen(o => ({ ...o, Animation: !o.Animation }))}>
            <div><Label>In/Out</Label><Select value={draft.animation.inOut} onChange={e => updateDraft(['animation','inOut'], e.target.value)}><option value="slide">Slide</option><option value="fade">Fade</option><option value="scale">Scale</option></Select></div>
            <div><Label>Duration (ms)</Label><Input type="number" min={100} max={2000} value={draft.animation.durationMs} onChange={e => updateDraft(['animation','durationMs'], Number(e.target.value))} /></div>
            <div><Label>Score change</Label><Select value={draft.animation.scoreChange} onChange={e => updateDraft(['animation','scoreChange'], e.target.value)}><option value="flip">Flip</option><option value="slide">Slide</option><option value="pulse">Pulse</option><option value="none">None</option></Select></div>
            <label className="flex items-center gap-2 text-sm text-fg"><input type="checkbox" checked={draft.animation.pointFlash} onChange={e => updateDraft(['animation','pointFlash'], e.target.checked)} /> Point flash</label>
          </Section>

          <Section title="Sponsor" open={!!open.Sponsor} onToggle={() => setOpen(o => ({ ...o, Sponsor: !o.Sponsor }))}>
            <UrlUploadInput label="Sponsor logo URL" value={draft.content.sponsorLogoUrl || ''} onChange={v => updateDraft(['content','sponsorLogoUrl'], v)} placeholder="https://... or /uploads/..." helpText="Upload writes to /uploads and fills the URL." />
            <div><Label>Sponsor slot</Label><Select value={draft.content.sponsorSlot} onChange={e => updateDraft(['content','sponsorSlot'], e.target.value)}><option value="none">None</option><option value="left">Left</option><option value="right">Right</option></Select></div>
          </Section>
        </div>

        {/* Center: preview */}
        <div className="space-y-3 min-w-0">
          <Card className="!p-3 space-y-3">
            <div className="flex flex-wrap items-center gap-2 justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-fg"><Eye className="w-4 h-4" /> Live preview ({previewFrame === '720p' ? '1280×720' : previewFrame === 'vertical' ? '1080×1920' : previewFrame === '21:9' ? '2560×1080' : '1920×1080'})</div>
              <div className="flex flex-wrap items-center gap-2">
                <Select value={scenario} onChange={e => setScenario(e.target.value)} className="!w-auto">
                  {Object.keys(SCENARIOS).map(k => <option key={k} value={k}>{k}</option>)}
                </Select>
                <Select value={previewFrame} onChange={e => setPreviewFrame(e.target.value as any)} className="!w-auto">
                  <option value="1080p">1080p</option>
                  <option value="720p">720p</option>
                  <option value="vertical">Vertical</option>
                  <option value="21:9">21:9</option>
                </Select>
                <Select value={bg} onChange={e => setBg(e.target.value as any)} className="!w-auto">
                  <option value="checker">Checkerboard</option>
                  <option value="green">Green</option>
                  <option value="video">Sample video still</option>
                  <option value="white">White</option>
                </Select>
              </div>
            </div>
            <div className="text-xs text-fg-muted">Size: {(() => { const s=draft.sizing||{} as any; const w=(s.teamBlockWidth||400)*2+(s.setsBoxWidth||72)*2+(s.pointsBoxWidth||124)*2+(s.setBadgeWidth||132)+(s.competitionWidth||220); const h=s.rowHeight||74; return `${w}×${h}px (~${Math.round(w/19.2)}% of frame)`; })()} · cap {draft.sizing?.maxWidthPercent ?? 45}% non-bar</div>
            <div className="rounded-lg border border-border overflow-hidden" style={{ aspectRatio: previewFrame === 'vertical' ? '9/16' : previewFrame === '21:9' ? '21/9' : '16/9', ...bgStyle }}>
              <div className="w-full h-full relative">
                <ScaledStage fit="container" hideCursor={false} bg="transparent" stageWidth={previewFrame === '720p' ? 1280 : previewFrame === 'vertical' ? 1080 : previewFrame === '21:9' ? 2560 : 1920} stageHeight={previewFrame === '720p' ? 720 : previewFrame === 'vertical' ? 1920 : 1080}>
                  <div style={{ width: previewFrame === '720p' ? 1280 : previewFrame === 'vertical' ? 1080 : previewFrame === '21:9' ? 2560 : 1920, height: previewFrame === '720p' ? 720 : previewFrame === 'vertical' ? 1920 : 1080, position: 'relative' }}>
                    {draft.layout.safeAreaGuides && (
                      <div style={{ position: 'absolute', inset: 54, border: '1px dashed rgba(255,255,255,0.35)', pointerEvents: 'none', zIndex: 5 }}>
                        <div style={{ position: 'absolute', inset: 42, border: '1px dashed rgba(56,189,248,0.35)' }} />
                      </div>
                    )}
                    <div style={{ position: 'absolute', top: 54, bottom: 54, left: 54, width: `${draft.sizing?.maxWidthPercent ?? 45}%`, maxWidth: 'calc(100% - 108px)', border: '1px dashed rgba(245,158,11,0.35)', pointerEvents: 'none', zIndex: 4 }} />
                    <ScorebugOverlay match={scenarioMatch} settings={previewSettings as any} status="LIVE" forceShow scoreFlash={scenario === 'set-point' || scenario === 'match-point' ? 'A' : null} timerEndsAt={timeoutEndsAt} brand={previewBrand} banner={scenario === 'timeout' ? { text: 'TIMEOUT - NAVY', color: '#1d4ed8', textColor: '#fff', kind: 'timeout' } : scenario === 'set-point' ? { text: 'SET POINT - ELW', color: '#0ea5e9', textColor: '#fff', kind: 'set-point' } : scenario === 'match-point' ? { text: 'MATCH POINT - ELW', color: '#0ea5e9', textColor: '#fff', kind: 'match-point' } : null} />
                  </div>
                </ScaledStage>
              </div>
            </div>
            <div className="text-xs text-fg-muted">Preview uses the real ScorebugOverlay. Safe-area and 45% width guides show when enabled. Scenarios: 0-0, mid-set, set-point, match-point, timeout, deciding-set, long-names, strong-colors, missing-logos, 3-digit.</div>
          </Card>
        </div>

        {/* Right: theme list/actions */}
        <div className="space-y-3 min-w-0">
          <Card className="!p-3 space-y-2">
            <div className="flex items-center justify-between"><div className="text-sm font-semibold text-fg">Themes</div><Button size="sm" variant="outline" onClick={loadThemes}>Refresh</Button></div>
            <div className="space-y-1 max-h-[320px] overflow-auto pr-1">
              {themes.map(t => (
                <button key={t.id} onClick={() => selectTheme(t as any)} className={cn('w-full text-left px-3 py-2 rounded-lg border text-sm', selectedId === t.id ? 'border-accent bg-accent-subtle text-fg' : 'border-border bg-surface-sunken text-fg hover:bg-surface-alt')}>
                  <div className="flex items-center justify-between gap-2"><span className="font-semibold truncate">{t.name}</span>{t.isDefault ? <span className="text-[10px] px-1.5 py-0.5 rounded bg-success-subtle text-success border border-success/30">DEFAULT</span> : null}</div>
                  <div className="text-[11px] text-fg-muted truncate">{t.isBuiltIn ? 'Built-in' : (t.description || 'Custom theme')}</div>
                </button>
              ))}
            </div>
          </Card>

          <Card className="!p-3 space-y-2">
            <div className="text-sm font-semibold text-fg">Actions</div>
            <div className="grid grid-cols-2 gap-2">
              <Button size="sm" variant="primary" onClick={save} disabled={saving || !isAdmin}><Save className="w-4 h-4" />Save</Button>
              <Button size="sm" variant="outline" onClick={saveAsNew} disabled={saving || !isAdmin}><Copy className="w-4 h-4" />Save as new</Button>
              <Button size="sm" variant="outline" onClick={duplicate} disabled={!isAdmin}>Duplicate</Button>
              <Button size="sm" variant="outline" onClick={() => selectTheme(selected as any)}>Revert</Button>
              <Button size="sm" variant="outline" onClick={setDefault} disabled={!isAdmin}>Set default</Button>
              <Button size="sm" variant="danger" onClick={remove} disabled={!isAdmin || !!selected?.isBuiltIn}>Delete</Button>
            </div>
            <div className="pt-1 border-t border-border space-y-2">
              <div><Label>Match ID</Label><Input value={matchId} onChange={e => setMatchId(e.target.value)} placeholder="Match id" /></div>
              <Button size="sm" variant="secondary" className="w-full" onClick={applyToOnAir} disabled={applying || !matchId}><Monitor className="w-4 h-4" />Apply to this match</Button>
              <Button size="sm" variant="outline" className="w-full" onClick={applyToCompetition} disabled={!isAdmin}>Apply to competition</Button>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" className="flex-1" onClick={exportJson}><Download className="w-4 h-4" />Export</Button>
                <label className="flex-1 inline-flex items-center justify-center gap-2 rounded-[10px] px-3 py-1.5 text-xs font-semibold border border-border-strong bg-surface-sunken text-fg hover:bg-surface-alt cursor-pointer">
                  <Upload className="w-4 h-4" />Import
                  <input type="file" accept="application/json" className="hidden" onChange={e => void importJson(e.target.files?.[0] || null)} />
                </label>
              </div>
            </div>
          </Card>

          <Card className="!p-3 space-y-2">
            <div className="text-sm font-semibold text-fg flex items-center gap-2"><ShieldCheck className="w-4 h-4" />Safety</div>
            <div className="text-xs text-fg-muted">Draft edits are local until you click <b>Apply to on-air</b>. Live edit is off by default. Outputs fall back to default if a theme is deleted.</div>
            <div className="text-xs text-fg-muted">Selected: <span className="font-semibold text-fg">{selected?.name}</span> {selected?.isBuiltIn ? '(built-in, read-only)' : ''}</div>
          </Card>
        </div>
      </div>
    </div>
  );
};

export default ScorebugDesignerPage;
