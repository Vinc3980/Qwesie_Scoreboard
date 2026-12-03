import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Download, RefreshCw } from 'lucide-react';
import { competitionsApi } from '../services/api.js';
import { categoryLabel } from '@qwesie/shared';
import { PageHeader } from '../components/ui/PageHeader.js';
import { Card, CardHeader, CardTitle } from '../components/ui/Card.js';
import { Button } from '../components/ui/Button.js';
import { Label, Select } from '../components/ui/Input.js';
import { TeamLogo } from '../components/broadcast/TeamLogo.js';

function toCsv(rows: any[]) {
  const head = ['Rank','Team','Division','Category','Played','Won','Lost','SetsFor','SetsAgainst','SetRatio','PointsFor','PointsAgainst','PointRatio','MatchPoints'];
  const lines = rows.map(r => [r.rank, r.teamName, r.divisionName ?? '', r.category ?? '', r.played, r.won, r.lost, r.setsFor, r.setsAgainst, r.setRatio ?? '', r.pointsFor, r.pointsAgainst, r.pointRatio ?? '', r.matchPoints].join(','));
  return [head.join(','), ...lines].join('\n');
}

function normDivisions(data: any[]): Array<{ id: string; name: string; category?: string | null }> {
  return (data || []).map((d: any) => typeof d === 'string' ? { id: d, name: d } : { id: d.id, name: d.name, ...d });
}

const StandingsTable: React.FC<{ rows: any[]; compact: boolean; zones: any[]; emptyMessage?: string; compId?: string }> = ({ rows, compact, zones, emptyMessage, compId }) => {
  const zoneFor = (rank: number) => (zones||[]).find((z:any)=>rank <= z.toRank);
  if (!rows.length) return <div className="text-sm text-fg-subtle py-8 text-center border border-dashed border-border rounded-xl">{emptyMessage || 'No teams enrolled in this division.'} {compId && <Link to="/competitions" className="text-accent underline ml-1">Enroll teams</Link>}</div>;
  const hasPlayed = rows.some((r:any) => (r.played || 0) > 0);
  return <div className="overflow-auto">
    {!hasPlayed && <div className="text-xs text-fg-muted mb-2">No completed matches yet.</div>}
    <table className="w-full text-sm"><thead><tr className="text-left text-fg-muted border-b border-border"><th className="py-2 pr-2">#</th><th className="py-2 pr-2">Team</th><th className="py-2 pr-2">P</th><th className="py-2 pr-2">W</th><th className="py-2 pr-2">L</th>{!compact && <><th className="py-2 pr-2">SF</th><th className="py-2 pr-2">SA</th><th className="py-2 pr-2">SR</th><th className="py-2 pr-2">PF</th><th className="py-2 pr-2">PA</th><th className="py-2 pr-2">PR</th></>}<th className="py-2 pr-2">Pts</th><th className="py-2 pr-2">Form</th></tr></thead><tbody>
    {rows.map((r:any)=>{ const zone=zoneFor(r.rank); return <tr key={r.teamId} className="border-b border-border/60" style={zone?{boxShadow:`inset 3px 0 0 ${zone.color}`}:undefined}><td className="py-2 pr-2 font-semibold">{r.rank}</td><td className="py-2 pr-2"><div className="flex items-center gap-2"><TeamLogo src={r.logoUrl} name={r.teamName} shortName={r.shortName||r.teamName} size={28} color="rgba(255,255,255,0.08)" textColor="#fff" /><span className="font-medium">{r.teamName}</span>{zone && <span className="text-[10px] px-1.5 py-0.5 rounded" style={{background:`${zone.color}22`,color:zone.color}}>{zone.label}</span>}</div></td><td className="py-2 pr-2">{r.played}</td><td className="py-2 pr-2">{r.won}</td><td className="py-2 pr-2">{r.lost}</td>{!compact && <><td className="py-2 pr-2">{r.setsFor}</td><td className="py-2 pr-2">{r.setsAgainst}</td><td className="py-2 pr-2">{r.setRatio==null?'—':r.setRatio.toFixed(3)}</td><td className="py-2 pr-2">{r.pointsFor}</td><td className="py-2 pr-2">{r.pointsAgainst}</td><td className="py-2 pr-2">{r.pointRatio==null?'—':r.pointRatio.toFixed(3)}</td></>}<td className="py-2 pr-2 font-bold">{r.matchPoints}</td><td className="py-2 pr-2"><div className="flex gap-1">{(r.form||[]).map((f:string,i:number)=><span key={i} className={`w-5 h-5 rounded text-[10px] font-bold flex items-center justify-center ${f==='W'?'bg-success-subtle text-success':'bg-danger-subtle text-danger'}`}>{f}</span>)}</div></td></tr>; })}
  </tbody></table></div>;
};

export const LeaderboardPage: React.FC = () => {
  const compsQ = useQuery({ queryKey: ['competitions'], queryFn: competitionsApi.list });
  const [competitionId, setCompetitionId] = useState<string>('');
  const [division, setDivision] = useState<string>('');
  const [provisional, setProvisional] = useState(false);
  const [compact, setCompact] = useState(false);
  const compId = competitionId || (compsQ.data?.[0]?.id ?? '');
  const divisionsQ = useQuery({ queryKey: ['competition-divisions', compId], queryFn: () => competitionsApi.divisions(compId), enabled: !!compId });
  const divisions = useMemo(() => normDivisions(divisionsQ.data || []), [divisionsQ.data]);

  useEffect(() => {
    if (!compId) return;
    if (division === '__ALL__') return;
    if (division && divisions.some(d => d.id === division || d.name === division)) return;
    if (divisions.length > 0) setDivision(divisions[0].id);
    else setDivision('');
  }, [compId, divisions, division]);

  const selectedDiv = divisions.find(d => d.id === division || d.name === division);
  const standingsQ = useQuery({
    queryKey: ['standings', compId, division, provisional],
    queryFn: () => competitionsApi.standings(compId, { divisionId: selectedDiv?.id, division: selectedDiv?.name, provisional }),
    enabled: !!compId && division !== '__ALL__',
    refetchInterval: 30000,
  });

  const allStandingsQ = useQuery({
    queryKey: ['standings-all', compId, provisional, divisions.map(d=>d.id).join(',')],
    queryFn: async () => {
      if (!divisions.length) return [{ division: null, data: await competitionsApi.standings(compId, { provisional }) }];
      return Promise.all(divisions.map(async (d) => ({ division: d, data: await competitionsApi.standings(compId, { divisionId: d.id, division: d.name, provisional }) })));
    },
    enabled: !!compId && division === '__ALL__',
    refetchInterval: 30000,
  });

  const exportCsv = () => {
    const decorate = (rows: any[], divisionName?: string | null, category?: string | null) => rows.map(r => ({ ...r, divisionName: divisionName ?? '', category: category ? categoryLabel(category) : '' }));
    const rows = division === '__ALL__'
      ? (allStandingsQ.data || []).flatMap((g:any)=>decorate(g.data?.rows||[], g.division?.name, g.division?.category ?? g.data?.category))
      : decorate(standingsQ.data?.rows || [], selectedDiv?.name, selectedDiv?.category ?? standingsQ.data?.category);
    const blob = new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `standings-${compId}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };

  const currentData = standingsQ.data;
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="League" title="Leaderboard" description="Standings computed from completed matches." actions={<div className="flex gap-2"><Button variant="outline" onClick={()=>{ standingsQ.refetch(); allStandingsQ.refetch(); }}><RefreshCw className="w-4 h-4"/>Refresh</Button><Button variant="outline" onClick={exportCsv}><Download className="w-4 h-4"/>CSV</Button><Button variant="outline" onClick={()=>window.print()}>PDF</Button></div>} />
      <Card>
        <CardHeader><CardTitle>Standings</CardTitle></CardHeader>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 mb-4">
          <div><Label>Competition</Label><Select value={compId} onChange={e=>{setCompetitionId(e.target.value); setDivision('');}}>{(compsQ.data||[]).map((c:any)=><option key={c.id} value={c.id}>{c.name}{c.category?` · ${categoryLabel(c.category)}`:''}{c.season?` (${c.season})`:''}</option>)}</Select></div>
          <div><Label>Division</Label><Select value={division} onChange={e=>setDivision(e.target.value)}><option value="__ALL__">All divisions</option>{divisions.map((d)=><option key={d.id} value={d.id}>{d.name}{d.category?` (${categoryLabel(d.category)})`:''}</option>)}</Select></div>
          <label className="flex items-end gap-2 text-sm text-fg pb-2"><input type="checkbox" checked={provisional} onChange={e=>setProvisional(e.target.checked)} /> Provisional (include live)</label>
          <label className="flex items-end gap-2 text-sm text-fg pb-2"><input type="checkbox" checked={compact} onChange={e=>setCompact(e.target.checked)} /> Compact</label>
        </div>

        {division !== '__ALL__' && standingsQ.isLoading && <div className="text-sm text-fg-subtle">Loading standings...</div>}
        {division !== '__ALL__' && !standingsQ.isLoading && (
          <StandingsTable rows={currentData?.rows||[]} compact={compact} zones={currentData?.qualificationZones||[]} compId={compId} emptyMessage={selectedDiv ? `No teams enrolled in ${selectedDiv.name}.` : 'No teams enrolled in this division.'} />
        )}

        {division === '__ALL__' && allStandingsQ.isLoading && <div className="text-sm text-fg-subtle">Loading standings...</div>}
        {division === '__ALL__' && !allStandingsQ.isLoading && (allStandingsQ.data || []).map((g:any, idx:number) => (
          <div key={g.division?.id || idx} className="mb-6">
            <div className="text-sm font-semibold text-fg mb-2">{g.division?.name || 'All teams'}{(g.division?.category || g.data?.category) ? <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-surface-alt text-fg-muted align-middle">{categoryLabel(g.division?.category || g.data?.category)}</span> : null}</div>
            <StandingsTable rows={g.data?.rows||[]} compact={compact} zones={g.data?.qualificationZones||[]} compId={compId} emptyMessage={g.division ? `No teams enrolled in ${g.division.name}.` : 'No teams enrolled.'} />
          </div>
        ))}
      </Card>
    </div>
  );
};