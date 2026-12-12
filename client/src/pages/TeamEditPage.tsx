import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Plus, Save, Trash2 } from 'lucide-react';
import { COMPETITION_CATEGORIES, categoryLabel, isCategoryCompatible } from '@qwesie/shared';
import { teamsApi, competitionsApi } from '../services/api.js';
import { PageHeader } from '../components/ui/PageHeader.js';
import { Card, CardHeader, CardTitle } from '../components/ui/Card.js';
import { Button } from '../components/ui/Button.js';
import { Input, Label, Select, Textarea } from '../components/ui/Input.js';
import { ImageUpload, type ImageValue } from '../components/ui/ImageUpload.js';
import { useNotification } from '../contexts/NotificationContext.js';
import { useUnsavedChangesGuard, UnsavedChangesDialog } from '../hooks/useUnsavedChangesGuard.js';

const Section: React.FC<{ title: string; defaultOpen?: boolean; children: React.ReactNode }> = ({ title, defaultOpen = true, children }) => (
  <Card>
    <details open={defaultOpen}>
      <summary className="cursor-pointer list-none"><CardHeader><CardTitle>{title}</CardTitle></CardHeader></summary>
      <div className="pt-2 space-y-3">{children}</div>
    </details>
  </Card>
);

type EnrollRow = {
  key: string;
  id?: string;
  competitionId: string;
  originalCompetitionId?: string;
  divisionId: string;
  override: boolean;
  reason: string;
  saved?: boolean;
};

const emptyForm = () => ({
  name: '', shortName: '', code: '', city: '', country: '', category: '',
  coachName: '', assistantCoachName: '', managerName: '', assistantManagerName: '',
  staffText: '',
  logo: null as ImageValue | null, coachPhoto: null as ImageValue | null, teamPhoto: null as ImageValue | null,
  primaryColor: '#0ea5e9', secondaryColor: '#0369a1', textColor: '#ffffff',
});

function staffLinesFromJson(value: any): string {
  const rows = Array.isArray(value) ? value : [];
  return rows
    .map((row: any) => {
      const role = String(row?.role || '').trim();
      const name = String(row?.name || '').trim();
      return role && name ? `${role} | ${name}` : '';
    })
    .filter(Boolean)
    .join('\n');
}

function staffJsonFromLines(value: string): Array<{ role: string; name: string }> {
  return String(value || '')
    .split(/\r?\n/)
    .map((line) => {
      const [rolePart, ...nameParts] = line.split('|');
      const role = String(rolePart || '').trim();
      const name = nameParts.join('|').trim();
      return role && name ? { role: role.slice(0, 60), name: name.slice(0, 120) } : null;
    })
    .filter(Boolean) as Array<{ role: string; name: string }>;
}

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
  const [enrollRows, setEnrollRows] = useState<EnrollRow[]>(() => (isNew ? [{ key: 'new-1', competitionId: '', divisionId: '', override: false, reason: '', saved: false }] : []));

  const teamQ = useQuery({ queryKey: ['team', id], queryFn: () => teamsApi.get(id!), enabled: !!id });
  const compsQ = useQuery({ queryKey: ['competitions'], queryFn: competitionsApi.list });
  const enrollmentsQ = useQuery({ queryKey: ['team-enrollments', id], queryFn: () => teamsApi.listEnrollments(id!), enabled: !!id });

  useEffect(() => {
    const t = teamQ.data;
    if (!t) return;
    setForm({
      name: t.name || '', shortName: t.shortName || '', code: t.code || '', city: t.city || '', country: t.country || '', category: t.category || '',
      coachName: t.coachName || '', assistantCoachName: t.assistantCoachName || '', managerName: t.managerName || '',
      assistantManagerName: t.assistantManagerName || '', staffText: staffLinesFromJson(t.staffJson),
      logo: t.logoKey || t.logoUrl ? { key: t.logoKey || null, thumbKey: t.logoThumbKey || null, url: t.logoUrl || null, thumbUrl: t.logoThumbUrl || t.logoUrl || null } : null,
      coachPhoto: t.coachPhotoKey || t.coachPhotoUrl ? { key: t.coachPhotoKey || null, thumbKey: t.coachPhotoThumbKey || null, url: t.coachPhotoUrl || null, thumbUrl: t.coachPhotoThumbUrl || t.coachPhotoUrl || null } : null,
      teamPhoto: t.teamPhotoKey || t.teamPhotoUrl ? { key: t.teamPhotoKey || null, thumbKey: t.teamPhotoThumbKey || null, url: t.teamPhotoUrl || null, thumbUrl: t.teamPhotoThumbUrl || t.teamPhotoUrl || null } : null,
      primaryColor: t.primaryColor || '#0ea5e9', secondaryColor: t.secondaryColor || '#0369a1', textColor: t.textColor || '#ffffff',
    });
    setDirty(false);
  }, [teamQ.data]);

  useEffect(() => {
    if (!enrollmentsQ.data) return;
    setEnrollRows((enrollmentsQ.data as any[]).map((e) => ({
      key: e.id,
      id: e.id,
      competitionId: e.competitionId,
      originalCompetitionId: e.competitionId,
      divisionId: e.divisionId || '',
      override: !!e.overrideReason,
      reason: e.overrideReason || '',
      saved: true,
    })));
  }, [enrollmentsQ.data]);

  const guard = useUnsavedChangesGuard(dirty);
  const update = (patch: any) => { setForm((f: any) => ({ ...f, ...patch })); setDirty(true); };

  const competitions = (compsQ.data || []) as any[];
  const competitionsById = useMemo(() => new Map(competitions.map(c => [c.id, c])), [competitions]);

  const rowTarget = (row: EnrollRow) => {
    const comp = competitionsById.get(row.competitionId);
    const division = (comp?.divisions || []).find((d: any) => d.id === row.divisionId);
    return { comp, division, targetCategory: division?.category ?? comp?.category ?? null };
  };
  const rowMismatch = (row: EnrollRow) => {
    const { targetCategory } = rowTarget(row);
    return !isCategoryCompatible(form.category, targetCategory);
  };

  const saveMut = useMutation({
    mutationFn: async () => {
      const payload: any = {
        name: form.name, shortName: form.shortName, code: form.code || null, city: form.city || null, country: form.country || null,
        category: form.category,
        coachName: form.coachName || null, assistantCoachName: form.assistantCoachName || null, managerName: form.managerName || null,
        assistantManagerName: form.assistantManagerName || null,
        staffJson: staffJsonFromLines(form.staffText),
        logoKey: form.logo?.key || null, logoThumbKey: form.logo?.thumbKey || null, logoUrl: form.logo?.key ? null : (form.logo?.url || null),
        coachPhotoKey: form.coachPhoto?.key || null, coachPhotoThumbKey: form.coachPhoto?.thumbKey || null, coachPhotoUrl: form.coachPhoto?.key ? null : (form.coachPhoto?.url || null),
        teamPhotoKey: form.teamPhoto?.key || null, teamPhotoThumbKey: form.teamPhoto?.thumbKey || null, teamPhotoUrl: form.teamPhoto?.key ? null : (form.teamPhoto?.url || null),
        primaryColor: form.primaryColor, secondaryColor: form.secondaryColor, textColor: form.textColor,
      };
      if (!form.category) throw new Error('Category is required');
      if (isNew) {
        const created = await teamsApi.create(payload);
        const rows = enrollRows.filter(r => r.competitionId);
        for (const row of rows) {
          const { targetCategory } = rowTarget(row);
          if (!isCategoryCompatible(form.category, targetCategory) && !row.override) throw new Error('Confirm the category override for every mismatched enrollment');
          if (created?.id) {
            await teamsApi.enroll(created.id, {
              competitionId: row.competitionId,
              divisionId: row.divisionId || null,
              overrideCategory: row.override,
              overrideReason: row.reason || null,
            });
          }
        }
        return created;
      }
      return teamsApi.update(id!, payload);
    },
    onSuccess: (res: any) => {
      qc.invalidateQueries({ queryKey: ['teams'] }); qc.invalidateQueries({ queryKey: ['team', id] });
      qc.invalidateQueries({ queryKey: ['team-enrollments', res?.id || id] });
      qc.invalidateQueries({ queryKey: ['competition-enrollments'] });
      notify.success(isNew ? 'Team created' : 'Team updated');
      setDirty(false);
      guard.bypassNext();
      if (isNew && res?.id) navigate(`/teams/${res.id}/edit`, { replace: true });
      else navigate('/teams');
    },
    onError: (e: any) => notify.error(e?.response?.data?.error?.message || e.message),
  });

  const deleteMut = useMutation({
    mutationFn: async () => { if (!id) return; await teamsApi.remove(id); },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['teams'] }); notify.success('Team deleted'); setDirty(false); guard.bypassNext(); navigate('/teams'); },
    onError: (e: any) => notify.error(e?.response?.data?.error?.message || e.message),
  });

  const saveEnrollMut = useMutation({
    mutationFn: async (row: EnrollRow) => {
      if (!row.competitionId) throw new Error('Choose a competition');
      if (rowMismatch(row) && !row.override) throw new Error('Confirm the category override (and a reason for friendlies)');
      const body: any = { divisionId: row.divisionId || null, overrideCategory: row.override, overrideReason: row.reason || null };
      if (!row.id || row.originalCompetitionId !== row.competitionId) {
        if (row.id) await teamsApi.removeEnrollment(id!, row.id);
        return teamsApi.enroll(id!, { competitionId: row.competitionId, ...body });
      }
      return teamsApi.updateEnrollment(id!, row.id, body);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['team-enrollments', id] });
      qc.invalidateQueries({ queryKey: ['teams'] });
      notify.success('Enrollment saved');
    },
    onError: (e: any) => notify.error(e?.response?.data?.error?.message || e.message),
  });
  const removeEnrollMut = useMutation({
    mutationFn: (entryId: string) => teamsApi.removeEnrollment(id!, entryId),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['team-enrollments', id] }); qc.invalidateQueries({ queryKey: ['teams'] }); notify.success('Enrollment removed'); },
    onError: (e: any) => notify.error(e?.response?.data?.error?.message || e.message),
  });

  const addEnrollRow = () => {
    setEnrollRows(rows => [...rows, { key: `new-${Date.now()}`, competitionId: '', divisionId: '', override: false, reason: '', saved: false }]);
    setDirty(true);
  };
  const patchEnrollRow = (key: string, patch: Partial<EnrollRow>) => {
    setEnrollRows(rows => rows.map(r => r.key === key ? { ...r, ...patch } : r));
    setDirty(true);
  };
  const removeEnrollRow = (row: EnrollRow) => {
    if (row.id) {
      if (!confirm('Remove this enrollment?')) return;
      removeEnrollMut.mutate(row.id);
    } else {
      setEnrollRows(rows => rows.filter(r => r.key !== row.key));
      setDirty(true);
    }
  };

  const runBulk = async (dryRun: boolean) => {
    if (!id) return notify.error('Save team first');
    try { const res = await teamsApi.bulkPlayers(id, { text: bulkText, dryRun }); setBulkPreview(res.parsed || res); if (!dryRun) { notify.success(`Imported ${res.createdCount || 0} players`); qc.invalidateQueries({ queryKey: ['team', id] }); setBulkText(''); } } catch (e: any) { notify.error(e?.response?.data?.error?.message || e.message); }
  };

  const renderEnrollRow = (row: EnrollRow) => {
    const comp = competitionsById.get(row.competitionId);
    const divisions = comp?.divisions || [];
    const { targetCategory } = rowTarget(row);
    const mismatch = rowMismatch(row);
    return (
      <div key={row.key} className="rounded-xl border border-border p-3 space-y-2">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          <div>
            <Label>Competition</Label>
            <Select value={row.competitionId} onChange={e => patchEnrollRow(row.key, { competitionId: e.target.value, divisionId: '' })}>
              <option value="">Select competition</option>
              {competitions.map((c: any) => <option key={c.id} value={c.id}>{c.name}{c.category ? ` (${categoryLabel(c.category)})` : ''}</option>)}
            </Select>
          </div>
          <div>
            <Label>Division</Label>
            <Select value={row.divisionId} onChange={e => patchEnrollRow(row.key, { divisionId: e.target.value })} disabled={!row.competitionId}>
              <option value="">No division</option>
              {divisions.map((d: any) => <option key={d.id} value={d.id}>{d.name}{d.category ? ` (${categoryLabel(d.category)})` : ''}</option>)}
            </Select>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="px-2 py-0.5 rounded bg-surface-alt text-fg-muted">Team: {categoryLabel(form.category)}</span>
          <span className="px-2 py-0.5 rounded bg-surface-alt text-fg-muted">Target: {categoryLabel(targetCategory)}</span>
          {mismatch && <span className="px-2 py-0.5 rounded bg-warning/15 text-warning font-semibold">Category mismatch</span>}
          <div className="ml-auto flex gap-1">
            <Button size="sm" variant="outline" onClick={() => saveEnrollMut.mutate(row)} isLoading={saveEnrollMut.isPending} disabled={!row.competitionId || (mismatch && !row.override)}>{row.id ? 'Save' : 'Enroll'}</Button>
            <Button size="sm" variant="ghost" onClick={() => removeEnrollRow(row)}><Trash2 className="w-4 h-4" /></Button>
          </div>
        </div>
        {mismatch && (
          <div className="grid grid-cols-1 md:grid-cols-[auto_1fr] gap-2 items-center rounded-lg border border-warning/30 bg-warning/5 p-2">
            <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={row.override} onChange={e => patchEnrollRow(row.key, { override: e.target.checked })} /> Override mismatch</label>
            <Input placeholder="Reason (required for friendlies)" value={row.reason} onChange={e => patchEnrollRow(row.key, { reason: e.target.value })} />
          </div>
        )}
        {!isNew && !!row.id && row.saved && row.originalCompetitionId !== row.competitionId && <div className="text-[11px] text-warning">Saving moves this enrollment to the selected competition.</div>}
      </div>
    );
  };

  return (
    <div className="space-y-6 pb-24">
      <UnsavedChangesDialog guard={guard} />
      <PageHeader eyebrow="Registry" title={isNew ? 'Register Team' : 'Edit Team'} description="Category, profile, media and competition enrollments." actions={<Link to="/teams"><Button variant="outline"><ArrowLeft className="w-4 h-4" />Back to list</Button></Link>} />

      <Section title="Details">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div><Label>Team name *</Label><Input value={form.name} onChange={e => update({ name: e.target.value })} /></div>
          <div><Label>Short name</Label><Input value={form.shortName} onChange={e => update({ shortName: e.target.value.toUpperCase().slice(0, 4) })} /></div>
          <div><Label>Code</Label><Input value={form.code} onChange={e => update({ code: e.target.value })} /></div>
          <div>
            <Label>Category *</Label>
            <Select value={form.category || ''} onChange={e => update({ category: e.target.value })}>
              <option value="">{isNew ? 'Select category' : 'Not set'}</option>
              {COMPETITION_CATEGORIES.map(c => <option key={c} value={c}>{categoryLabel(c)}</option>)}
            </Select>
          </div>
          <div><Label>City</Label><Input value={form.city || ''} onChange={e => update({ city: e.target.value })} /></div>
          <div><Label>Country</Label><Input value={form.country || ''} onChange={e => update({ country: e.target.value })} /></div>
        </div>
        {!form.category && !isNew && <div className="text-xs text-warning">This legacy team has no category. Choose one so match setup and standings can filter it correctly.</div>}
      </Section>

      <Section title="Media & staff">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <ImageUpload label="Team logo" scope="team-logo" aspect={1} previewShape="square" value={form.logo} onChange={logo => update({ logo })} />
          <ImageUpload label="Coach photo" scope="team-coach" aspect={1} previewShape="square" value={form.coachPhoto} onChange={coachPhoto => update({ coachPhoto })} />
          <ImageUpload label="Team photo" scope="team-photo" aspect={16 / 9} previewShape="landscape" value={form.teamPhoto} onChange={teamPhoto => update({ teamPhoto })} />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div><Label>Coach name</Label><Input value={form.coachName || ''} onChange={e => update({ coachName: e.target.value })} /></div>
          <div><Label>Assistant coach</Label><Input value={form.assistantCoachName || ''} onChange={e => update({ assistantCoachName: e.target.value })} /></div>
          <div><Label>Manager</Label><Input value={form.managerName || ''} onChange={e => update({ managerName: e.target.value })} /></div>
          <div><Label>Assistant manager</Label><Input value={form.assistantManagerName || ''} onChange={e => update({ assistantManagerName: e.target.value })} /></div>
        </div>
        <div>
          <Label>Other team staff (optional)</Label>
          <Textarea
            value={form.staffText || ''}
            onChange={e => update({ staffText: e.target.value })}
            placeholder={'One per line, e.g.\nTeam Doctor | Ama Mensah\nStatistician | Kwesi Owusu'}
            className="h-24 text-xs font-mono"
          />
          <p className="text-xs text-fg-subtle mt-1">Only rows with both a role and a name are saved and shown on the Starting Six graphic.</p>
        </div>
      </Section>

      <Section title="Colors & branding">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div><Label>Primary</Label><Input type="color" value={form.primaryColor || '#0ea5e9'} onChange={e => update({ primaryColor: e.target.value })} /></div>
          <div><Label>Secondary</Label><Input type="color" value={form.secondaryColor || '#0369a1'} onChange={e => update({ secondaryColor: e.target.value })} /></div>
          <div><Label>Text</Label><Input type="color" value={form.textColor || '#ffffff'} onChange={e => update({ textColor: e.target.value })} /></div>
        </div>
      </Section>

      <Section title="Competitions and divisions">
        <div className="flex items-center justify-between gap-2">
          <div className="text-sm text-fg-muted">Enroll this team and choose its division. Mismatched categories need an override and a reason.</div>
          <Button variant="outline" size="sm" onClick={addEnrollRow}><Plus className="w-4 h-4" />Add enrollment</Button>
        </div>
        <div className="space-y-2">
          {enrollRows.map(renderEnrollRow)}
          {!enrollRows.length && <div className="text-sm text-fg-muted">Not enrolled in any competition.</div>}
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

      <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-border bg-surface/95 backdrop-blur px-4 py-3">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-3">
          <div className="text-xs text-fg-muted">{dirty ? 'Unsaved changes' : 'All changes saved'}</div>
          <div className="flex gap-2">
            {!isNew && <Button variant="danger" onClick={() => { if (confirm('Delete this team? This cannot be undone.')) deleteMut.mutate(); }} isLoading={deleteMut.isPending}><Trash2 className="w-4 h-4" />Delete</Button>}
            <Button variant="outline" onClick={() => navigate('/teams')}>Cancel</Button>
            <Button variant="primary" onClick={() => saveMut.mutate()} isLoading={saveMut.isPending} disabled={!form.name.trim() || !form.category}><Save className="w-4 h-4" />Save</Button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default TeamEditPage;
