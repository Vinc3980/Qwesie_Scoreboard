import React, { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { competitionsApi, leaderboardApi } from '../services/api.js';
import { categoryLabel } from '@qwesie/shared';
import { PageHeader } from '../components/ui/PageHeader.js';
import { Card, CardHeader, CardTitle } from '../components/ui/Card.js';
import { Select, Label, Input } from '../components/ui/Input.js';
import { Button } from '../components/ui/Button.js';
import { exportLeaderboard } from '../utils/leaderboardExport.js';
import { useNotification } from '../contexts/NotificationContext.js';

const CATS = [
  { id: 'standings', label: 'Standings' },
  { id: 'performanceIndex', label: 'Top 10 Performers' },
  { id: 'points', label: 'Top Scorers' },
  { id: 'aces', label: 'Aces' },
  { id: 'blocks', label: 'Blocks' },
  { id: 'kills', label: 'Kills' },
  { id: 'digs', label: 'Digs' },
  { id: 'assists', label: 'Assists' },
  { id: 'attackErrors', label: 'Attack Errors' },
  { id: 'pointsPerSet', label: 'Points / Set' },
  { id: 'killEfficiency', label: 'Kill Efficiency' },
  { id: 'all', label: 'All' },
] as const;

const POSITIONS = [
  { id: '', label: 'All positions' },
  { id: 'OH', label: 'Outside hitter (OH)' },
  { id: 'MB', label: 'Middle blocker (MB)' },
  { id: 'S', label: 'Setter (S)' },
  { id: 'OPP', label: 'Opposite (OPP)' },
  { id: 'L', label: 'Libero (L)' },
];

const WEIGHT_FIELDS: Array<{ key: string; label: string; negative?: boolean }> = [
  { key: 'kills', label: 'Kills' },
  { key: 'aces', label: 'Aces' },
  { key: 'blocks', label: 'Blocks' },
  { key: 'digs', label: 'Digs' },
  { key: 'assists', label: 'Assists' },
  { key: 'attackErrors', label: 'Attack errors', negative: true },
  { key: 'serveErrors', label: 'Serve errors', negative: true },
  { key: 'receptionErrors', label: 'Reception errors', negative: true },
];

const PRESETS = [
  { id: 'balanced', label: 'Balanced' },
  { id: 'attacker', label: 'Attacker-focused' },
  { id: 'defensive', label: 'Defensive' },
];

const num = (v: any, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };

export const LeaderboardHubPage: React.FC = () => {
  const qc = useQueryClient();
  const notify = useNotification();
  const compsQ = useQuery({ queryKey: ['competitions'], queryFn: competitionsApi.list });
  const [competitionId, setCompetitionId] = useState('');
  const [tab, setTab] = useState<string>('standings');
  const [division, setDivision] = useState('');
  const [position, setPosition] = useState('');
  const [topN, setTopN] = useState(10);
  const compId = competitionId || (compsQ.data?.[0]?.id ?? '');
  const divisionsQ = useQuery({ queryKey: ['competition-divisions', compId], queryFn: () => competitionsApi.divisions(compId), enabled: !!compId });
  const divisions = (divisionsQ.data || []).map((d: any) => typeof d === 'string' ? { id: d, name: d } : d);
  const selectedDiv = divisions.find((d: any) => d.id === division || d.name === division);
  const isPlayerTab = tab !== 'standings' && tab !== 'all';

  const standingsQ = useQuery({ queryKey: ['standings', compId, division], queryFn: () => competitionsApi.standings(compId, { divisionId: selectedDiv?.id, division: selectedDiv?.name }), enabled: !!compId && (tab === 'standings' || tab === 'all') });
  const playerQ = useQuery({
    queryKey: ['player-lb', compId, tab, division, position, topN],
    queryFn: () => leaderboardApi.playerLeaderboard(compId, {
      category: tab,
      division: selectedDiv?.name || undefined,
      divisionId: selectedDiv?.id || undefined,
      position: position || undefined,
      limit: topN,
    }),
    enabled: !!compId && isPlayerTab,
  });
  const combinedQ = useQuery({ queryKey: ['combined-lb', compId, division], queryFn: () => leaderboardApi.combined(compId, { divisionId: selectedDiv?.id, division: selectedDiv?.name }), enabled: !!compId && tab === 'all' });
  const configQ = useQuery({ queryKey: ['perf-config', compId], queryFn: () => leaderboardApi.performanceConfig(compId), enabled: !!compId });

  const [preset, setPreset] = useState('balanced');
  const [weights, setWeights] = useState<Record<string, any>>({});
  const [minMatches, setMinMatches] = useState('1');
  const [minSets, setMinSets] = useState('1');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const cfg = configQ.data?.config;
    if (!cfg) return;
    setPreset(cfg.preset || 'balanced');
    setWeights({ ...(cfg.weights || {}) });
    setMinMatches(String(cfg.minMatches ?? 1));
    setMinSets(String(cfg.minSets ?? 1));
  }, [configQ.data]);

  const applyPreset = (id: string) => {
    setPreset(id);
    const w = configQ.data?.presets?.[id];
    if (w) setWeights({ ...w });
  };

  const saveConfig = async () => {
    if (!compId) return;
    setSaving(true);
    try {
      await leaderboardApi.savePerformanceConfig(compId, {
        preset,
        weights: Object.fromEntries(WEIGHT_FIELDS.map(f => [f.key, num(weights[f.key])])),
        minMatches: num(minMatches, 1),
        minSets: num(minSets, 1),
      });
      await qc.invalidateQueries({ queryKey: ['perf-config', compId] });
      await qc.invalidateQueries({ queryKey: ['player-lb', compId, tab] });
      notify.success('Performance index updated');
    } catch (e: any) {
      notify.error(e?.message || 'Failed to save performance index');
    } finally { setSaving(false); }
  };

  const rows = (playerQ.data?.rows || []) as any[];
  const coverage = playerQ.data?.coverage;
  const formula = (playerQ.data?.formula || configQ.data?.formula || []) as Array<{ label: string; weight: number; sign: number }>;
  const formulaText = formula.map(t => `${t.sign < 0 ? '−' : '+'} ${t.label} × ${t.weight}`).join('  ');

  const exportOpts = useMemo(() => ({
    title: tab === 'performanceIndex' ? 'Top 10 Performers' : (CATS.find(c => c.id === tab)?.label || tab),
    subtitle: [compsQ.data?.find((c: any) => c.id === compId)?.name, selectedDiv?.name, position || null].filter(Boolean).join(' • '),
    rows,
    theme: null,
    formula: tab === 'performanceIndex' ? formulaText : null,
    coverage: coverage?.pct != null ? `Data coverage ${coverage.pct}%` : null,
    columns: tab === 'performanceIndex'
      ? [
          { key: 'rank', label: '#' },
          { key: 'name', label: 'Player' },
          { key: 'teamName', label: 'Team' },
          { key: 'position', label: 'Pos' },
          { key: 'index', label: 'Index', digits: 2 },
          { key: 'indexPerSet', label: 'Index/Set', digits: 2 },
          { key: 'matchesPlayed', label: 'MP' },
          { key: 'trend', label: 'Trend', digits: 2 },
        ]
      : [
          { key: 'rank', label: '#' },
          { key: 'name', label: 'Player' },
          { key: 'teamName', label: 'Team' },
          { key: 'position', label: 'Pos' },
          { key: 'matchesPlayed', label: 'MP' },
          { key: 'value', label: 'Value', digits: 2 },
        ],
  }), [rows, tab, compId, compsQ.data, selectedDiv, position, formulaText, coverage]);

  const doExport = async (kind: 'png' | 'pdf' | 'csv') => {
    if (tab === 'standings' || tab === 'all') {
      const srows = standingsQ.data?.rows || [];
      await exportLeaderboard(kind, `standings.${kind}`, {
        title: 'Standings',
        subtitle: compsQ.data?.find((c: any) => c.id === compId)?.name || null,
        rows: srows.map((r: any) => ({ ...r, name: r.teamName })),
        columns: [
          { key: 'rank', label: '#' },
          { key: 'teamName', label: 'Team' },
          { key: 'played', label: 'P' },
          { key: 'won', label: 'W' },
          { key: 'lost', label: 'L' },
          { key: 'matchPoints', label: 'PTS' },
        ],
      });
      return;
    }
    await exportLeaderboard(kind, `${tab}.${kind}`, exportOpts);
  };

  const publicBase = `/p/${compId}`;

  return <div className="space-y-6">
    <PageHeader eyebrow="League" title="Leaderboard Hub" description="Standings and player leaderboards in one place." actions={<div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => void doExport('csv')}>CSV</Button><Button size="sm" variant="outline" onClick={() => void doExport('png')}>PNG</Button><Button size="sm" variant="outline" onClick={() => void doExport('pdf')}>PDF</Button></div>} />
    <Card>
      <div className="grid grid-cols-1 md:grid-cols-5 gap-3 mb-4">
        <div><Label>Competition</Label><Select aria-label="Competition" value={compId} onChange={e => { setCompetitionId(e.target.value); setDivision(''); }}>{(compsQ.data || []).map((c: any) => <option key={c.id} value={c.id}>{c.name}{c.category ? ` · ${categoryLabel(c.category)}` : ''}</option>)}</Select></div>
        <div><Label>Division</Label><Select aria-label="Division" value={division} onChange={e => setDivision(e.target.value)}><option value="">All</option>{divisions.map((d: any) => <option key={d.id} value={d.id}>{d.name}{d.category ? ` (${categoryLabel(d.category)})` : ''}</option>)}</Select></div>
        <div><Label>Position</Label><Select aria-label="Position" value={position} onChange={e => setPosition(e.target.value)}>{POSITIONS.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}</Select></div>
        <div><Label>Board size</Label><div className="flex gap-2"><Select aria-label="Board size" value={String(topN)} onChange={e => setTopN(Number(e.target.value))}><option value="10">Top 10</option><option value="5">Top 5</option><option value="20">Top 20</option><option value="50">Top 50</option></Select>{isPlayerTab && topN !== 10 && <Button size="sm" variant="outline" onClick={() => setTopN(10)}>Top 10</Button>}</div></div>
        <div><Label>Public/Embed links</Label><div className="text-xs text-fg-muted space-y-1"><div><a className="underline" href={`${publicBase}/leaderboard/players`} target="_blank" rel="noreferrer">Players</a> · <a className="underline" href={`${publicBase}/leaderboard/players?category=performanceIndex`} target="_blank" rel="noreferrer">Top 10</a></div><div>Embed: <code>{`${publicBase}/leaderboard/players?category=performanceIndex&embed=1`}</code></div></div></div>
      </div>
      <div className="flex flex-wrap gap-2 mb-4">{CATS.map(c => <Button key={c.id} size="sm" variant={tab === c.id ? 'primary' : 'outline'} onClick={() => setTab(c.id)}>{c.label}</Button>)}</div>

      {tab === 'standings' && <div className="overflow-auto"><table className="w-full text-sm"><thead><tr className="text-left text-fg-muted border-b border-border"><th className="py-2 pr-2">#</th><th className="py-2 pr-2">Team</th><th className="py-2 pr-2">P</th><th className="py-2 pr-2">W</th><th className="py-2 pr-2">L</th><th className="py-2 pr-2">Pts</th></tr></thead><tbody>{(standingsQ.data?.rows || []).map((r: any) => <tr key={r.teamId} className="border-b border-border/60"><td className="py-2 pr-2">{r.rank}</td><td className="py-2 pr-2 font-medium">{r.teamName}</td><td className="py-2 pr-2">{r.played}</td><td className="py-2 pr-2">{r.won}</td><td className="py-2 pr-2">{r.lost}</td><td className="py-2 pr-2 font-bold">{r.matchPoints}</td></tr>)}</tbody></table></div>}

      {isPlayerTab && <div>
        {coverage?.low && <div className="mb-3 text-xs rounded border border-warning/40 bg-warning-subtle text-warning px-3 py-2">Low data coverage: {coverage.pct ?? 0}% of scoring events have a player attributed. Rankings may be incomplete until attribution is finished.</div>}
        <div className="overflow-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-fg-muted border-b border-border"><th className="py-2 pr-2">#</th><th className="py-2 pr-2">Player</th><th className="py-2 pr-2">Team</th><th className="py-2 pr-2">Pos</th>{tab === 'performanceIndex' ? <><th className="py-2 pr-2 text-right">Index</th><th className="py-2 pr-2 text-right">/Set</th><th className="py-2 pr-2 text-right">Sets</th><th className="py-2 pr-2 text-right">Trend</th></> : <><th className="py-2 pr-2">MP</th><th className="py-2 pr-2">Value</th><th className="py-2 pr-2 text-right">/Set</th></>}</tr></thead>
            <tbody>{rows.map((r: any, i: number) => (
              <tr key={r.playerId || i} className="border-b border-border/60">
                <td className="py-2 pr-2 font-semibold">{r.rank}</td>
                <td className="py-2 pr-2"><div className="flex items-center gap-2">{r.photoUrl ? <img src={r.photoUrl} alt="" className="w-8 h-8 rounded object-cover" /> : <div className="w-8 h-8 rounded bg-surface-sunken flex items-center justify-center text-xs font-bold">{String(r.name || '?').slice(0, 1)}</div>}<span className="font-medium">{r.name}</span></div></td>
                <td className="py-2 pr-2">{r.teamShortName || r.teamName}{r.teamChanged ? <span className="ml-1 text-[10px] text-fg-muted" title="Played for more than one team">*</span> : null}</td>
                <td className="py-2 pr-2 text-fg-muted">{r.position || '—'}</td>
                {tab === 'performanceIndex' ? <>
                  <td className="py-2 pr-2 text-right font-bold text-accent">{(r.index ?? 0).toFixed(2)}</td>
                  <td className="py-2 pr-2 text-right font-semibold">{(r.indexPerSet ?? 0).toFixed(2)}</td>
                  <td className="py-2 pr-2 text-right">{r.setsPlayed ?? 0}</td>
                  <td className={`py-2 pr-2 text-right font-bold ${r.trendDirection === 'up' ? 'text-success' : r.trendDirection === 'down' ? 'text-danger' : 'text-fg-muted'}`} title={r.trend != null ? `${r.trend > 0 ? '+' : ''}${r.trend} vs previous round` : 'No previous round'}>{r.trendDirection === 'up' ? '▲' : r.trendDirection === 'down' ? '▼' : r.trendDirection === 'flat' ? '■' : '—'}</td>
                </> : <>
                  <td className="py-2 pr-2">{r.matchesPlayed}</td>
                  <td className="py-2 pr-2 font-bold">{Number(r.value || 0).toFixed(tab === 'killEfficiency' ? 3 : 1)}</td>
                  <td className="py-2 pr-2 text-right">{Number(r.perSet || 0).toFixed(2)}</td>
                </>}
              </tr>
            ))}</tbody>
          </table>
        </div>
        {!rows.length && <div className="text-sm text-fg-muted mt-3">No player data for this filter yet.</div>}
        {coverage && <div className="text-xs text-fg-muted mt-2">Data coverage: {coverage.pct ?? 'n/a'}% ({coverage.attributed}/{coverage.total} scoring events attributed){coverage.low ? ' — LOW' : ''}</div>}
      </div>}

      {tab === 'all' && <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div><CardHeader><CardTitle>Standings</CardTitle></CardHeader><div className="space-y-1">{(combinedQ.data?.standings?.rows || []).slice(0, 8).map((r: any) => <div key={r.teamId} className="flex justify-between text-sm py-1 border-b border-border/50"><span>{r.rank}. {r.teamName}</span><span className="font-bold">{r.matchPoints}</span></div>)}</div></div>
        <div className="grid grid-cols-2 gap-3">{['performanceIndex', 'points', 'aces', 'blocks'].map(c => <div key={c} className="border border-border rounded-lg p-2"><div className="text-xs font-bold text-fg-muted mb-1 uppercase">{CATS.find(x => x.id === c)?.label || c}</div>{(c === 'performanceIndex' ? rows : (combinedQ.data?.leaders?.[c]?.rows || [])).slice(0, 3).map((r: any) => <div key={r.playerId} className="text-xs flex justify-between"><span className="truncate">{r.rank}. {r.name}</span><span className="font-semibold ml-2">{c === 'performanceIndex' ? Number(r.indexPerSet || 0).toFixed(2) : Math.round(r.value || 0)}</span></div>)}</div>)}</div>
      </div>}
    </Card>

    {tab === 'performanceIndex' && <Card>
      <CardHeader><CardTitle>Performance index weights</CardTitle></CardHeader>
      <div className="grid grid-cols-1 md:grid-cols-4 gap-3 mb-4">
        <div><Label>Preset</Label><Select value={preset} onChange={e => applyPreset(e.target.value)}>{PRESETS.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}<option value="custom">Custom</option></Select></div>
        <div><Label>Minimum matches</Label><Input type="number" min={1} value={minMatches} onChange={e => setMinMatches(e.target.value)} /></div>
        <div><Label>Minimum sets</Label><Input type="number" min={0} value={minSets} onChange={e => setMinSets(e.target.value)} /></div>
        <div className="flex items-end"><Button onClick={() => void saveConfig()} disabled={saving || !compId}>{saving ? 'Saving…' : 'Save weights'}</Button></div>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {WEIGHT_FIELDS.map(f => <div key={f.key}><Label>{f.negative ? '− ' : ''}{f.label} ×</Label><Input type="number" step="0.05" min={0} value={weights[f.key] ?? ''} onChange={e => { setPreset('custom'); setWeights(w => ({ ...w, [f.key]: e.target.value })); }} /></div>)}
      </div>
      <details className="mt-4 text-sm">
        <summary className="cursor-pointer font-semibold text-accent">How is this calculated?</summary>
        <div className="mt-2 text-fg-muted space-y-2">
          <p>Each player earns points for recorded actions: kills, aces, blocks, digs and assists. Recorded attack, serve and reception errors subtract from the total. Only stats that exist for the competition are applied.</p>
          <p className="font-mono text-xs bg-surface-sunken rounded p-2">Index = {formulaText || 'Kills × 1 + Aces × 1.5 + Blocks × 1.5 + Digs × 0.3 + Assists × 0.4 − Attack errors × 1 − Serve errors × 0.5 − Reception errors × 0.5'}</p>
          <p>The board ranks players by <strong>index per set played</strong>, above the minimum matches/sets thresholds. Ties share the same rank.</p>
          <p>Trend compares the latest round’s per-set index with the previous round. Data coverage is the share of scoring events that have a player attributed.</p>
        </div>
      </details>
    </Card>}
  </div>;
};
