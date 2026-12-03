import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2, Edit3, Search } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { COMPETITION_CATEGORIES, categoryLabel } from '@qwesie/shared';
import { competitionsApi } from '../services/api.js';
import { PageHeader } from '../components/ui/PageHeader.js';
import { Card, CardHeader, CardTitle } from '../components/ui/Card.js';
import { Button } from '../components/ui/Button.js';
import { Input, Label, Select } from '../components/ui/Input.js';
import { ImageUpload } from '../components/ui/ImageUpload.js';
import { Avatar } from '../components/ui/Avatar.js';
import { useNotification } from '../contexts/NotificationContext.js';

const SCORELINE_PRESETS: Record<string, Record<string, { win: number; loss: number }>> = {
  fivb: { '3-0': { win: 3, loss: 0 }, '3-1': { win: 3, loss: 0 }, '3-2': { win: 2, loss: 1 } },
  bo3: { '2-0': { win: 3, loss: 0 }, '2-1': { win: 2, loss: 1 } },
  play_all_3: { '3-0': { win: 3, loss: 0 }, '2-1': { win: 2, loss: 1 } },
  custom: { '3-0': { win: 3, loss: 0 }, '2-1': { win: 2, loss: 1 } },
};
const DEFAULT_RULE = { preset: 'fivb', forfeitWin: 3, forfeitLoss: 0, scorelines: { ...SCORELINE_PRESETS.fivb } };
const DEFAULT_CFG = { tieBreakOrder: ['points','wins','setRatio','pointRatio','headToHead'], qualificationZones: [] as any[] };

export const CompetitionsPage: React.FC = () => {
  const notify = useNotification(); const qc = useQueryClient(); const navigate = useNavigate();
  const [q, setQ] = useState(''); const [editing, setEditing] = useState<any|null>(null);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [editTab, setEditTab] = useState<'details'|'branding'>('details');
  const [form, setForm] = useState<any>({ name:'', season:'', organizer:'', description:'', logo: null, brandKit: null, pointsRule: { ...DEFAULT_RULE }, standingsConfig: { ...DEFAULT_CFG } });
  const listQ = useQuery({ queryKey:['competitions'], queryFn: competitionsApi.list });
  const items = (listQ.data||[]).filter((c:any)=>`${c.name} ${c.season||''}`.toLowerCase().includes(q.toLowerCase()) && (!categoryFilter || (categoryFilter === '__none__' ? !c.category : c.category === categoryFilter)));

  const saveMut = useMutation({ mutationFn: async()=> {
    const payload = { ...form, logoKey: form.logo?.key ?? (form.logo === null ? null : undefined), logoThumbKey: form.logo?.thumbKey ?? (form.logo === null ? null : undefined), logoUrl: form.logo?.key ? undefined : (form.logo?.url ?? (form.logo === null ? null : undefined)) };
    delete payload.logo;
    return editing?.id ? competitionsApi.update(editing.id, payload) : competitionsApi.create(payload);
  }, onSuccess: ()=>{ qc.invalidateQueries({queryKey:['competitions']}); notify.success(editing?.id?'Competition updated':'Competition created'); setEditing(null); setEditTab('details'); setForm({name:'',season:'',organizer:'',description:'', logo:null, brandKit:null, pointsRule:{...DEFAULT_RULE}, standingsConfig:{...DEFAULT_CFG}}); }, onError:(e:Error)=>notify.error(e.message) });
  const delMut = useMutation({ mutationFn:(id:string)=>competitionsApi.remove(id), onSuccess:()=>{ qc.invalidateQueries({queryKey:['competitions']}); notify.success('Competition deleted'); }, onError:(e:Error)=>notify.error(e.message) });

  const compId = editing?.id || null;
  const divisionsQ = useQuery({ queryKey: ['competition-divisions', compId], queryFn: () => competitionsApi.divisions(compId!), enabled: !!compId });
  const enrollmentsQ = useQuery({ queryKey: ['competition-enrollments', compId], queryFn: () => competitionsApi.listEnrollments(compId!), enabled: !!compId });
  const teamsQ = useQuery({ queryKey: ['teams'], queryFn: async () => (await (await import('../services/api.js')).teamsApi.list()) as any[] });
  const [newDivName, setNewDivName] = useState('');
  const [enrollTeamIds, setEnrollTeamIds] = useState<string[]>([]);
  const [enrollDivId, setEnrollDivId] = useState('');

  const createDivMut = useMutation({ mutationFn: () => competitionsApi.createDivision(compId!, { name: newDivName.trim() }), onSuccess: () => { setNewDivName(''); qc.invalidateQueries({ queryKey: ['competition-divisions', compId] }); qc.invalidateQueries({ queryKey: ['competitions'] }); }, onError: (e:any)=>notify.error(e.message) });
  const updateDivMut = useMutation({ mutationFn: ({ divisionId, body }: any) => competitionsApi.updateDivision(compId!, divisionId, body), onSuccess: () => { qc.invalidateQueries({ queryKey: ['competition-divisions', compId] }); qc.invalidateQueries({ queryKey: ['competition-enrollments', compId] }); }, onError: (e:any)=>notify.error(e.message) });
  const deleteDivMut = useMutation({ mutationFn: (divisionId: string) => competitionsApi.deleteDivision(compId!, divisionId, false), onSuccess: () => { qc.invalidateQueries({ queryKey: ['competition-divisions', compId] }); qc.invalidateQueries({ queryKey: ['competition-enrollments', compId] }); qc.invalidateQueries({ queryKey: ['competitions'] }); }, onError: (e:any)=>notify.error(e.message) });
  const enrollMut = useMutation({ mutationFn: () => competitionsApi.enrollTeams(compId!, { teamIds: enrollTeamIds, divisionId: enrollDivId || null }), onSuccess: () => { setEnrollTeamIds([]); qc.invalidateQueries({ queryKey: ['competition-enrollments', compId] }); qc.invalidateQueries({ queryKey: ['competition-divisions', compId] }); notify.success('Teams enrolled'); }, onError: (e:any)=>notify.error(e.message) });
  const updateEnrollMut = useMutation({ mutationFn: ({ entryId, body }: any) => competitionsApi.updateEnrollment(compId!, entryId, body), onSuccess: () => { qc.invalidateQueries({ queryKey: ['competition-enrollments', compId] }); qc.invalidateQueries({ queryKey: ['competition-divisions', compId] }); }, onError: (e:any)=>notify.error(e.message) });
  const removeEnrollMut = useMutation({ mutationFn: (entryId: string) => competitionsApi.removeEnrollment(compId!, entryId), onSuccess: () => { qc.invalidateQueries({ queryKey: ['competition-enrollments', compId] }); qc.invalidateQueries({ queryKey: ['competition-divisions', compId] }); }, onError: (e:any)=>notify.error(e.message) });

  const pr = form.pointsRule || DEFAULT_RULE;
  const cfg = form.standingsConfig || DEFAULT_CFG;

  const openEdit = (c:any) => {
    setEditing(c);
    const pr = c.pointsRule || {};
    const legacyScorelines = (pr.win3_0 !== undefined || pr.win3_1 !== undefined || pr.win3_2 !== undefined) ? {
      '3-0': { win: Number(pr.win3_0 ?? 3), loss: Number(pr.loss0_3 ?? 0) },
      '3-1': { win: Number(pr.win3_1 ?? 3), loss: Number(pr.loss1_3 ?? 0) },
      '3-2': { win: Number(pr.win3_2 ?? 2), loss: Number(pr.loss2_3 ?? 1) },
    } : null;
    const scorelines = pr.scorelines && typeof pr.scorelines === 'object' ? pr.scorelines : (legacyScorelines || SCORELINE_PRESETS[pr.preset || 'fivb'] || SCORELINE_PRESETS.fivb);
    setForm({ name:c.name||'', season:c.season||'', organizer:c.organizer||'', description:c.description||'', logo: c.logoUrl || c.logoKey ? { url: c.logoUrl, thumbUrl: c.logoThumbUrl || c.logoUrl, key: c.logoKey, thumbKey: c.logoThumbKey } : null, brandKit: c.brandKit || null, pointsRule: { ...DEFAULT_RULE, ...pr, scorelines: { ...scorelines } }, standingsConfig: { ...DEFAULT_CFG, ...(c.standingsConfig||{}), qualificationZones: c.standingsConfig?.qualificationZones || [] } });
    setEditTab('details');
  };

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Structure" title="Competitions" description="Organize competitions, points rules, and tie-breaks for standings." actions={<Button variant="primary" onClick={()=>navigate('/competitions/new')}><Plus className="w-4 h-4"/>New Competition</Button>} />
      <div className="grid grid-cols-1 gap-6">
        <Card>
          <CardHeader><CardTitle>Competition & Tournament List</CardTitle><div className="flex flex-wrap items-center gap-2 w-full md:w-auto"><select className="h-10 rounded-[10px] border border-border-strong bg-surface-sunken px-3 text-sm text-fg" aria-label="Filter competitions by category" value={categoryFilter} onChange={e=>setCategoryFilter(e.target.value)}><option value="">All categories</option>{COMPETITION_CATEGORIES.map(c=><option key={c} value={c}>{categoryLabel(c)}</option>)}<option value="__none__">Not set</option></select><div className="relative w-full md:w-72"><Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-fg-subtle"/><Input className="pl-9" placeholder="Search" value={q} onChange={e=>setQ(e.target.value)} /></div></div></CardHeader>
          {listQ.isLoading && <div className="text-sm text-fg-subtle">Loading...</div>}
          {listQ.error && <div className="text-sm text-danger">{(listQ.error as Error).message}</div>}
          {!listQ.isLoading && items.length===0 && <div className="text-sm text-fg-subtle py-10 text-center border border-dashed border-border rounded-xl">No competitions yet. Create one to use in match setup.</div>}
          <div className="space-y-3">
            {items.map((c:any)=>(
              <div key={c.id} className="flex items-center justify-between gap-3 p-3 rounded-xl border border-border bg-surface-subtle/40">
                <div className="flex items-center gap-3 min-w-0"><Avatar src={c.logoThumbUrl || c.logoUrl} name={c.name} size={36} /><div className="min-w-0"><div className="flex items-center gap-2"><div className="font-semibold text-fg truncate">{c.name}</div><span className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${c.category ? 'bg-surface-alt text-fg-muted' : 'bg-warning/15 text-warning'}`}>{categoryLabel(c.category)}</span>{c.ageGroup && <span className="text-[10px] px-1.5 py-0.5 rounded bg-surface-alt text-fg-muted">{c.ageGroup}</span>}</div><div className="text-xs text-fg-subtle">{c.season || 'Season n/a'} • {c._count?.matches ?? 0} matches • {c._count?.divisions ?? (c.divisions||[]).length} division(s) • {(c.divisions||[]).map((d:any)=>d.name).slice(0,3).join(', ') || categoryLabel(null)}</div></div></div>
                <div className="flex gap-2 shrink-0"><Button variant="secondary" size="sm" onClick={()=>navigate(`/competitions/${c.id}/edit`)}><Edit3 className="w-4 h-4"/>Edit</Button><Button variant="danger" size="sm" onClick={()=>{if(confirm('Delete competition?')) delMut.mutate(c.id);}}><Trash2 className="w-4 h-4"/></Button></div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
};