import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, FileText, Info, Upload, XCircle } from 'lucide-react';
import {
  applyImportMapping,
  parseBooleanish,
  PLAYER_IMPORT_TARGET_FIELDS,
  toPlayerCsv,
  type PlayerImportAction,
} from '@qwesie/shared';
import { playersApi } from '../../services/api.js';
import { Modal } from '../ui/Modal.js';
import { Button } from '../ui/Button.js';
import { Input, Label, Select, Textarea } from '../ui/Input.js';
import { Avatar } from '../ui/Avatar.js';
import { useNotification } from '../../contexts/NotificationContext.js';
import {
  defaultMappingFor,
  extractPlayerFile,
  type PlayerFileExtraction,
} from '../../utils/playerFileImport.js';

type ImportPreviewRow = {
  rowNumber: number;
  raw: Record<string, string>;
  teamId: string | null;
  team?: string | null;
  data: any | null;
  updateData?: any | null;
  errors: { field?: string; message: string; code?: string }[];
  warnings: { field?: string; message: string; code?: string }[];
  valid: boolean;
  include?: boolean;
  match?: { kind: string | null; playerId: string | null; playerLabel: string | null; message: string | null };
  suggestedAction?: PlayerImportAction;
  action?: PlayerImportAction;
};

type PlayerImportWizardProps = {
  open: boolean;
  onClose: () => void;
  teams: any[];
  defaultTeamId?: string;
  onImported?: () => void;
};

const ACTION_LABELS: Record<PlayerImportAction, string> = {
  create: 'Create new player',
  update: 'Update existing player',
  link: 'Link (keep profile, no duplicate)',
  skip: 'Skip row',
};

const rowName = (row: ImportPreviewRow) => {
  const data = row.data || {};
  const raw = row.raw || {};
  const display = data.displayName || raw.displayName;
  if (display) return String(display);
  const first = data.firstName ?? raw.firstName ?? '';
  const last = data.lastName ?? raw.lastName ?? '';
  const joined = `${first} ${last}`.trim();
  if (joined) return joined;
  return String(raw.name || '').trim() || '(no name)';
};

const rowJersey = (row: ImportPreviewRow) => {
  const value = row.data?.jerseyNumber ?? row.raw?.jerseyNumber;
  return value == null || String(value).trim() === '' ? '—' : String(value);
};

const rowPosition = (row: ImportPreviewRow) => String(row.data?.position ?? row.raw?.position ?? '').trim() || '—';

const rowPhoto = (row: ImportPreviewRow) => {
  const url = row.data?.photoUrl || row.raw?.photoUrl;
  const key = row.data?.photoKey || row.raw?.photoKey;
  if (url) return 'URL';
  if (key) return 'Stored key';
  return '—';
};

const playerLabel = (p: any) => {
  const name = p.displayName || `${p.firstName || ''} ${p.lastName || ''}`.trim() || p.id;
  return `${name}${p.jerseyNumber != null ? ` #${p.jerseyNumber}` : ''}`;
};

export const PlayerImportWizard: React.FC<PlayerImportWizardProps> = ({ open, onClose, teams, defaultTeamId, onImported }) => {
  const notify = useNotification();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [teamId, setTeamId] = useState(defaultTeamId || '');
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [pasteText, setPasteText] = useState('');
  const [extraction, setExtraction] = useState<PlayerFileExtraction | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [rows, setRows] = useState<ImportPreviewRow[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [previewWarnings, setPreviewWarnings] = useState<string[]>([]);
  const [previewNotes, setPreviewNotes] = useState<string[]>([]);
  const [include, setInclude] = useState<Record<number, boolean>>({});
  const [actions, setActions] = useState<Record<number, PlayerImportAction>>({});
  const [links, setLinks] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState<'setup' | 'review' | 'done'>('setup');

  const playersQ = useQuery({
    queryKey: ['players', 'import-lookup'],
    queryFn: () => playersApi.list(),
    enabled: open,
  });
  const allPlayers = (playersQ.data as any[] | undefined) || [];
  const previewSeq = useRef(0);

  useEffect(() => {
    if (!open) return;
    setTeamId(defaultTeamId || '');
    // Keep an in-progress review open, but start fresh after a completed import.
    if (stage === 'done') resetAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, defaultTeamId]);

  const errorMessage = (e: any, fallback: string) => e?.response?.data?.error?.message || e?.message || fallback;

  const downloadTemplate = () => {
    const sample = [{
      teamCode: 'HOM', firstName: 'Jane', lastName: 'Doe', displayName: '', jerseyNumber: 7,
      position: 'OH', isCaptain: false, isLibero: false, heightCm: 180, dateOfBirth: '2005-06-15', photoUrl: '',
    }];
    const blob = new Blob([toPlayerCsv(sample)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'player-import-template.csv';
    a.click();
  };

  const resetAll = () => {
    setPasteText('');
    setExtraction(null);
    setMapping({});
    setRows([]);
    setSummary(null);
    setPreviewWarnings([]);
    setPreviewNotes([]);
    setInclude({});
    setActions({});
    setLinks({});
    setStage('setup');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const runPreview = async (
    source: PlayerFileExtraction,
    nextMapping: Record<string, string>,
    nextTeamId = teamId,
    nextMode = mode,
  ) => {
    if (!source.rows.length) {
      setRows([]);
      setSummary(null);
      setStage('setup');
      return;
    }
    const seq = ++previewSeq.current;
    setBusy(true);
    try {
      const mapped = applyImportMapping(source.rows, nextMapping);
      const res = await playersApi.import({
        rows: mapped,
        teamId: nextTeamId || undefined,
        mode: nextMode,
        dryRun: true,
      });
      if (seq !== previewSeq.current) return;
      const list: ImportPreviewRow[] = res.rows || [];
      setRows(list);
      setSummary(res.summary || null);
      setPreviewWarnings([
        ...(source.warnings || []),
        ...((res.warnings || []).map((w: any) => (typeof w === 'string' ? w : w?.message)).filter(Boolean)),
      ]);
      setPreviewNotes([...(source.notes || []), ...((res.notes || []) as string[])]);
      const nextInclude: Record<number, boolean> = {};
      const nextActions: Record<number, PlayerImportAction> = {};
      const nextLinks: Record<number, string> = {};
      for (const row of list) {
        nextInclude[row.rowNumber] = true;
        nextActions[row.rowNumber] = (row.action || 'create') as PlayerImportAction;
        nextLinks[row.rowNumber] = row.match?.playerId || '';
      }
      setInclude(nextInclude);
      setActions(nextActions);
      setLinks(nextLinks);
      setStage('review');
    } catch (e: any) {
      if (seq === previewSeq.current) notify.error(errorMessage(e, 'Import preview failed'));
    } finally {
      if (seq === previewSeq.current) setBusy(false);
    }
  };

  const loadExtraction = async (result: PlayerFileExtraction) => {
    setExtraction(result);
    const nextMapping = defaultMappingFor(result.headers);
    setMapping(nextMapping);
    if (result.errors.length) notify.error(result.errors[0]);
    if (result.rows.length) await runPreview(result, nextMapping);
  };

  const handleFile = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    setSummary(null);
    setRows([]);
    setStage('setup');
    setExtraction(null);
    try {
      const result = await extractPlayerFile(file);
      await loadExtraction(result);
    } catch (e: any) {
      notify.error(errorMessage(e, 'Could not read this file'));
    } finally {
      setBusy(false);
    }
  };

  const parsePastedText = async () => {
    if (!pasteText.trim()) return notify.error('Paste a CSV or tab-separated table first');
    setBusy(true);
    setSummary(null);
    setRows([]);
    setStage('setup');
    setExtraction(null);
    try {
      const file = new File([pasteText], 'pasted-team-sheet.csv', { type: 'text/csv' });
      const result = await extractPlayerFile(file);
      await loadExtraction(result);
    } catch (e: any) {
      notify.error(errorMessage(e, 'Could not read the pasted table'));
    } finally {
      setBusy(false);
    }
  };

  const updateMapping = (header: string, target: string) => {
    const next = { ...mapping, [header]: target };
    setMapping(next);
    if (extraction) void runPreview(extraction, next, teamId, mode);
  };

  const changeTeam = (nextTeamId: string) => {
    setTeamId(nextTeamId);
    if (extraction) void runPreview(extraction, mapping, nextTeamId, mode);
  };

  const changeMode = (nextMode: 'merge' | 'replace') => {
    setMode(nextMode);
    if (extraction) void runPreview(extraction, mapping, teamId, nextMode);
  };

  const setRowInclude = (rowNumber: number, value: boolean) =>
    setInclude((prev) => ({ ...prev, [rowNumber]: value }));
  const setRowAction = (rowNumber: number, value: PlayerImportAction) =>
    setActions((prev) => ({ ...prev, [rowNumber]: value }));
  const setRowLink = (rowNumber: number, value: string) =>
    setLinks((prev) => ({ ...prev, [rowNumber]: value }));

  const excludeInvalid = () => {
    setInclude((prev) => {
      const next = { ...prev };
      for (const row of rows) if (!row.valid) next[row.rowNumber] = false;
      return next;
    });
  };
  const includeAll = () => {
    setInclude((prev) => {
      const next = { ...prev };
      for (const row of rows) next[row.rowNumber] = row.valid;
      return next;
    });
  };

  const playersForRow = (row: ImportPreviewRow) => {
    const targetTeam = row.teamId || teamId || null;
    return targetTeam ? allPlayers.filter((p: any) => p.teamId === targetTeam) : allPlayers;
  };

  const activeRows = rows.filter((row) => include[row.rowNumber] !== false);
  const importRows = activeRows.filter((row) => (actions[row.rowNumber] || row.action) !== 'skip');
  const includedInvalid = importRows.filter((row) => !row.valid);
  const needsLink = importRows.filter((row) => {
    const action = actions[row.rowNumber] || row.action;
    if (action !== 'update' && action !== 'link') return false;
    return !(links[row.rowNumber] || row.match?.playerId);
  });
  const canCommit = rows.length > 0 && importRows.length > 0 && includedInvalid.length === 0 && needsLink.length === 0 && !busy;

  const commit = async () => {
    if (!canCommit) return;
    if (mode === 'replace') {
      const ok = window.confirm('Replace mode removes ALL players from the target team(s) before importing. Continue?');
      if (!ok) return;
    }
    const payloadRows = rows.map((row) => {
      const action = actions[row.rowNumber] || row.action;
      return {
        data: row.data || row.raw,
        include: include[row.rowNumber] !== false,
        action,
        existingPlayerId: (action === 'update' || action === 'link')
          ? (links[row.rowNumber] || row.match?.playerId || undefined)
          : undefined,
      };
    });
    setBusy(true);
    try {
      const res = await playersApi.import({
        rows: payloadRows,
        teamId: teamId || undefined,
        mode,
        dryRun: false,
      });
      setSummary(res.summary || null);
      setRows(res.rows || []);
      setStage('done');
      notify.success(
        `Import complete: ${res.summary?.created || 0} created, ${res.summary?.updated || 0} updated, ${res.summary?.linked || 0} linked, ${res.summary?.skipped || 0} skipped`,
      );
      onImported?.();
    } catch (e: any) {
      notify.error(errorMessage(e, 'Import failed and was rolled back'));
    } finally {
      setBusy(false);
    }
  };

  const summaryLine = useMemo(() => {
    if (!summary) return null;
    return [
      { label: 'Detected', value: summary.total ?? 0 },
      { label: 'Valid', value: summary.valid ?? 0 },
      { label: 'Invalid', value: summary.invalid ?? 0 },
      { label: 'Imported', value: summary.created ?? 0 },
      { label: 'Updated', value: summary.updated ?? 0 },
      { label: 'Linked', value: summary.linked ?? 0 },
      { label: 'Skipped', value: summary.skipped ?? 0 },
      { label: 'Failed', value: summary.failed ?? 0 },
    ];
  }, [summary]);

  return (
    <Modal
      isOpen={open}
      onClose={() => { if (!busy) onClose(); }}
      title="Import team sheet"
      maxWidthClass="max-w-6xl"
    >
      <div className="space-y-3 overflow-auto pr-1">
        {stage !== 'done' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            <div>
              <Label>Target team</Label>
              <Select value={teamId} onChange={(e) => changeTeam(e.target.value)}>
                <option value="">Resolve from team / team code column</option>
                {teams.map((t: any) => (
                  <option key={t.id} value={t.id}>{t.name}{t.shortName ? ` (${t.shortName})` : ''}</option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Mode</Label>
              <Select value={mode} onChange={(e) => changeMode(e.target.value as 'merge' | 'replace')}>
                <option value="merge">Merge – match existing players, never duplicate by name alone</option>
                <option value="replace">Replace – delete all players for the target team(s), then import</option>
              </Select>
            </div>
          </div>
        )}

        {stage === 'setup' && (
          <>
            <div className="text-xs text-fg-muted">
              Reads the file contents and parses them for real. Supported: CSV/TSV/TXT, Excel (.xlsx), Excel 97–2003 (.xls),
              JSON and text-based PDF. Scanned PDFs are identified but OCR is not available. DOCX is not supported.
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="border border-border rounded-lg p-3 space-y-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-fg"><Upload className="w-4 h-4" />Upload a team sheet</div>
                <Input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.tsv,.txt,.xlsx,.xls,.json,.pdf,text/csv,text/plain,application/json,application/pdf"
                  onChange={(e) => { const file = e.target.files?.[0]; e.currentTarget.value = ''; void handleFile(file); }}
                  disabled={busy}
                />
                <div className="text-[11px] text-fg-subtle">The file is parsed in your browser; the preview is validated by the server.</div>
              </div>
              <div className="border border-border rounded-lg p-3 space-y-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-fg"><FileText className="w-4 h-4" />Paste a table</div>
                <Textarea
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  className="h-20 text-xs font-mono"
                  placeholder={'teamCode,firstName,lastName,jerseyNumber,position\nHOM,Jane,Doe,7,OH'}
                  disabled={busy}
                />
                <Button size="sm" variant="secondary" onClick={() => void parsePastedText()} isLoading={busy} disabled={busy || !pasteText.trim()}>
                  Parse pasted text
                </Button>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Button size="sm" variant="outline" onClick={downloadTemplate}>Download CSV template</Button>
              <span className="text-fg-subtle">Optional starting point for CSV or Excel files.</span>
            </div>

            {extraction && (
              <div className="space-y-2">
                <div className="text-xs text-fg-muted">
                  Detected format: <span className="font-semibold text-fg">{extraction.format.toUpperCase()}</span> · {extraction.rows.length} row(s) · {extraction.headers.length} column(s)
                  {extraction.pageCount ? ` · ${extraction.pageCount} page(s), ${extraction.textPageCount || 0} with text` : ''}
                </div>
                {extraction.errors.length > 0 && <IssueList tone="danger" title="Extraction errors" items={extraction.errors} />}
                {extraction.warnings.length > 0 && <IssueList tone="warning" title="Extraction warnings" items={extraction.warnings} />}
                {extraction.notes.length > 0 && <IssueList tone="info" title="Extraction notes" items={extraction.notes} />}
                {extraction.previewText && (
                  <details className="text-xs border border-border rounded-lg p-2 bg-surface-sunken">
                    <summary className="cursor-pointer font-semibold text-fg">Review extracted text</summary>
                    <pre className="mt-2 whitespace-pre-wrap break-words text-[11px] text-fg-muted max-h-48 overflow-auto">{extraction.previewText}</pre>
                  </details>
                )}
              </div>
            )}
          </>
        )}

        {stage === 'review' && (
          <>
            {extraction && (
              <div className="text-xs text-fg-muted border border-border rounded-lg p-2 bg-surface-sunken flex flex-wrap gap-x-4 gap-y-1">
                <span>{extraction.fileName}</span>
                <span>Format: <span className="font-semibold text-fg">{extraction.format.toUpperCase()}</span></span>
                <span>Detected rows: {extraction.rows.length}</span>
                {extraction.sheetNames?.length ? <span>Sheets: {extraction.sheetNames.join(', ')}</span> : null}
                {extraction.scannedPages?.length ? <span className="text-warning">No text on page(s): {extraction.scannedPages.join(', ')}</span> : null}
              </div>
            )}

            {summaryLine && (
              <div className="grid grid-cols-4 md:grid-cols-8 gap-2">
                {summaryLine.map((item) => (
                  <div key={item.label} className="border border-border rounded-lg px-2 py-1.5 bg-surface">
                    <div className="text-[10px] uppercase tracking-wide text-fg-subtle">{item.label}</div>
                    <div className="text-sm font-semibold text-fg">{item.value}</div>
                  </div>
                ))}
              </div>
            )}

            {Object.keys(mapping).length > 0 && (
              <details open className="border border-border rounded-lg p-2">
                <summary className="cursor-pointer text-xs font-semibold text-fg">Column mapping</summary>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 mt-2">
                  {Object.keys(mapping).map((header) => (
                    <div key={header} className="text-xs">
                      <div className="truncate text-fg-muted mb-1" title={header}>{header}</div>
                      <Select value={mapping[header] || ''} onChange={(e) => updateMapping(header, e.target.value)} className="py-1 text-xs">
                        <option value="">Ignore this column</option>
                        {PLAYER_IMPORT_TARGET_FIELDS.map((field) => (
                          <option key={field.value} value={field.value}>{field.label}</option>
                        ))}
                      </Select>
                    </div>
                  ))}
                </div>
                <div className="text-[11px] text-fg-muted mt-2">Changing a mapping re-runs the validation preview.</div>
              </details>
            )}

            {previewWarnings.length > 0 && <IssueList tone="warning" title="Import warnings" items={previewWarnings} />}
            {previewNotes.length > 0 && <IssueList tone="info" title="Parsing notes" items={previewNotes} />}

            <div className="flex flex-wrap gap-2 items-center justify-between border border-border rounded-lg px-2 py-1.5">
              <div className="text-xs text-fg-muted">
                {activeRows.length} of {rows.length} row(s) included · {importRows.length} to import · {includedInvalid.length} invalid · {needsLink.length} waiting for a player link
              </div>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={includeAll}>Include all valid</Button>
                <Button size="sm" variant="outline" onClick={excludeInvalid} disabled={!rows.some((r) => !r.valid)}>Exclude invalid rows</Button>
              </div>
            </div>

            <div className="overflow-auto border border-border rounded-lg">
              <table className="w-full text-xs min-w-[1180px]">
                <thead>
                  <tr className="text-left border-b border-border bg-surface-sunken sticky top-0">
                    <th className="p-2">Include</th>
                    <th className="p-2">Row</th>
                    <th className="p-2">Player</th>
                    <th className="p-2">#</th>
                    <th className="p-2">Pos</th>
                    <th className="p-2">Team</th>
                    <th className="p-2">C</th>
                    <th className="p-2">L</th>
                    <th className="p-2">Photo</th>
                    <th className="p-2">Status</th>
                    <th className="p-2">Match / warnings</th>
                    <th className="p-2">Action</th>
                    <th className="p-2">Link to existing player</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, 500).map((row) => {
                    const action = actions[row.rowNumber] || row.action || 'create';
                    const rowTeam = row.team || teams.find((t: any) => t.id === row.teamId)?.name || '';
                    const duplicateWarnings = row.warnings.filter((w) => w.code);
                    const linkOptions = playersForRow(row);
                    const needsLinkRow = (action === 'update' || action === 'link') && !(links[row.rowNumber] || row.match?.playerId);
                    const checked = include[row.rowNumber] !== false;
                    return (
                      <tr key={row.rowNumber} className={`border-b border-border align-top ${!checked ? 'opacity-60' : ''}`}>
                        <td className="p-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => setRowInclude(row.rowNumber, e.target.checked)}
                            aria-label={`Include row ${row.rowNumber}`}
                          />
                        </td>
                        <td className="p-2 text-fg-subtle">{row.rowNumber}</td>
                        <td className="p-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <Avatar src={row.data?.photoUrl || row.raw?.photoUrl} name={rowName(row)} size={24} />
                            <span className="truncate max-w-[180px]" title={rowName(row)}>{rowName(row)}</span>
                          </div>
                        </td>
                        <td className="p-2 font-semibold">{rowJersey(row)}</td>
                        <td className="p-2">{rowPosition(row)}</td>
                        <td className="p-2 max-w-[140px] truncate" title={rowTeam}>{rowTeam || '—'}</td>
                        <td className="p-2">{row.data ? (row.data.isCaptain ? 'C' : '') : (parseBooleanish(row.raw?.isCaptain) ? 'C' : '')}</td>
                        <td className="p-2">{row.data ? (row.data.isLibero ? 'L' : '') : (parseBooleanish(row.raw?.isLibero) ? 'L' : '')}</td>
                        <td className="p-2">{rowPhoto(row)}</td>
                        <td className="p-2">
                          {row.valid ? (
                            <span className="inline-flex items-center gap-1 text-success"><CheckCircle2 className="w-3.5 h-3.5" />Valid</span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-danger"><XCircle className="w-3.5 h-3.5" />Invalid</span>
                          )}
                          {!checked && <div className="text-[10px] text-fg-subtle">Excluded</div>}
                        </td>
                        <td className="p-2 space-y-1 max-w-[260px]">
                          {row.match?.message && (
                            <div className={duplicateWarnings.length ? 'text-warning' : 'text-fg-muted'}>{row.match.message}</div>
                          )}
                          {row.errors.map((error, i) => (
                            <div key={`e${i}`} className="text-danger">{error.field ? `${error.field}: ` : ''}{error.message}</div>
                          ))}
                          {row.warnings.filter((w) => !w.code || w.field !== 'duplicate').map((warning, i) => (
                            <div key={`w${i}`} className="text-warning">{warning.field ? `${warning.field}: ` : ''}{warning.message}</div>
                          ))}
                          {row.match?.kind === 'potential' && <div className="text-[10px] text-fg-subtle">Names are never merged automatically.</div>}
                        </td>
                        <td className="p-2">
                          <Select
                            value={action}
                            onChange={(e) => setRowAction(row.rowNumber, e.target.value as PlayerImportAction)}
                            className="py-1 text-xs min-w-[150px]"
                          >
                            {(Object.keys(ACTION_LABELS) as PlayerImportAction[]).map((value) => (
                              <option key={value} value={value} disabled={mode === 'replace' && (value === 'update' || value === 'link')}>
                                {ACTION_LABELS[value]}
                              </option>
                            ))}
                          </Select>
                        </td>
                        <td className="p-2">
                          {action === 'update' || action === 'link' ? (
                            <Select
                              value={links[row.rowNumber] || row.match?.playerId || ''}
                              onChange={(e) => setRowLink(row.rowNumber, e.target.value)}
                              className={`py-1 text-xs min-w-[180px] ${needsLinkRow ? 'border-danger' : ''}`}
                            >
                              <option value="">Choose existing player…</option>
                              {linkOptions.map((p: any) => (
                                <option key={p.id} value={p.id}>{playerLabel(p)}</option>
                              ))}
                            </Select>
                          ) : (
                            <span className="text-fg-subtle">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {rows.length > 500 && <div className="text-xs text-fg-muted">Showing the first 500 of {rows.length} rows. Excluded rows are not imported; split larger files to review everything.</div>}

            {includedInvalid.length > 0 && (
              <div className="text-xs text-danger flex items-center gap-2">
                <AlertTriangle className="w-4 h-4" />
                {includedInvalid.length} included row(s) are invalid. Exclude them or uncheck them before importing.
              </div>
            )}
            {needsLink.length > 0 && (
              <div className="text-xs text-warning flex items-center gap-2">
                <AlertTriangle className="w-4 h-4" />
                {needsLink.length} row(s) are set to update/link but have no existing player selected.
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-2">
              <Button variant="outline" onClick={resetAll} disabled={busy}>Start over</Button>
              <Button variant="primary" onClick={() => void commit()} isLoading={busy} disabled={!canCommit}>
                Import {importRows.length} row(s)
              </Button>
            </div>
          </>
        )}

        {stage === 'done' && (
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-success">
              <CheckCircle2 className="w-5 h-5" /> Import finished
            </div>
            {summaryLine && (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                {summaryLine.map((item) => (
                  <div key={item.label} className="border border-border rounded-lg px-3 py-2 bg-surface">
                    <div className="text-[10px] uppercase tracking-wide text-fg-subtle">{item.label}</div>
                    <div className="text-lg font-semibold text-fg">{item.value}</div>
                  </div>
                ))}
              </div>
            )}
            {summary?.deleted > 0 && <div className="text-xs text-fg-muted">Replace mode removed {summary.deleted} existing player(s) in the same transaction.</div>}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={resetAll}>Import another file</Button>
              <Button variant="primary" onClick={onClose}>Done</Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};

const IssueList: React.FC<{ tone: 'danger' | 'warning' | 'info'; title: string; items: string[] }> = ({ tone, title, items }) => {
  const toneClass = tone === 'danger' ? 'text-danger border-danger/30 bg-danger/5' : tone === 'warning' ? 'text-warning border-warning/30 bg-warning/5' : 'text-fg-muted border-border bg-surface-sunken';
  return (
    <div className={`text-xs border rounded-lg p-2 ${toneClass}`}>
      <div className="font-semibold flex items-center gap-1.5">
        {tone === 'info' ? <Info className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
        {title}
      </div>
      <ul className="mt-1 list-disc pl-5 space-y-0.5 max-h-32 overflow-auto">
        {items.map((item, i) => <li key={i}>{item}</li>)}
      </ul>
    </div>
  );
};
