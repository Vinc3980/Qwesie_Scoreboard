import React, { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { usePollingFallback } from '../hooks/useSocketHealthy.js';
import { VenueCourtPicker } from '../components/VenueCourtPicker';
import { useNavigate, useParams, Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, ChevronLeft, ChevronRight, Copy, Save, Upload, AlertTriangle, Wand2, Tv, Hash, UserPlus, ClipboardList } from 'lucide-react';
import { competitionsApi, lineupApi, matchApi, playersApi, rosterApi, systemApi, teamsApi, uploadsApi } from '../services/api.js';
import { Avatar } from '../components/ui/Avatar.js';
import { CourtDiagram, assignmentsFromArray, assignmentsToArray, validateLineupAssignments, type LineupAssignments, type CourtPlayer } from '../components/lineup/CourtDiagram.js';
import OutputsPanel from '../components/outputs/OutputsPanel.js';
import { CourtConflictDialog, getCourtConflict, type CourtConflict } from '../components/match/CourtConflictDialog.js';
import { PageHeader } from '../components/ui/PageHeader.js';
import { Card, CardHeader, CardTitle } from '../components/ui/Card.js';
import { Button } from '../components/ui/Button.js';
import { Input, Label, Select, Textarea } from '../components/ui/Input.js';
import { Badge } from '../components/ui/Badge.js';
import { useNotification } from '../contexts/NotificationContext.js';
import { loadSettings } from './SettingsPage.js';
import { useCurrentMatch } from '../contexts/CurrentMatchContext.js';
import { parseBulkPlayerRows, categoryLabel, isCategoryCompatible, COMPETITION_CATEGORIES } from '@qwesie/shared';
import { formatApiError } from '../utils/apiErrors.js';
import { PlayerPickerCombobox } from '../components/roster/PlayerPickerCombobox.js';
import { Modal } from '../components/ui/Modal.js';
import { ImageUpload } from '../components/ui/ImageUpload.js';
import {
  POSITIONS,
  autoNumberRows,
  buildRosterPayload,
  emptyRow,
  hasRowContent,
  isValidJersey,
  mapSavedRosterToRow,
  mapTeamPlayerToRow,
  meaningfulRowCount,
  parseJersey,
  rosterSaveBlockMessage,
  sideLabel,
  validateRosterRows,
  type RosterRow,
  type RowIssueMap,
} from '../utils/matchSetupRoster.js';

type RosterEditorViewProps = {
  side: 'A' | 'B';
  rows: RosterRow[];
  paste: string; setPaste: (v: string) => void;
  quick: string; setQuick: (v: string) => void;
  saving: boolean;
  issuesByRow: RowIssueMap;
  teamHasNoPlayers: boolean;
  teamColor?: string | null;
  teamTextColor?: string | null;
  teamPlayers: any[];
  onCreatePlayer?: (side: 'A'|'B', name: string, rowKey: string) => void;
  onOpenPlayers?: () => void;
  onLoadTeam: (side: 'A'|'B') => void;
  onMergeTeam: (side: 'A'|'B') => void;
  onCopyLast: (side: 'A'|'B') => void;
  onSave: (side: 'A'|'B') => void;
  onAutoNumber: (side: 'A'|'B') => void;
  onUpdateCell: (side: 'A'|'B', key: string, patch: Partial<RosterRow>) => void;
  onKeyDownCell: (e: React.KeyboardEvent<HTMLInputElement>, side: 'A'|'B', key: string, col: 'jersey'|'name'|'position') => void;
  onRemoveRow: (side: 'A'|'B', key: string) => void;
  onAddRow: (side: 'A'|'B') => void;
  onSelectAll: (side: 'A'|'B') => void;
  onImportPaste: (side: 'A'|'B') => void;
  onQuickAdd: (side: 'A'|'B') => void;
};

const RosterEditorView: React.FC<RosterEditorViewProps> = ({
  side, rows, paste, setPaste, quick, setQuick, saving, issuesByRow, teamHasNoPlayers, teamColor, teamTextColor, teamPlayers,
  onCreatePlayer, onOpenPlayers, onLoadTeam, onMergeTeam, onCopyLast, onSave, onAutoNumber, onUpdateCell, onKeyDownCell, onRemoveRow, onAddRow, onSelectAll, onImportPaste, onQuickAdd,
}) => {
  const parsed = parseBulkPlayerRows(paste);
  const [showAddSeveral, setShowAddSeveral] = useState(false);
  const [addSeveralQuery, setAddSeveralQuery] = useState('');
  const [addSeveralSelected, setAddSeveralSelected] = useState<Record<string, boolean>>({});
  const usedIds = new Set(rows.filter(r => r.playerId).map(r => r.playerId as string));
  const availablePlayers = (teamPlayers || []).filter((p: any) => !usedIds.has(p.id));
  const filteredAddSeveral = availablePlayers.filter((p: any) => {
    const q = addSeveralQuery.trim().toLowerCase();
    if (!q) return true;
    const name = (p.displayName || ((p.firstName || '') + ' ' + (p.lastName || '')).trim() || '').toLowerCase();
    return name.includes(q) || String(p.jerseyNumber ?? '').includes(q);
  });
  const addSelectedPlayers = () => {
    const selected = (teamPlayers || []).filter((p: any) => addSeveralSelected[p.id] && !usedIds.has(p.id));
    if (selected.length === 0) return;
    const mapped = selected.map((p: any) => {
      const name = (p.displayName || ((p.firstName || '') + ' ' + (p.lastName || '')).trim() || '').trim();
      const jersey = p.jerseyNumber === null || p.jerseyNumber === undefined || p.jerseyNumber === '' ? '' : String(p.jerseyNumber);
      const jerseyClash = jersey && rows.some(rr => rr.included && String(rr.jerseyNumber || '').trim() === jersey);
      return {
        _key: p.id || Math.random().toString(36).slice(2),
        playerId: p.id,
        jerseyNumber: jerseyClash ? '' : jersey,
        name,
        position: p.position || '',
        isCaptain: !!p.isCaptain,
        isLibero: !!p.isLibero || p.position === 'L',
        included: true,
        photoUrl: p.photoUrl || null,
        thumbUrl: p.thumbUrl || p.photoUrl || null,
        photoKey: p.photoKey || null,
        thumbKey: p.thumbKey || null,
      } as RosterRow;
    });
    // append by replacing empty rows first
    const next = [...rows];
    for (const m of mapped) {
      const emptyIdx = next.findIndex(r => !r.playerId && !String(r.name || '').trim() && !String(r.jerseyNumber || '').trim());
      if (emptyIdx >= 0) next[emptyIdx] = { ...next[emptyIdx], ...m };
      else next.push(m);
    }
    // update via onUpdateCell isn't enough; we need bulk set. Use onSelectAll hack? no.
    // We'll set by calling a special onImportPaste-like path through a custom event: use window dispatch.
    // Instead, expose by adding rows one by one using existing handlers: clear and rebuild via onAddRow/onUpdateCell impossible.
    // Simpler: use a DOM-less approach by calling onQuickAdd-like? We'll just dispatch a custom event.
    (window as any).__qwesieRosterBulkSet = (window as any).__qwesieRosterBulkSet || {};
    (window as any).__qwesieRosterBulkSet[side] = next;
    window.dispatchEvent(new CustomEvent('qwesie:roster-bulk-set', { detail: { side } }));
    setShowAddSeveral(false);
    setAddSeveralSelected({});
    setAddSeveralQuery('');
  };
  const uploadRowPhoto = async (key: string, file?: File) => {
    if (!file) return;
    const row = rows.find(r => r._key === key);
    if (!row) return;
    try {
      const up = await uploadsApi.upload(file, 'player-photo');
      onUpdateCell(side, key, { photoUrl: up.url, thumbUrl: up.thumbUrl || up.url, photoKey: up.key, thumbKey: up.thumbKey });
      if (row.playerId) {
        await playersApi.update(row.playerId, { photoKey: up.key, thumbKey: up.thumbKey, photoUrl: null });
      }
    } catch (e: any) {
      // non-blocking; row remains editable
      console.error(e);
    }
  };
  const validation = validateRosterRows(rows, side);
  const included = rows.filter(r => r.included).length;
  const needsJersey = rows.filter(r => r.included && !isValidJersey(parseJersey(r.jerseyNumber))).length;
  const dupNums = new Set<number>();
  const seen = new Map<number, number>();
  rows.forEach(r => { if (!r.included) return; const n = parseJersey(r.jerseyNumber); if (isValidJersey(n)) seen.set(n, (seen.get(n) || 0) + 1); });
  seen.forEach((count, n) => { if (count > 1) dupNums.add(n); });

  return (
    <Card className="h-full">
      <div className="pb-3 mb-3 border-b border-border">
        <div className="flex items-start justify-between gap-3">
          <div>
            <CardTitle>{sideLabel(side)} Roster</CardTitle>
            <p className="text-xs text-fg-muted mt-1">Pick team players per row or add guests manually.</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 mt-3">
          <Button variant="outline" size="sm" onClick={() => onLoadTeam(side)}>Replace from team</Button>
          <Button variant="outline" size="sm" onClick={() => onMergeTeam(side)}>Merge from team</Button>
          <Button variant="outline" size="sm" onClick={() => onAutoNumber(side)} disabled={needsJersey === 0}><Hash className="w-4 h-4" />Auto-number</Button>
          <Button variant="outline" size="sm" onClick={() => onCopyLast(side)}><Copy className="w-4 h-4" />Copy last match</Button>
          <Button variant="secondary" size="sm" onClick={() => onSave(side)} isLoading={saving} disabled={saving}>Save roster</Button>
        </div>
      </div>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Badge variant={Object.keys(issuesByRow).length || validation.missingJerseyCount ? 'neutral' : 'success'}>{included} players</Badge>
          <span className="text-fg-muted">{validation.liberos} libero • {validation.captains} captain</span>
          {needsJersey > 0 && <span className="text-warning inline-flex items-center gap-1"><AlertTriangle className="w-3 h-3" />{needsJersey} need jersey numbers</span>}
          {included < 6 && <span className="text-warning inline-flex items-center gap-1"><AlertTriangle className="w-3 h-3" />Need at least 6 players</span>}
          {included > 16 && <span className="text-warning inline-flex items-center gap-1"><AlertTriangle className="w-3 h-3" />Max 16 players</span>}
          {dupNums.size > 0 && <span className="text-danger inline-flex items-center gap-1"><AlertTriangle className="w-3 h-3" />Duplicate jerseys</span>}
          {validation.captains > 1 && <span className="text-danger inline-flex items-center gap-1"><AlertTriangle className="w-3 h-3" />Only 1 captain allowed</span>}
          {validation.liberos > 1 && <span className="text-danger inline-flex items-center gap-1"><AlertTriangle className="w-3 h-3" />Only 1 libero allowed</span>}
        </div>

        {teamHasNoPlayers && (
          <div className="rounded-lg border border-warning/40 bg-warning-subtle p-3 text-sm text-fg flex flex-wrap items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-warning" />
            <span>This team has no players yet.</span>
            <Link to="/players" className="inline-flex items-center gap-1 font-semibold text-accent hover:underline"><UserPlus className="w-4 h-4" />Add players</Link>
          </div>
        )}

        <div className="overflow-auto border border-border rounded-lg">
          <table className="w-full text-sm min-w-[700px]">
            <thead className="bg-surface-sunken"><tr><th className="p-2 text-left text-fg-muted">Use</th><th className="p-2 text-left text-fg-muted">Photo</th><th className="p-2 text-left text-fg-muted">#</th><th className="p-2 text-left text-fg-muted">Name</th><th className="p-2 text-left text-fg-muted">Pos</th><th className="p-2 text-fg-muted">C</th><th className="p-2 text-fg-muted">L</th><th className="p-2"></th></tr></thead>
            <tbody>
              {rows.map((r, rowIndex) => {
                const rowIssues = issuesByRow[r._key] || [];
                const jerseyNum = parseJersey(r.jerseyNumber);
                const jerseyInvalid = r.included && (String(r.jerseyNumber || '').trim() === '' ? hasRowContent(r) : !isValidJersey(jerseyNum));
                const dup = isValidJersey(jerseyNum) && dupNums.has(jerseyNum);
                return (
                  <tr key={r._key} className="border-t border-border align-top">
                    <td className="p-2 pt-3"><input type="checkbox" checked={r.included} onChange={e => onUpdateCell(side, r._key, { included: e.target.checked })} aria-label={`Include row ${rowIndex + 1}`} /></td>
                    <td className="p-2">
                      <label className="inline-flex flex-col items-center gap-1 cursor-pointer group">
                        <Avatar src={r.thumbUrl || r.photoUrl} name={r.name || `#${r.jerseyNumber}`} size={34} color={teamColor} textColor={teamTextColor} />
                        <span className="text-[10px] text-fg-muted group-hover:text-fg">Photo</span>
                        <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={e => { void uploadRowPhoto(r._key, e.target.files?.[0]); e.currentTarget.value = ''; }} aria-label={`Upload photo for row ${rowIndex + 1}`} />
                      </label>
                    </td>
                    <td className="p-2 w-24">
                      <input
                        data-side={side}
                        data-col="jersey"
                        value={r.jerseyNumber}
                        onKeyDown={e => onKeyDownCell(e, side, r._key, 'jersey')}
                        onChange={e => onUpdateCell(side, r._key, { jerseyNumber: e.target.value.replace(/[^0-9]/g, '').slice(0, 2) })}
                        className={`w-16 rounded border px-2 py-1 bg-surface-sunken text-fg ${(jerseyInvalid || dup) ? 'border-danger focus-visible:ring-danger' : 'border-border-strong'}`}
                        aria-label={`Row ${rowIndex + 1} jersey number`}
                        inputMode="numeric"
                      />
                    </td>
                    <td className="p-2 min-w-[260px]">
                      <div className="space-y-1">
                        <PlayerPickerCombobox
                          players={(teamPlayers || []) as any}
                          selectedPlayerId={r.playerId}
                          usedPlayerIds={new Set(rows.filter(rr => rr._key !== r._key && rr.playerId).map(rr => rr.playerId as string))}
                          valueName={r.name}
                          onNameChange={(name) => onUpdateCell(side, r._key, { name, playerId: undefined })}
                          onClear={() => onUpdateCell(side, r._key, { playerId: undefined })}
                          onCreateNew={(name) => onCreatePlayer?.(side, name, r._key)}
                          onAddImport={onOpenPlayers}
                          onSelectPlayer={(p: any) => {
                            const usedByOther = rows.some(rr => rr._key !== r._key && rr.playerId === p.id);
                            if (usedByOther) return;
                            const jersey = p.jerseyNumber === null || p.jerseyNumber === undefined || p.jerseyNumber === '' ? '' : String(p.jerseyNumber);
                            const jerseyClash = jersey && rows.some(rr => rr._key !== r._key && rr.included && String(rr.jerseyNumber || '').trim() === jersey);
                            const willCaptain = !!p.isCaptain;
                            const captainClash = willCaptain && rows.some(rr => rr._key !== r._key && rr.included && rr.isCaptain);
                            const willLibero = !!p.isLibero || p.position === 'L';
                            const liberoClash = willLibero && rows.some(rr => rr._key !== r._key && rr.included && (rr.isLibero || rr.position === 'L'));
                            onUpdateCell(side, r._key, {
                              playerId: p.id,
                              name: (p.displayName || ((p.firstName || '') + ' ' + (p.lastName || '')).trim() || r.name).trim(),
                              position: p.position || r.position,
                              jerseyNumber: jerseyClash ? '' : (jersey || r.jerseyNumber),
                              isCaptain: captainClash ? false : willCaptain,
                              isLibero: liberoClash ? r.isLibero : willLibero,
                              photoUrl: p.photoUrl || null,
                              thumbUrl: p.thumbUrl || p.photoUrl || null,
                              photoKey: p.photoKey || null,
                              thumbKey: p.thumbKey || null,
                              included: true,
                            });
                          }}
                        />
                      </div>
                      {rowIssues.length > 0 && (
                        <div className="mt-1 space-y-0.5">
                          {rowIssues.map((msg, i) => <div key={i} className="text-xs text-danger">{msg}</div>)}
                        </div>
                      )}
                    </td>
                    <td className="p-2 w-28">
                      <select data-col="position" value={r.position} onChange={e => onUpdateCell(side, r._key, { position: e.target.value, isLibero: e.target.value === 'L' ? true : r.isLibero })} className="w-full rounded border border-border-strong px-2 py-1 bg-surface-sunken text-fg" aria-label={`Row ${rowIndex + 1} position`}>
                        <option value="">-</option>{POSITIONS.map(p => <option key={p} value={p}>{p}</option>)}
                      </select>
                    </td>
                    <td className="p-2 text-center"><input type="checkbox" checked={r.isCaptain} onChange={e => onUpdateCell(side, r._key, { isCaptain: e.target.checked })} aria-label={`Row ${rowIndex + 1} captain`} /></td>
                    <td className="p-2 text-center"><input type="checkbox" checked={r.isLibero} onChange={e => onUpdateCell(side, r._key, { isLibero: e.target.checked, position: e.target.checked ? 'L' : r.position })} aria-label={`Row ${rowIndex + 1} libero`} /></td>
                    <td className="p-2 text-right"><button type="button" className="text-xs text-fg-muted hover:text-danger focus:outline-none focus-visible:ring-2 focus-visible:ring-focus rounded px-1" onClick={() => onRemoveRow(side, r._key)}>Remove</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap gap-2 items-center">
          <Button variant="outline" size="sm" onClick={() => onAddRow(side)}>+ Add row</Button>
          <Button variant="outline" size="sm" onClick={() => setShowAddSeveral(true)} disabled={availablePlayers.length === 0}>Add several</Button>
          <Button variant="ghost" size="sm" onClick={() => onSelectAll(side)}>Select all</Button>
          <span className="text-xs text-fg-muted">Available {availablePlayers.length} of {(teamPlayers || []).length}</span>
        </div>
        <Modal isOpen={showAddSeveral} onClose={() => setShowAddSeveral(false)} title="Add several players" maxWidthClass="max-w-2xl">
          <div className="space-y-3">
            <Input placeholder="Search players..." value={addSeveralQuery} onChange={e => setAddSeveralQuery(e.target.value)} />
            <div className="flex gap-2 flex-wrap items-center">
              <Button size="sm" variant="outline" onClick={() => { const next = { ...addSeveralSelected }; filteredAddSeveral.forEach((p) => { next[p.id] = true; }); setAddSeveralSelected(next); }}>Select all remaining</Button>
              <Button size="sm" variant="ghost" onClick={() => setAddSeveralSelected({})}>Deselect all</Button>
              <Button size="sm" variant="secondary" onClick={addSelectedPlayers} disabled={Object.values(addSeveralSelected).filter(Boolean).length === 0}>Add selected players</Button>
              <span className="text-xs text-fg-muted">{Object.values(addSeveralSelected).filter(Boolean).length} selected</span>
            </div>
            <div className="max-h-56 overflow-auto border border-border rounded-md bg-surface">
              {filteredAddSeveral.map((p) => {
                const name = (p.displayName || ((p.firstName || '') + ' ' + (p.lastName || '')).trim() || 'Unnamed').trim();
                return (
                  <label key={p.id} className="flex items-center gap-2 px-2 py-1.5 border-b border-border/50 last:border-b-0 text-xs">
                    <input type="checkbox" checked={!!addSeveralSelected[p.id]} onChange={e => setAddSeveralSelected(prev => ({ ...prev, [p.id]: e.target.checked }))} />
                    <Avatar src={p.thumbUrl || p.photoUrl} name={name} size={24} />
                    <span className="font-semibold w-8">#{p.jerseyNumber ?? '—'}</span>
                    <span className="flex-1 min-w-0 truncate">{name}</span>
                    <span className="text-fg-muted">{p.position || ''}</span>
                  </label>
                );
              })}
              {filteredAddSeveral.length === 0 && <div className="p-2 text-xs text-fg-muted">No available players.</div>}
            </div>
          </div>
        </Modal>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="rounded-lg border border-border p-3 space-y-2 bg-surface">
            <div className="text-xs font-semibold text-fg">Paste roster</div>
            <Textarea value={paste} onChange={e => setPaste(e.target.value)} className="h-24 text-xs font-mono" placeholder={"7, K. Mensah, OH\n12\tJ. Doe\tL"} />
            {paste && <div className="text-xs text-fg-muted">Preview: {parsed.validCount} valid, {parsed.errorCount} errors {parsed.rows.filter(r => !r.valid).slice(0, 2).map(r => r.errors.join(';')).join(' | ')}</div>}
            <Button variant="secondary" size="sm" onClick={() => onImportPaste(side)}><Upload className="w-4 h-4" />Import valid rows</Button>
          </div>
          <div className="rounded-lg border border-border p-3 space-y-2 bg-surface">
            <div className="text-xs font-semibold text-fg">Quick-add number chips</div>
            <div className="flex gap-2"><Input value={quick} onChange={e => setQuick(e.target.value)} placeholder="7, 12, 3" onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); onQuickAdd(side); } }} /><Button variant="secondary" size="sm" onClick={() => onQuickAdd(side)}>Add</Button></div>
            <p className="text-xs text-fg-muted">Type jersey numbers + Enter to add placeholders to name later.</p>
          </div>
        </div>
      </div>
    </Card>
  );
};



export const MatchSetupWizardPage: React.FC = () => {
  const { id: routeMatchId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const notify = useNotification();
  const qc = useQueryClient();
  const { setCurrentMatchId } = useCurrentMatch();
  const [conflict, setConflict] = useState<{ court: string; conflict: CourtConflict; retry?: () => Promise<void> } | null>(null);
  const initialStep = Number(searchParams.get('step') || '1');
  const [step, setStep] = useState(Number.isFinite(initialStep) && initialStep >= 1 && initialStep <= 5 ? initialStep : 1);
  const [matchId, setMatchId] = useState<string | undefined>(routeMatchId);
  const [saving, setSaving] = useState(false);
  const [savingRoster, setSavingRoster] = useState<{ A: boolean; B: boolean }>({ A: false, B: false });
  const [savingLineup, setSavingLineup] = useState<{ A: boolean; B: boolean }>({ A: false, B: false });
  const [createPlayerOpen, setCreatePlayerOpen] = useState<{ side: 'A' | 'B'; rowKey: string; name: string } | null>(null);
  const [newPlayer, setNewPlayer] = useState<any>({ firstName: '', lastName: '', localName: '', jerseyNumber: '', position: '', isCaptain: false, isLibero: false, photo: null });
  const [creatingPlayer, setCreatingPlayer] = useState(false);
  const [outputsOpen, setOutputsOpen] = useState(false);
  const [teamHasNoPlayers, setTeamHasNoPlayers] = useState<{ A: boolean; B: boolean }>({ A: false, B: false });
  const [rowIssues, setRowIssues] = useState<{ A: RowIssueMap; B: RowIssueMap }>({ A: {}, B: {} });

  const [form, setForm] = useState<any>(() => {
    const s = loadSettings().match;
    const mapRuleset = (r: string) => r === 'BO5_25_15' ? 'FIVB_BO5' : r === 'BO3_25_15' ? 'BO3' : r === 'PLAY_ALL_3' ? 'PLAY_ALL_3' : r === 'BO5_25_25' ? 'CUSTOM' : r === 'CUSTOM' ? 'CUSTOM' : 'FIVB_BO5';
    const ruleset = mapRuleset(s.ruleset);
    const setsToPlay = Number(s.setsToPlay || s.bestOfSets || 5);
    const bestOfSets = Number(s.bestOfSets || 5);
    const setPoints = Array.isArray(s.setPoints) && s.setPoints.length ? s.setPoints : Array.from({ length: bestOfSets }, (_, i) => ({ points: i + 1 === bestOfSets ? s.finalSetPoints : s.regularSetPoints, minDiff: 2 }));
    return {
      competitionId: '', tournamentId: '', division: '', divisionId: '',
      venueId: '', venueName: '', courtId: '', court: String(s.defaultCourt || ''), venueType: 'INDOOR', rememberVenueCourt: true,
      scheduledAt: '', match_no: '',
      ruleset,
      bestOfSets,
      setsToWin: s.playAllSets ? Math.max(1, Math.ceil((setsToPlay + 1) / 2)) : Math.max(1, Math.ceil(bestOfSets / 2)),
      regularSetPoints: Number(s.regularSetPoints || 25),
      finalSetPoints: Number(s.finalSetPoints || 15),
      minPointDifference: 2,
      timeoutsPerSet: Number(s.timeoutsPerSet ?? 2),
      substitutionsPerSet: Number(s.substitutionsPerSet ?? 6),
      confirmSetEnd: s.confirmSetEnd !== false,
      setTransitionMode: (s as any).setTransitionMode || (s.confirmSetEnd === false ? 'FULL_AUTO' : 'MANUAL'),
      breakDurationSeconds: Number((s as any).breakDurationSeconds ?? 180),
      autoStartNextSet: (s as any).autoStartNextSet !== false,
      setEndUndoWindowSeconds: Number((s as any).setEndUndoWindowSeconds ?? 5),
      playAllSets: !!s.playAllSets,
      setsToPlay,
      setPoints,
      tiebreakByTotalPoints: s.tiebreakByTotalPoints !== false,
      referee1: '', referee2: '', scorer: '', assistantScorer: '', lineJudge1: '', lineJudge2: '', lineJudge3: '', lineJudge4: '', commissioner: '', homeTeamId: '', awayTeamId: ''
    };
  });
  const [homeRows, setHomeRows] = useState<RosterRow[]>([emptyRow(), emptyRow(), emptyRow(), emptyRow(), emptyRow(), emptyRow()]);
  const [awayRows, setAwayRows] = useState<RosterRow[]>([emptyRow(), emptyRow(), emptyRow(), emptyRow(), emptyRow(), emptyRow()]);
  const [homeLineup, setHomeLineup] = useState<Array<string | null>>([null,null,null,null,null,null]);
  const [awayLineup, setAwayLineup] = useState<Array<string | null>>([null,null,null,null,null,null]);
  const [pasteHome, setPasteHome] = useState(''); const [pasteAway, setPasteAway] = useState('');
  const [quickHome, setQuickHome] = useState(''); const [quickAway, setQuickAway] = useState('');

  const teamsQ = useQuery({ queryKey: ['teams'], queryFn: teamsApi.list });
  const compsQ = useQuery({ queryKey: ['competitions'], queryFn: competitionsApi.list });
  const divisionsQ = useQuery({ queryKey: ['competition-divisions', form.competitionId], queryFn: () => competitionsApi.divisions(form.competitionId), enabled: !!form.competitionId });
  const divisions = (divisionsQ.data || []).map((d: any) => typeof d === 'string' ? { id: d, name: d } : d);
  const enrollmentsQ = useQuery({ queryKey: ['competition-enrollments', form.competitionId, form.divisionId], queryFn: () => competitionsApi.listEnrollments(form.competitionId, form.divisionId ? { divisionId: form.divisionId } : {}), enabled: !!form.competitionId });
  const enrolledTeamIds = new Set(((enrollmentsQ.data || []) as any[]).map((e: any) => e.teamId || e.team?.id).filter(Boolean));
  const selectedCompetition = (compsQ.data || []).find((c: any) => c.id === form.competitionId);
  const selectedDivision = divisions.find((d: any) => d.id === form.divisionId);
  const targetCategory = selectedDivision?.category ?? selectedCompetition?.category ?? null;
  const allTeams = (teamsQ.data || []) as any[];
  const divisionTeams = form.competitionId && form.divisionId ? allTeams.filter((t: any) => enrolledTeamIds.has(t.id)) : allTeams;
  const eligibleTeams = divisionTeams.filter((t: any) => isCategoryCompatible(t.category, targetCategory));
  const hiddenByCategory = divisionTeams.length - eligibleTeams.length;
  const selectedHome = allTeams.find((t: any) => t.id === form.homeTeamId);
  const selectedAway = allTeams.find((t: any) => t.id === form.awayTeamId);
  const teamCategoryMismatch = !!targetCategory && (
    (!!selectedHome && !isCategoryCompatible(selectedHome.category, targetCategory))
    || (!!selectedAway && !isCategoryCompatible(selectedAway.category, targetCategory))
  );

  // When two teams are picked and no competition/division selected, auto-fill from a shared enrollment.
  useEffect(() => {
    const handler = (e: any) => {
      const side = e?.detail?.side;
      const rows = (window as any).__qwesieRosterBulkSet?.[side];
      if (!Array.isArray(rows)) return;
      if (side === 'A') setHomeRows(rows.length ? rows : [emptyRow()]);
      if (side === 'B') setAwayRows(rows.length ? rows : [emptyRow()]);
    };
    window.addEventListener('qwesie:roster-bulk-set', handler as any);
    return () => window.removeEventListener('qwesie:roster-bulk-set', handler as any);
  }, []);
  useEffect(() => {
    if (!form.homeTeamId || !form.awayTeamId) return;
    if (form.competitionId && form.divisionId) return;
    let cancelled = false;
    (async () => {
      try {
        const [homeEns, awayEns] = await Promise.all([teamsApi.listEnrollments(form.homeTeamId), teamsApi.listEnrollments(form.awayTeamId)]);
        if (cancelled) return;
        const awaySet = new Set((awayEns || []).map((e: any) => `${e.competitionId}:${e.divisionId || ''}`));
        const common = (homeEns || []).find((e: any) => awaySet.has(`${e.competitionId}:${e.divisionId || ''}`));
        if (common) {
          setForm((prev: any) => {
            if (prev.competitionId && prev.divisionId) return prev;
            return { ...prev, competitionId: prev.competitionId || common.competitionId, divisionId: prev.divisionId || common.divisionId || '', division: prev.division || common.division?.name || '' };
          });
        }
      } catch { /* ignore */ }
    })();
    return () => { cancelled = true; };
  }, [form.homeTeamId, form.awayTeamId, form.competitionId, form.divisionId]);
  const poll = usePollingFallback(20_000);
  const matchesQ = useQuery({ queryKey: ['matches'], queryFn: matchApi.listMatches, refetchInterval: poll, staleTime: 10_000 });
  const matchQ = useQuery({ queryKey: ['match', matchId], queryFn: () => matchApi.getMatchById(matchId!), enabled: !!matchId, refetchInterval: poll, staleTime: 10_000 });
  const homeTeamPlayersQ = useQuery({ queryKey: ['team-players', form.homeTeamId], queryFn: () => teamsApi.players(form.homeTeamId), enabled: !!form.homeTeamId, staleTime: 30000 });
  const awayTeamPlayersQ = useQuery({ queryKey: ['team-players', form.awayTeamId], queryFn: () => teamsApi.players(form.awayTeamId), enabled: !!form.awayTeamId, staleTime: 30000 });
  const officialSuggestionsQ = useQuery({ queryKey: ['official-suggestions'], queryFn: () => matchApi.officialSuggestions(), staleTime: 60000 });
  const readinessQ = useQuery({ queryKey: ['readiness', matchId], queryFn: () => matchApi.getReadiness(matchId!), enabled: !!matchId, refetchInterval: poll, staleTime: 10_000 });

  useEffect(() => { if (routeMatchId) setMatchId(routeMatchId); }, [routeMatchId]);

  useEffect(() => {
    const m = matchQ.data as any;
    if (!m) return;
    setForm((f: any) => ({
      ...f,
      competitionId: m.competitionId || '', tournamentId: m.tournamentId || '', division: m.division || '', divisionId: (m as any).divisionId || '',
      venueId: m.venueId || m.venue?.id || '',
      venueName: m.venue?.name || f.venueName || '',
      courtId: m.courtId || m.courtRef?.id || '',
      court: m.court || m.courtRef?.name || '',
      venueType: m.venueType || m.venue?.defaultVenueType || 'INDOOR',
      rememberVenueCourt: f.rememberVenueCourt !== false,
      scheduledAt: m.scheduledAt ? String(m.scheduledAt).slice(0,16) : (m.match_date ? `${m.match_date}T00:00` : ''),
      match_no: m.match_no || '', ruleset: m.ruleset || f.ruleset, referee1: m.referee1 || '', referee2: m.referee2 || '',
        scorer: (m.officials || []).find((o:any)=>o.role==='SCORER')?.name || '',
        assistantScorer: (m.officials || []).find((o:any)=>o.role==='ASSISTANT_SCORER')?.name || '',
        lineJudge1: (m.officials || []).find((o:any)=>o.role==='LINE_JUDGE_1')?.name || '',
        lineJudge2: (m.officials || []).find((o:any)=>o.role==='LINE_JUDGE_2')?.name || '',
        lineJudge3: (m.officials || []).find((o:any)=>o.role==='LINE_JUDGE_3')?.name || '',
        lineJudge4: (m.officials || []).find((o:any)=>o.role==='LINE_JUDGE_4')?.name || '',
        commissioner: (m.officials || []).find((o:any)=>o.role==='COMMISSIONER')?.name || '',
      homeTeamId: m.teams?.A?.id || '', awayTeamId: m.teams?.B?.id || '',
      bestOfSets: m.rules?.bestOfSets ?? f.bestOfSets, setsToWin: m.rules?.setsToWin ?? f.setsToWin, regularSetPoints: m.rules?.regularSetPoints ?? f.regularSetPoints,
      finalSetPoints: m.rules?.finalSetPoints ?? f.finalSetPoints, minPointDifference: m.rules?.minPointDifference ?? f.minPointDifference, timeoutsPerSet: m.rules?.timeoutsPerSet ?? f.timeoutsPerSet, substitutionsPerSet: m.rules?.substitutionsPerSet ?? f.substitutionsPerSet, confirmSetEnd: m.rules?.confirmSetEnd !== false,
      setTransitionMode: m.rules?.setTransitionMode ?? f.setTransitionMode,
      breakDurationSeconds: m.rules?.breakDurationSeconds ?? f.breakDurationSeconds,
      autoStartNextSet: m.rules?.autoStartNextSet ?? f.autoStartNextSet,
      setEndUndoWindowSeconds: m.rules?.setEndUndoWindowSeconds ?? f.setEndUndoWindowSeconds,
      playAllSets: !!m.rules?.playAllSets, setsToPlay: m.rules?.setsToPlay ?? f.setsToPlay ?? m.rules?.bestOfSets ?? f.bestOfSets,
      setPoints: Array.isArray(m.rules?.setPoints) && m.rules.setPoints.length ? m.rules.setPoints : f.setPoints,
      tiebreakByTotalPoints: m.rules?.tiebreakByTotalPoints !== false,
    }));

    const toLineup = (team: any) => {
      const lineup = Array.isArray(team?.lineup) ? team.lineup : [];
      const ids = Array.from({ length: 6 }, (_, i) => lineup[i]?.id || null);
      return ids;
    };
    setHomeLineup((prev) => prev.some(Boolean) ? prev : toLineup(m.teams?.A));
    setAwayLineup((prev) => prev.some(Boolean) ? prev : toLineup(m.teams?.B));
  }, [matchQ.data]);

  const setRowsFor = (side:'A'|'B', updater: (rows:RosterRow[])=>RosterRow[]) => side==='A'?setHomeRows(updater):setAwayRows(updater);
  const rowsFor = (side:'A'|'B') => side==='A'?homeRows:awayRows;

  const applyRosterRows = (side: 'A'|'B', roster: any[]) => {
    const rows = (Array.isArray(roster) ? roster : []).map(mapSavedRosterToRow);
    setRowsFor(side, () => (rows.length ? rows : [emptyRow()]));
    setRowIssues(prev => ({ ...prev, [side]: {} }));
  };

  useEffect(() => {
    if (!matchId) return;
    let alive = true;
    (async () => {
      try {
        const [home, away] = await Promise.all([rosterApi.get(matchId, 'A').catch(() => []), rosterApi.get(matchId, 'B').catch(() => [])]);
        if (!alive) return;
        if (Array.isArray(home) && home.length) applyRosterRows('A', home);
        if (Array.isArray(away) && away.length) applyRosterRows('B', away);
      } catch {
        // ignore hydration errors
      }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchId]);

  // live validation feedback per row
  useEffect(() => { setRowIssues(prev => ({ ...prev, A: validateRosterRows(homeRows, 'A').issuesByRow })); }, [homeRows]);
  useEffect(() => { setRowIssues(prev => ({ ...prev, B: validateRosterRows(awayRows, 'B').issuesByRow })); }, [awayRows]);

  const ensureDraft = async (opts?: { skipConflictCheck?: boolean; navigateAfter?: boolean }) => {
    if (matchId) return matchId;
    const courtCheckKey = form.courtId || form.court;
    if (!opts?.skipConflictCheck && courtCheckKey) {
      try {
        const ca = await systemApi.activeCourtMatch(courtCheckKey);
        const st = String(ca?.status || '').toUpperCase();
        if (ca?.matchId && ['LIVE','PAUSED','BETWEEN_SETS','SUSPENDED'].includes(st)) {
          setConflict({ court: String(form.court || form.venueName || '1'), conflict: { id: ca.matchId, court: form.court, status: ca.status, ...(ca.match || {}) }, retry: async () => { await ensureDraft({ skipConflictCheck: true }); } });
          throw new Error('COURT_CONFLICT_PENDING');
        }
      } catch (e: any) {
        if (e?.message === 'COURT_CONFLICT_PENDING') throw e;
        // ignore check failures, server/goLive will still enforce
      }
    }
    const created = await matchApi.createMatch({
      homeTeamId: form.homeTeamId || undefined, awayTeamId: form.awayTeamId || undefined,
      competitionId: form.competitionId || undefined, tournamentId: form.tournamentId || undefined,
      division: form.division, divisionId: form.divisionId || undefined,
      venueId: form.venueId || null, venueName: form.venueName || undefined,
      courtId: form.courtId || null, court: form.court, venueType: form.venueType, rememberVenueCourt: form.rememberVenueCourt !== false,
      match_no: form.match_no,
      scheduledAt: form.scheduledAt || undefined, ruleset: form.ruleset,
      confirmSetEnd: form.confirmSetEnd !== false,
      setTransitionMode: form.setTransitionMode || 'MANUAL',
      breakDurationSeconds: Number(form.breakDurationSeconds ?? 180),
      autoStartNextSet: form.autoStartNextSet !== false,
      setEndUndoWindowSeconds: Number(form.setEndUndoWindowSeconds ?? 5),
      ...((form.ruleset === 'CUSTOM' || form.ruleset === 'PLAY_ALL_3') ? {
        bestOfSets: +form.bestOfSets,
        setsToWin: +form.setsToWin,
        regularSetPoints: +form.regularSetPoints,
        finalSetPoints: +form.finalSetPoints,
        minPointDifference: +form.minPointDifference,
        timeoutsPerSet: +form.timeoutsPerSet,
        substitutionsPerSet: +form.substitutionsPerSet,
        playAllSets: !!form.playAllSets,
        setsToPlay: +form.setsToPlay,
        setPoints: Array.isArray(form.setPoints) ? form.setPoints.map((sp: any) => ({ points: +sp.points || 25, minDiff: +sp.minDiff || 2 })) : undefined,
        tiebreakByTotalPoints: form.tiebreakByTotalPoints !== false,
      } : {}),
      referee1: form.referee1, referee2: form.referee2,
      officials: [
        { role: 'FIRST_REFEREE', name: form.referee1 || '' },
        { role: 'SECOND_REFEREE', name: form.referee2 || '' },
        { role: 'SCORER', name: form.scorer || '' },
        { role: 'ASSISTANT_SCORER', name: form.assistantScorer || '' },
        { role: 'LINE_JUDGE_1', name: form.lineJudge1 || '' },
        { role: 'LINE_JUDGE_2', name: form.lineJudge2 || '' },
        { role: 'LINE_JUDGE_3', name: form.lineJudge3 || '' },
        { role: 'LINE_JUDGE_4', name: form.lineJudge4 || '' },
        { role: 'COMMISSIONER', name: form.commissioner || '' },
      ],
    } as any);
    const newId: string = String(created?.id || '');
    const matchNo = created?.match_no || (created as any)?.matchNumber || form.match_no || 'new';
    setMatchId(newId);
    setCurrentMatchId(newId, { explicit: true });
    if (opts?.navigateAfter !== false) {
      navigate(`/matches/${newId}/setup?step=${step}`, { replace: true });
    }
    qc.invalidateQueries({ queryKey: ['matches'] });
    notify.success(`Match #${matchNo} is now current`);
    return newId;
  };

  const autosave = async (patch?: any) => {
    const id = matchId || await ensureDraft().catch(()=>undefined);
    if (!id) return;
    setSaving(true);
    try {
      await matchApi.setup({ ...form, ...patch, scheduledAt: (patch?.scheduledAt ?? form.scheduledAt) || undefined } as any, id);
      await matchApi.info({ match_no: (patch?.match_no ?? form.match_no), scheduledAt: (patch?.scheduledAt ?? form.scheduledAt) || undefined, referee1: (patch?.referee1 ?? form.referee1), referee2: (patch?.referee2 ?? form.referee2) } as any, id);
      qc.invalidateQueries({ queryKey: ['match', id] }); qc.invalidateQueries({ queryKey: ['readiness', id] });
    } catch (e: any) { notify.error(formatApiError(e)); } finally { setSaving(false); }
  };

  useEffect(() => {
    if (!matchId) return;
    const t = setTimeout(() => { autosave().catch(()=>{}); }, 800);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchId, form.homeTeamId, form.awayTeamId, form.competitionId, form.tournamentId, form.division, form.divisionId, form.court, form.venueType, form.scheduledAt, form.match_no, form.ruleset, form.referee1, form.referee2, form.bestOfSets, form.setsToWin, form.regularSetPoints, form.finalSetPoints, form.minPointDifference, form.timeoutsPerSet, form.substitutionsPerSet, form.confirmSetEnd, form.setTransitionMode, form.breakDurationSeconds, form.autoStartNextSet, form.setEndUndoWindowSeconds, form.playAllSets, form.setsToPlay, form.tiebreakByTotalPoints, JSON.stringify(form.setPoints)]);

  const mergeTeamRows = (existing: RosterRow[], teamRows: RosterRow[]) => {
    const byId = new Map(existing.filter(r => r.playerId).map(r => [r.playerId as string, r]));
    const manual = existing.filter(r => !r.playerId);
    const mergedTeam = teamRows.map(tr => {
      if (tr.playerId && byId.has(tr.playerId)) {
        const prev = byId.get(tr.playerId)!;
        return { ...tr, included: prev.included };
      }
      return tr;
    });
    const mergedTeamIds = new Set(mergedTeam.map(r => r.playerId).filter(Boolean) as string[]);
    const keptManual = manual.filter(r => hasRowContent(r));
    // keep any existing team-linked rows not returned? unlikely, but preserve
    const leftovers = existing.filter(r => r.playerId && !mergedTeamIds.has(r.playerId)).map(r => ({ ...r }));
    const result = [...mergedTeam, ...leftovers, ...keptManual];
    return result.length ? result : [emptyRow()];
  };

  const loadTeamRoster = async (side: 'A'|'B', mode: 'replace' | 'merge' = 'replace') => {
    const teamId = side === 'A' ? form.homeTeamId : form.awayTeamId;
    if (!teamId) return notify.error('Select a team first');
    try {
      const players = await teamsApi.players(teamId);
      const list = Array.isArray(players) ? players : [];
      if (list.length === 0) {
        setTeamHasNoPlayers(prev => ({ ...prev, [side]: true }));
        notify.info('This team has no players yet');
        return;
      }
      setTeamHasNoPlayers(prev => ({ ...prev, [side]: false }));
      const teamRows = list.map(mapTeamPlayerToRow);
      const current = rowsFor(side);
      const existingCount = meaningfulRowCount(current);

      let nextRows = teamRows;
      if (mode === 'merge' && existingCount > 0) {
        nextRows = mergeTeamRows(current, teamRows);
      } else {
        // replace: only incoming team rows
        nextRows = teamRows;
      }

      if (side === 'A') setHomeRows(nextRows.length ? nextRows : [emptyRow()]); else setAwayRows(nextRows.length ? nextRows : [emptyRow()]);
      const needJersey = nextRows.filter(r => r.included && !isValidJersey(parseJersey(r.jerseyNumber))).length;
      notify.success(`${mode === 'merge' ? 'Merged' : 'Replaced with'} ${teamRows.length} team player${teamRows.length === 1 ? '' : 's'}${needJersey ? ` (${needJersey} need jersey number${needJersey === 1 ? '' : 's'})` : ''}`);
    } catch (e: any) {
      notify.error(formatApiError(e));
    }
  };

  const createTeamPlayerForRow = async (side: 'A'|'B', name: string, rowKey: string) => {
    const teamId = side === 'A' ? form.homeTeamId : form.awayTeamId;
    if (!teamId) return notify.error('Select a team first');
    const parts = name.trim().split(/\s+/).filter(Boolean);
    setNewPlayer({
      firstName: parts[0] || '',
      lastName: parts.slice(1).join(' ') || '',
      jerseyNumber: '',
      position: '',
      isCaptain: false,
      isLibero: false,
      photo: null,
    });
    setCreatePlayerOpen({ side, rowKey, name });
  };

  const submitCreateTeamPlayer = async () => {
    if (!createPlayerOpen) return;
    const side = createPlayerOpen.side;
    const rowKey = createPlayerOpen.rowKey;
    const teamId = side === 'A' ? form.homeTeamId : form.awayTeamId;
    if (!teamId) return notify.error('Select a team first');
    const firstName = String(newPlayer.firstName || '').trim();
    const lastName = String(newPlayer.lastName || '').trim();
    if (!firstName || !lastName) return notify.error('First and last name are required');
    const jersey = String(newPlayer.jerseyNumber || '').trim() === '' ? undefined : Number(newPlayer.jerseyNumber);
    if (jersey !== undefined && (!Number.isInteger(jersey) || jersey < 0 || jersey > 99)) return notify.error('Jersey must be 0-99');
    setCreatingPlayer(true);
    try {
      const created = await playersApi.create({
        teamId,
        firstName,
        lastName,
        localName: String(newPlayer.localName || '').trim() || null,
        jerseyNumber: jersey,
        position: newPlayer.position || undefined,
        isCaptain: !!newPlayer.isCaptain,
        isLibero: !!newPlayer.isLibero,
        photoKey: newPlayer.photo?.key || null,
        thumbKey: newPlayer.photo?.thumbKey || null,
        photoUrl: newPlayer.photo?.key ? null : (newPlayer.photo?.url || null),
      } as any);
      qc.invalidateQueries({ queryKey: ['team-players', teamId] });
      qc.invalidateQueries({ queryKey: ['players'] });
      const p: any = created;
      const rows = side === 'A' ? homeRows : awayRows;
      const usedByOther = rows.some(rr => rr._key !== rowKey && rr.playerId === p.id);
      if (!usedByOther) {
        const jerseyStr = p.jerseyNumber === null || p.jerseyNumber === undefined ? '' : String(p.jerseyNumber);
        const patch = {
          playerId: p.id,
          name: (p.displayName || ((p.firstName || '') + ' ' + (p.lastName || '')).trim() || `${firstName} ${lastName}`).trim(),
          jerseyNumber: jerseyStr,
          position: p.position || newPlayer.position || '',
          isCaptain: !!p.isCaptain,
          isLibero: !!p.isLibero,
          photoUrl: p.photoUrl || newPlayer.photo?.url || null,
          thumbUrl: p.thumbUrl || newPlayer.photo?.thumbUrl || p.photoUrl || newPlayer.photo?.url || null,
          photoKey: p.photoKey || newPlayer.photo?.key || null,
          thumbKey: p.thumbKey || newPlayer.photo?.thumbKey || null,
          included: true,
        };
        setRowsFor(side, rs => rs.map(r => r._key === rowKey ? { ...r, ...patch } : r));
      }
      notify.success('Player created and linked');
      setCreatePlayerOpen(null);
    } catch (e: any) {
      notify.error(formatApiError(e));
    } finally {
      setCreatingPlayer(false);
    }
  };

  const copyLastRoster = async (side: 'A'|'B') => {
    try {
      const id = await ensureDraft({ navigateAfter: false });
      const source = window.prompt('Enter source match ID to copy this team roster from:');
      if (!source?.trim()) return;
      await rosterApi.copyFrom(id, side, source.trim());
      const r = await rosterApi.get(id, side);
      if (r) applyRosterRows(side, r);
      notify.success(`${sideLabel(side)} roster copied`);
      qc.invalidateQueries({ queryKey: ['readiness', id] });
    } catch (e: any) {
      notify.error(formatApiError(e, { sideLabel: sideLabel(side) }));
    }
  };

  const saveRoster = async (side: 'A'|'B', opts?: { skipNavigate?: boolean }) => {
    if (savingRoster[side]) return;
    const rows = side==='A'?homeRows:awayRows;
    const validation = validateRosterRows(rows, side, { forSave: true });
    setRowIssues(prev => ({ ...prev, [side]: validation.issuesByRow }));
    if (!validation.ok) {
      notify.error(rosterSaveBlockMessage(rows, side));
      return;
    }
    setSavingRoster(prev => ({ ...prev, [side]: true }));
    try {
      const wasNew = !matchId;
      const id = await ensureDraft({ navigateAfter: false });
      const entries = buildRosterPayload(rows);
      await rosterApi.replace(id, side, entries as any);
      if (wasNew && !opts?.skipNavigate) {
        navigate(`/matches/${id}/setup?step=${step}`, { replace: true });
      }
      const r = await rosterApi.get(id, side).catch(() => null);
      if (r) applyRosterRows(side, r);
      notify.success(`${sideLabel(side)} roster saved`); qc.invalidateQueries({queryKey:['readiness',id]});
      return id;
    } catch(e:any){
      notify.error(formatApiError(e, { sideLabel: sideLabel(side) }));
    } finally {
      setSavingRoster(prev => ({ ...prev, [side]: false }));
    }
  };

  const updateCell = (side:'A'|'B', key:string, patch: Partial<RosterRow>) => setRowsFor(side, rows => rows.map(r => r._key===key ? { ...r, ...patch } : r));
  const addRow = (side:'A'|'B') => setRowsFor(side, rows => [...rows, emptyRow()]);
  const removeRow = (side:'A'|'B', key:string) => setRowsFor(side, rows => rows.length>1 ? rows.filter(r=>r._key!==key) : [emptyRow()]);
  const autoNumber = (side:'A'|'B') => {
    setRowsFor(side, rows => autoNumberRows(rows));
    notify.success(`${sideLabel(side)} roster: assigned available jersey numbers where missing.`);
  };

  const onKeyDownCell = (e: React.KeyboardEvent<HTMLInputElement>, side:'A'|'B', key:string, col:'jersey'|'name'|'position') => {
    const rows = rowsFor(side);
    const idx = rows.findIndex(r=>r._key===key);
    if (e.key === 'Enter') {
      e.preventDefault();
      if (idx === rows.length - 1) addRow(side);
      setTimeout(() => {
        const inputs = Array.from(document.querySelectorAll<HTMLInputElement>(`input[data-side="${side}"][data-col="jersey"]`));
        inputs[idx+1]?.focus();
      }, 0);
    }
    if (e.key === 'Delete' && col==='jersey' && !(e.target as HTMLInputElement).value) { e.preventDefault(); removeRow(side,key); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const inputs = Array.from(document.querySelectorAll<HTMLInputElement>(`input[data-side="${side}"][data-col="${col}"]`));
      const cur = inputs.indexOf(e.target as HTMLInputElement);
      const next = e.key==='ArrowDown'?cur+1:cur-1; if (inputs[next]) { e.preventDefault(); inputs[next].focus(); }
    }
  };

  const importPaste = (side:'A'|'B') => {
    const text = side==='A'?pasteHome:pasteAway; const parsed = parseBulkPlayerRows(text);
    const newRows = parsed.rows.filter(r=>r.valid).map(r=>({ _key: Math.random().toString(36).slice(2), jerseyNumber: r.jerseyNumber != null ? String(r.jerseyNumber) : '', name: r.name || '', position: r.position || '', isCaptain: false, isLibero: (r.position||'').toUpperCase()==='L', included: true }));
    if (!newRows.length) return notify.error('No valid rows to import');
    setRowsFor(side, rows => {
      const base = rows.filter(r=>hasRowContent(r)); return [...base, ...newRows];
    });
    notify.success(`Imported ${newRows.length} valid row${newRows.length === 1 ? '' : 's'}${parsed.errorCount ? ` (${parsed.errorCount} skipped)` : ''}`);
  };

  const quickAdd = (side:'A'|'B') => {
    const text = side==='A'?quickHome:quickAway;
    const nums = text.split(/[\s,]+/).map(s=>parseInt(s,10)).filter(n=>Number.isInteger(n)&&n>=1&&n<=99);
    if (!nums.length) return;
    setRowsFor(side, rows => [...rows.filter(r=>hasRowContent(r)), ...nums.map(n=>({ ...emptyRow(), jerseyNumber:String(n), name:`Player ${n}` }))]);
    side==='A'?setQuickHome(''):setQuickAway('');
  };

  const selectedRosterFor = (side:'A'|'B') => rowsFor(side).filter(r=>r.included && isValidJersey(parseJersey(r.jerseyNumber)) && (r.name || r.playerId));

  const saveLineup = async (side:'A'|'B') => {
    if (savingLineup[side]) return;
    if (!matchId) return notify.error('Save draft first');
    const ids = side==='A'?homeLineup:awayLineup;
    if (ids.some(x=>!x)) return notify.error('Select all 6 positions');
    const roster = selectedRosterFor(side);
    const players = ids.map((pid, i) => {
      const r = roster.find(x => x.playerId === pid || x._key === pid);
      return {
        rotationPos: i + 1,
        ...(r?.playerId ? { playerId: r.playerId } : {}),
        ...(!r?.playerId && isValidJersey(parseJersey(r?.jerseyNumber || '')) ? { jerseyNumber: parseJersey(r!.jerseyNumber) } : {}),
      };
    });
    if (players.some((p:any) => !p.playerId && !isValidJersey(p.jerseyNumber))) {
      return notify.error(`${sideLabel(side)} lineup: each selected player must be saved with a valid jersey number. Save roster first, then save starting six.`);
    }
    setSavingLineup(prev => ({ ...prev, [side]: true }));
    try {
      await lineupApi.set(matchId, side, 1, { players } as any);
      const teamId = side === 'A' ? form.homeTeamId : form.awayTeamId;
      if (teamId) {
        try { localStorage.setItem(`qwesie:last-lineup:${teamId}`, JSON.stringify(assignmentsFromArray(ids))); } catch {}
      }
      notify.success(`${sideLabel(side)} starting six saved`);
      qc.invalidateQueries({queryKey:['readiness',matchId]});
      qc.invalidateQueries({queryKey:['match',matchId]});
    } catch(e:any){
      notify.error(formatApiError(e, { sideLabel: sideLabel(side) }));
    } finally {
      setSavingLineup(prev => ({ ...prev, [side]: false }));
    }
  };

  const sameAsLastSet = (side:'A'|'B') => {
    const m:any = matchQ.data; const team = side==='A'?m?.teams?.A:m?.teams?.B; const lineup = (team?.lineup||[]).map((p:any)=>p.id||null).slice(0,6);
    while (lineup.length<6) lineup.push(null);
    if (side==='A') setHomeLineup(lineup); else setAwayLineup(lineup);
  };

  const copySavedLineup = (side: 'A'|'B') => {
    const teamId = side === 'A' ? form.homeTeamId : form.awayTeamId;
    if (!teamId) return notify.error('Select a team first');
    try {
      const raw = localStorage.getItem(`qwesie:last-lineup:${teamId}`);
      if (!raw) return notify.error('No saved lineup found for this team');
      const parsed = JSON.parse(raw) as any;
      const roster = selectedRosterFor(side);
      const validIds = new Set(roster.map(r => r.playerId || r._key));
      const arr = [1,2,3,4,5,6].map(i => {
        const id = parsed?.[i] || parsed?.[String(i)] || null;
        return id && validIds.has(id) ? id : null;
      });
      if (side === 'A') setHomeLineup(arr); else setAwayLineup(arr);
      notify.success(`${sideLabel(side)} saved lineup loaded`);
    } catch { notify.error('Failed to load saved lineup'); }
  };
  const swapAB = () => { const h=[...homeLineup]; setHomeLineup([...awayLineup]); setAwayLineup(h); };

  const goLive = async () => {
    if (!matchId) return;
    try {
      await matchApi.goLive(matchId);
      notify.success('Match is LIVE');
      qc.invalidateQueries({queryKey:['matches']});
      navigate(`/live/${matchId}`);
    } catch(e:any){
      const c = getCourtConflict(e);
      if (c) { setConflict({ court: String(form.court || c.court || '1'), conflict: c }); return; }
      notify.error(formatApiError(e));
    }
  };

  const saveDraftAndStay = async () => {
    try {
      const wasNew = !matchId;
      const id = await ensureDraft({ navigateAfter: false });
      await autosave();
      // only save rosters that are currently valid to avoid blocking draft save with noisy errors
      if (validateRosterRows(homeRows, 'A', { forSave: true }).ok) await saveRoster('A', { skipNavigate: true });
      if (validateRosterRows(awayRows, 'B', { forSave: true }).ok) await saveRoster('B', { skipNavigate: true });
      if (wasNew) navigate(`/matches/${id}/setup?step=${step}`, { replace: true });
      notify.success('Draft saved');
    } catch(e:any){ if (e?.message === 'COURT_CONFLICT_PENDING') return; notify.error(formatApiError(e)); }
  };

  const teams = teamsQ.data || []; const comps = compsQ.data || [];
  const steps = ['Match','Teams','Rosters','Starting six','Review'];
  const readiness = readinessQ.data;

  return (
    <div className="space-y-6 text-fg">
      <PageHeader eyebrow="Match Operations" title="Match Setup Wizard" description="Configure match, teams, rosters and starting six. Autosaves draft." actions={
        <div className="flex gap-2"><Button variant="outline" onClick={()=>navigate('/matches')}>Back</Button><Button variant="secondary" onClick={saveDraftAndStay} isLoading={saving}><Save className="w-4 h-4"/>Save draft</Button></div>
      } />

      <div className="flex flex-wrap gap-2">
        {steps.map((s,i)=> (
          <button key={s} onClick={()=>setStep(i+1)} className={`px-3 py-2 rounded-lg text-sm font-semibold border focus:outline-none focus-visible:ring-2 focus-visible:ring-focus ${step===i+1?'bg-accent text-accent-fg border-accent':'bg-surface text-fg-muted border-border-strong hover:bg-surface-alt hover:text-fg'}`}>{i+1}. {s}</button>
        ))}
        {saving && <span className="text-xs text-fg-muted self-center">Saving…</span>}
      </div>

      {step===1 && (
        <Card>
          <CardHeader><CardTitle>1. Match details</CardTitle></CardHeader>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div><Label>Competition</Label><Select value={form.competitionId} onChange={e=>setForm({...form, competitionId:e.target.value, divisionId:'', division:''})}><option value="">Select competition (or none)</option>{comps.map((c:any)=><option key={c.id} value={c.id}>{c.name} {c.season?`(${c.season})`:''}{c.category?` · ${categoryLabel(c.category)}`:''}</option>)}</Select></div>
            <div><Label>Division</Label><Select value={form.divisionId || ''} onChange={e=>{ const d=divisions.find((x:any)=>x.id===e.target.value); setForm({...form, divisionId: e.target.value, division: d?.name || ''}); }} disabled={!form.competitionId}><option value="">{form.competitionId ? 'Select division' : 'Select competition first'}</option>{divisions.map((d:any)=><option key={d.id} value={d.id}>{d.name}{d.category?` (${categoryLabel(d.category)})`:''}</option>)}</Select>{targetCategory && <div className="text-[11px] text-fg-muted mt-1">Category: {categoryLabel(targetCategory)}</div>}</div>
            <div className="md:col-span-2">
              <VenueCourtPicker
                value={{
                  venueId: form.venueId || null,
                  venueName: form.venueName || '',
                  courtId: form.courtId || null,
                  courtName: form.court || '',
                  venueType: form.venueType || 'INDOOR',
                  rememberVenueCourt: form.rememberVenueCourt !== false,
                }}
                onChange={(next) => setForm((f: any) => ({
                  ...f,
                  venueId: next.venueId || '',
                  venueName: next.venueName || '',
                  courtId: next.courtId || '',
                  court: next.courtName || '',
                  venueType: next.venueType || f.venueType || 'INDOOR',
                  rememberVenueCourt: next.rememberVenueCourt !== false,
                }))}
              />
            </div>
            <div><Label>Venue type</Label><Select value={form.venueType} onChange={e=>setForm({...form, venueType:e.target.value})}><option value="INDOOR">Indoor</option><option value="OUTDOOR">Outdoor</option><option value="BEACH">Beach</option></Select></div>
            <div><Label>Date & time</Label><Input type="datetime-local" value={form.scheduledAt} onChange={e=>setForm({...form, scheduledAt:e.target.value})} /></div>
            <div><Label>Match number</Label><Input value={form.match_no} onChange={e=>setForm({...form, match_no:e.target.value})} placeholder="Auto" /></div>
            <div className="md:col-span-2"><Label>Ruleset preset</Label><Select value={form.ruleset} onChange={e=>{
              const ruleset = e.target.value;
              if (ruleset === 'FIVB_BO5') setForm((f:any)=>({ ...f, ruleset, bestOfSets:5, setsToWin:3, regularSetPoints:25, finalSetPoints:15, minPointDifference:2, playAllSets:false, setsToPlay:5, setPoints:[{points:25,minDiff:2},{points:25,minDiff:2},{points:25,minDiff:2},{points:25,minDiff:2},{points:15,minDiff:2}], tiebreakByTotalPoints:true }));
              else if (ruleset === 'BO3') setForm((f:any)=>({ ...f, ruleset, bestOfSets:3, setsToWin:2, regularSetPoints:25, finalSetPoints:15, minPointDifference:2, playAllSets:false, setsToPlay:3, setPoints:[{points:25,minDiff:2},{points:25,minDiff:2},{points:15,minDiff:2}], tiebreakByTotalPoints:true }));
              else if (ruleset === 'PLAY_ALL_3') setForm((f:any)=>({ ...f, ruleset, bestOfSets:3, setsToWin:2, regularSetPoints:25, finalSetPoints:15, minPointDifference:2, playAllSets:true, setsToPlay:3, setPoints:(Array.isArray(f.setPoints)&&f.setPoints.length===3?f.setPoints:[{points:25,minDiff:2},{points:25,minDiff:2},{points:15,minDiff:2}]), tiebreakByTotalPoints:f.tiebreakByTotalPoints !== false }));
              else setForm((f:any)=>({ ...f, ruleset }));
            }}><option value="FIVB_BO5">Official (FIVB Best of 5)</option><option value="BO3">Best of 3</option><option value="PLAY_ALL_3">Play all 3 sets</option><option value="CUSTOM">Custom</option></Select></div>
            {(form.ruleset==='CUSTOM' || form.ruleset==='PLAY_ALL_3') && (<>
              {form.ruleset==='CUSTOM' && <div><Label>Best of sets</Label><Input type="number" value={form.bestOfSets} onChange={e=>{ const n=Math.max(1,Math.min(7,+e.target.value||1)); setForm((f:any)=>{ const sp=Array.from({length:n},(_,i)=>f.setPoints?.[i]||{points:i+1===n?+f.finalSetPoints||15:+f.regularSetPoints||25,minDiff:+f.minPointDifference||2}); return {...f,bestOfSets:n,setsToPlay: f.playAllSets ? n : f.setsToPlay, setPoints: sp};}); }} /></div>}
              {form.ruleset==='CUSTOM' && <div><Label>Sets to win</Label><Input type="number" value={form.setsToWin} onChange={e=>setForm({...form,setsToWin:+e.target.value})} disabled={!!form.playAllSets} /></div>}
              <div><Label>Regular set points</Label><Input type="number" value={form.regularSetPoints} onChange={e=>setForm({...form,regularSetPoints:+e.target.value})} /></div>
              <div><Label>Final set points</Label><Input type="number" value={form.finalSetPoints} onChange={e=>setForm({...form,finalSetPoints:+e.target.value})} /></div>
              <div><Label>Win by (min diff)</Label><Input type="number" value={form.minPointDifference} onChange={e=>setForm({...form,minPointDifference:+e.target.value})} /></div>
              <div><Label>Timeouts/subs per set</Label><div className="flex gap-2"><Input type="number" value={form.timeoutsPerSet} onChange={e=>setForm({...form,timeoutsPerSet:+e.target.value})} /><Input type="number" value={form.substitutionsPerSet} onChange={e=>setForm({...form,substitutionsPerSet:+e.target.value})} /></div></div>
              {form.ruleset==='CUSTOM' && <div><Label>Play all sets</Label><Select value={String(!!form.playAllSets)} onChange={e=>{ const on=e.target.value==='true'; setForm((f:any)=>{ const n=on ? (+f.setsToPlay||+f.bestOfSets||3) : (+f.bestOfSets||5); const sp=Array.from({length:n},(_,i)=>f.setPoints?.[i]||{points:i+1===n?+f.finalSetPoints||15:+f.regularSetPoints||25,minDiff:+f.minPointDifference||2}); return {...f, playAllSets:on, setsToPlay:n, bestOfSets:n, setsToWin: on ? Math.max(1,Math.ceil((n+1)/2)) : f.setsToWin, setPoints:sp}; }); }}><option value="false">No - end at sets to win</option><option value="true">Yes - play all sets</option></Select></div>}
              {(form.ruleset==='PLAY_ALL_3' || !!form.playAllSets) && <div><Label>Sets to play</Label><Input type="number" value={form.setsToPlay} onChange={e=>{ const n=Math.max(1,Math.min(7,+e.target.value||3)); setForm((f:any)=>{ const sp=Array.from({length:n},(_,i)=>f.setPoints?.[i]||{points:i+1===n?+f.finalSetPoints||15:+f.regularSetPoints||25,minDiff:+f.minPointDifference||2}); return {...f, setsToPlay:n, bestOfSets:n, setsToWin: Math.max(1,Math.ceil((n+1)/2)), setPoints:sp}; }); }} /></div>}
              {(form.ruleset==='PLAY_ALL_3' || !!form.playAllSets) && <div><Label>Tiebreak if sets tied</Label><Select value={String(form.tiebreakByTotalPoints !== false)} onChange={e=>setForm({...form, tiebreakByTotalPoints: e.target.value==='true'})}><option value="true">Total points scored</option><option value="false">No tiebreak (draw possible)</option></Select></div>}
              <div className="md:col-span-2">
                <Label>Points per set</Label>
                <div className="space-y-2">
                  {(Array.isArray(form.setPoints) ? form.setPoints : []).slice(0, (form.playAllSets?+form.setsToPlay:+form.bestOfSets)||5).map((sp:any, idx:number) => (
                    <div key={idx} className="grid grid-cols-[80px_1fr_1fr] gap-2 items-center">
                      <div className="text-xs text-fg-muted">Set {idx+1}{idx+1===((form.playAllSets?+form.setsToPlay:+form.bestOfSets)||5)?' (last)':''}</div>
                      <Input type="number" min={1} max={50} value={sp.points} onChange={e=>{ const v=+e.target.value; setForm((f:any)=>{ const next=[...(f.setPoints||[])]; next[idx]={...(next[idx]||{points:25,minDiff:2}), points:v}; return {...f,setPoints:next, ruleset: f.ruleset}; }); }} placeholder="Points" />
                      <Input type="number" min={1} max={10} value={sp.minDiff} onChange={e=>{ const v=+e.target.value; setForm((f:any)=>{ const next=[...(f.setPoints||[])]; next[idx]={...(next[idx]||{points:25,minDiff:2}), minDiff:v}; return {...f,setPoints:next}; }); }} placeholder="Min diff" />
                    </div>
                  ))}
                </div>
              </div>
            </>)}
            <div><Label>Set transition mode</Label><Select value={form.setTransitionMode || 'MANUAL'} onChange={e=>{ const m=e.target.value; setForm({...form, setTransitionMode:m, confirmSetEnd: m !== 'FULL_AUTO'}); }}><option value="MANUAL">Manual (End Set / Start Set)</option><option value="CONFIRM_THEN_AUTO">Confirm, then auto-start next set</option><option value="FULL_AUTO">Auto-end after undo window</option></Select></div>
            <div><Label>Break length (seconds)</Label><Input type="number" min={0} max={3600} value={form.breakDurationSeconds ?? 180} onChange={e=>setForm({...form, breakDurationSeconds: Math.max(0, Math.min(3600, +e.target.value||0))})} /></div>
            <div><Label>Auto-start next set at break end</Label><Select value={String(form.autoStartNextSet !== false)} onChange={e=>setForm({...form, autoStartNextSet: e.target.value==='true'})}><option value="true">On</option><option value="false">Off</option></Select></div>
            <div><Label>Full-auto undo window (s)</Label><Input type="number" min={0} max={30} value={form.setEndUndoWindowSeconds ?? 5} onChange={e=>setForm({...form, setEndUndoWindowSeconds: Math.max(0, Math.min(30, +e.target.value||0))})} /></div>
            <div className="md:col-span-2 border-t border-border pt-3 mt-1">
              <div className="text-sm font-semibold text-fg mb-2">Officials</div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div><Label>First referee</Label><Input list="official-names" value={form.referee1} onChange={e=>setForm({...form, referee1:e.target.value})} placeholder="Name" /></div>
                <div><Label>Second referee</Label><Input list="official-names" value={form.referee2} onChange={e=>setForm({...form, referee2:e.target.value})} placeholder="Name" /></div>
                <div><Label>Scorer</Label><Input list="official-names" value={form.scorer} onChange={e=>setForm({...form, scorer:e.target.value})} placeholder="Name" /></div>
                <div><Label>Assistant scorer</Label><Input list="official-names" value={form.assistantScorer} onChange={e=>setForm({...form, assistantScorer:e.target.value})} placeholder="Name" /></div>
                <div><Label>Line judge 1</Label><Input list="official-names" value={form.lineJudge1} onChange={e=>setForm({...form, lineJudge1:e.target.value})} placeholder="Name" /></div>
                <div><Label>Line judge 2</Label><Input list="official-names" value={form.lineJudge2} onChange={e=>setForm({...form, lineJudge2:e.target.value})} placeholder="Name" /></div>
                <div><Label>Line judge 3</Label><Input list="official-names" value={form.lineJudge3} onChange={e=>setForm({...form, lineJudge3:e.target.value})} placeholder="Name" /></div>
                <div><Label>Line judge 4</Label><Input list="official-names" value={form.lineJudge4} onChange={e=>setForm({...form, lineJudge4:e.target.value})} placeholder="Name" /></div>
                <div><Label>Commissioner</Label><Input list="official-names" value={form.commissioner} onChange={e=>setForm({...form, commissioner:e.target.value})} placeholder="Name" /></div>
              </div>
              <datalist id="official-names">
                {(officialSuggestionsQ.data || []).map((name: string) => <option key={name} value={name} />)}
              </datalist>
            </div>
          </div>
        </Card>
      )}

      {step===2 && (
        <Card>
          <CardHeader><CardTitle>2. Teams</CardTitle><Button variant="outline" size="sm" onClick={()=>navigate('/teams')}>+ Create/manage teams</Button></CardHeader>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div><Label htmlFor="home-team-select">Home team</Label><Select id="home-team-select" value={form.homeTeamId} onChange={e=>{ const nextId=e.target.value; if(nextId!==form.homeTeamId){ const hasLinked=homeRows.some(r=>r.playerId||hasRowContent(r)); if(hasLinked && !window.confirm('Changing the home team will clear linked/manual roster rows for Home. Continue?')) return; setHomeRows([emptyRow(),emptyRow(),emptyRow(),emptyRow(),emptyRow(),emptyRow()]); setTeamHasNoPlayers(p=>({...p,A:false})); } setForm({...form, homeTeamId: nextId}); }}><option value="">Select team</option>{(eligibleTeams.length ? eligibleTeams : teams).map((t:any)=><option key={t.id} value={t.id}>{t.name} ({t.shortName||t.code||''}){t.category?` · ${categoryLabel(t.category)}`:''}</option>)}</Select></div>
            <div><Label htmlFor="away-team-select">Away team</Label><Select id="away-team-select" value={form.awayTeamId} onChange={e=>{ const nextId=e.target.value; if(nextId!==form.awayTeamId){ const hasLinked=awayRows.some(r=>r.playerId||hasRowContent(r)); if(hasLinked && !window.confirm('Changing the away team will clear linked/manual roster rows for Away. Continue?')) return; setAwayRows([emptyRow(),emptyRow(),emptyRow(),emptyRow(),emptyRow(),emptyRow()]); setTeamHasNoPlayers(p=>({...p,B:false})); } setForm({...form, awayTeamId: nextId}); }}><option value="">Select team</option>{(eligibleTeams.length ? eligibleTeams : teams).map((t:any)=><option key={t.id} value={t.id}>{t.name} ({t.shortName||t.code||''}){t.category?` · ${categoryLabel(t.category)}`:''}</option>)}</Select></div>
          </div>
          {hiddenByCategory > 0 && (
            <div className="mt-2 text-xs text-fg-muted bg-surface-alt border border-border rounded p-2">{hiddenByCategory} enrolled team(s) hidden because their category does not match {categoryLabel(targetCategory)}.</div>
          )}
          {teamCategoryMismatch && (
            <div className="mt-2 text-xs text-warning bg-warning/10 border border-warning/30 rounded p-2">Selected team category does not match {categoryLabel(targetCategory)}. Change the team, division or competition; friendlies can override with a reason.</div>
          )}
          {form.competitionId && form.divisionId && (form.homeTeamId || form.awayTeamId) && ((form.homeTeamId && !enrolledTeamIds.has(form.homeTeamId)) || (form.awayTeamId && !enrolledTeamIds.has(form.awayTeamId))) && (
            <div className="mt-2 text-xs text-warning bg-warning/10 border border-warning/30 rounded p-2">Selected team is not enrolled in this division. Use an enrolled team or change division (override only for friendlies/playoffs).</div>
          )}
          <p className="text-xs text-fg-muted mt-3">Use Teams page to create/edit teams, logos and colors. Rosters and starting six are saved per match in steps 3-4.</p>
        </Card>
      )}

      {step===3 && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <RosterEditorView
            side="A"
            rows={homeRows}
            paste={pasteHome} setPaste={setPasteHome}
            quick={quickHome} setQuick={setQuickHome}
            saving={savingRoster.A}
            issuesByRow={rowIssues.A}
            teamHasNoPlayers={teamHasNoPlayers.A}
            teamColor={teams.find((t:any)=>t.id===form.homeTeamId)?.primaryColor}
            teamTextColor={teams.find((t:any)=>t.id===form.homeTeamId)?.textColor}
            teamPlayers={Array.isArray(homeTeamPlayersQ.data) ? homeTeamPlayersQ.data : []}
            onCreatePlayer={(side,name,rowKey)=>{ void createTeamPlayerForRow(side,name,rowKey); }}
            onOpenPlayers={() => navigate('/players')}
            onLoadTeam={(side)=>loadTeamRoster(side,'replace')}
            onMergeTeam={(side)=>loadTeamRoster(side,'merge')}
            onCopyLast={copyLastRoster}
            onSave={saveRoster}
            onAutoNumber={autoNumber}
            onUpdateCell={updateCell}
            onKeyDownCell={onKeyDownCell}
            onRemoveRow={removeRow}
            onAddRow={addRow}
            onSelectAll={(side)=>setRowsFor(side, rows=>rows.map(r=>({...r,included:true})))}
            onImportPaste={importPaste}
            onQuickAdd={quickAdd}
          />
          <RosterEditorView
            side="B"
            rows={awayRows}
            paste={pasteAway} setPaste={setPasteAway}
            quick={quickAway} setQuick={setQuickAway}
            saving={savingRoster.B}
            issuesByRow={rowIssues.B}
            teamHasNoPlayers={teamHasNoPlayers.B}
            teamColor={teams.find((t:any)=>t.id===form.awayTeamId)?.primaryColor}
            teamTextColor={teams.find((t:any)=>t.id===form.awayTeamId)?.textColor}
            teamPlayers={Array.isArray(awayTeamPlayersQ.data) ? awayTeamPlayersQ.data : []}
            onCreatePlayer={(side,name,rowKey)=>{ void createTeamPlayerForRow(side,name,rowKey); }}
            onOpenPlayers={() => navigate('/players')}
            onLoadTeam={(side)=>loadTeamRoster(side,'replace')}
            onMergeTeam={(side)=>loadTeamRoster(side,'merge')}
            onCopyLast={copyLastRoster}
            onSave={saveRoster}
            onAutoNumber={autoNumber}
            onUpdateCell={updateCell}
            onKeyDownCell={onKeyDownCell}
            onRemoveRow={removeRow}
            onAddRow={addRow}
            onSelectAll={(side)=>setRowsFor(side, rows=>rows.map(r=>({...r,included:true})))}
            onImportPaste={importPaste}
            onQuickAdd={quickAdd}
          />
        </div>
      )}

      {step===4 && (
        <div className="space-y-4">
          <div className="rounded-lg border border-warning/40 bg-warning-subtle p-3 text-sm text-fg">
            Save each team&apos;s <span className="font-semibold">Roster</span> (Step 3) before saving a starting six. Assign all 6 positions on the court diagram, then click <span className="font-semibold">Save lineup</span> for Home and Away.
          </div>
          {(['A', 'B'] as const).map((side) => {
            const rosterRows = selectedRosterFor(side);
            const courtPlayers: CourtPlayer[] = rosterRows.map(r => ({
              id: r.playerId || r._key,
              name: r.name || `#${r.jerseyNumber}`,
              jerseyNumber: r.jerseyNumber || null,
              photoUrl: r.photoUrl || null,
              thumbUrl: r.thumbUrl || null,
              isLibero: !!r.isLibero,
              position: r.position || null,
            }));
            const arr = side === 'A' ? homeLineup : awayLineup;
            const team = teams.find((t: any) => t.id === (side === 'A' ? form.homeTeamId : form.awayTeamId));
            const setArr = (next: LineupAssignments) => {
              const a = assignmentsToArray(next);
              if (side === 'A') setHomeLineup(a); else setAwayLineup(a);
            };
            return (
              <Card key={side}>
                <CardHeader>
                  <CardTitle>{sideLabel(side)} starting six (Set 1)</CardTitle>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" onClick={() => sameAsLastSet(side)}>Same as last set</Button>
                    <Button variant="outline" size="sm" onClick={() => copySavedLineup(side)}>Copy saved lineup</Button>
                    {side === 'A' && <Button variant="outline" size="sm" onClick={swapAB}>Swap A/B</Button>}
                    <Button variant="secondary" size="sm" onClick={() => saveLineup(side)} isLoading={savingLineup[side]} disabled={savingLineup[side]}>Save lineup</Button>
                  </div>
                </CardHeader>
                <CourtDiagram
                  value={assignmentsFromArray(arr)}
                  roster={courtPlayers}
                  onChange={setArr}
                  teamColor={team?.primaryColor}
                  teamTextColor={team?.textColor}
                  title={`${team?.name || sideLabel(side)} - net at top`}
                />
              </Card>
            );
          })}
        </div>
      )}

      {step===5 && (
        <Card>
          <CardHeader><CardTitle>5. Review & go live</CardTitle><Button variant="outline" size="sm" onClick={()=>qc.invalidateQueries({queryKey:['readiness',matchId]})}>Refresh</Button></CardHeader>
          {!matchId && <div className="text-sm text-fg-muted">Save draft first to run readiness checks.</div>}
          {matchId && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {(readiness?.checklist||[]).map((c:any)=> {
                  const stepFor = c.key === 'teams' ? 2 : String(c.key || '').startsWith('roster_') ? 3 : String(c.key || '').startsWith('lineup_') ? 4 : 1;
                  return (
                    <button type="button" key={c.key} onClick={()=>{ if (!c.ok) setStep(stepFor); }} className={`flex items-center gap-2 rounded-lg border p-3 text-sm text-left ${c.ok?'border-success/40 bg-success-subtle':'border-warning/40 bg-warning-subtle hover:bg-warning/20'}`}>
                      {c.ok ? <CheckCircle2 className="w-4 h-4 text-success"/> : <AlertTriangle className="w-4 h-4 text-warning"/>}
                      <span className="flex-1 text-fg">{c.message}</span>
                      {!c.ok && <span className="text-xs font-semibold text-warning">Fix</span>}
                    </button>
                  );
                })}
              </div>
              <div className="flex flex-wrap gap-2 pt-2 border-t border-border">
                <Button variant="outline" onClick={()=>setOutputsOpen(true)}><Tv className="w-4 h-4"/>Outputs</Button>
                {matchId && <Button variant="outline" onClick={() => navigate(`/matches/${matchId}/team-sheet`)}><ClipboardList className="w-4 h-4"/>Team sheet</Button>}
                <Button variant="secondary" onClick={saveDraftAndStay}><Save className="w-4 h-4"/>Save draft</Button>
                <Button variant="primary" onClick={goLive} disabled={!readiness?.ready}><Wand2 className="w-4 h-4"/>Go live</Button>
              </div>
              {!readiness?.ready && <div className="text-xs text-fg-muted">Complete missing items above to enable Go live. Click a failed item to jump to its step. You must <span className="font-semibold text-fg">Save roster</span> (Step 3) and <span className="font-semibold text-fg">Save lineup</span> (Step 4) for both Home and Away.</div>}
            </div>
          )}
        </Card>
      )}

      <div className="flex justify-between">
        <Button variant="outline" onClick={()=>setStep(s=>Math.max(1,s-1))} disabled={step===1}><ChevronLeft className="w-4 h-4"/>Back</Button>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={async()=>{try { await ensureDraft(); await autosave(); notify.success('Draft saved'); } catch(e:any){ if (e?.message !== 'COURT_CONFLICT_PENDING') notify.error(formatApiError(e)); }}}>Save draft</Button>
          <Button variant="primary" onClick={()=>setStep(s=>Math.min(5,s+1))} disabled={step===5}>Next<ChevronRight className="w-4 h-4"/></Button>
        </div>
      </div>
      <Modal isOpen={!!createPlayerOpen} onClose={() => { if (!creatingPlayer) setCreatePlayerOpen(null); }} title="Create team player">
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div><Label>First name</Label><Input value={newPlayer.firstName} onChange={e => setNewPlayer({ ...newPlayer, firstName: e.target.value })} /></div>
            <div><Label>Last name</Label><Input value={newPlayer.lastName} onChange={e => setNewPlayer({ ...newPlayer, lastName: e.target.value })} /></div></div><div><Label>Local-language name (optional)</Label><Input dir="auto" value={newPlayer.localName || ''} onChange={e => setNewPlayer({ ...newPlayer, localName: e.target.value })} placeholder="e.g. لويس سوسا" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Jersey number</Label><Input type="number" value={newPlayer.jerseyNumber} onChange={e => setNewPlayer({ ...newPlayer, jerseyNumber: e.target.value })} /></div>
            <div>
              <Label>Position</Label>
              <Select value={newPlayer.position} onChange={e => setNewPlayer({ ...newPlayer, position: e.target.value, isLibero: e.target.value === 'L' ? true : newPlayer.isLibero })}>
                <option value="">Select</option>
                {POSITIONS.map(p => <option key={p} value={p}>{p}</option>)}
              </Select>
            </div>
          </div>
          <div className="flex gap-4 text-sm">
            <label className="inline-flex items-center gap-2"><input type="checkbox" checked={!!newPlayer.isCaptain} onChange={e => setNewPlayer({ ...newPlayer, isCaptain: e.target.checked })} /> Captain</label>
            <label className="inline-flex items-center gap-2"><input type="checkbox" checked={!!newPlayer.isLibero} onChange={e => setNewPlayer({ ...newPlayer, isLibero: e.target.checked })} /> Libero</label>
          </div>
          <div>
            <Label>Photo</Label>
            <ImageUpload label="Player photo" value={newPlayer.photo} onChange={(photo) => setNewPlayer({ ...newPlayer, photo })} scope="player-photo" aspect={1} previewShape="square" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setCreatePlayerOpen(null)} disabled={creatingPlayer}>Cancel</Button>
            <Button variant="primary" onClick={submitCreateTeamPlayer} isLoading={creatingPlayer}>Save Player</Button>
          </div>
        </div>
      </Modal>
      <OutputsPanel open={outputsOpen} onClose={()=>setOutputsOpen(false)} matchId={matchId} court={form.court} />
      <CourtConflictDialog
        open={!!conflict}
        court={conflict?.court || form.court || '1'}
        conflict={conflict?.conflict || null}
        onClose={() => setConflict(null)}
        onResolved={async () => { const r = conflict?.retry; setConflict(null); if (r) await r(); else await goLive(); }}
      />
    </div>
  );
};

export default MatchSetupWizardPage;

