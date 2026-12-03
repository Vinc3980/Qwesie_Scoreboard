import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams, useBlocker } from 'react-router-dom';
import { ArrowLeft, Save, Trash2 } from 'lucide-react';
import { teamsApi, competitionsApi } from '../services/api.js';
import { PageHeader } from '../components/ui/PageHeader.js';
import { Card, CardHeader, CardTitle } from '../components/ui/Card.js';
import { Button } from '../components/ui/Button.js';
import { Input, Label, Select, Textarea } from '../components/ui/Input.js';
import { ImageUpload, type ImageValue } from '../components/ui/ImageUpload.js';
import { useNotification } from '../contexts/NotificationContext.js';

const Section: React.FC<{ title: string; defaultOpen?: boolean; children: React.ReactNode }> = ({ title, defaultOpen = true, children }) => (
  <Card>
    <details open={defaultOpen}>
      <summary className="cursor-pointer list-none"><CardHeader><CardTitle>{title}</CardTitle></CardHeader></summary>
      <div className="pt-2 space-y-3">{children}</div>
    </details>
  </Card>
);

const emptyForm = () => ({
  name: '', shortName: '', code: '', city: '', country: '', category: '',
  coachName: '', assistantCoachName: '', managerName: '',
  logo: null as ImageValue | null, coachPhoto: null as ImageValue | null, teamPhoto: null as ImageValue | null,
  primaryColor: '#0ea5e9', secondaryColor: '#0369a1', textColor: '#ffffff',
  competitionId: '', divisionId: '',
});

export const TeamEditPage: React.FC = () => {
  const { id } = useParams();
  const isNew = !id;
  const navigate = useNavigate();
  const notify = useNotification();
  const qc = useQueryClient();
  const [form, setForm] = useState<any>(emptyForm());
  const [dirty, setDirty] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [bulkPreview, setBulkPreview] = useState<any>(null);

  const teamQ = useQuery({ queryKey: ['team', id], queryFn: () => teamsApi.get(id!), enabled: !!id });
  const compsQ = useQuery({ queryKey: ['competitions'], queryFn: competitionsApi.list });
  const enrollmentsQ = useQuery({ queryKey: ['team-enrollments', id], queryFn: () => teamsApi.listEnrollments(id!), enabled: !!id });

  useEffect(() => {
    const t = teamQ.data;
    if (!t) return;
    setForm({
      name: t.name || '', shortName: t.shortName || '', code: t.code || '', city: t.city || '', country: t.country || '', category: t.category || '',
      coachName: t.coachName || '', assistantCoachName: t.assistantCoachName || '', managerName: t.managerName || '',
      logo: t.logoKey || t.logoUrl ? { key: t.logoKey || null, thumbKey: t.logoThumbKey || null, url: t.logoUrl || null, thumbUrl: t.logoThumbUrl || t.logoUrl || null } : null,
      coachPhoto: t.coachPhotoKey || t.coachPhotoUrl ? { key: t.coachPhotoKey || null, thumbKey: t.coachPhotoThumbKey || null, url: t.coachPhotoUrl || null, thumbUrl: t.coachPhotoThumbUrl || t.coachPhotoUrl || null } : null,
      teamPhoto: t.teamPhotoKey || t.teamPhotoUrl ? { key: t.teamPhotoKey || null, thumbKey: t.teamPhotoThumbKey || null, url: t.teamPhotoUrl || null, thumbUrl: t.teamPhotoThumbUrl || t.teamPhotoUrl || null } : null,
      primaryColor: t.primaryColor || '#0ea5e9', secondaryColor: t.secondaryColor || '#0369a1', textColor: t.textColor || '#ffffff',
      competitionId: '', divisionId: '',
    });
    setDirty(false);
  }, [teamQ.data]);

  const blocker = useBlocker(dirty);
  useEffect(() => {
    if (blocker.state === 'blocked') {
      if (window.confirm('You have unsaved changes. Leave this page?')) blocker.proceed();
      else blocker.reset();
    }
  }, [blocker]);
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  const update = (patch: any) => { setForm((f: any) => ({ ...f, ...patch })); setDirty(true); };

  const saveMut = useMutation({
    mutationFn: async () => {
      const payload: any = {
        name: form.name, shortName: form.shortName, code: form.code || null, city: form.city || null, country: form.country || null,
        category: form.category || null,
        coachName: form.coachName || null, assistantCoachName: form.assistantCoachName || null, managerName: form.managerName || null,
        logoKey: form.logo?.key || null, logoThumbKey: form.logo?.thumbKey || null, logoUrl: form.logo?.key ? null : (form.logo?.url || null),
        coachPhotoKey: form.coachPhoto?.key || null, coachPhotoThumbKey: form.coachPhoto?.thumbKey || null, coachPhotoUrl: form.coachPhoto?.key ? null : (form.coachPhoto?.url || null),
        teamPhotoKey: form.teamPhoto?.key || null, teamPhotoThumbKey: form.teamPhoto?.thumbKey || null, teamPhotoUrl: form.teamPhoto?.key ? null : (form.teamPhoto?.url || null),
        primaryColor: form.primaryColor, secondaryColor: form.secondaryColor, textColor: form.textColor,
      };
      if (isNew) return teamsApi.create({ ...payload, competitionId: form.competitionId || undefined, divisionId: form.divisionId || undefined });
      return teamsApi.update(id!, payload);
    },
    onSuccess: (res: any) => {
      qc.invalidateQueries({ queryKey: ['teams'] }); qc.invalidateQueries({ queryKey: ['team', id] });
      notify.success(isNew ? 'Team created' : 'Team updated');
      setDirty(false);
      if (isNew && res?.id) navigate(`/teams/${res.id}/edit`, { replace: true });
      else navigate('/teams');
    },
    onError: (e: any) => notify.error(e?.response?.data?.error?.message || e.message),
  });

  const deleteMut = useMutation({
    mutationFn: async () => { if (!id) return; await teamsApi.remove(id); },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['teams'] }); notify.success('Team deleted'); setDirty(false); navigate('/teams'); },
    onError: (e: any) => notify.error(e?.response?.data?.error?.message || e.message),
  });

  const runBulk = async (dryRun: boolean) => {
    if (!id) return notify.error('Save team first');
    try { const res = await teamsApi.bulkPlayers(id, { text: bulkText, dryRun }); setBulkPreview(res.parsed || res); if (!dryRun) { notify.success(`Imported ${res.createdCount || 0} players`); qc.invalidateQueries({ queryKey: ['team', id] }); setBulkText(''); } } catch (e: any) { notify.error(e?.response?.data?.error?.message || e.message); }
  };

  const selectedComp = (compsQ.data || []).find((c: any) => c.id === form.competitionId);
  const regDivisions = selectedComp?.divisions || [];

  return (
    <div className="space-y-6 pb-24">
      <PageHeader eyebrow="Registry" title={isNew ? 'Register Team' : 'Edit Team'} description="Full-page team editor with collapsible sections." actions={<Link to="/teams"><Button variant="outline"><ArrowLeft className="w-4 h-4" />Back to list</Button></Link>} />

      <Section title="Details">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div><Label>Team name</Label><Input value={form.name} onChange={e => update({ name: e.target.value })} /></div>
          <div><Label>Short name</Label><Input value={form.shortName} onChange={e => update({ shortName: e.target.value.toUpperCase().slice(0, 4) })} /></div>
          <div><Label>Code</Label><Input value={form.code} onChange={e => update({ code: e.target.value })} /></div>
          <div><Label>Category</Label><Select value={form.category || ''} onChange={e => update({ category: e.target.value })}><option value="">None</option><option value="MEN">MEN</option><option value="WOMEN">WOMEN</option><option value="MIXED">MIXED</option></Select></div>
          <div><Label>City</Label><Input value={form.city || ''} onChange={e => update({ city: e.target.value })} /></div>
          <div><Label>Country</Label><Input value={form.country || ''} onChange={e => update({ country: e.target.value })} /></div>
        </div>
        {isNew && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div><Label>Competition (optional)</Label><Select value={form.competitionId || ''} onChange={e => update({ competitionId: e.target.value, divisionId: '' })}><option value="">None</option>{(compsQ.data || []).map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></div>
            <div><Label>Division (optional)</Label><Select value={form.divisionId || ''} onChange={e => update({ divisionId: e.target.value })} disabled={!form.competitionId}><option value="">None</option>{regDivisions.map((d: any) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></div>
          </div>
        )}
      </Section>

      <Section title="Media & staff">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <ImageUpload label="Team logo" scope="team-logo" aspect={1} previewShape="square" value={form.logo} onChange={logo => update({ logo })} />
          <ImageUpload label="Coach photo" scope="team-coach" aspect={1} previewShape="square" value={form.coachPhoto} onChange={coachPhoto => update({ coachPhoto })} />
          <ImageUpload label="Team photo" scope="team-photo" aspect={16 / 9} previewShape="landscape" value={form.teamPhoto} onChange={teamPhoto => update({ teamPhoto })} />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div><Label>Coach name</Label><Input value={form.coachName || ''} onChange={e => update({ coachName: e.target.value })} /></div>
          <div><Label>Assistant coach</Label><Input value={form.assistantCoachName || ''} onChange={e => update({ assistantCoachName: e.target.value })} /></div>
          <div><Label>Manager</Label><Input value={form.managerName || ''} onChange={e => update({ managerName: e.target.value })} /></div>
        </div>
      </Section>

      <Section title="Colors & branding">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div><Label>Primary</Label><Input type="color" value={form.primaryColor || '#0ea5e9'} onChange={e => update({ primaryColor: e.target.value })} /></div>
          <div><Label>Secondary</Label><Input type="color" value={form.secondaryColor || '#0369a1'} onChange={e => update({ secondaryColor: e.target.value })} /></div>
          <div><Label>Text</Label><Input type="color" value={form.textColor || '#ffffff'} onChange={e => update({ textColor: e.target.value })} /></div>
        </div>
      </Section>

      <Section title="Players / import" defaultOpen={false}>
        {!id ? <div className="text-sm text-fg-muted">Save the team first to import players.</div> : (
          <div className="space-y-2">
            <Label>Bulk paste players (CSV or "7, K. Mensah, OH")</Label>
            <Textarea value={bulkText} onChange={e => setBulkText(e.target.value)} className="h-28 text-xs font-mono" />
            <div className="flex gap-2"><Button variant="outline" size="sm" onClick={() => runBulk(true)}>Dry-run preview</Button><Button variant="secondary" size="sm" onClick={() => runBulk(false)}>Import players</Button></div>
            {bulkPreview && <div className="text-xs text-fg-subtle">Parsed: {bulkPreview.validCount ?? bulkPreview.parsed?.validCount} valid, {bulkPreview.errorCount ?? bulkPreview.parsed?.errorCount} errors</div>}
          </div>
        )}
      </Section>

      <Section title="Competitions / enrollments" defaultOpen={false}>
        {!id ? <div className="text-sm text-fg-muted">Save the team first to manage enrollments.</div> : (
          <div className="space-y-2">
            {(enrollmentsQ.data || []).map((en: any) => (
              <div key={en.id} className="flex items-center gap-2 text-sm p-2 rounded border border-border">
                <div className="flex-1 min-w-0 truncate">{en.competition?.name || en.competitionId}</div>
                <div className="text-xs text-fg-muted">{en.division?.name || 'No division'}</div>
              </div>
            ))}
            {!(enrollmentsQ.data || []).length && <div className="text-sm text-fg-muted">Not enrolled in any competition.</div>}
          </div>
        )}
      </Section>

      <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-border bg-surface/95 backdrop-blur px-4 py-3">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-3">
          <div className="text-xs text-fg-muted">{dirty ? 'Unsaved changes' : 'All changes saved'}</div>
          <div className="flex gap-2">
            {!isNew && <Button variant="danger" onClick={() => { if (confirm('Delete this team? This cannot be undone.')) deleteMut.mutate(); }} isLoading={deleteMut.isPending}><Trash2 className="w-4 h-4" />Delete</Button>}
            <Button variant="outline" onClick={() => navigate('/teams')}>Cancel</Button>
            <Button variant="primary" onClick={() => saveMut.mutate()} isLoading={saveMut.isPending} disabled={!form.name.trim()}><Save className="w-4 h-4" />Save</Button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default TeamEditPage;
