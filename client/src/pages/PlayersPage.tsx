import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Edit3, Plus, Search, Trash2, Upload, AlertTriangle } from 'lucide-react';
import { playersApi, teamsApi } from '../services/api.js';
import { PageHeader } from '../components/ui/PageHeader.js';
import { Card, CardHeader, CardTitle } from '../components/ui/Card.js';
import { Button } from '../components/ui/Button.js';
import { Input, Label, Select, Textarea } from '../components/ui/Input.js';
import { Modal } from '../components/ui/Modal.js';
import { useNotification } from '../contexts/NotificationContext.js';
import { ImageUpload, type ImageValue } from '../components/ui/ImageUpload.js';
import { Avatar } from '../components/ui/Avatar.js';
import { parseDelimitedText, normalizeImportRow, validatePlayerImportRows, PLAYER_IMPORT_HEADERS, toPlayerCsv } from '@qwesie/shared';

function ageFromDob(dob: any): number | null {
  if (!dob) return null;
  const d = new Date(dob);
  if (Number.isNaN(d.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - d.getFullYear();
  const m = now.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) age--;
  return age >= 0 ? age : null;
}

const emptyForm = (teamId = '') => ({
  teamId, firstName: '', lastName: '', displayName: '', jerseyNumber: '', heightCm: '', dateOfBirth: '',
  position: '', isCaptain: false, isLibero: false,
  photo: null as ImageValue | null,
});

type ImportResultRow = { rowNumber: number; raw: any; data?: any; errors: any[]; warnings: any[]; valid: boolean; teamId?: string; team?: string };

export const PlayersPage: React.FC = () => {
  const notify = useNotification(); const qc = useQueryClient();
  const [q, setQ] = useState(''); const [teamFilter, setTeamFilter] = useState('');
  const [editing, setEditing] = useState<any | null>(null);
  const [form, setForm] = useState<any>(emptyForm());
  const [bulkTeam, setBulkTeam] = useState(''); const [bulkText, setBulkText] = useState('');
  const [visibleCount, setVisibleCount] = useState(80);
  const [importOpen, setImportOpen] = useState(false);
  const [importTeamId, setImportTeamId] = useState('');
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [importText, setImportText] = useState('');
  const [importHeaders, setImportHeaders] = useState<string[]>([]);
  const [importRows, setImportRows] = useState<ImportResultRow[]>([]);
  const [importSummary, setImportSummary] = useState<any>(null);
  const [importBusy, setImportBusy] = useState(false);
  const [showCleanup, setShowCleanup] = useState(false);
  React.useEffect(() => { setVisibleCount(80); }, [q, teamFilter]);

  const teamsQ = useQuery({ queryKey: ['teams'], queryFn: teamsApi.list });
  const playersQ = useQuery({ queryKey: ['players', teamFilter], queryFn: () => playersApi.list(teamFilter || undefined) });
  const teams = teamsQ.data || [];
  const players = (playersQ.data || []).filter((p: any) => `${p.displayName || ''} ${p.firstName || ''} ${p.lastName || ''} ${p.jerseyNumber || ''}`.toLowerCase().includes(q.toLowerCase()));

  const saveMut = useMutation({
    mutationFn: async () => {
      const payload: any = {
        teamId: form.teamId || null,
        firstName: form.firstName, lastName: form.lastName, displayName: form.displayName || null,
        jerseyNumber: form.jerseyNumber === '' ? null : Number(form.jerseyNumber),
        heightCm: form.heightCm === '' ? null : Number(form.heightCm),
        dateOfBirth: form.dateOfBirth || null,
        position: form.position || null, isCaptain: !!form.isCaptain, isLibero: !!form.isLibero,
        photoKey: form.photo?.key || null, thumbKey: form.photo?.thumbKey || null,
        photoUrl: form.photo?.key ? null : (form.photo?.url || null),
      };
      return editing?.id ? playersApi.update(editing.id, payload) : playersApi.create(payload);
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['players'] }); qc.invalidateQueries({ queryKey: ['teams'] }); notify.success(editing?.id ? 'Player updated' : 'Player created'); setEditing(null); },
    onError: (e: any) => notify.error(e?.response?.data?.error?.message || e.message),
  });
  const delMut = useMutation({ mutationFn: (id: string) => playersApi.remove(id), onSuccess: () => { qc.invalidateQueries({ queryKey: ['players'] }); notify.success('Player deleted'); }, onError: (e: Error) => notify.error(e.message) });

  const openEdit = (p: any) => {
    setEditing(p);
    const dob = p.dateOfBirth ? String(p.dateOfBirth).slice(0, 10) : '';
    setForm({
      teamId: p.teamId || '', firstName: p.firstName || '', lastName: p.lastName || '', displayName: p.displayName || '',
      jerseyNumber: p.jerseyNumber ?? '', heightCm: p.heightCm ?? '', dateOfBirth: dob, position: p.position || '',
      isCaptain: !!p.isCaptain, isLibero: !!p.isLibero,
      photo: (p.photoKey || p.photoUrl) ? { key: p.photoKey || null, thumbKey: p.thumbKey || null, url: p.photoUrl || null, thumbUrl: p.thumbUrl || p.photoUrl || null } : null,
    });
  };

  const exportCsv = () => {
    const rows = players.map((p: any) => {
      const team = p.team || teams.find((t: any) => t.id === p.teamId);
      return { ...p, teamCode: team?.shortName || team?.name || '' };
    });
    const blob = new Blob([toPlayerCsv(rows)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'players.csv'; a.click();
  };

  const downloadTemplate = () => {
    const sample = [{ teamCode: 'HOM', firstName: 'Jane', lastName: 'Doe', displayName: '', jerseyNumber: 7, position: 'OH', isCaptain: false, isLibero: false, heightCm: 180, dateOfBirth: '2005-06-15' }];
    const blob = new Blob([toPlayerCsv(sample)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'player-import-template.csv'; a.click();
  };

  const runImportPreview = async (text: string, teamId = importTeamId, mode = importMode) => {
    setImportBusy(true);
    try {
      const res = await playersApi.import({ text, teamId: teamId || undefined, mode, dryRun: true });
      setImportHeaders(res.headers || []);
      setImportRows(res.rows || []);
      setImportSummary(res.summary || null);
    } catch (e: any) {
      notify.error(e?.response?.data?.error?.message || e.message || 'Import preview failed');
    } finally { setImportBusy(false); }
  };

  const onImportFile = async (file?: File) => {
    if (!file) return;
    const name = file.name.toLowerCase();
    setImportSummary(null); setImportRows([]); setImportHeaders([]);
    try {
      if (name.endsWith('.xlsx') || name.endsWith('.xls')) {
        const XLSX = await import('xlsx');
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(buf, { type: 'array' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const csv = XLSX.utils.sheet_to_csv(ws);
        setImportText(csv);
        await runImportPreview(csv);
      } else {
        const text = await file.text();
        setImportText(text);
        await runImportPreview(text);
      }
    } catch (e: any) {
      notify.error(e?.message || 'Failed to read file');
    }
  };

  const commitImport = async () => {
    if (!importText.trim()) return notify.error('Choose a file or paste data first');
    if (importRows.some(r => !r.valid)) return notify.error('Fix invalid rows before importing');
    setImportBusy(true);
    try {
      const res = await playersApi.import({ text: importText, teamId: importTeamId || undefined, mode: importMode, dryRun: false, confirmCreateUnknownPlayers: true });
      setImportSummary(res.summary || null);
      setImportRows(res.rows || []);
      qc.invalidateQueries({ queryKey: ['players'] }); qc.invalidateQueries({ queryKey: ['teams'] });
      notify.success(`Import complete: ${res.summary?.created || 0} created, ${res.summary?.updated || 0} updated`);
    } catch (e: any) {
      notify.error(e?.response?.data?.error?.message || e.message || 'Import failed');
    } finally { setImportBusy(false); }
  };

  const [cleanupSelected, setCleanupSelected] = useState<Record<string, boolean>>({});
  const [cleanupResult, setCleanupResult] = useState<{ deleted: number; failed: string[] } | null>(null);
  const [cleanupBusy, setCleanupBusy] = useState(false);

  const normalizeName = (p: any) => String(p.displayName || [p.firstName, p.lastName].filter(Boolean).join(' ') || '').trim().toLowerCase().replace(/s+/g, ' ');

  const duplicateGroups = useMemo(() => {
    const groups = new Map<string, any[]>();
    for (const p of players) {
      const teamId = p.teamId || '';
      const name = normalizeName(p);
      const jersey = p.jerseyNumber == null ? '' : String(p.jerseyNumber);
      if (!teamId || !name) continue;
      // confirmed duplicate key: same team + normalized name + same jersey (jersey present)
      // potential duplicate key: same team + normalized name + jersey missing on one side handled separately
      const key = jersey ? `confirmed|${teamId}|${name}|${jersey}` : `potential|${teamId}|${name}|no-jersey`;
      const arr = groups.get(key) || [];
      arr.push(p);
      groups.set(key, arr);
    }
    const out: any[] = [];
    for (const [key, items] of groups.entries()) {
      if (items.length < 2) continue;
      const [kind] = key.split('|');
      // score record to keep: has photo, has jersey, has displayName, earliest createdAt
      const scored = [...items].sort((a,b) => {
        const sa = (a.photoUrl||a.photoKey?2:0) + (a.jerseyNumber!=null?1:0) + (a.displayName?1:0);
        const sb = (b.photoUrl||b.photoKey?2:0) + (b.jerseyNumber!=null?1:0) + (b.displayName?1:0);
        if (sb !== sa) return sb - sa;
        const ta = new Date(a.createdAt || 0).getTime();
        const tb = new Date(b.createdAt || 0).getTime();
        return ta - tb;
      });
      const keep = scored[0];
      out.push({ key, kind, keepId: keep?.id, items: scored });
    }
    // sort confirmed first
    out.sort((a,b)=> (a.kind===b.kind?0:(a.kind==='confirmed'?-1:1)));
    return out;
  }, [players]);

  const suspiciousPlayers = useMemo(() => {
    const byTeamJersey = new Map<string, number>();
    for (const p of players) { if (p.teamId && p.jerseyNumber != null) { const k = `${p.teamId}:${p.jerseyNumber}`; byTeamJersey.set(k, (byTeamJersey.get(k) || 0) + 1); } }
    return players.filter((p: any) => {
      const name = `${p.firstName || ''} ${p.lastName || ''}`.trim();
      const dupJersey = p.teamId && p.jerseyNumber != null && (byTeamJersey.get(`${p.teamId}:${p.jerseyNumber}`) || 0) > 1;
      const missingJersey = p.jerseyNumber == null;
      const defaultName = name === 'Player Name' || (p.firstName === 'Player' && p.lastName === 'Name');
      const lastEqFirst = !!p.firstName && !!p.lastName && p.firstName === p.lastName;
      return dupJersey || missingJersey || defaultName || lastEqFirst;
    });
  }, [players]);

  const selectedCleanupIds = Object.keys(cleanupSelected).filter(id => cleanupSelected[id]);
  const toggleCleanup = (id: string, v?: boolean) => setCleanupSelected(prev => ({ ...prev, [id]: typeof v === 'boolean' ? v : !prev[id] }));
  const selectAllConfirmed = () => {
    const next: Record<string, boolean> = { ...cleanupSelected };
    for (const g of duplicateGroups) {
      if (g.kind !== 'confirmed') continue;
      for (const p of g.items) { if (p.id !== g.keepId) next[p.id] = true; }
    }
    setCleanupSelected(next);
  };
  const clearCleanupSelection = () => setCleanupSelected({});
  const runBulkCleanup = async () => {
    const ids = selectedCleanupIds;
    if (ids.length === 0) return notify.error('Select duplicate records to remove');
    if (!confirm(`Delete ${ids.length} selected duplicate record${ids.length === 1 ? '' : 's'}? This cannot be undone. Records referenced by matches/history may fail to delete.`)) return;
    setCleanupBusy(true);
    const failed: string[] = [];
    let deleted = 0;
    for (const id of ids) {
      try { await playersApi.remove(id); deleted++; } catch (e: any) { failed.push(`${id.slice(0,8)}: ${e?.response?.data?.error?.message || e.message || 'failed'}`); }
    }
    setCleanupResult({ deleted, failed });
    setCleanupBusy(false);
    setCleanupSelected({});
    await qc.invalidateQueries({ queryKey: ['players'] });
    await qc.invalidateQueries({ queryKey: ['teams'] });
    if (deleted) notify.success(`Deleted ${deleted} duplicate record${deleted === 1 ? '' : 's'}`);
    if (failed.length) notify.error(`${failed.length} record${failed.length === 1 ? '' : 's'} could not be deleted`);
  };

  const bulkCreate = async () => {
    if (!bulkTeam) return notify.error('Select a team');
    try { const res = await teamsApi.bulkPlayers(bulkTeam, { text: bulkText, dryRun: false }); notify.success(`Bulk: ${res.createdCount || 0} created`); setBulkText(''); qc.invalidateQueries({ queryKey: ['players'] }); } catch (e: any) { notify.error(e.message); }
  };

  const bulkDeleteTeamPlayers = async () => {
    if (!bulkTeam) return notify.error('Select a team');
    const team = teams.find((t: any) => t.id === bulkTeam);
    const list = players.filter((p: any) => p.teamId === bulkTeam);
    if (list.length === 0) return notify.info('No players found for this team');
    const label = team?.name || 'this team';
    if (!confirm(`Delete ALL ${list.length} player(s) from ${label}? This cannot be undone.`)) return;
    const typed = window.prompt(`Type DELETE to confirm removing ${list.length} player(s) from ${label}:`);
    if (typed !== 'DELETE') return notify.info('Bulk delete cancelled');
    setCleanupBusy(true);
    const failed: string[] = [];
    let deleted = 0;
    for (const p of list) {
      try { await playersApi.remove(p.id); deleted++; }
      catch (e: any) { failed.push(`${p.displayName || ((p.firstName || '') + ' ' + (p.lastName || '')).trim() || p.id?.slice(0, 8)}: ${e?.response?.data?.error?.message || e.message || 'failed'}`); }
    }
    setCleanupBusy(false);
    setCleanupResult({ deleted, failed });
    setCleanupSelected({});
    await qc.invalidateQueries({ queryKey: ['players'] });
    await qc.invalidateQueries({ queryKey: ['teams'] });
    if (deleted) notify.success(`Deleted ${deleted} player(s) from ${label}`);
    if (failed.length) notify.error(`${failed.length} player(s) could not be deleted`);
  };

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Registry" title="Players" description="Manage player profiles, photos, jersey identities, and team assignments for rosters and statistics." actions={<Button variant="primary" onClick={() => { setEditing({}); setForm(emptyForm(teamFilter || '')); }}><Plus className="w-4 h-4" />Add Player</Button>} />
      <div className="space-y-6">
        <Card className="">
          <CardHeader>
            <CardTitle>Player Registry</CardTitle>
            <div className="flex flex-wrap gap-2 w-full md:w-auto">
              <div className="relative flex-1 md:w-56"><Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-fg-subtle" /><Input className="pl-9" placeholder="Search players" value={q} onChange={e => setQ(e.target.value)} /></div>
              <Select value={teamFilter} onChange={e => setTeamFilter(e.target.value)} className="md:w-44"><option value="">All teams</option>{teams.map((t: any) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select>
              <Button variant="outline" size="sm" onClick={exportCsv}><Download className="w-4 h-4" />CSV</Button>
              <Button variant="outline" size="sm" onClick={() => { setImportOpen(true); setImportTeamId(teamFilter || ''); }}><Upload className="w-4 h-4" />Import</Button>
              <Button variant={showCleanup ? 'primary' : 'outline'} size="sm" onClick={() => setShowCleanup(v => !v)}><AlertTriangle className="w-4 h-4" />Cleanup {duplicateGroups.length ? `(${duplicateGroups.length})` : (suspiciousPlayers.length ? `(${suspiciousPlayers.length})` : '')}</Button>
            </div>
          </CardHeader>
          {playersQ.isLoading && <div className="text-sm text-fg-subtle">Loading players...</div>}
          {playersQ.error && <div className="text-sm text-danger">{(playersQ.error as Error).message}</div>}
          {!playersQ.isLoading && players.length === 0 && <div className="text-sm text-fg-subtle py-10 text-center border border-dashed border-border rounded-xl">No players found. Add players or bulk paste to build rosters.</div>}
          {showCleanup && (
            <div className="mb-4 border border-warning/40 bg-warning/5 rounded-xl p-3 space-y-3">
              <div className="flex flex-wrap items-center gap-2 justify-between">
                <div>
                  <div className="text-sm font-semibold text-fg">Duplicate cleanup ({duplicateGroups.length} group{duplicateGroups.length === 1 ? '' : 's'})</div>
                  <div className="text-xs text-fg-muted">Confirmed = same team + normalized name + same jersey. Potential = same team + normalized name but missing jersey (review manually). Keep is preselected (photo/jersey/name/oldest).</div>
                </div>
                <div className="flex flex-wrap gap-2 items-center">
                  <span className="text-xs text-fg-muted">Selected: {selectedCleanupIds.length}</span>
                  <Button size="sm" variant="outline" onClick={selectAllConfirmed}>Select all confirmed duplicates</Button>
                  <Button size="sm" variant="outline" onClick={clearCleanupSelection}>Clear</Button>
                  <Button size="sm" variant="danger" onClick={runBulkCleanup} isLoading={cleanupBusy} disabled={cleanupBusy || selectedCleanupIds.length===0}>Delete selected</Button>
                </div>
              </div>
              {cleanupResult && (
                <div className="text-xs rounded border border-border bg-surface p-2">
                  <div className="font-semibold text-fg">Cleanup result</div>
                  <div>Deleted: {cleanupResult.deleted}</div>
                  {cleanupResult.failed.length > 0 && <div className="text-danger mt-1">Failed: {cleanupResult.failed.join(' | ')}</div>}
                </div>
              )}
              <div className="space-y-2 max-h-72 overflow-auto">
                {duplicateGroups.map((g: any) => (
                  <div key={g.key} className="border border-border rounded-lg p-2 bg-surface">
                    <div className="flex items-center gap-2 mb-2">
                      <span className={g.kind === 'confirmed' ? 'text-[10px] px-2 py-0.5 rounded-full bg-danger/10 text-danger border border-danger/20' : 'text-[10px] px-2 py-0.5 rounded-full bg-warning/10 text-warning border border-warning/20'}>{g.kind === 'confirmed' ? 'Confirmed duplicate' : 'Potential duplicate (review)'}</span>
                      <span className="text-xs text-fg-muted">{g.items.length} records</span>
                    </div>
                    <div className="space-y-1">
                      {g.items.map((p: any) => {
                        const name = `${p.firstName || ''} ${p.lastName || ''}`.trim() || p.displayName || '(unnamed)';
                        const team = p.team || teams.find((t: any) => t.id === p.teamId);
                        const keep = p.id === g.keepId;
                        return (
                          <div key={p.id} className="flex items-center gap-2 text-xs border-b border-border/60 py-1 last:border-b-0">
                            <input type="checkbox" checked={!!cleanupSelected[p.id]} disabled={keep} onChange={(e)=>toggleCleanup(p.id, e.target.checked)} />
                            <Avatar src={p.thumbUrl || p.photoUrl} name={name} size={26} />
                            <span className="min-w-0 flex-1 truncate">{name} · #{p.jerseyNumber ?? '—'} · {team?.shortName || team?.name || 'No team'} · {p.position || '—'}</span>
                            {keep ? <span className="text-[10px] px-1.5 py-0.5 rounded bg-success/10 text-success border border-success/20">Keep</span> : <span className="text-[10px] px-1.5 py-0.5 rounded bg-surface-sunken text-fg-muted border border-border">Duplicate</span>}
                            <Button size="sm" variant="secondary" onClick={() => openEdit(p)}>Edit</Button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
                {duplicateGroups.length === 0 && <div className="text-xs text-fg-subtle">No duplicate groups found.</div>}
              </div>
              <div className="border-t border-border pt-2">
                <div className="text-xs font-semibold text-fg mb-1">Suspicious records ({suspiciousPlayers.length})</div>
                <div className="text-xs text-fg-muted mb-2">Missing/null jersey, default "Player Name", or last name equal to first name.</div>
                <div className="space-y-1 max-h-40 overflow-auto">
                  {suspiciousPlayers.map((p: any) => {
                    const name = `${p.firstName || ''} ${p.lastName || ''}`.trim() || '(unnamed)';
                    const team = p.team || teams.find((t: any) => t.id === p.teamId);
                    return (
                      <div key={p.id} className="flex items-center gap-2 text-xs border-b border-border/60 py-1">
                        <span className="min-w-0 flex-1 truncate">{name} · #{p.jerseyNumber ?? '—'} · {team?.shortName || team?.name || 'No team'}</span>
                        <Button size="sm" variant="secondary" onClick={() => openEdit(p)}>Edit</Button>
                        <Button size="sm" variant="danger" onClick={() => { if (confirm('Delete player?')) delMut.mutate(p.id); }}>Delete</Button>
                      </div>
                    );
                  })}
                  {suspiciousPlayers.length === 0 && <div className="text-xs text-fg-subtle">No suspicious players found.</div>}
                </div>
              </div>
            </div>
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[760px]">
              <thead><tr className="text-fg-muted text-left border-b border-border"><th className="py-2 pr-2">Player</th><th className="py-2 pr-2">#</th><th className="py-2 pr-2">Team</th><th className="py-2 pr-2">Pos</th><th className="py-2 pr-2">Flags</th><th className="py-2"></th></tr></thead>
              <tbody>
                {players.slice(0, visibleCount).map((p: any) => {
                  const team = p.team || teams.find((t: any) => t.id === p.teamId);
                  const name = p.displayName || `${p.firstName || ''} ${p.lastName || ''}`.trim();
                  return (
                    <tr key={p.id} className="border-b border-border" style={{ contentVisibility: 'auto', containIntrinsicSize: '52px' }}>
                      <td className="py-2 pr-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <Avatar src={p.thumbUrl || p.photoUrl} name={name} size={34} color={team?.primaryColor} textColor={team?.textColor} />
                          <div className="min-w-0"><div className="truncate">{name}</div><div className="text-xs text-fg-subtle truncate">{p.dateOfBirth ? `${String(p.dateOfBirth).slice(0,10)}${ageFromDob(p.dateOfBirth) != null ? ` · ${ageFromDob(p.dateOfBirth)}y` : ''}` : ''}</div></div>
                        </div>
                      </td>
                      <td className="py-2 pr-2 font-semibold">{p.jerseyNumber ?? '-'}</td>
                      <td className="py-2 pr-2 text-fg-subtle">{team?.name || '-'}</td>
                      <td className="py-2 pr-2">{p.position || '-'}</td>
                      <td className="py-2 pr-2 text-xs">{p.isCaptain ? 'C ' : ''}{p.isLibero ? 'L' : ''}</td>
                      <td className="py-2 text-right"><div className="flex gap-2 justify-end"><Button variant="secondary" size="sm" onClick={() => openEdit(p)}><Edit3 className="w-4 h-4" /></Button><Button variant="danger" size="sm" onClick={() => { if (confirm('Delete player?')) delMut.mutate(p.id); }}><Trash2 className="w-4 h-4" /></Button></div></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {players.length > visibleCount && <div className="pt-3 flex justify-center"><Button variant="outline" size="sm" onClick={() => setVisibleCount(c => c + 80)}>Show more ({players.length - visibleCount} remaining)</Button></div>}
        </Card>

        <Card>
            <CardHeader><CardTitle>Bulk paste players</CardTitle></CardHeader>
            <div className="space-y-2">
              <Label>Target team</Label>
              <Select value={bulkTeam} onChange={e => setBulkTeam(e.target.value)}><option value="">Select team</option>{teams.map((t: any) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select>
              <Textarea value={bulkText} onChange={e => setBulkText(e.target.value)} className="h-28 text-xs font-mono" placeholder={`7, K. Mensah, OH\n12\tJ. Doe\tL`} />
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" onClick={bulkCreate}>Import to team</Button>
                <Button variant="danger" onClick={bulkDeleteTeamPlayers} isLoading={cleanupBusy} disabled={cleanupBusy || !bulkTeam}>Delete all players in team</Button>
              </div>
              <p className="text-[11px] text-fg-muted">Delete all players is permanent and may fail for players referenced by match history.</p>
            </div>
          </Card>
      </div>

      <Modal isOpen={!!editing} onClose={() => setEditing(null)} title={editing?.id ? 'Edit Player' : 'Register Player'}>
        <div className="space-y-3">
            
            {!editing && <div className="text-sm text-fg-subtle">Select a player or click Add Player.</div>}
            {editing && (
              <div className="space-y-3">
                <div><Label>Team</Label><Select value={form.teamId || ''} onChange={e => setForm({ ...form, teamId: e.target.value })}><option value="">No team</option>{teams.map((t: any) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></div>
                <div className="grid grid-cols-2 gap-2"><div><Label>First name</Label><Input value={form.firstName} onChange={e => setForm({ ...form, firstName: e.target.value })} /></div><div><Label>Last name</Label><Input value={form.lastName} onChange={e => setForm({ ...form, lastName: e.target.value })} /></div></div>
                <div className="grid grid-cols-3 gap-2">
                  <div><Label>Jersey #</Label><Input type="number" value={form.jerseyNumber} onChange={e => setForm({ ...form, jerseyNumber: e.target.value })} /></div>
                  <div><Label>Height cm</Label><Input type="number" value={form.heightCm} onChange={e => setForm({ ...form, heightCm: e.target.value })} /></div>
                  <div><Label>Position</Label><Select value={form.position || ''} onChange={e => setForm({ ...form, position: e.target.value })}><option value="">-</option>{['OH', 'MB', 'S', 'OPP', 'L', 'DS'].map(p => <option key={p} value={p}>{p}</option>)}</Select></div>
                </div>
                <div><Label>Date of birth</Label><Input type="date" value={form.dateOfBirth || ''} onChange={e => setForm({ ...form, dateOfBirth: e.target.value })} /></div>
                <div className="flex items-center gap-4 text-sm"><label className="flex items-center gap-2"><input type="checkbox" checked={form.isCaptain} onChange={e => setForm({ ...form, isCaptain: e.target.checked })} />Captain</label><label className="flex items-center gap-2"><input type="checkbox" checked={form.isLibero} onChange={e => setForm({ ...form, isLibero: e.target.checked, position: e.target.checked ? 'L' : form.position })} />Libero</label></div>
                <ImageUpload label="Player photo" scope="player-photo" aspect={3 / 4} previewShape="portrait" value={form.photo} onChange={photo => setForm({ ...form, photo })} />
                <div className="flex gap-2"><Button variant="primary" onClick={() => saveMut.mutate()} isLoading={saveMut.isPending}>Save</Button><Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button></div>
              </div>
            )}
          </div>
      </Modal>

      <Modal isOpen={importOpen} onClose={() => setImportOpen(false)} title="Import Players">
        <div className="space-y-3 max-h-[75vh] overflow-auto pr-1">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
            <div><Label>Target team</Label><Select value={importTeamId} onChange={e => { setImportTeamId(e.target.value); if (importText) void runImportPreview(importText, e.target.value, importMode); }}><option value="">Use team column / resolve</option>{teams.map((t: any) => <option key={t.id} value={t.id}>{t.name}{t.shortName ? ` (${t.shortName})` : ''}</option>)}</Select></div>
            <div><Label>Mode</Label><Select value={importMode} onChange={e => { const m = e.target.value as any; setImportMode(m); if (importText) void runImportPreview(importText, importTeamId, m); }}><option value="merge">Merge by jersey number</option><option value="replace">Replace team roster</option></Select></div>
            <div><Label>Template</Label><div className="flex gap-2"><Button size="sm" variant="outline" onClick={downloadTemplate}>Download CSV template</Button></div></div>
          </div>
          <div className="text-xs text-fg-muted">Supports CSV, XLSX, TXT. Headers are alias-tolerant (No/#/Jersey, Name, Pos, Team/DOB etc). Team can be selected or resolved from team/teamCode by code, short name, or name.</div>
          <div><Label>File</Label><Input type="file" accept=".csv,.txt,.tsv,.xlsx,.xls,text/csv,text/plain" onChange={e => void onImportFile(e.target.files?.[0])} /></div>
          <div><Label>Or paste CSV/TXT</Label><Textarea value={importText} onChange={e => setImportText(e.target.value)} className="h-24 text-xs font-mono" placeholder="teamCode,firstName,lastName,jerseyNumber,position,dateOfBirth" /><div className="mt-1"><Button size="sm" variant="outline" onClick={() => runImportPreview(importText)} isLoading={importBusy}>Preview / Dry Run</Button></div></div>

          {importHeaders.length > 0 && (
            <div className="border border-border rounded-lg p-2">
              <div className="text-xs font-semibold text-fg mb-1">Column mapping (auto-detected)</div>
              <div className="text-xs text-fg-muted">Detected headers: {importHeaders.join(', ')}</div>
              <div className="text-xs text-fg-muted mt-1">Mapped fields: {PLAYER_IMPORT_HEADERS.join(', ')}. Aliases are applied automatically; unknown columns are ignored.</div>
            </div>
          )}

          {importSummary && (
            <div className="text-xs border border-border rounded-lg p-2 bg-surface-sunken">
              <div>Total: {importSummary.total} · Valid: {importSummary.valid} · Invalid: {importSummary.invalid} {importSummary.dryRun ? '· Dry run' : `· Created: ${importSummary.created || 0} · Updated: ${importSummary.updated || 0} · Deleted: ${importSummary.deleted || 0}`}</div>
            </div>
          )}

          {importRows.length > 0 && (
            <div className="overflow-auto border border-border rounded-lg">
              <table className="w-full text-xs min-w-[900px]">
                <thead><tr className="text-left border-b border-border bg-surface-sunken"><th className="p-2">Row</th><th className="p-2">Team</th><th className="p-2">Name</th><th className="p-2">#</th><th className="p-2">Pos</th><th className="p-2">DOB</th><th className="p-2">Status</th><th className="p-2">Errors / Warnings</th></tr></thead>
                <tbody>
                  {importRows.slice(0, 200).map((r) => (
                    <tr key={r.rowNumber} className="border-b border-border align-top">
                      <td className="p-2">{r.rowNumber}</td>
                      <td className="p-2">{r.team || r.data?.teamCode || (importTeamId ? teams.find(t=>t.id===importTeamId)?.shortName || teams.find(t=>t.id===importTeamId)?.name : '')}</td>
                      <td className="p-2">{r.data ? `${r.data.firstName} ${r.data.lastName}`.trim() : `${r.raw?.firstName || r.raw?.name || ''} ${r.raw?.lastName || ''}`.trim()}</td>
                      <td className="p-2">{r.data?.jerseyNumber ?? r.raw?.jerseyNumber ?? ''}</td>
                      <td className="p-2">{r.data?.position ?? r.raw?.position ?? ''}</td>
                      <td className="p-2">{r.data?.dateOfBirth ? String(r.data.dateOfBirth).slice(0,10) : (r.raw?.dateOfBirth || '')}</td>
                      <td className="p-2">{r.valid ? <span className="text-success">Valid</span> : <span className="text-danger">Invalid</span>}</td>
                      <td className="p-2">
                        {r.errors?.map((e: any, i: number) => <div key={`e${i}`} className="text-danger">{e.field ? `${e.field}: ` : ''}{e.message}</div>)}
                        {r.warnings?.map((w: any, i: number) => <div key={`w${i}`} className="text-warning">{w.field ? `${w.field}: ` : ''}{w.message}</div>)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setImportOpen(false)}>Close</Button>
            <Button variant="secondary" onClick={() => runImportPreview(importText)} isLoading={importBusy} disabled={!importText.trim()}>Dry Run</Button>
            <Button variant="primary" onClick={commitImport} isLoading={importBusy} disabled={!importText.trim() || importRows.some(r => !r.valid)}>Import</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
