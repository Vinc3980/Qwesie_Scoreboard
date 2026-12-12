import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Edit3, Palette, Plus, Search, Trash2, FileText } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { COMPETITION_CATEGORIES, categoryLabel } from '@qwesie/shared';
import { teamsApi, competitionsApi } from '../services/api.js';
import { PageHeader } from '../components/ui/PageHeader.js';
import { Card, CardHeader, CardTitle } from '../components/ui/Card.js';
import { Button } from '../components/ui/Button.js';
import { Input, Label, Textarea } from '../components/ui/Input.js';
import { useNotification } from '../contexts/NotificationContext.js';
import { ImageUpload, type ImageValue } from '../components/ui/ImageUpload.js';
import { Avatar } from '../components/ui/Avatar.js';
import { BulkPhotoUpload } from '../components/BulkPhotoUpload.js';

function imgVal(obj: any, key: string, thumbKey: string, urlKey: string, thumbUrlKey?: string): ImageValue | null {
  const k = obj?.[key]; const tk = obj?.[thumbKey]; const u = obj?.[urlKey]; const tu = thumbUrlKey ? obj?.[thumbUrlKey] : null;
  if (!k && !u) return null;
  return { key: k || null, thumbKey: tk || null, url: u || null, thumbUrl: tu || u || null };
}

function ScorebugPreview({ team }: { team: any }) {
  const bg = team.primaryColor || 'rgb(15,23,42)';
  const text = team.textColor || 'rgb(255,255,255)';
  return (
    <div className="rounded-lg border border-border overflow-hidden text-xs font-bold">
      <div className="flex items-center gap-2 px-3 py-2" style={{ background: bg, color: text }}>
        <Avatar src={team.logoThumbUrl || team.logoUrl} name={team.shortName || team.name} size={24} color="rgba(255,255,255,0.2)" textColor={text} rounded="md" />
        <span>{team.shortName || team.code || team.name?.slice(0, 4) || 'TEAM'}</span>
        <span className="ml-auto bg-black/30 px-2 py-0.5 rounded">12</span>
      </div>
    </div>
  );
}

const emptyForm = () => ({
  name: '', shortName: '', code: '', city: '', country: '',
  logo: null as ImageValue | null,
  coachName: '', assistantCoachName: '', managerName: '',
  coachPhoto: null as ImageValue | null,
  teamPhoto: null as ImageValue | null,
  primaryColor: '#0ea5e9', secondaryColor: '#0369a1', textColor: '#ffffff',
  competitionId: '', divisionId: '',
});

export const TeamsPage: React.FC = () => {
  const notify = useNotification(); const qc = useQueryClient(); const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [editing, setEditing] = useState<any | null>(null);
  const [form, setForm] = useState<any>(emptyForm());
  const [bulkText, setBulkText] = useState('');
  const [bulkPreview, setBulkPreview] = useState<any>(null);

  const teamsQ = useQuery({ queryKey: ['teams'], queryFn: teamsApi.list });
  const teams = (teamsQ.data || []).filter((t: any) =>
    `${t.name} ${t.shortName || ''} ${t.code || ''}`.toLowerCase().includes(q.toLowerCase())
    && (!categoryFilter || (categoryFilter === '__none__' ? !t.category : t.category === categoryFilter))
  );
  const compsQ = useQuery({ queryKey: ['competitions'], queryFn: competitionsApi.list });
  const regDivisionsQ = useQuery({ queryKey: ['competition-divisions', form.competitionId], queryFn: () => competitionsApi.divisions(form.competitionId), enabled: !!form.competitionId });
  const regDivisions = (regDivisionsQ.data || []).map((d: any) => typeof d === 'string' ? { id: d, name: d } : d);
  const enrollmentsQ = useQuery({ queryKey: ['team-enrollments', editing?.id], queryFn: () => teamsApi.listEnrollments(editing.id), enabled: !!editing?.id });
  const [enrollCompId, setEnrollCompId] = useState('');
  const [enrollDivId, setEnrollDivId] = useState('');

  const saveMut = useMutation({
    mutationFn: async () => {
      const payload: any = {
        name: form.name, shortName: form.shortName, code: form.code || null, city: form.city || null, country: form.country || null,
        logoKey: form.logo?.key || null, logoThumbKey: form.logo?.thumbKey || null, logoUrl: form.logo?.key ? null : (form.logo?.url || null),
        coachName: form.coachName || null, assistantCoachName: form.assistantCoachName || null, managerName: form.managerName || null,
        assistantManagerName: form.assistantManagerName || null, staffJson: form.staffJson || null,
        coachPhotoKey: form.coachPhoto?.key || null, coachPhotoThumbKey: form.coachPhoto?.thumbKey || null,
        teamPhotoKey: form.teamPhoto?.key || null, teamPhotoThumbKey: form.teamPhoto?.thumbKey || null,
        primaryColor: form.primaryColor, secondaryColor: form.secondaryColor, textColor: form.textColor,
        ...( !editing?.id && form.competitionId ? { competitionId: form.competitionId, divisionId: form.divisionId || null } : {} ),
      };
      return editing?.id ? teamsApi.update(editing.id, payload) : teamsApi.create(payload);
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['teams'] }); notify.success(editing?.id ? 'Team updated' : 'Team created'); setEditing(null); setForm(emptyForm()); },
    onError: (e: Error) => notify.error(e.message),
  });
  const delMut = useMutation({ mutationFn: (id: string) => teamsApi.remove(id), onSuccess: () => { qc.invalidateQueries({ queryKey: ['teams'] }); notify.success('Team deleted'); }, onError: (e: Error) => notify.error(e.message) });
  const enrollDivisionsQ = useQuery({ queryKey: ['competition-divisions', enrollCompId], queryFn: () => competitionsApi.divisions(enrollCompId), enabled: !!enrollCompId });
  const enrollDivisions = (enrollDivisionsQ.data||[]).map((d:any)=> typeof d==='string'?{id:d,name:d}:d);
  const enrollMut = useMutation({ mutationFn: () => teamsApi.enroll(editing.id, { competitionId: enrollCompId, divisionId: enrollDivId || null }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['team-enrollments', editing?.id] }); notify.success('Team enrolled'); }, onError: (e:any)=>notify.error(e.message) });
  const updEnrollMut = useMutation({ mutationFn: ({ entryId, body }: any) => teamsApi.updateEnrollment(editing.id, entryId, body), onSuccess: () => qc.invalidateQueries({ queryKey: ['team-enrollments', editing?.id] }), onError: (e:any)=>notify.error(e.message) });
  const remEnrollMut = useMutation({ mutationFn: (entryId: string) => teamsApi.removeEnrollment(editing.id, entryId), onSuccess: () => qc.invalidateQueries({ queryKey: ['team-enrollments', editing?.id] }), onError: (e:any)=>notify.error(e.message) });

  const openEdit = (t: any) => {
    setEditing(t);
    setForm({
      name: t.name || '', shortName: t.shortName || '', code: t.code || '', city: t.city || '', country: t.country || '',
      logo: imgVal(t, 'logoKey', 'logoThumbKey', 'logoUrl', 'logoThumbUrl'),
      coachName: t.coachName || '', assistantCoachName: t.assistantCoachName || '', managerName: t.managerName || '',
      assistantManagerName: t.assistantManagerName || '', staffJson: t.staffJson || null,
      coachPhoto: imgVal(t, 'coachPhotoKey', 'coachPhotoThumbKey', 'coachPhotoUrl', 'coachPhotoThumbUrl'),
      teamPhoto: imgVal(t, 'teamPhotoKey', 'teamPhotoThumbKey', 'teamPhotoUrl', 'teamPhotoThumbUrl'),
      primaryColor: t.primaryColor || '#0ea5e9', secondaryColor: t.secondaryColor || '#0369a1', textColor: t.textColor || '#ffffff',
    });
  };

  const runBulk = async (dryRun: boolean) => {
    if (!editing?.id) return notify.error('Select/save a team first');
    try { const res = await teamsApi.bulkPlayers(editing.id, { text: bulkText, dryRun }); setBulkPreview(res.parsed || res); if (!dryRun) { notify.success(`Created ${res.createdCount || 0} players`); qc.invalidateQueries({ queryKey: ['teams'] }); setBulkText(''); } } catch (e: any) { notify.error(e.message); }
  };

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Registry" title="Teams" description="Manage team profiles, branding, coaches, and rosters used across competitions and matches." actions={<div className="flex gap-2"><Link to="/matches/blank/team-sheet?blank=1"><Button variant="outline"><FileText className="w-4 h-4" />Blank team sheet</Button></Link><Button variant="primary" onClick={() => navigate('/teams/new')}><Plus className="w-4 h-4" />Register Team</Button></div>} />
      <div className="grid grid-cols-1 gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Team Directory</CardTitle>
            <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
              <select className="h-10 rounded-[10px] border border-border-strong bg-surface-sunken px-3 text-sm text-fg" aria-label="Filter by category" value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)}>
                <option value="">All categories</option>
                {COMPETITION_CATEGORIES.map(c => <option key={c} value={c}>{categoryLabel(c)}</option>)}
                <option value="__none__">Not set</option>
              </select>
              <div className="relative w-full md:w-72"><Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-fg-subtle" /><Input className="pl-9" placeholder="Search teams" value={q} onChange={e => setQ(e.target.value)} /></div>
            </div>
          </CardHeader>
          {teamsQ.isLoading && <div className="text-sm text-fg-subtle">Loading teams...</div>}
          {teamsQ.error && <div className="text-sm text-danger">{(teamsQ.error as Error).message}</div>}
          {!teamsQ.isLoading && teams.length === 0 && <div className="text-sm text-fg-subtle py-10 text-center border border-dashed border-border rounded-xl">No teams yet. Create your first team to start match setup.</div>}
          <div className="space-y-3">
            {teams.map((t: any) => (
              <div key={t.id} className="flex items-center justify-between gap-3 p-3 rounded-xl border border-border bg-surface-subtle/40">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar src={t.logoThumbUrl || t.logoUrl} name={t.shortName || t.name} size={40} color={t.primaryColor} textColor={t.textColor} rounded="lg" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <div className="font-semibold text-fg truncate">{t.name}</div>
                      <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${t.category ? 'bg-surface-alt text-fg-muted' : 'bg-warning/15 text-warning'}`}>{categoryLabel(t.category)}</span>
                    </div>
                    <div className="text-xs text-fg-subtle">{t.shortName || t.code || '-'} • {t._count?.players ?? 0} players{t.coachName ? ` • Coach ${t.coachName}` : ''}</div>
                    {(t.competitionEntries || []).length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1">
                        {(t.competitionEntries || []).slice(0, 3).map((en: any) => (
                          <span key={en.id} className="text-[10px] px-1.5 py-0.5 rounded bg-surface-alt text-fg-muted">{en.competition?.name}{en.division ? ` · ${en.division.name}` : ''}</span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Button variant="secondary" size="sm" onClick={() => navigate(`/teams/${t.id}/edit`)}><Edit3 className="w-4 h-4" />Edit</Button>
                  <Button variant="danger" size="sm" onClick={() => { if (confirm('Delete team?')) delMut.mutate(t.id); }}><Trash2 className="w-4 h-4" /></Button>
                </div>
              </div>
            ))}
          </div>
        </Card>

      </div>
    </div>
  );
};