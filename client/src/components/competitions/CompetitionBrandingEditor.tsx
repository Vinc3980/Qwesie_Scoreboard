import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Check, Copy, Download, RotateCcw, Save, Upload, Wand2 } from 'lucide-react';
import {
  DEFAULT_BRAND,
  TEAM_COLOR_PLACEMENT_VALUES,
  STRIPE_POSITION_VALUES,
  brandContrastRatio,
  defaultScorebugThemeConfig,
  resolveBrandKit,
  sanitizeBrandKit,
  sanitizeScorebugThemeConfig,
  type TeamColorPlacement,
} from '@qwesie/shared';
import { ScorebugOverlay } from '../broadcast/ScorebugOverlay.js';
import { ScaledStage } from '../broadcast/ScaledStage.js';
import { Button } from '../ui/Button.js';
import { Input, Label, Select } from '../ui/Input.js';
import { UrlUploadInput } from '../ui/UrlUploadInput.js';
import { competitionsApi } from '../../services/api.js';
import { useNotification } from '../../contexts/NotificationContext.js';
import { cn } from '../../utils/cn.js';

const COLOR_FIELDS: Array<{ key: 'primary' | 'secondary' | 'accent' | 'background' | 'surface' | 'text' | 'muted'; label: string }> = [
  { key: 'primary', label: 'Primary' },
  { key: 'secondary', label: 'Secondary' },
  { key: 'accent', label: 'Accent' },
  { key: 'background', label: 'Background' },
  { key: 'surface', label: 'Surface' },
  { key: 'text', label: 'Text' },
  { key: 'muted', label: 'Muted text' },
];

const PRESETS: Array<{ id: string; name: string; description: string; kit: Record<string, any> }> = [
  {
    id: 'navy-yellow',
    name: 'Navy + Yellow',
    description: 'Competition navy surface with a yellow accent and team-colour separator stripes.',
    kit: { primary: '#0b1f3a', secondary: '#1e3a8a', accent: '#facc15', background: '#070d18', surface: '#101c33', text: '#ffffff', muted: '#9fb0c8', teamColorPlacement: 'separatorStripe', teamColorProminence: 'thin', stripeWidth: 12, stripePosition: 'inner' },
  },
  {
    id: 'similar-colors',
    name: 'Similar team colours',
    description: 'Stress test: yellow and amber teams that look alike.',
    kit: { primary: '#111827', secondary: '#1f2937', accent: '#facc15', background: '#0b1220', surface: '#151f33', text: '#ffffff', muted: '#a8b3c5', teamColorPlacement: 'both', teamColorProminence: 'thin', stripeWidth: 14, stripePosition: 'both' },
  },
  {
    id: 'club-red',
    name: 'Club red',
    description: 'Deep red brand with a warm accent.',
    kit: { primary: '#7f1d1d', secondary: '#b91c1c', accent: '#fbbf24', background: '#120707', surface: '#241010', text: '#ffffff', muted: '#d6b4b4', teamColorPlacement: 'separatorStripe', teamColorProminence: 'thin', stripeWidth: 12, stripePosition: 'inner' },
  },
  {
    id: 'forest',
    name: 'Forest green',
    description: 'Green brand with a lime accent.',
    kit: { primary: '#052e16', secondary: '#166534', accent: '#a3e635', background: '#05130a', surface: '#0f2417', text: '#ffffff', muted: '#a7c4b2', teamColorPlacement: 'leftBar', teamColorProminence: 'thin', stripeWidth: 12, stripePosition: 'outer' },
  },
];

const PREVIEW_PLAYERS = ['A. Mensah', 'K. Boateng', 'J. Owusu', 'M. Adjei', 'S. Appiah', 'D. Asante'];

function makePreviewMatch() {
  const team = (side: 'A' | 'B') => ({
    id: `preview-${side}`,
    name: side === 'A' ? 'YELLOW SUBMARINE VOLLEYBALL CLUB' : 'AMBER COAST DEFENDERS UNITED',
    shortName: side === 'A' ? 'YSVC' : 'ACDU',
    primaryColor: side === 'A' ? '#facc15' : '#f59e0b',
    textColor: '#1a1a1a',
    score: side === 'A' ? 18 : 16,
    sets: side === 'A' ? 1 : 1,
    timeoutsUsed: side === 'A' ? 1 : 0,
    timeoutsPerSet: 2,
    logoUrl: null,
    onCourt: PREVIEW_PLAYERS.map((name, i) => ({ id: `${side}-${i}`, name, jerseyNumber: i + 2, position: i === 0 ? 'OH' : i === 1 ? 'MB' : i === 2 ? 'S' : i === 3 ? 'OP' : i === 4 ? 'OH' : 'L', isServer: side === 'A' && i === 0 })),
    lineup: [],
  });
  return {
    id: 'preview-brand',
    status: 'LIVE',
    competitionName: 'Metropolitan Volleyball League',
    tournament: 'Metropolitan Volleyball League',
    round: 'Championship Semifinal',
    match_no: 'M204',
    court: 'Main Arena Court 1',
    current_set: 3,
    max_sets: 5,
    server: 'A',
    teams: { A: team('A'), B: team('B') },
    setHistory: [{ number: 1, scoreA: 25, scoreB: 20, winner: 'A' }, { number: 2, scoreA: 21, scoreB: 25, winner: 'B' }],
    flags: {},
    rules: { timeoutsPerSet: 2 },
  };
}

const LEADERBOARD_ROWS = [
  { rank: 1, name: 'YELLOW SUBMARINE VC', p: 8, w: 7, l: 1, pts: 21 },
  { rank: 2, name: 'AMBER COAST DEFENDERS', p: 8, w: 6, l: 2, pts: 18 },
  { rank: 3, name: 'HARBOUR CITY', p: 8, w: 5, l: 3, pts: 15 },
  { rank: 4, name: 'NORTH RIDGE', p: 8, w: 4, l: 4, pts: 12 },
];

function ColorRow({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const safe = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(value) ? value : '#ffffff';
  return (
    <div>
      <Label>{label}</Label>
      <div className="flex items-center gap-2">
        <input aria-label={`${label} swatch`} type="color" value={safe} onChange={(e) => onChange(e.target.value)} className="h-9 w-12 flex-none rounded border border-border bg-surface-sunken" />
        <Input aria-label={`${label} hex`} value={value} onChange={(e) => onChange(e.target.value)} placeholder="#000000" />
      </div>
    </div>
  );
}

type Props = {
  value: any;
  onChange: (value: any) => void;
  competitionId?: string;
  className?: string;
};

/**
 * Competition branding editor: colour pickers, presets, contrast checks,
 * placement/stripe controls and live scorebug, lineup and leaderboard
 * previews. The raw JSON remains available under Advanced.
 */
export const CompetitionBrandingEditor: React.FC<Props> = ({ value, onChange, competitionId, className }) => {
  const notify = useNotification();
  const kit: Record<string, any> = value && typeof value === 'object' ? value : {};
  const hasKit = Object.keys(kit).length > 0;
  const resolved = useMemo(() => (
    hasKit
      ? resolveBrandKit({ competitionBrand: kit })
      : { ...DEFAULT_BRAND, teamColorPlacement: 'separatorStripe' as TeamColorPlacement, teamColorProminence: 'thin' as const }
  ), [kit, hasKit]);

  const [previewVariant, setPreviewVariant] = useState<'classic' | 'stacked' | 'pill' | 'set-table' | 'mini' | 'side-panel'>('classic');
  const [copyId, setCopyId] = useState('');
  const [copying, setCopying] = useState(false);
  const [applyingAll, setApplyingAll] = useState(false);
  const [jsonText, setJsonText] = useState(() => (hasKit ? JSON.stringify(kit, null, 2) : ''));
  const [jsonError, setJsonError] = useState<string | null>(null);

  const compsQ = useQuery({ queryKey: ['competitions'], queryFn: competitionsApi.list, staleTime: 60_000 });
  const otherCompetitions = ((compsQ.data || []) as any[]).filter((c) => c.id !== competitionId);

  const setField = (key: string, val: any) => onChange({ ...kit, [key]: val });
  const setPlacement = (placement: TeamColorPlacement) => onChange({ ...kit, teamColorPlacement: placement, teamColorProminence: placement === 'full' ? 'full' : 'thin' });

  const previewMatch = useMemo(() => makePreviewMatch(), []);
  const previewTheme = useMemo(() => {
    const base = defaultScorebugThemeConfig();
    return sanitizeScorebugThemeConfig({
      ...base,
      layout: { ...base.layout, variant: previewVariant, anchor: 'top-left', scale: 1 },
      colors: {
        ...base.colors,
        background: resolved.background,
        scoreBackground: resolved.surface,
        setsBackground: resolved.surface,
        setBadgeBackground: resolved.accent,
        setBadgeText: resolved.background,
        scoreText: resolved.text,
        setsText: resolved.text,
        teamColorPlacement: (kit.teamColorPlacement || 'separatorStripe') as TeamColorPlacement,
        stripeWidth: Number(kit.stripeWidth || resolved.stripeWidth || 12),
        stripePosition: (kit.stripePosition || resolved.stripePosition || 'inner') as any,
      },
      content: { ...base.content, showTournament: true, showLogos: true, showSetHistory: false },
    });
  }, [kit.teamColorPlacement, kit.stripeWidth, kit.stripePosition, previewVariant, resolved]);

  const contrast = useMemo(() => ([
    { label: 'Text on background', ratio: brandContrastRatio(resolved.text, resolved.background) },
    { label: 'Text on surface', ratio: brandContrastRatio(resolved.text, resolved.surface) },
    { label: 'Muted on surface', ratio: brandContrastRatio(resolved.muted, resolved.surface) },
    { label: 'Accent on surface', ratio: brandContrastRatio(resolved.accent, resolved.surface) },
    { label: 'Primary on surface', ratio: brandContrastRatio(resolved.primary, resolved.surface) },
  ]), [resolved]);

  const copyFrom = async () => {
    if (!copyId) return;
    setCopying(true);
    try {
      const comp = await competitionsApi.get(copyId);
      if (!comp?.brandKit) return notify.error('That competition has no brand kit');
      onChange(comp.brandKit);
      setJsonText(JSON.stringify(comp.brandKit, null, 2));
      notify.success('Brand kit copied');
    } catch (e: any) {
      notify.error(e?.message || 'Failed to copy brand kit');
    } finally {
      setCopying(false);
    }
  };

  const exportJson = () => {
    const payload = { brandKit: kit, exportedAt: new Date().toISOString() };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'competition-brand.json';
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const importJson = async (file: File | null) => {
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const cleaned = sanitizeBrandKit(parsed.brandKit ?? parsed);
      if (!cleaned) throw new Error('No valid brand fields found');
      onChange(cleaned);
      setJsonText(JSON.stringify(cleaned, null, 2));
      notify.success('Brand JSON imported');
    } catch (e: any) {
      notify.error(e?.message || 'Invalid brand JSON');
    }
  };

  const applyJson = () => {
    try {
      const cleaned = sanitizeBrandKit(JSON.parse(jsonText));
      if (!cleaned) throw new Error('No valid brand fields found');
      onChange(cleaned);
      setJsonError(null);
      notify.success('Brand JSON applied');
    } catch (e: any) {
      setJsonError(e?.message || 'Invalid JSON');
    }
  };

  const applyToAll = async () => {
    const comps = (compsQ.data || []) as any[];
    if (!comps.length) return notify.error('No competitions found');
    if (!confirm(`Apply this brand kit to all ${comps.length} competitions? This overwrites their current brand kits.`)) return;
    setApplyingAll(true);
    try {
      await Promise.all(comps.map((c) => competitionsApi.update(c.id, { brandKit: kit })));
      await compsQ.refetch();
      notify.success(`Brand applied to ${comps.length} competitions`);
    } catch (e: any) {
      notify.error(e?.message || 'Failed to apply to all competitions');
    } finally {
      setApplyingAll(false);
    }
  };

  return (
    <div className={cn('space-y-4', className)}>
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="space-y-3">
          <div className="rounded-xl border border-border p-3 space-y-3">
            <div className="text-sm font-semibold text-fg">Colours</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {COLOR_FIELDS.map((f) => (
                <ColorRow key={f.key} label={f.label} value={resolved[f.key]} onChange={(v) => setField(f.key, v)} />
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-border p-3 space-y-3">
            <div className="text-sm font-semibold text-fg">Team colour placement</div>
            <div className="text-xs text-fg-muted">Brand colours fill the blocks; team colours appear in slanted separator stripes (or edge/logo accents where the variant has no slant).</div>
            <div>
              <Label>Placement</Label>
              <Select value={kit.teamColorPlacement || (hasKit ? 'full' : 'separatorStripe')} onChange={(e) => setPlacement(e.target.value as TeamColorPlacement)}>
                <option value="separatorStripe">Separator stripe (recommended)</option>
                <option value="leftBar">Outer edge bar</option>
                <option value="both">Outer bar + separator stripe</option>
                <option value="logoRing">Logo ring</option>
                <option value="underline">Underline</option>
                <option value="none">Brand surface only</option>
                <option value="full">Full team colour block (legacy)</option>
              </Select>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {TEAM_COLOR_PLACEMENT_VALUES.map((p) => (
                <button key={p} type="button" onClick={() => setPlacement(p)} className={cn('px-2 py-1 rounded border text-[11px] font-semibold', (kit.teamColorPlacement || (hasKit ? 'full' : 'separatorStripe')) === p ? 'border-accent bg-accent-subtle text-fg' : 'border-border bg-surface-sunken text-fg-muted hover:bg-surface-alt')}>{p}</button>
              ))}
            </div>
            <div>
              <Label>Stripe width ({Number(kit.stripeWidth || 12)}px)</Label>
              <input type="range" min={6} max={24} value={Number(kit.stripeWidth || 12)} onChange={(e) => setField('stripeWidth', Number(e.target.value))} className="w-full" />
            </div>
            <div>
              <Label>Stripe position</Label>
              <Select value={kit.stripePosition || 'inner'} onChange={(e) => setField('stripePosition', e.target.value)}>
                {STRIPE_POSITION_VALUES.map((p) => <option key={p} value={p}>{p}</option>)}
              </Select>
            </div>
          </div>

          <div className="rounded-xl border border-border p-3 space-y-2">
            <div className="text-sm font-semibold text-fg flex items-center gap-2"><Wand2 className="w-4 h-4" />Presets</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {PRESETS.map((p) => (
                <button key={p.id} type="button" onClick={() => { onChange({ ...p.kit }); setJsonText(JSON.stringify(p.kit, null, 2)); }} className="text-left rounded-lg border border-border bg-surface-sunken p-2 hover:bg-surface-alt">
                  <div className="flex items-center gap-2">
                    <span className="h-4 w-4 rounded-sm border border-white/20" style={{ background: p.kit.surface }} />
                    <span className="h-4 w-4 rounded-sm border border-white/20" style={{ background: p.kit.accent }} />
                    <span className="text-xs font-semibold text-fg">{p.name}</span>
                  </div>
                  <div className="text-[11px] text-fg-muted mt-1">{p.description}</div>
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              <Button size="sm" variant="outline" onClick={() => { onChange({ ...kit, teamColorPlacement: 'full', teamColorProminence: 'full' }); notify.success('Reset to legacy full team-colour blocks'); }}><RotateCcw className="w-4 h-4" />Reset to legacy</Button>
              <Button size="sm" variant="outline" onClick={() => { onChange(null); setJsonText(''); notify.success('Brand kit cleared'); }}>Clear brand kit</Button>
            </div>
          </div>

          <div className="rounded-xl border border-border p-3 space-y-2">
            <div className="text-sm font-semibold text-fg">Contrast check</div>
            <div className="space-y-1">
              {contrast.map((c) => {
                const pass = c.ratio >= 4.5;
                const largePass = c.ratio >= 3;
                return (
                  <div key={c.label} className="flex items-center justify-between text-xs">
                    <span className="text-fg-muted">{c.label}</span>
                    <span className={cn('inline-flex items-center gap-1 font-semibold', pass ? 'text-success' : largePass ? 'text-warning' : 'text-danger')}>
                      {pass ? <Check className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
                      {c.ratio.toFixed(2)}:1
                    </span>
                  </div>
                );
              })}
            </div>
            <div className="text-[11px] text-fg-muted">WCAG AA is 4.5:1 for body text and 3:1 for large text.</div>
          </div>

          <div className="rounded-xl border border-border p-3 space-y-2">
            <div className="text-sm font-semibold text-fg flex items-center gap-2"><Copy className="w-4 h-4" />Copy from another competition</div>
            <div className="flex items-center gap-2">
              <Select value={copyId} onChange={(e) => setCopyId(e.target.value)}>
                <option value="">Select competition…</option>
                {otherCompetitions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
              <Button size="sm" variant="outline" onClick={copyFrom} disabled={!copyId || copying}>{copying ? 'Copying…' : 'Copy'}</Button>
            </div>
          </div>

          <div className="rounded-xl border border-border p-3 space-y-2">
            <div className="text-sm font-semibold text-fg">Logos</div>
            <UrlUploadInput label="Light logo URL" value={kit.logoLightUrl || ''} onChange={(v) => setField('logoLightUrl', v)} scope="generic" />
            <UrlUploadInput label="Dark logo URL" value={kit.logoDarkUrl || ''} onChange={(v) => setField('logoDarkUrl', v)} scope="generic" />
          </div>

          <div className="rounded-xl border border-border p-3 space-y-2">
            <div className="text-sm font-semibold text-fg">Share</div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={exportJson}><Download className="w-4 h-4" />Export</Button>
              <label className="inline-flex items-center justify-center gap-2 rounded-[10px] px-3 py-1.5 text-xs font-semibold border border-border-strong bg-surface-sunken text-fg hover:bg-surface-alt cursor-pointer">
                <Upload className="w-4 h-4" />Import
                <input type="file" accept="application/json" className="hidden" onChange={(e) => void importJson(e.target.files?.[0] || null)} />
              </label>
              <Button size="sm" variant="outline" onClick={applyToAll} isLoading={applyingAll}><Save className="w-4 h-4" />Apply to all competitions</Button>
            </div>
            <div className="text-[11px] text-fg-muted">Apply to all overwrites the brand kit on every competition. Save the current competition afterwards if you also changed its details.</div>
          </div>

          <details className="rounded-xl border border-border p-3">
            <summary className="cursor-pointer text-sm font-semibold text-fg">Advanced JSON</summary>
            <div className="pt-2 space-y-2">
              <textarea
                className="w-full min-h-[150px] rounded-xl border border-border bg-surface-sunken px-3 py-2 text-xs font-mono text-fg"
                value={jsonText}
                onChange={(e) => { setJsonText(e.target.value); setJsonError(null); }}
                placeholder='{"primary":"#0b1f3a","teamColorPlacement":"separatorStripe"}'
              />
              {jsonError ? <div className="text-xs text-danger">{jsonError}</div> : null}
              <Button size="sm" variant="outline" onClick={applyJson}>Apply JSON</Button>
            </div>
          </details>
        </div>

        <div className="space-y-3">
          <div className="rounded-xl border border-border p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-semibold text-fg">Scorebug preview</div>
              <Select className="!w-auto" value={previewVariant} onChange={(e) => setPreviewVariant(e.target.value as any)}>
                <option value="classic">Classic</option>
                <option value="stacked">Stacked</option>
                <option value="pill">Pill</option>
                <option value="set-table">Set table</option>
                <option value="mini">Mini</option>
                <option value="side-panel">Side panel</option>
              </Select>
            </div>
            <div className="rounded-lg border border-border overflow-hidden" style={{ aspectRatio: '16/9', background: resolved.background }}>
              <ScaledStage fit="container" hideCursor={false} bg="transparent" stageWidth={1920} stageHeight={1080} match={previewMatch} brand={resolved}>
                <div style={{ width: 1920, height: 1080, position: 'relative' }}>
                  <ScorebugOverlay
                    match={previewMatch}
                    settings={{ visible: true, variant: previewVariant, position: 'top-left', scale: 1, showSetHistory: false, showPreMatch: true, showLogos: true, showTournament: true, tournamentLabel: null, theme: previewTheme } as any}
                    status="LIVE"
                    forceShow
                    brand={resolved}
                  />
                </div>
              </ScaledStage>
            </div>
          </div>

          <div className="rounded-xl border border-border p-3 space-y-2">
            <div className="text-sm font-semibold text-fg">Lineup preview</div>
            <div className="rounded-lg border border-border overflow-hidden" style={{ aspectRatio: '16/9', background: resolved.background }}>
              <ScaledStage fit="container" hideCursor={false} bg="transparent" stageWidth={1920} stageHeight={1080} match={previewMatch} brand={resolved}>
                <div style={{ width: 1920, height: 1080, position: 'relative', fontFamily: '"Barlow Condensed", Inter, sans-serif', color: resolved.text }}>
                  <div style={{ position: 'absolute', inset: 54, background: resolved.surface, border: `1px solid ${resolved.muted}33`, display: 'flex', flexDirection: 'column' }}>
                    <div style={{ height: 118, display: 'flex', alignItems: 'center', gap: 18, padding: '0 28px', background: resolved.primary, color: resolved.text, borderBottom: `6px solid ${resolved.accent}` }}>
                      <div style={{ width: 64, height: 64, background: resolved.accent, color: resolved.background, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 28, fontWeight: 800 }}>QT</div>
                      <div>
                        <div style={{ fontSize: 22, color: resolved.muted, letterSpacing: '0.16em', textTransform: 'uppercase' }}>{previewMatch.competitionName}</div>
                        <div style={{ fontSize: 50, fontWeight: 800, textTransform: 'uppercase' }}>Starting Lineups</div>
                      </div>
                    </div>
                    <div style={{ flex: 1, padding: 28, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24, alignContent: 'start' }}>
                      {(['A', 'B'] as const).map((side) => {
                        const t = previewMatch.teams[side];
                        const teamColor = t.primaryColor;
                        return (
                          <div key={side} style={{ display: 'flex', flexDirection: 'column' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', background: teamColor, color: t.textColor, borderLeft: `8px solid ${resolved.accent}` }}>
                              <div style={{ width: 44, height: 44, borderRadius: 999, background: t.textColor, color: teamColor, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800 }}>{t.shortName.slice(0, 2)}</div>
                              <div style={{ fontSize: 36, fontWeight: 800, textTransform: 'uppercase', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.name}</div>
                            </div>
                            <div style={{ padding: 12, background: `${resolved.muted}14`, border: `1px solid ${resolved.muted}33`, borderTop: 'none', display: 'grid', gap: 6 }}>
                              {t.onCourt.map((p: any) => (
                                <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 10, background: `${resolved.text}08`, padding: '6px 10px' }}>
                                  <div style={{ minWidth: 40, height: 40, background: teamColor, color: t.textColor, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 26, fontWeight: 800 }}>{p.jerseyNumber}</div>
                                  <div style={{ fontSize: 28, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.name}</div>
                                  <div style={{ marginLeft: 'auto', fontSize: 20, color: resolved.muted }}>{p.position}</div>
                                </div>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </ScaledStage>
            </div>
          </div>

          <div className="rounded-xl border border-border p-3 space-y-2">
            <div className="text-sm font-semibold text-fg">Leaderboard preview</div>
            <div className="rounded-lg border border-border overflow-hidden" style={{ background: resolved.background, color: resolved.text, padding: 14 }}>
              <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: 10 }}>
                <div>
                  <div style={{ fontSize: 22, fontWeight: 800, textTransform: 'uppercase', letterSpacing: 1 }}>League Table</div>
                  <div style={{ fontSize: 12, color: resolved.muted }}>Metropolitan Volleyball League</div>
                </div>
                <div style={{ height: 6, width: 90, background: resolved.accent }} />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '34px 1fr 34px 34px 34px 44px', gap: 8, padding: '8px 10px', background: resolved.surface, color: resolved.muted, fontSize: 11, fontWeight: 800, textTransform: 'uppercase' }}>
                <div>#</div><div>Team</div><div style={{ textAlign: 'right' }}>P</div><div style={{ textAlign: 'right' }}>W</div><div style={{ textAlign: 'right' }}>L</div><div style={{ textAlign: 'right' }}>Pts</div>
              </div>
              {LEADERBOARD_ROWS.map((r, i) => (
                <div key={r.rank} style={{ display: 'grid', gridTemplateColumns: '34px 1fr 34px 34px 34px 44px', gap: 8, alignItems: 'center', padding: '8px 10px', background: r.rank === 1 ? `${resolved.accent}1f` : i % 2 ? `${resolved.text}08` : 'transparent', borderLeft: r.rank === 1 ? `4px solid ${resolved.accent}` : '4px solid transparent', fontSize: 13 }}>
                  <div style={{ fontWeight: 800, color: resolved.accent }}>{r.rank}</div>
                  <div style={{ fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.name}</div>
                  <div style={{ textAlign: 'right' }}>{r.p}</div>
                  <div style={{ textAlign: 'right' }}>{r.w}</div>
                  <div style={{ textAlign: 'right' }}>{r.l}</div>
                  <div style={{ textAlign: 'right', fontWeight: 800, color: resolved.accent }}>{r.pts}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default CompetitionBrandingEditor;
