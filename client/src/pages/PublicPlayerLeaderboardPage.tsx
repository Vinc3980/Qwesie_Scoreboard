import React, { useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { publicApi } from '../services/api.js';
import { categoryLabel } from '@qwesie/shared';
import { exportLeaderboard } from '../utils/leaderboardExport.js';

const CATS: Array<{ id: string; label: string }> = [
  { id: 'performanceIndex', label: 'Top 10 Performers' },
  { id: 'points', label: 'Top Scorers' },
  { id: 'kills', label: 'Kills' },
  { id: 'aces', label: 'Aces' },
  { id: 'blocks', label: 'Blocks' },
  { id: 'digs', label: 'Digs' },
  { id: 'assists', label: 'Assists' },
  { id: 'attackErrors', label: 'Attack Errors' },
  { id: 'pointsPerSet', label: 'Points / Set' },
  { id: 'killEfficiency', label: 'Kill Efficiency' },
];

const POSITIONS = ['', 'OH', 'MB', 'S', 'OPP', 'L'];

export const PublicPlayerLeaderboardPage: React.FC = () => {
  const { competitionId = '' } = useParams();
  const [sp, setSp] = useSearchParams();
  const embed = sp.get('embed') === '1';
  const [division, setDivision] = useState(sp.get('division') || '');
  const [position, setPosition] = useState(sp.get('position') || '');
  const category = sp.get('category') || 'performanceIndex';
  const themeId = sp.get('theme') || '';
  const compQ = useQuery({ queryKey: ['pub-comp', competitionId], queryFn: () => publicApi.competition(competitionId), enabled: !!competitionId });
  const divQ = useQuery({ queryKey: ['pub-div', competitionId], queryFn: () => publicApi.divisions(competitionId), enabled: !!competitionId });
  const themeQ = useQuery({ queryKey: ['pub-lb-theme', themeId, competitionId], queryFn: () => themeId ? publicApi.leaderboardTheme(themeId) : publicApi.resolveLeaderboardTheme({ competitionId }), enabled: !!competitionId });
  const divisions = (divQ.data || []).map((d: any) => typeof d === 'string' ? { id: d, name: d } : d);
  const selectedDiv = divisions.find((d: any) => d.id === division || d.name === division);
  const lbQ = useQuery({
    queryKey: ['pub-player-lb', competitionId, category, division, position],
    queryFn: () => publicApi.playerLeaderboard(competitionId, {
      category,
      division: selectedDiv?.name || undefined,
      divisionId: selectedDiv?.id || undefined,
      position: position || undefined,
      limit: 10,
    }),
    enabled: !!competitionId,
    refetchInterval: 30000,
  });
  const rows = (lbQ.data?.rows || []) as any[];
  const title = CATS.find(c => c.id === category)?.label || 'Player Leaders';
  const tcfg = themeQ.data?.config;
  const bg = tcfg?.colors?.background || '#0b1220';
  const text = tcfg?.colors?.text || '#ffffff';
  const muted = tcfg?.colors?.mutedText || 'rgba(255,255,255,0.6)';
  const accent = tcfg?.colors?.accent || '#f59e0b';
  const coverage = lbQ.data?.coverage;
  const formula = (lbQ.data?.formula || []) as Array<{ label: string; weight: number; sign: number }>;
  const formulaText = formula.map(t => `${t.sign < 0 ? '−' : '+'} ${t.label} × ${t.weight}`).join('  ');

  const setCat = (c: string) => { sp.set('category', c); setSp(sp, { replace: true }); };
  const setDiv = (v: string) => { setDivision(v); if (v) sp.set('division', v); else sp.delete('division'); setSp(sp, { replace: true }); };
  const setPos = (v: string) => { setPosition(v); if (v) sp.set('position', v); else sp.delete('position'); setSp(sp, { replace: true }); };

  const exportOpts = useMemo(() => ({
    title: title,
    subtitle: [compQ.data?.name, selectedDiv?.name, position || null].filter(Boolean).join(' • '),
    rows,
    theme: tcfg || null,
    formula: category === 'performanceIndex' ? formulaText : null,
    coverage: coverage?.pct != null ? `Data coverage ${coverage.pct}%` : null,
    columns: category === 'performanceIndex'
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
  }), [title, compQ.data, selectedDiv, position, rows, tcfg, category, formulaText, coverage]);

  return (
    <div className={embed ? 'p-3' : 'min-h-screen p-4 md:p-8'} style={{ background: bg, color: text }}>
      <div className={embed ? '' : 'max-w-5xl mx-auto'}>
        {!embed && <div className="mb-6 flex items-start justify-between gap-4"><div><div className="text-sm text-white/60 uppercase tracking-wider">Player Leaderboard</div><h1 className="text-3xl font-bold">{compQ.data?.name || 'Competition'}</h1><div className="text-white/60">{[compQ.data?.category ? categoryLabel(compQ.data.category) : '', compQ.data?.ageGroup || ''].filter(Boolean).join(' · ')}</div><div className="text-white/60">{title}</div></div>
          <div className="flex flex-wrap gap-2">
            <button className="px-3 py-1.5 rounded border border-white/20 bg-white/5 text-sm text-white/80" onClick={() => void exportLeaderboard('png', `${category}.png`, exportOpts)}>PNG</button>
            <button className="px-3 py-1.5 rounded border border-white/20 bg-white/5 text-sm text-white/80" onClick={() => void exportLeaderboard('pdf', `${category}.pdf`, exportOpts)}>PDF</button>
            <button className="px-3 py-1.5 rounded border border-white/20 bg-white/5 text-sm text-white/80" onClick={() => void exportLeaderboard('csv', `${category}.csv`, exportOpts)}>CSV</button>
          </div>
        </div>}
        <div className="flex flex-wrap gap-2 mb-4">
          {CATS.map(c => <button key={c.id} onClick={() => setCat(c.id)} className={`px-3 py-1.5 rounded text-sm border ${category === c.id ? 'bg-amber-500/20 border-amber-400 text-amber-200' : 'bg-white/5 border-white/15 text-white/80'}`}>{c.label}</button>)}
          <select className="bg-white/10 border border-white/20 rounded px-3 py-2 text-sm" value={division} onChange={e => setDiv(e.target.value)}><option value="">All divisions</option>{divisions.map((d: any) => <option key={d.id} value={d.id}>{d.name}{d.category ? ` (${categoryLabel(d.category)})` : ''}</option>)}</select>
          <select className="bg-white/10 border border-white/20 rounded px-3 py-2 text-sm" value={position} onChange={e => setPos(e.target.value)}>{POSITIONS.map(p => <option key={p || 'all'} value={p}>{p || 'All positions'}</option>)}</select>
        </div>
        {coverage?.low && <div className="mb-3 rounded border border-amber-400/40 bg-amber-400/10 text-amber-200 text-xs px-3 py-2">Low data coverage — {coverage.pct ?? 0}% of scoring events have a player attributed.</div>}
        <div className="overflow-auto bg-white/5 rounded-xl border border-white/10">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-white/60 border-b border-white/10"><th className="p-3">#</th><th className="p-3">Player</th><th className="p-3">Team</th><th className="p-3">Pos</th>{category === 'performanceIndex' ? <><th className="p-3 text-right">Index</th><th className="p-3 text-right">/Set</th><th className="p-3 text-right">MP</th><th className="p-3 text-right">Trend</th></> : <><th className="p-3">MP</th><th className="p-3">Value</th><th className="p-3 text-right">/Set</th></>}</tr></thead>
            <tbody>{rows.map((r: any) => (
              <tr key={r.playerId} className="border-b border-white/5">
                <td className="p-3 font-semibold">{r.rank}</td>
                <td className="p-3"><div className="flex items-center gap-2">{r.photoUrl ? <img src={r.photoUrl} alt="" className="w-8 h-8 rounded object-cover" /> : <div className="w-8 h-8 rounded bg-white/10 flex items-center justify-center text-xs">{String(r.name || '?').slice(0, 1)}</div>}<span>{r.name}</span></div></td>
                <td className="p-3 text-white/80">{r.teamShortName || r.teamName}</td>
                <td className="p-3 text-white/60">{r.position || '—'}</td>
                {category === 'performanceIndex' ? <>
                  <td className="p-3 text-right font-bold" style={{ color: accent }}>{Number(r.index || 0).toFixed(2)}</td>
                  <td className="p-3 text-right font-semibold">{Number(r.indexPerSet || 0).toFixed(2)}</td>
                  <td className="p-3 text-right">{r.matchesPlayed ?? 0}</td>
                  <td className="p-3 text-right font-bold" style={{ color: r.trendDirection === 'up' ? '#34d399' : r.trendDirection === 'down' ? '#f87171' : muted }}>{r.trendDirection === 'up' ? '▲' : r.trendDirection === 'down' ? '▼' : r.trendDirection === 'flat' ? '■' : '—'}</td>
                </> : <>
                  <td className="p-3">{r.matchesPlayed}</td>
                  <td className="p-3 font-bold" style={{ color: accent }}>{Number(r.value || 0).toFixed(category === 'killEfficiency' ? 3 : 2)}</td>
                  <td className="p-3 text-right">{Number(r.perSet || 0).toFixed(2)}</td>
                </>}
              </tr>
            ))}</tbody>
          </table>
        </div>
        {category === 'performanceIndex' && formulaText && <div className="text-xs text-white/50 mt-3">Index = {formulaText}. Ranked by index per set played above the minimum threshold.</div>}
        <div className="text-xs text-white/40 mt-4">Auto-refreshes every 30s. {coverage?.pct != null ? `Data coverage: ${coverage.pct}% (${coverage.attributed}/${coverage.total}).` : ''} {lbQ.data?.generatedAt ? `Updated ${new Date(lbQ.data.generatedAt).toLocaleTimeString()}` : ''}</div>
        {!embed && <div className="text-xs text-white/40 mt-2">Embed: <code className="bg-white/10 px-1 rounded">{`/p/${competitionId}/leaderboard/players?embed=1&category=${category}`}</code></div>}
      </div>
    </div>
  );
};
