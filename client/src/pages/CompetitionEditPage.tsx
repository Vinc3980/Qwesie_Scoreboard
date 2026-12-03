import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowDown, ArrowLeft, ArrowUp, Plus, Save, Trash2, Users } from 'lucide-react';
import {
  COMPETITION_CATEGORIES,
  DIVISION_PRESETS,
  categoryLabel,
  isCategoryCompatible,
} from '@qwesie/shared';
import { competitionsApi, teamsApi } from '../services/api.js';
import { PageHeader } from '../components/ui/PageHeader.js';
import { Card, CardHeader, CardTitle } from '../components/ui/Card.js';
import { Button } from '../components/ui/Button.js';
import { Input, Label, Select } from '../components/ui/Input.js';
import { ImageUpload, type ImageValue } from '../components/ui/ImageUpload.js';
import { useNotification } from '../contexts/NotificationContext.js';
import { useUnsavedChangesGuard, UnsavedChangesDialog } from '../hooks/useUnsavedChangesGuard.js';

const Section: React.FC<{ title: string; defaultOpen?: boolean; children: React.ReactNode }> = ({ title, defaultOpen = true, children }) => (
  <Card><details open={defaultOpen}><summary className="cursor-pointer list-none"><CardHeader><CardTitle>{title}</CardTitle></CardHeader></summary><div className="pt-2 space-y-3">{children}</div></details></Card>
);

type DivRow = {
  id?: string;
  name: string;
  category: string;
  ageGroup: string;
  plannedTeamCount: number;
  order: number;
  _count?: { entries?: number; matches?: number };
};

const emptyDivision = (order = 0): DivRow => ({ name: `Division ${order + 1}`, category: '', ageGroup: '', plannedTeamCount: 0, order });

function mapDivision(d: any, index: number): DivRow {
  return {
    id: d.id,
    name: String(d.name || ''),
    category: d.category || '',
    ageGroup: d.ageGroup || '',
    plannedTeamCount: Number(d.plannedTeamCount || 0),
    order: d.order != null ? Number(d.order) : index,
    _count: d._count,
  };
}

export const CompetitionEditPage: React.FC = () => {
  const { id } = useParams();
  const isNew = !id;
  const navigate = useNavigate();
  const notify = useNotification();
  const qc = useQueryClient();
  const [dirty, setDirty] = useState(false);
  const [form, setForm] = useState<any>({ name: '', season: '', organizer: '', description: '', logo: null as ImageValue | null, brandKit: null, category: '', ageGroup: '' });
  const [divisions, setDivisions] = useState<DivRow[]>(() => (isNew ? [emptyDivision(0)] : []));
  const [teamIds, setTeamIds] = useState<string[]>([]);
  const [assignDivisionId, setAssignDivisionId] = useState('');

  const compQ = useQuery({ queryKey: ['competition', id], queryFn: () => competitionsApi.get(id!), enabled: !!id });
  const divQ = useQuery({ queryKey: ['competition-divisions', id], queryFn: () => competitionsApi.divisions(id!), enabled: !!id });
  const teamsQ = useQuery({ queryKey: ['teams'], queryFn: teamsApi.list, enabled: !!id });
  const enrollmentsQ = useQuery({ queryKey: ['competition-enrollments', id], queryFn: () => competitionsApi.listEnrollments(id!), enabled: !!id });

  useEffect(() => {
    const c = compQ.data;
    if (!c) return;
    setForm({ name: c.name || '', season: c.season || '', organizer: c.organizer || '', description: c.description || '', logo: c.logoKey || c.logoUrl ? { key: c.logoKey || null, thumbKey: c.logoThumbKey || null, url: c.logoUrl || null, thumbUrl: c.logoThumbUrl || c.logoUrl || null } : null, brandKit: c.brandKit || null, category: c.category || '', ageGroup: c.ageGroup || '' });
    setDirty(false);
  }, [compQ.data]);

  useEffect(() => {
    if (!divQ.data) return;
    setDivisions((divQ.data as any[]).map(mapDivision));
  }, [divQ.data]);

  const guard = useUnsavedChangesGuard(dirty);
  const update = (patch: any) => { setForm((f: any) => ({ ...f, ...patch })); setDirty(true); };
  const updateDivision = (index: number, patch: Partial<DivRow>) => {
    setDivisions((rows) => rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
    setDirty(true);
  };

  const saveMut = useMutation({
    mutationFn: async () => {
      const category = form.category || null;
      const payload: any = {
        name: form.name,
        season: form.season || null,
        organizer: form.organizer || null,
        description: form.description || null,
        category,
        ageGroup: form.ageGroup || null,
        logoKey: form.logo?.key || null,
        logoThumbKey: form.logo?.thumbKey || null,
        logoUrl: form.logo?.key ? null : (form.logo?.url || null),
        brandKit: form.brandKit || null,
      };
      if (isNew) {
        const seen = new Set<string>();
        const clean = divisions.map((d, i) => ({ ...d, order: i })).filter(d => d.name.trim());
        for (const d of clean) {
          const key = d.name.trim().toLowerCase();
          if (seen.has(key)) throw new Error(`Duplicate division name: ${d.name.trim()}`);
          seen.add(key);
        }
        payload.divisions = clean.map((d) => ({
          name: d.name.trim(),
          order: d.order,
          category: d.category || null,
          ageGroup: d.ageGroup || null,
          plannedTeamCount: Number(d.plannedTeamCount) || 0,
        }));
        return competitionsApi.create(payload);
      }
      return competitionsApi.update(id!, payload);
    },
    onSuccess: (res: any) => {
      qc.invalidateQueries({ queryKey: ['competitions'] });
      qc.invalidateQueries({ queryKey: ['competition', id] });
      qc.invalidateQueries({ queryKey: ['competition-divisions', id] });
      notify.success(isNew ? 'Competition created' : 'Competition updated');
      setDirty(false);
      guard.bypassNext();
      if (isNew && res?.id) navigate(`/competitions/${res.id}/edit`, { replace: true });
      else navigate('/competitions');
    },
    onError: (e: any) => notify.error(e?.response?.data?.error?.message || e.message),
  });

  const createDivisionMut = useMutation({
    mutationFn: (body: any) => competitionsApi.createDivision(id!, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['competition-divisions', id] });
      qc.invalidateQueries({ queryKey: ['competitions'] });
      notify.success('Division created');
    },
    onError: (e: any) => notify.error(e?.response?.data?.error?.message || e.message),
  });
  const saveDivisionMut = useMutation({
    mutationFn: ({ divisionId, body }: any) => competitionsApi.updateDivision(id!, divisionId, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['competition-divisions', id] }),
    onError: (e: any) => notify.error(e?.response?.data?.error?.message || e.message),
  });
  const deleteDivisionMut = useMutation({
    mutationFn: (divisionId: string) => competitionsApi.deleteDivision(id!, divisionId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['competition-divisions', id] });
      qc.invalidateQueries({ queryKey: ['competition-enrollments', id] });
      qc.invalidateQueries({ queryKey: ['competitions'] });
      notify.success('Division deleted');
    },
    onError: (e: any) => notify.error(e?.response?.data?.error?.message || e.message),
  });
  const assignMut = useMutation({
    mutationFn: () => competitionsApi.enrollTeams(id!, { teamIds, divisionId: assignDivisionId || null }),
    onSuccess: () => {
      setTeamIds([]);
      qc.invalidateQueries({ queryKey: ['competition-enrollments', id] });
      qc.invalidateQueries({ queryKey: ['competition-divisions', id] });
      qc.invalidateQueries({ queryKey: ['competitions'] });
      notify.success('Teams assigned');
    },
    onError: (e: any) => notify.error(e?.response?.data?.error?.message || e.message),
  });
  const moveEnrollmentMut = useMutation({
    mutationFn: ({ entryId, divisionId }: any) => competitionsApi.updateEnrollment(id!, entryId, { divisionId: divisionId || null }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['competition-enrollments', id] });
      qc.invalidateQueries({ queryKey: ['competition-divisions', id] });
    },
    onError: (e: any) => notify.error(e?.response?.data?.error?.message || e.message),
  });
  const removeEnrollmentMut = useMutation({
    mutationFn: (entryId: string) => competitionsApi.removeEnrollment(id!, entryId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['competition-enrollments', id] });
      qc.invalidateQueries({ queryKey: ['competition-divisions', id] });
    },
    onError: (e: any) => notify.error(e?.response?.data?.error?.message || e.message),
  });

  const enrollments = (enrollmentsQ.data || []) as any[];
  const enrolledTeamIds = useMemo(() => new Set(enrollments.map((e) => e.teamId || e.team?.id)), [enrollments]);
  const allTeams = (teamsQ.data || []) as any[];
  const compatibleTeams = useMemo(
    () => allTeams.filter((t) => !enrolledTeamIds.has(t.id) && isCategoryCompatible(t.category, form.category)),
    [allTeams, enrolledTeamIds, form.category],
  );
  const mismatchCount = useMemo(
    () => allTeams.filter((t) => !enrolledTeamIds.has(t.id) && !isCategoryCompatible(t.category, form.category)).length,
    [allTeams, enrolledTeamIds, form.category],
  );

  const addPreset = (names: string[]) => {
    const existing = new Set(divisions.map(d => d.name.trim().toLowerCase()));
    const additions = names.filter(n => !existing.has(n.toLowerCase()));
    if (!additions.length) return;
    if (isNew) {
      setDivisions(rows => [...rows, ...additions.map((name, i) => ({ ...emptyDivision(rows.length + i), name, category: form.category || '', ageGroup: form.ageGroup || '' }))]);
      setDirty(true);
      return;
    }
    additions.forEach((name, i) => createDivisionMut.mutate({ name, category: form.category || null, ageGroup: form.ageGroup || null, plannedTeamCount: 0, order: divisions.length + i }));
  };

  const addDivision = () => {
    const row = { ...emptyDivision(divisions.length), name: '', category: form.category || '', ageGroup: form.ageGroup || '' };
    if (isNew) {
      setDivisions(rows => [...rows, row]);
      setDirty(true);
    } else {
      createDivisionMut.mutate({ name: 'New division', category: row.category || null, ageGroup: row.ageGroup || null, plannedTeamCount: 0 });
    }
  };

  const commitDivision = (row: DivRow) => {
    if (!row.id || !row.name.trim()) return;
    saveDivisionMut.mutate({
      divisionId: row.id,
      body: {
        name: row.name.trim(),
        category: row.category || null,
        ageGroup: row.ageGroup || null,
        plannedTeamCount: Number(row.plannedTeamCount) || 0,
        order: row.order,
      },
    });
  };

  const moveDivision = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= divisions.length) return;
    const next = [...divisions];
    const [row] = next.splice(index, 1);
    next.splice(target, 0, row);
    const reordered = next.map((r, i) => ({ ...r, order: i }));
    setDivisions(reordered);
    setDirty(true);
    if (id) {
      reordered.forEach(r => { if (r.id) saveDivisionMut.mutate({ divisionId: r.id, body: { order: r.order } }); });
    }
  };

  const removeDivision = (index: number) => {
    const row = divisions[index];
    if (isNew) {
      setDivisions(rows => rows.filter((_, i) => i !== index).map((r, i) => ({ ...r, order: i })));
      setDirty(true);
      return;
    }
    if (!row?.id) return;
    if (!confirm(`Delete ${row.name}? Divisions with teams or matches cannot be deleted until they are moved.`)) return;
    deleteDivisionMut.mutate(row.id);
  };

  return (
    <div className="space-y-6 pb-24">
      <UnsavedChangesDialog guard={guard} />
      <PageHeader eyebrow="Structure" title={isNew ? 'Create Competition' : 'Edit Competition'} description="Category, divisions, enrolled teams and broadcast defaults." actions={<Link to="/competitions"><Button variant="outline"><ArrowLeft className="w-4 h-4" />Back to list</Button></Link>} />

      {!isNew && !form.category && (
        <div className="rounded-xl border border-warning/40 bg-warning/10 p-3 text-sm text-fg">
          <span className="font-semibold">Set a category</span> for this legacy competition so divisions, team filters and graphics can label it correctly.
        </div>
      )}

      <Section title="Details">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div><Label>Name</Label><Input value={form.name} onChange={e => update({ name: e.target.value })} /></div>
          <div><Label>Season</Label><Input value={form.season || ''} onChange={e => update({ season: e.target.value })} /></div>
          <div><Label>Organizer</Label><Input value={form.organizer || ''} onChange={e => update({ organizer: e.target.value })} /></div>
          <div><Label>Description</Label><Input value={form.description || ''} onChange={e => update({ description: e.target.value })} /></div>
        </div>
        <div>
          <Label>Category{isNew ? ' *' : ''}</Label>
          <div className="flex flex-wrap gap-4 pt-1">
            {COMPETITION_CATEGORIES.map((cat) => (
              <label key={cat} className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm cursor-pointer ${form.category === cat ? 'border-primary bg-primary/10' : 'border-border'}`}>
                <input type="radio" name="competition-category" value={cat} checked={form.category === cat} onChange={() => update({ category: cat })} />
                {categoryLabel(cat)}
              </label>
            ))}
            {!isNew && (
              <label className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm cursor-pointer ${!form.category ? 'border-primary bg-primary/10' : 'border-border'}`}>
                <input type="radio" name="competition-category" value="" checked={!form.category} onChange={() => update({ category: '' })} />
                Not set
              </label>
            )}
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div><Label>Age group (optional)</Label><Input placeholder="U18, Senior..." value={form.ageGroup || ''} onChange={e => update({ ageGroup: e.target.value })} /></div>
        </div>
        <div><Label>Competition logo</Label><ImageUpload value={form.logo} scope="team-logo" aspect={1} previewShape="square" onChange={(logo) => update({ logo })} /></div>
      </Section>

      <Section title="Branding" defaultOpen={false}>
        <div className="text-sm text-fg-muted">Brand kit JSON (advanced). Use Competitions list for full branding controls if needed.</div>
        <textarea className="w-full min-h-[140px] rounded-xl border border-border bg-surface-sunken px-3 py-2 text-xs font-mono text-fg" value={form.brandKit ? JSON.stringify(form.brandKit, null, 2) : ''} onChange={e => { try { update({ brandKit: e.target.value.trim() ? JSON.parse(e.target.value) : null }); } catch { /* keep typing */ } }} placeholder='{"primary":"#112233","teamColorProminence":"thin"}' />
      </Section>

      <Section title="Divisions">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-fg-muted">Presets:</span>
          {DIVISION_PRESETS.map(p => (
            <Button key={p.id} variant="outline" size="sm" onClick={() => addPreset(p.names)}>{p.label}</Button>
          ))}
          <Button variant="secondary" size="sm" onClick={addDivision}><Plus className="w-4 h-4" />Add division</Button>
        </div>

        <div className="space-y-2">
          {divisions.map((d, index) => {
            const entryCount = d._count?.entries ?? 0;
            const matchCount = d._count?.matches ?? 0;
            return (
              <div key={d.id || `new-${index}`} className="rounded-xl border border-border p-3 space-y-2 bg-surface-subtle/30">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-end">
                  <div className="md:col-span-3"><Label>Name</Label><Input value={d.name} onChange={e => updateDivision(index, { name: e.target.value })} onBlur={() => commitDivision(d)} /></div>
                  <div className="md:col-span-2"><Label>Category</Label>
                    <Select value={d.category} onChange={e => { updateDivision(index, { category: e.target.value }); if (d.id) saveDivisionMut.mutate({ divisionId: d.id, body: { category: e.target.value || null } }); }}>
                      <option value="">Inherit ({categoryLabel(form.category)})</option>
                      {COMPETITION_CATEGORIES.map(c => <option key={c} value={c}>{categoryLabel(c)}</option>)}
                    </Select>
                  </div>
                  <div className="md:col-span-2"><Label>Age group</Label><Input value={d.ageGroup} onChange={e => updateDivision(index, { ageGroup: e.target.value })} onBlur={() => commitDivision(d)} /></div>
                  <div className="md:col-span-2"><Label>Planned teams</Label><Input type="number" min={0} value={d.plannedTeamCount} onChange={e => updateDivision(index, { plannedTeamCount: Number(e.target.value) || 0 })} onBlur={() => commitDivision(d)} /></div>
                  <div className="md:col-span-3 flex items-center justify-between gap-1">
                    <div className="text-[11px] text-fg-muted leading-tight">{entryCount} enrolled · {matchCount} matches<br />{d.plannedTeamCount ? `${entryCount}/${d.plannedTeamCount} planned` : 'No target'}</div>
                    <div className="flex gap-1">
                      <Button variant="ghost" size="sm" title="Move up" onClick={() => moveDivision(index, -1)} disabled={index === 0}><ArrowUp className="w-4 h-4" /></Button>
                      <Button variant="ghost" size="sm" title="Move down" onClick={() => moveDivision(index, 1)} disabled={index === divisions.length - 1}><ArrowDown className="w-4 h-4" /></Button>
                      <Button variant="ghost" size="sm" title="Delete division" onClick={() => removeDivision(index)}><Trash2 className="w-4 h-4" /></Button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
          {!divisions.length && <div className="text-sm text-fg-muted">No divisions yet. Add one or choose a preset.</div>}
        </div>
        {!isNew && <div className="text-xs text-fg-muted">A division that has teams or matches cannot be deleted until those are moved. Rename/reorder save immediately.</div>}
      </Section>

      {!isNew && (
        <Section title="Teams" defaultOpen={false}>
          <div className="flex items-center gap-2 text-sm text-fg-muted"><Users className="w-4 h-4" /> Enroll compatible teams and place them in a division.</div>
          {mismatchCount > 0 && <div className="text-xs text-warning">Hidden {mismatchCount} team(s) whose category does not match {categoryLabel(form.category)}. Team enrollments can override with a reason from the team page.</div>}

          <div className="rounded-xl border border-border p-3 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="outline" onClick={() => setTeamIds(compatibleTeams.map(t => t.id))}>Select all compatible</Button>
              <Button size="sm" variant="outline" onClick={() => setTeamIds([])}>Clear</Button>
              <Select className="w-48" value={assignDivisionId} onChange={e => setAssignDivisionId(e.target.value)}>
                <option value="">No division</option>
                {divisions.filter(d => d.id).map(d => <option key={d.id} value={d.id!}>{d.name}</option>)}
              </Select>
              <Button size="sm" variant="primary" disabled={!teamIds.length || assignMut.isPending} onClick={() => assignMut.mutate()} isLoading={assignMut.isPending}>Assign {teamIds.length || ''}</Button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-1 max-h-64 overflow-auto">
              {compatibleTeams.map((t: any) => (
                <label key={t.id} className="flex items-center gap-2 text-sm p-2 rounded border border-border">
                  <input type="checkbox" checked={teamIds.includes(t.id)} onChange={() => setTeamIds(ids => ids.includes(t.id) ? ids.filter(x => x !== t.id) : [...ids, t.id])} />
                  <span className="flex-1 truncate">{t.name}</span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-surface-alt">{categoryLabel(t.category)}</span>
                </label>
              ))}
              {!compatibleTeams.length && <div className="text-sm text-fg-muted p-2">No compatible unenrolled teams. Register teams with the {categoryLabel(form.category)} category.</div>}
            </div>
          </div>

          <div className="space-y-1">
            <div className="text-sm font-semibold text-fg">Enrolled teams ({enrollments.length})</div>
            {enrollments.map((en: any) => {
              const mismatch = !isCategoryCompatible(en.team?.category, en.division?.category ?? form.category);
              return (
                <div key={en.id} className="flex flex-wrap items-center gap-2 text-sm p-2 rounded border border-border">
                  <span className="flex-1 min-w-0 truncate">{en.team?.name || en.teamId}</span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-surface-alt">{categoryLabel(en.team?.category)}</span>
                  <Select className="w-44" value={en.divisionId || ''} onChange={e => moveEnrollmentMut.mutate({ entryId: en.id, divisionId: e.target.value })}>
                    <option value="">No division</option>
                    {divisions.filter(d => d.id).map(d => <option key={d.id} value={d.id!}>{d.name}</option>)}
                  </Select>
                  {mismatch && <span className="text-[10px] text-warning">category mismatch</span>}
                  <Button variant="ghost" size="sm" onClick={() => removeEnrollmentMut.mutate(en.id)}><Trash2 className="w-4 h-4" /></Button>
                </div>
              );
            })}
            {!enrollments.length && <div className="text-sm text-fg-muted">No teams enrolled yet.</div>}
          </div>
        </Section>
      )}

      <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-border bg-surface/95 backdrop-blur px-4 py-3">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-3">
          <div className="text-xs text-fg-muted">{dirty ? 'Unsaved changes' : 'All changes saved'}</div>
          <div className="flex gap-2"><Button variant="outline" onClick={() => navigate('/competitions')}>Cancel</Button><Button variant="primary" onClick={() => saveMut.mutate()} isLoading={saveMut.isPending} disabled={!form.name.trim() || (isNew && !form.category)}><Save className="w-4 h-4" />Save</Button></div>
        </div>
      </div>
    </div>
  );
};

export default CompetitionEditPage;
