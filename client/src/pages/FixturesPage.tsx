import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { List, LayoutGrid, Clock, Plus, Trash2, ArrowLeft, ArrowRight, CheckCircle2, AlertTriangle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { competitionsApi, venuesApi, courtsApi } from '../services/api.js';
import { PageHeader } from '../components/ui/PageHeader.js';
import { Card, CardHeader, CardTitle } from '../components/ui/Card.js';
import { Button } from '../components/ui/Button.js';
import { Select, Label, Input } from '../components/ui/Input.js';
import { useNotification } from '../contexts/NotificationContext.js';

function isoDay(d: Date) { return d.toISOString().slice(0, 10); }
function rangeFor(preset: string) {
  const now = new Date(); const start = new Date(now); start.setHours(0, 0, 0, 0); const end = new Date(start);
  if (preset === 'today') { end.setDate(end.getDate() + 1); return { from: start.toISOString(), to: end.toISOString() }; }
  if (preset === 'tomorrow') { start.setDate(start.getDate() + 1); end.setDate(end.getDate() + 2); return { from: start.toISOString(), to: end.toISOString() }; }
  if (preset === 'week') { const day = (start.getDay() + 6) % 7; start.setDate(start.getDate() - day); end.setTime(start.getTime()); end.setDate(end.getDate() + 7); return { from: start.toISOString(), to: end.toISOString() }; }
  return {};
}
const WEEKDAYS = [{ v: 1, l: 'Mon' }, { v: 2, l: 'Tue' }, { v: 3, l: 'Wed' }, { v: 4, l: 'Thu' }, { v: 5, l: 'Fri' }, { v: 6, l: 'Sat' }, { v: 0, l: 'Sun' }];
const STAGES = ['LEAGUE', 'GROUP', 'PLAYOFF', 'FINAL', 'FRIENDLY'];
const CATEGORIES = ['MEN', 'WOMEN', 'MIXED'];
const uuid = () => (globalThis.crypto?.randomUUID?.() || `id-${Date.now()}-${Math.random().toString(16).slice(2)}`);

type GenState = {
  step: number;
  competitionId: string;
  divisionId: string;
  stage: string;
  format: 'single' | 'double';
  selectedTeamIds: string[];
  seeding: 'enrolled' | 'random' | 'rank';
  startDate: string;
  endDate: string;
  weekdays: number[];
  timeSlots: string[];
  newTime: string;
  matchDurationMinutes: number;
  restMinutes: number;
  courtIds: string[];
  maxMatchesPerCourtPerDay: string;
  blackoutDates: string[];
  newBlackout: string;
  minRestDaysPerTeam: number;
  preventSameTeamTwiceInDay: boolean;
  seed: string;
  idempotencyToken: string;
};

const defaultGen = (competitionId = ''): GenState => ({
  step: 1, competitionId, divisionId: '', stage: 'LEAGUE', format: 'single', selectedTeamIds: [], seeding: 'enrolled',
  startDate: '', endDate: '', weekdays: [1,2,3,4,5,6,0], timeSlots: ['18:00'], newTime: '19:30',
  matchDurationMinutes: 90, restMinutes: 0, courtIds: [], maxMatchesPerCourtPerDay: '', blackoutDates: [], newBlackout: '',
  minRestDaysPerTeam: 0, preventSameTeamTwiceInDay: true, seed: '', idempotencyToken: uuid(),
});

export const FixturesPage: React.FC = () => {
  const notify = useNotification();
  const qc = useQueryClient();
  const compsQ = useQuery({ queryKey: ['competitions'], queryFn: competitionsApi.list });
  const venuesQ = useQuery({ queryKey: ['venues'], queryFn: venuesApi.list });
  const courtsQ = useQuery({ queryKey: ['courts'], queryFn: courtsApi.list });
  const [competitionId, setCompetitionId] = useState('');
  const [division, setDivision] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [courtFilter, setCourtFilter] = useState('');
  const [preset, setPreset] = useState('today');
  const [from, setFrom] = useState(''); const [to, setTo] = useState('');
  const [view, setView] = useState<'list' | 'timeline' | 'court'>('list');
  const [genOpen, setGenOpen] = useState(false);
  const [gen, setGen] = useState<GenState>(() => defaultGen());
  const [preview, setPreview] = useState<any[]>([]);
  const [conflicts, setConflicts] = useState<any[]>([]);
  const [unmet, setUnmet] = useState<string[]>([]);

  const compId = competitionId || (compsQ.data?.[0]?.id ?? '');
  const divisionsQ = useQuery({ queryKey: ['competition-divisions', compId], queryFn: () => competitionsApi.divisions(compId), enabled: !!compId });
  const enrollmentsQ = useQuery({ queryKey: ['competition-enrollments', compId, gen.divisionId], queryFn: () => competitionsApi.listEnrollments(compId, gen.divisionId ? { divisionId: gen.divisionId } : {}), enabled: !!compId && genOpen });
  const divisions = (divisionsQ.data || []).map((d: any) => typeof d === 'string' ? { id: d, name: d } : d);
  const selectedDivision = divisions.find((d: any) => d.id === gen.divisionId);
  const allCourts = (courtsQ.data || []).filter((c: any) => c.active !== false);
  const venues = venuesQ.data || [];

  const r = preset === 'custom' ? { from: from ? new Date(from).toISOString() : undefined, to: to ? new Date(to + 'T23:59:59').toISOString() : undefined } : rangeFor(preset);
  const fixturesQ = useQuery({ queryKey: ['fixtures', compId, division, status, courtFilter, category, preset, from, to], queryFn: () => competitionsApi.fixtures(compId, { division: division || undefined, status: status || undefined, court: courtFilter || undefined, category: category || undefined, ...r }), enabled: !!compId, refetchInterval: 30000 });
  const items = fixturesQ.data?.items || [];
  const groups = useMemo(() => {
    const m = new Map<string, any[]>();
    for (const it of items) { const k = it.scheduledAt ? isoDay(new Date(it.scheduledAt)) : 'Unscheduled'; if (!m.has(k)) m.set(k, []); m.get(k)!.push(it); }
    return Array.from(m.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [items]);
  const courtsInItems = useMemo(() => Array.from(new Set(items.map((i: any) => String(i.court || 'Unassigned')))) as string[], [items]);
  const badge = (s: string) => s === 'LIVE' ? 'bg-live/15 text-live' : (s === 'COMPLETED' || s === 'FINISHED') ? 'bg-success-subtle text-success' : s === 'CANCELLED' ? 'bg-danger-subtle text-danger' : 'bg-surface-alt text-fg-muted';
  const score = (m: any) => (m.status === 'COMPLETED' || m.status === 'LIVE' || m.status === 'BETWEEN_SETS' || m.status === 'PAUSED') ? `${m.setsWonHome}-${m.setsWonAway}` : 'vs';

  const enrolledTeams = useMemo(() => (enrollmentsQ.data || []).map((e: any) => e.team || e).filter(Boolean), [enrollmentsQ.data]);
  React.useEffect(() => { if (genOpen && gen.competitionId !== compId) setGen(g => ({ ...defaultGen(compId), competitionId: compId })); }, [compId, genOpen]);
  React.useEffect(() => {
    if (!genOpen) return;
    if (gen.selectedTeamIds.length === 0 && enrolledTeams.length) setGen(g => ({ ...g, selectedTeamIds: enrolledTeams.map((t: any) => t.id) }));
  }, [enrolledTeams, genOpen]);

  const setG = (patch: Partial<GenState>) => setGen(g => ({ ...g, ...patch }));
  const toggleArray = (arr: any[], val: any) => arr.includes(val) ? arr.filter(x => x !== val) : [...arr, val];

  const previewMut = useMutation({
    mutationFn: async () => {
      const body: any = {
        divisionId: gen.divisionId || undefined,
        teamIds: gen.selectedTeamIds,
        startDate: gen.startDate || undefined,
        endDate: gen.endDate || undefined,
        weekdays: gen.weekdays,
        timeSlots: gen.timeSlots,
        courtIds: gen.courtIds,
        matchDurationMinutes: gen.matchDurationMinutes,
        restMinutes: gen.restMinutes,
        maxMatchesPerCourtPerDay: gen.maxMatchesPerCourtPerDay ? Number(gen.maxMatchesPerCourtPerDay) : undefined,
        blackoutDates: gen.blackoutDates,
        minRestDaysPerTeam: gen.minRestDaysPerTeam,
        preventSameTeamTwiceInDay: gen.preventSameTeamTwiceInDay,
        doubleRoundRobin: gen.format === 'double',
        stage: gen.stage,
        seed: gen.seed || gen.idempotencyToken,
        idempotencyToken: gen.idempotencyToken,
      };
      return competitionsApi.generateFixturesPreview(compId, body);
    },
    onSuccess: (res: any) => { setPreview(res.preview || []); setConflicts(res.conflicts || []); setUnmet(res.unmetConstraints || []); setG({ step: 4 }); },
    onError: (e: any) => notify.error(e?.response?.data?.error?.message || e.message),
  });

  const commitMut = useMutation({
    mutationFn: async () => competitionsApi.commitFixtures(compId, { items: preview, idempotencyToken: gen.idempotencyToken }),
    onSuccess: (res: any) => { notify.success(`Created ${res.created ?? 0} fixtures`); setPreview([]); setConflicts([]); setUnmet([]); setGenOpen(false); setGen(defaultGen(compId)); qc.invalidateQueries({ queryKey: ['fixtures'] }); },
    onError: (e: any) => notify.error(e?.response?.data?.error?.message || e.message),
  });

  const addCourtInline = async (name: string, venueId?: string) => {
    if (!name.trim()) return;
    try {
      const c = await courtsApi.create({ name: name.trim(), venueId: venueId || null, active: true });
      await qc.invalidateQueries({ queryKey: ['courts'] });
      setG({ courtIds: [...gen.courtIds, c.id] });
      notify.success('Court added');
    } catch (e: any) { notify.error(e?.response?.data?.error?.message || e.message); }
  };

  const updatePreviewField = (idx: number, field: string, value: any) => {
    setPreview(prev => prev.map((p, i) => i === idx ? { ...p, [field]: value } : p));
  };
  const swapPreviewTeams = (idx: number) => {
    setPreview(prev => prev.map((p, i) => i === idx ? { ...p, homeTeamId: p.awayTeamId, awayTeamId: p.homeTeamId, homeTeamName: p.awayTeamName, awayTeamName: p.homeTeamName } : p));
  };

  const previewByRound = useMemo(() => {
    const m = new Map<string, any[]>();
    preview.forEach((p, idx) => { const k = `${p.round || 'Round'}|${String(p.scheduledAt || '').slice(0,10)}`; if (!m.has(k)) m.set(k, []); m.get(k)!.push({ ...p, _idx: idx }); });
    return Array.from(m.entries());
  }, [preview]);

  const summary = useMemo(() => {
    const perTeam: Record<string, { name: string; matches: number; home: number; away: number }> = {};
    for (const p of preview) {
      for (const side of [{ id: p.homeTeamId, name: p.homeTeamName, ha: 'home' as const }, { id: p.awayTeamId, name: p.awayTeamName, ha: 'away' as const }]) {
        if (!side.id) continue;
        perTeam[side.id] = perTeam[side.id] || { name: side.name, matches: 0, home: 0, away: 0 };
        perTeam[side.id].matches++; perTeam[side.id][side.ha] += 1;
      }
    }
    return Object.values(perTeam);
  }, [preview]);

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="League" title="Fixtures" description="Fixtures and results by day, time, court, competition, and status." actions={<Button variant="outline" onClick={() => { setGenOpen(v => !v); setGen(defaultGen(compId)); setPreview([]); setConflicts([]); setUnmet([]); }}>{genOpen ? 'Close generator' : 'Generate fixtures'}</Button>} />

      {genOpen && (
        <Card>
          <CardHeader><CardTitle>Fixture generator</CardTitle><div className="text-xs text-fg-muted">Step {gen.step} of 4</div></CardHeader>
          <div className="flex gap-2 mb-4 flex-wrap">{['Competition', 'Teams', 'Schedule', 'Preview'].map((l, i) => <div key={l} className={`px-3 py-1 rounded-full text-xs font-semibold ${gen.step === i + 1 ? 'bg-primary text-white' : 'bg-surface-alt text-fg-muted'}`}>{i + 1}. {l}</div>)}</div>

          {gen.step === 1 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div><Label>Competition</Label><Select value={gen.competitionId || compId} onChange={e => setG({ competitionId: e.target.value, divisionId: '', selectedTeamIds: [] })}>{(compsQ.data || []).map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></div>
              <div><Label>Division</Label><Select value={gen.divisionId} onChange={e => setG({ divisionId: e.target.value, selectedTeamIds: [] })}><option value="">Select division</option>{divisions.map((d: any) => <option key={d.id} value={d.id}>{d.name}{d.category ? ` (${d.category})` : ''}</option>)}</Select>{selectedDivision?.category && <div className="text-xs mt-1"><span className="px-2 py-0.5 rounded bg-surface-alt text-fg-muted">{selectedDivision.category}{selectedDivision.ageGroup ? ` ${selectedDivision.ageGroup}` : ''}</span></div>}</div>
              <div><Label>Stage</Label><Select value={gen.stage} onChange={e => setG({ stage: e.target.value })}>{STAGES.map(s => <option key={s} value={s}>{s}</option>)}</Select></div>
              <div><Label>Format</Label><Select value={gen.format} onChange={e => setG({ format: e.target.value as any })}><option value="single">Single round-robin</option><option value="double">Double round-robin</option></Select></div>
              <div className="md:col-span-2 flex items-end gap-2"><Button variant="primary" onClick={() => { if (!gen.divisionId) return notify.error('Select a division'); setG({ step: 2 }); }}>Next <ArrowRight className="w-4 h-4" /></Button></div>
            </div>
          )}

          {gen.step === 2 && (
            <div className="space-y-3">
              {!gen.divisionId && <div className="text-sm text-warning">Select a division in step 1.</div>}
              {gen.divisionId && enrollmentsQ.isLoading && <div className="text-sm text-fg-subtle">Loading enrolled teams...</div>}
              {gen.divisionId && !enrollmentsQ.isLoading && enrolledTeams.length === 0 && (
                <div className="p-4 border border-dashed border-border rounded-xl text-sm text-fg-muted">No teams enrolled in this division. <Link to="/teams" className="text-primary underline">Enroll teams</Link> in Teams/Competitions first.</div>
              )}
              {enrolledTeams.length > 0 && <>
                <div className="flex gap-2 flex-wrap"><Button size="sm" variant="outline" onClick={() => setG({ selectedTeamIds: enrolledTeams.map((t: any) => t.id) })}>Select all</Button><Button size="sm" variant="outline" onClick={() => setG({ selectedTeamIds: [] })}>Select none</Button><div className="text-xs text-fg-muted self-center">{gen.selectedTeamIds.length} selected</div></div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-72 overflow-auto border border-border rounded-lg p-2">
                  {enrolledTeams.map((t: any) => {
                    const checked = gen.selectedTeamIds.includes(t.id);
                    const mismatch = selectedDivision?.category && t.category && selectedDivision.category !== t.category;
                    return (
                      <label key={t.id} className={`flex items-center gap-2 p-2 rounded border ${checked ? 'border-primary/40 bg-primary/5' : 'border-border'}`}>
                        <input type="checkbox" checked={checked} onChange={() => setG({ selectedTeamIds: toggleArray(gen.selectedTeamIds, t.id) })} />
                        {t.logoUrl ? <img src={t.logoUrl} alt="" className="w-6 h-6 object-contain" /> : <div className="w-6 h-6 rounded bg-surface-alt" />}
                        <span className="flex-1 text-sm">{t.name}</span>
                        {t.category && <span className="text-[10px] px-1.5 py-0.5 rounded bg-surface-alt">{t.category}</span>}
                        {mismatch && <span className="text-[10px] text-warning">category mismatch</span>}
                      </label>
                    );
                  })}
                </div>
                {gen.selectedTeamIds.length < 2 && <div className="text-xs text-warning">Select at least 2 teams. Byes are added automatically for odd counts.</div>}
                <div><Label>Seeding</Label><Select value={gen.seeding} onChange={e => setG({ seeding: e.target.value as any })}><option value="enrolled">Enrollment order</option><option value="random">Random (seeded)</option><option value="rank">Current rank / seed</option></Select></div>
              </>}
              <div className="flex gap-2"><Button variant="outline" onClick={() => setG({ step: 1 })}><ArrowLeft className="w-4 h-4" />Back</Button><Button variant="primary" disabled={gen.selectedTeamIds.length < 2} onClick={() => setG({ step: 3 })}>Next <ArrowRight className="w-4 h-4" /></Button></div>
            </div>
          )}

          {gen.step === 3 && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <div><Label>Start date</Label><Input type="date" value={gen.startDate} onChange={e => setG({ startDate: e.target.value })} /></div>
                <div><Label>End date (optional)</Label><Input type="date" value={gen.endDate} onChange={e => setG({ endDate: e.target.value })} /></div>
                <div><Label>Duration</Label><Select value={String(gen.matchDurationMinutes)} onChange={e => setG({ matchDurationMinutes: Number(e.target.value) })}>{[60,75,90,120].map(m => <option key={m} value={m}>{m} min</option>)}</Select></div>
                <div><Label>Rest min</Label><Input type="number" value={gen.restMinutes} onChange={e => setG({ restMinutes: Number(e.target.value) || 0 })} /></div>
              </div>
              <div><Label>Allowed weekdays</Label><div className="flex gap-2 flex-wrap">{WEEKDAYS.map(d => <button key={d.v} type="button" className={`px-3 py-1 rounded border text-xs ${gen.weekdays.includes(d.v) ? 'bg-primary text-white border-primary' : 'border-border'}`} onClick={() => setG({ weekdays: toggleArray(gen.weekdays, d.v) })}>{d.l}</button>)}</div></div>
              <div><Label>Kick-off times</Label><div className="flex gap-2 flex-wrap items-center">{gen.timeSlots.map(t => <span key={t} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-surface-alt text-xs">{t}<button type="button" onClick={() => setG({ timeSlots: gen.timeSlots.filter(x => x !== t) })}>×</button></span>)}<Input type="time" value={gen.newTime} onChange={e => setG({ newTime: e.target.value })} className="w-32" /><Button size="sm" variant="outline" onClick={() => { if (gen.newTime && !gen.timeSlots.includes(gen.newTime)) setG({ timeSlots: [...gen.timeSlots, gen.newTime].sort() }); }}>Add time</Button></div></div>
              <div><Label>Courts (multi-select)</Label>
                <div className="space-y-2 border border-border rounded-lg p-2 max-h-52 overflow-auto">
                  {venues.map((v: any) => {
                    const vc = allCourts.filter((c: any) => c.venueId === v.id);
                    if (!vc.length) return null;
                    return <div key={v.id}><div className="text-xs font-semibold text-fg-muted mb-1">{v.name}</div><div className="flex flex-wrap gap-2">{vc.map((c: any) => <label key={c.id} className={`px-2 py-1 rounded border text-xs ${gen.courtIds.includes(c.id) ? 'bg-primary/10 border-primary' : 'border-border'}`}><input type="checkbox" className="mr-1" checked={gen.courtIds.includes(c.id)} onChange={() => setG({ courtIds: toggleArray(gen.courtIds, c.id) })} />{c.name}</label>)}</div></div>;
                  })}
                  {allCourts.filter((c: any) => !c.venueId).length > 0 && <div><div className="text-xs font-semibold text-fg-muted mb-1">No venue</div><div className="flex flex-wrap gap-2">{allCourts.filter((c:any)=>!c.venueId).map((c: any) => <label key={c.id} className={`px-2 py-1 rounded border text-xs ${gen.courtIds.includes(c.id) ? 'bg-primary/10 border-primary' : 'border-border'}`}><input type="checkbox" className="mr-1" checked={gen.courtIds.includes(c.id)} onChange={() => setG({ courtIds: toggleArray(gen.courtIds, c.id) })} />{c.name}</label>)}</div></div>}
                  {allCourts.length === 0 && <div className="text-xs text-fg-muted">No courts defined. Add one below or in Settings.</div>}
                </div>
                <InlineAddCourt onAdd={addCourtInline} venues={venues} />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <div><Label>Max matches/court/day</Label><Input type="number" value={gen.maxMatchesPerCourtPerDay} onChange={e => setG({ maxMatchesPerCourtPerDay: e.target.value })} /></div>
                <div><Label>Min rest days/team</Label><Input type="number" value={gen.minRestDaysPerTeam} onChange={e => setG({ minRestDaysPerTeam: Number(e.target.value) || 0 })} /></div>
                <label className="flex items-end gap-2 text-sm pb-2"><input type="checkbox" checked={gen.preventSameTeamTwiceInDay} onChange={e => setG({ preventSameTeamTwiceInDay: e.target.checked })} /> Prevent same team twice/day</label>
              </div>
              <div><Label>Blackout dates</Label><div className="flex gap-2 flex-wrap items-center">{gen.blackoutDates.map(d => <span key={d} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-surface-alt text-xs">{d}<button type="button" onClick={() => setG({ blackoutDates: gen.blackoutDates.filter(x => x !== d) })}>×</button></span>)}<Input type="date" value={gen.newBlackout} onChange={e => setG({ newBlackout: e.target.value })} className="w-44" /><Button size="sm" variant="outline" onClick={() => { if (gen.newBlackout && !gen.blackoutDates.includes(gen.newBlackout)) setG({ blackoutDates: [...gen.blackoutDates, gen.newBlackout].sort() }); }}>Add</Button></div></div>
              <div className="flex gap-2"><Button variant="outline" onClick={() => setG({ step: 2 })}><ArrowLeft className="w-4 h-4" />Back</Button><Button variant="primary" onClick={() => previewMut.mutate()} isLoading={previewMut.isPending} disabled={!gen.startDate || gen.timeSlots.length === 0}>Preview <ArrowRight className="w-4 h-4" /></Button></div>
            </div>
          )}

          {gen.step === 4 && (
            <div className="space-y-3">
              <div className="flex gap-2 flex-wrap items-center">
                <Button size="sm" variant="outline" onClick={() => { setG({ seed: String(Date.now()) }); setTimeout(() => previewMut.mutate(), 0); }}>Regenerate (new seed)</Button>
                <Button size="sm" variant="outline" onClick={() => previewMut.mutate()}>Regenerate</Button>
                <div className="text-xs text-fg-muted">Seed: {gen.seed || gen.idempotencyToken}</div>
              </div>
              {unmet.length > 0 && <div className="text-xs text-warning border border-warning/30 rounded p-2">{unmet.map((u,i)=><div key={i}>{u}</div>)}</div>}
              {conflicts.length > 0 && <div className="text-xs text-danger border border-danger/30 rounded p-2"><div className="font-semibold mb-1">Conflicts</div>{conflicts.map((c:any,i:number)=><div key={i}>{c.type}: {c.message}</div>)}</div>}
              <div className="max-h-[420px] overflow-auto border border-border rounded-lg">
                <table className="w-full text-xs min-w-[980px]">
                  <thead><tr className="text-left text-fg-muted bg-surface-sunken"><th className="p-2">Round</th><th className="p-2">Date</th><th className="p-2">Time</th><th className="p-2">Court</th><th className="p-2">Home</th><th className="p-2">Away</th><th className="p-2">Actions</th></tr></thead>
                  <tbody>
                    {previewByRound.flatMap(([k, rows]) => rows.map((p: any) => (
                      <tr key={p._idx} className="border-t border-border/50">
                        <td className="p-2">{p.round}</td>
                        <td className="p-2"><Input type="date" value={String(p.scheduledAt || '').slice(0,10)} onChange={e => { const t = String(p.scheduledAt || '').slice(11,16) || '18:00'; updatePreviewField(p._idx, 'scheduledAt', new Date(`${e.target.value}T${t}:00Z`).toISOString()); }} /></td>
                        <td className="p-2"><Input type="time" value={String(p.scheduledAt || '').slice(11,16)} onChange={e => { const d = String(p.scheduledAt || '').slice(0,10) || gen.startDate; updatePreviewField(p._idx, 'scheduledAt', new Date(`${d}T${e.target.value}:00Z`).toISOString()); }} /></td>
                        <td className="p-2"><Select value={p.courtId || ''} onChange={e => { const c = allCourts.find((x:any)=>x.id===e.target.value); updatePreviewField(p._idx, 'courtId', c?.id || null); updatePreviewField(p._idx, 'court', c?.name || p.court); updatePreviewField(p._idx, 'venueId', c?.venueId || null); }}><option value="">{p.court || 'Court'}</option>{allCourts.map((c:any)=><option key={c.id} value={c.id}>{c.venue?.name ? `${c.venue.name} — ` : ''}{c.name}</option>)}</Select></td>
                        <td className="p-2">{p.homeTeamName}</td>
                        <td className="p-2">{p.awayTeamName}</td>
                        <td className="p-2"><Button size="sm" variant="outline" onClick={() => swapPreviewTeams(p._idx)}>Swap H/A</Button></td>
                      </tr>
                    )))}
                  </tbody>
                </table>
              </div>
              <div className="text-xs text-fg-muted">Summary: {summary.map(s => `${s.name} ${s.matches}m (H${s.home}/A${s.away})`).join(' · ')}</div>
              <div className="flex gap-2"><Button variant="outline" onClick={() => setG({ step: 3 })}><ArrowLeft className="w-4 h-4" />Back</Button><Button variant="primary" disabled={!preview.length || conflicts.some((c:any)=>['TEAM_DOUBLE_BOOKED','COURT_DOUBLE_BOOKED'].includes(c.type))} onClick={() => commitMut.mutate()} isLoading={commitMut.isPending}><CheckCircle2 className="w-4 h-4" />Save fixtures</Button></div>
            </div>
          )}
        </Card>
      )}

      <Card>
        <CardHeader><CardTitle>Filters</CardTitle><div className="flex gap-2"><Button size="sm" variant={view === 'list' ? 'primary' : 'outline'} onClick={() => setView('list')}><List className="w-4 h-4" />List</Button><Button size="sm" variant={view === 'timeline' ? 'primary' : 'outline'} onClick={() => setView('timeline')}><Clock className="w-4 h-4" />Timeline</Button><Button size="sm" variant={view === 'court' ? 'primary' : 'outline'} onClick={() => setView('court')}><LayoutGrid className="w-4 h-4" />By court</Button></div></CardHeader>
        <div className="grid grid-cols-2 md:grid-cols-6 gap-3 mb-4">
          <div><Label>Competition</Label><Select value={compId} onChange={e => { setCompetitionId(e.target.value); setDivision(''); }}>{(compsQ.data || []).map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></div>
          <div><Label>Division</Label><Select value={division} onChange={e => setDivision(e.target.value)}><option value="">All</option>{divisions.map((d: any) => <option key={d.id} value={d.name}>{d.name}{d.category ? ` (${d.category})` : ''}</option>)}</Select></div>
          <div><Label>Category</Label><Select value={category} onChange={e => setCategory(e.target.value)}><option value="">All</option>{CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}</Select></div>
          <div><Label>Date</Label><Select value={preset} onChange={e => setPreset(e.target.value)}><option value="today">Today</option><option value="tomorrow">Tomorrow</option><option value="week">This week</option><option value="custom">Custom</option><option value="all">All</option></Select></div>
          <div><Label>Status</Label><Select value={status} onChange={e => setStatus(e.target.value)}><option value="">All</option>{['SCHEDULED', 'READY', 'LIVE', 'BETWEEN_SETS', 'COMPLETED', 'CANCELLED'].map(s => <option key={s} value={s}>{s}</option>)}</Select></div>
          <div><Label>Court</Label><Select value={courtFilter} onChange={e => setCourtFilter(e.target.value)}><option value="">All</option>{allCourts.map((c: any) => <option key={c.id} value={c.name}>{c.venue?.name ? `${c.venue.name} — ` : ''}{c.name}</option>)}</Select></div>
          <div className="flex items-end text-sm text-fg-muted">{fixturesQ.data?.total ?? 0} matches</div>
          {preset === 'custom' && <><div><Label>From</Label><Input type="date" value={from} onChange={e => setFrom(e.target.value)} /></div><div><Label>To</Label><Input type="date" value={to} onChange={e => setTo(e.target.value)} /></div></>}
        </div>
        {fixturesQ.isLoading && <div className="text-sm text-fg-subtle">Loading fixtures...</div>}
        {!fixturesQ.isLoading && items.length === 0 && <div className="text-sm text-fg-subtle py-8 text-center border border-dashed border-border rounded-xl">No fixtures for this filter.</div>}
        {view !== 'court' && groups.map(([day, ms]) => (
          <div key={day} className="mb-4">
            <div className="text-xs font-bold uppercase tracking-wider text-fg-muted mb-2">{day}</div>
            <div className="space-y-2">{ms.map((m: any) => (
              <Link key={m.id} to={`/matches?match=${m.id}`} className="flex items-center gap-3 p-3 rounded-xl border border-border bg-surface-subtle/30 hover:bg-surface-alt">
                <div className="w-24 text-xs text-fg-muted">{m.scheduledAt ? new Date(m.scheduledAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '--:--'}<div>{m.court || ''}</div></div>
                <div className="flex-1 min-w-0"><div className="font-semibold text-fg truncate">{m.homeTeam?.shortName || m.homeTeamName} <span className="text-fg-muted">{score(m)}</span> {m.awayTeam?.shortName || m.awayTeamName}</div><div className="text-xs text-fg-subtle">{m.division || ''} {m.category ? `· ${m.category}` : ''} {m.round ? `· ${m.round}` : ''} {m.group ? `· ${m.group}` : ''}</div></div>
                <span className={`text-[10px] px-2 py-1 rounded font-bold ${badge(m.status)}`}>{m.status}</span>
              </Link>
            ))}</div>
          </div>
        ))}
        {view === 'court' && <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">{courtsInItems.map(c => <div key={c} className="border border-border rounded-xl p-3"><div className="font-semibold text-fg mb-2">{c}</div><div className="space-y-2">{items.filter((m: any) => (m.court || 'Unassigned') === c).map((m: any) => <div key={m.id} className="text-sm p-2 rounded bg-surface-sunken"><div className="text-xs text-fg-muted">{m.scheduledAt ? new Date(m.scheduledAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '--:--'}</div><div className="font-medium">{m.homeTeam?.shortName || m.homeTeamName} {score(m)} {m.awayTeam?.shortName || m.awayTeamName}</div></div>)}</div></div>)}</div>}
      </Card>
    </div>
  );
};

const InlineAddCourt: React.FC<{ onAdd: (name: string, venueId?: string) => Promise<void>; venues: any[] }> = ({ onAdd, venues }) => {
  const [name, setName] = useState('');
  const [venueId, setVenueId] = useState('');
  return (
    <div className="flex gap-2 mt-2 items-end flex-wrap">
      <div><Label>Add court inline</Label><Input value={name} onChange={e => setName(e.target.value)} placeholder="Court name" /></div>
      <div><Label>Venue</Label><Select value={venueId} onChange={e => setVenueId(e.target.value)}><option value="">No venue</option>{venues.map((v: any) => <option key={v.id} value={v.id}>{v.name}</option>)}</Select></div>
      <Button size="sm" variant="outline" onClick={async () => { await onAdd(name, venueId || undefined); setName(''); }}><Plus className="w-4 h-4" />Add court</Button>
    </div>
  );
};
