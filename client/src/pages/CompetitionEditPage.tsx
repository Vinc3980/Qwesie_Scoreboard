import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams, useBlocker } from 'react-router-dom';
import { ArrowLeft, Save } from 'lucide-react';
import { competitionsApi } from '../services/api.js';
import { PageHeader } from '../components/ui/PageHeader.js';
import { Card, CardHeader, CardTitle } from '../components/ui/Card.js';
import { Button } from '../components/ui/Button.js';
import { Input, Label, Select } from '../components/ui/Input.js';
import { ImageUpload, type ImageValue } from '../components/ui/ImageUpload.js';
import { useNotification } from '../contexts/NotificationContext.js';

const Section: React.FC<{ title: string; defaultOpen?: boolean; children: React.ReactNode }> = ({ title, defaultOpen = true, children }) => (
  <Card><details open={defaultOpen}><summary className="cursor-pointer list-none"><CardHeader><CardTitle>{title}</CardTitle></CardHeader></summary><div className="pt-2 space-y-3">{children}</div></details></Card>
);

export const CompetitionEditPage: React.FC = () => {
  const { id } = useParams();
  const isNew = !id;
  const navigate = useNavigate();
  const notify = useNotification();
  const qc = useQueryClient();
  const [dirty, setDirty] = useState(false);
  const [form, setForm] = useState<any>({ name: '', season: '', organizer: '', description: '', logo: null as ImageValue | null, brandKit: null, category: '', ageGroup: '' });

  const compQ = useQuery({ queryKey: ['competition', id], queryFn: () => competitionsApi.get(id!), enabled: !!id });
  const divQ = useQuery({ queryKey: ['competition-divisions', id], queryFn: () => competitionsApi.divisions(id!), enabled: !!id });

  useEffect(() => {
    const c = compQ.data;
    if (!c) return;
    setForm({ name: c.name || '', season: c.season || '', organizer: c.organizer || '', description: c.description || '', logo: c.logoKey || c.logoUrl ? { key: c.logoKey || null, thumbKey: c.logoThumbKey || null, url: c.logoUrl || null, thumbUrl: c.logoThumbUrl || c.logoUrl || null } : null, brandKit: c.brandKit || null, category: c.category || '', ageGroup: c.ageGroup || '' });
    setDirty(false);
  }, [compQ.data]);

  const blocker = useBlocker(dirty);
  useEffect(() => { if (blocker.state === 'blocked') { if (window.confirm('You have unsaved changes. Leave this page?')) blocker.proceed(); else blocker.reset(); } }, [blocker]);
  useEffect(() => { const h = (e: BeforeUnloadEvent) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } }; window.addEventListener('beforeunload', h); return () => window.removeEventListener('beforeunload', h); }, [dirty]);
  const update = (patch: any) => { setForm((f: any) => ({ ...f, ...patch })); setDirty(true); };

  const saveMut = useMutation({
    mutationFn: async () => {
      const payload: any = { name: form.name, season: form.season || null, organizer: form.organizer || null, description: form.description || null, logoKey: form.logo?.key || null, logoThumbKey: form.logo?.thumbKey || null, logoUrl: form.logo?.key ? null : (form.logo?.url || null), brandKit: form.brandKit || null };
      return isNew ? competitionsApi.create(payload) : competitionsApi.update(id!, payload);
    },
    onSuccess: (res: any) => { qc.invalidateQueries({ queryKey: ['competitions'] }); qc.invalidateQueries({ queryKey: ['competition', id] }); notify.success(isNew ? 'Competition created' : 'Competition updated'); setDirty(false); if (isNew && res?.id) navigate(`/competitions/${res.id}/edit`, { replace: true }); else navigate('/competitions'); },
    onError: (e: any) => notify.error(e?.response?.data?.error?.message || e.message),
  });

  const [newDiv, setNewDiv] = useState({ name: '', category: '', ageGroup: '' });
  const addDivMut = useMutation({ mutationFn: () => competitionsApi.createDivision(id!, { name: newDiv.name, category: newDiv.category || null, ageGroup: newDiv.ageGroup || null }), onSuccess: () => { setNewDiv({ name: '', category: '', ageGroup: '' }); qc.invalidateQueries({ queryKey: ['competition-divisions', id] }); notify.success('Division created'); }, onError: (e: any) => notify.error(e?.response?.data?.error?.message || e.message) });

  return (
    <div className="space-y-6 pb-24">
      <PageHeader eyebrow="Structure" title={isNew ? 'Create Competition' : 'Edit Competition'} description="Full-page competition editor with collapsible sections." actions={<Link to="/competitions"><Button variant="outline"><ArrowLeft className="w-4 h-4" />Back to list</Button></Link>} />

      <Section title="Details">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div><Label>Name</Label><Input value={form.name} onChange={e => update({ name: e.target.value })} /></div>
          <div><Label>Season</Label><Input value={form.season || ''} onChange={e => update({ season: e.target.value })} /></div>
          <div><Label>Organizer</Label><Input value={form.organizer || ''} onChange={e => update({ organizer: e.target.value })} /></div>
          <div><Label>Description</Label><Input value={form.description || ''} onChange={e => update({ description: e.target.value })} /></div>
        </div>
        <div><Label>Competition logo</Label><ImageUpload value={form.logo} scope="team-logo" aspect={1} previewShape="square" onChange={(logo)=>update({ logo })} /></div>
      </Section>

      <Section title="Branding" defaultOpen={false}>
        <div className="text-sm text-fg-muted">Brand kit JSON (advanced). Use Competitions list for full branding controls if needed.</div>
        <textarea className="w-full min-h-[140px] rounded-xl border border-border bg-surface-sunken px-3 py-2 text-xs font-mono text-fg" value={form.brandKit ? JSON.stringify(form.brandKit, null, 2) : ''} onChange={e => { try { update({ brandKit: e.target.value.trim() ? JSON.parse(e.target.value) : null }); } catch { /* keep typing */ } }} placeholder='{"primary":"#112233","teamColorProminence":"thin"}' />
      </Section>

      <Section title="Divisions" defaultOpen={!isNew}>
        {!id ? <div className="text-sm text-fg-muted">Save the competition first to manage divisions.</div> : (
          <div className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
              <Input placeholder="Division name" value={newDiv.name} onChange={e => setNewDiv({ ...newDiv, name: e.target.value })} />
              <Select value={newDiv.category} onChange={e => setNewDiv({ ...newDiv, category: e.target.value })}><option value="">Category</option><option value="MEN">MEN</option><option value="WOMEN">WOMEN</option><option value="MIXED">MIXED</option></Select>
              <Input placeholder="Age group (U18, Senior...)" value={newDiv.ageGroup} onChange={e => setNewDiv({ ...newDiv, ageGroup: e.target.value })} />
              <Button variant="outline" onClick={() => newDiv.name.trim() && addDivMut.mutate()} isLoading={addDivMut.isPending}>Add division</Button>
            </div>
            <div className="space-y-1">
              {(divQ.data || []).map((d: any) => <div key={d.id} className="flex items-center gap-2 text-sm p-2 rounded border border-border"><span className="flex-1">{d.name}</span>{d.category && <span className="text-xs px-2 py-0.5 rounded bg-surface-alt">{d.category}</span>}{d.ageGroup && <span className="text-xs text-fg-muted">{d.ageGroup}</span>}</div>)}
              {!(divQ.data || []).length && <div className="text-sm text-fg-muted">No divisions.</div>}
            </div>
          </div>
        )}
      </Section>

      <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-border bg-surface/95 backdrop-blur px-4 py-3">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-3">
          <div className="text-xs text-fg-muted">{dirty ? 'Unsaved changes' : 'All changes saved'}</div>
          <div className="flex gap-2"><Button variant="outline" onClick={() => navigate('/competitions')}>Cancel</Button><Button variant="primary" onClick={() => saveMut.mutate()} isLoading={saveMut.isPending} disabled={!form.name.trim()}><Save className="w-4 h-4" />Save</Button></div>
        </div>
      </div>
    </div>
  );
};

export default CompetitionEditPage;
