import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  customizationToPayload,
  defaultTemplateCustomization,
  isStartingSixTemplate,
  normalizeTemplateCustomization,
  templateCustomizationSupport,
  type TemplateCustomization,
  type TemplatePreset,
  type TemplatePresetState,
} from '@qwesie/shared';
import { PageHeader } from '../components/ui/PageHeader.js';
import { Card, CardHeader, CardTitle } from '../components/ui/Card.js';
import { Button } from '../components/ui/Button.js';
import { Input, Label, Select } from '../components/ui/Input.js';
import { broadcastApi, matchApi, uploadsApi } from '../services/api.js';
import { useNotification } from '../contexts/NotificationContext.js';
import { loadLocalTemplatePresetState, saveLocalTemplatePresetState } from '../utils/templatePresets.js';

type AnyRow = Record<string, any>;

const COLOR_FALLBACKS: Record<string, string> = {
  primary: '#38bdf8',
  secondary: '#c084fc',
  accent: '#38bdf8',
  background: '#06080d',
  text: '#f4f7fb',
  heading: '#ffffff',
  muted: '#b6c0d4',
  card: '#121826',
  panel: '#0b0f17',
  border: '#334155',
  separator: '#334155',
  libero: '#38bdf8',
  teamA: '#38bdf8',
  teamB: '#c084fc',
};

const FONT_OPTIONS = [
  { value: '', label: 'Template default' },
  { value: '"Barlow Condensed", Inter, sans-serif', label: 'Barlow Condensed' },
  { value: 'Inter, system-ui, sans-serif', label: 'Inter' },
  { value: 'Arial, Helvetica, sans-serif', label: 'Arial' },
  { value: 'Georgia, serif', label: 'Georgia' },
  { value: '"Trebuchet MS", sans-serif', label: 'Trebuchet MS' },
  { value: '"Courier New", monospace', label: 'Courier New' },
];

function isHex(value: string): boolean {
  return /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value || '');
}

function safeId(template: string): string {
  return `${template}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

const Field: React.FC<{ label: string; hint?: string; children: React.ReactNode }> = ({ label, hint, children }) => (
  <div>
    <Label>{label}</Label>
    {children}
    {hint ? <p className="mt-1 text-[11px] leading-snug text-fg-subtle">{hint}</p> : null}
  </div>
);

const Toggle: React.FC<{ label: string; checked: boolean; onChange: (v: boolean) => void }> = ({ label, checked, onChange }) => (
  <label className="flex items-center gap-2 text-sm text-fg cursor-pointer select-none">
    <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 accent-accent" />
    {label}
  </label>
);

const ColorField: React.FC<{ label: string; value: string; fallback: string; onChange: (v: string) => void }> = ({ label, value, fallback, onChange }) => (
  <div>
    <Label>{label}{value ? '' : ' · inherited'}</Label>
    <div className="flex items-center gap-2">
      <input
        type="color"
        aria-label={`${label} colour picker`}
        value={isHex(value) ? value : fallback}
        onChange={(e) => onChange(e.target.value)}
        className="h-10 w-12 shrink-0 rounded border border-border bg-transparent p-1"
      />
      <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={fallback} aria-label={`${label} value`} />
      <Button size="sm" variant="ghost" onClick={() => onChange('')} title="Use template/team default" aria-label={`Reset ${label}`}>×</Button>
    </div>
  </div>
);

const NumberField: React.FC<{ label: string; value: number | null; min: number; max: number; step?: number; suffix?: string; onChange: (v: number | null) => void }> = ({ label, value, min, max, step = 1, suffix, onChange }) => (
  <Field label={label} hint={suffix}>
    <Input
      type="number"
      min={min}
      max={max}
      step={step}
      value={value ?? ''}
      placeholder="Template default"
      onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
    />
  </Field>
);

const Section: React.FC<{ title: string; description?: string; children: React.ReactNode; defaultOpen?: boolean }> = ({ title, description, children, defaultOpen }) => (
  <details open={defaultOpen} className="group rounded-[12px] border border-border bg-surface">
    <summary className="cursor-pointer list-none px-3 py-2.5 font-display text-sm font-bold uppercase tracking-[0.08em] text-fg">
      <span className="inline-flex w-full items-center justify-between gap-2">{title}<span className="text-fg-subtle transition-transform group-open:rotate-45">+</span></span>
    </summary>
    <div className="space-y-3 border-t border-border p-3">
      {description ? <p className="text-xs text-fg-subtle">{description}</p> : null}
      {children}
    </div>
  </details>
);

export default function TemplateDesignerPage() {
  const notify = useNotification();
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const { data: templates = [] } = useQuery({ queryKey: ['broadcast-templates'], queryFn: broadcastApi.getTemplates });
  const { data: matches = [] } = useQuery({
    queryKey: ['matches-for-designer'],
    queryFn: async () => {
      try {
        const api = matchApi as any;
        return (await (api.listMatches?.() ?? api.getAll?.() ?? api.list?.())) ?? [];
      } catch {
        return [];
      }
    },
  });

  const [template, setTemplate] = useState('STARTING_SIX');
  const [dataSource, setDataSource] = useState<'sample' | 'match'>('sample');
  const [matchId, setMatchId] = useState('');
  const [previewTeam, setPreviewTeam] = useState<'A' | 'B'>('A');
  const [previewSet, setPreviewSet] = useState(3);
  const [presetState, setPresetState] = useState<TemplatePresetState>(() => loadLocalTemplatePresetState());
  const [loaded, setLoaded] = useState(false);
  const [selectedPresetId, setSelectedPresetId] = useState('');
  const [label, setLabel] = useState('');
  const [draft, setDraft] = useState<TemplateCustomization>(() => defaultTemplateCustomization('STARTING_SIX'));
  const [busy, setBusy] = useState(false);
  const [iframeReady, setIframeReady] = useState(false);
  const [iframeKey, setIframeKey] = useState(0);

  const support = templateCustomizationSupport(template);
  const individualSix = isStartingSixTemplate(template) && template !== 'STARTING_SIX_BOTH' && template !== 'COURT_LINEUP_BOTH';
  const presetsForTemplate = useMemo(
    () => presetState.presets.filter((p) => p.template === template),
    [presetState.presets, template],
  );

  /* Load server presets once; migrate any presets that only exist locally. */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const local = loadLocalTemplatePresetState();
      try {
        let server = await broadcastApi.getTemplatePresets();
        if (!server?.presets?.length && local.presets.length) {
          server = await broadcastApi.setTemplatePresets(local);
          notify.success('Local presets migrated to the server');
        }
        if (!cancelled) {
          const next: TemplatePresetState = {
            version: 2,
            presets: Array.isArray(server?.presets) ? server.presets : [],
            active: server?.active && typeof server.active === 'object' ? server.active : {},
            updatedAt: server?.updatedAt,
          };
          setPresetState(next);
          saveLocalTemplatePresetState(next);
        }
      } catch (error: any) {
        if (!cancelled) {
          setPresetState(local);
          notify.error?.(error?.response?.data?.error?.message || 'Saved presets could not be loaded from the server. Showing this browser’s local copy.');
        }
      } finally {
        if (!cancelled) setLoaded(true);
      }
    })();
    return () => { cancelled = true; };
  }, [notify]);

  /* Pick the applied preset (or the newest one) when the template changes. */
  useEffect(() => {
    if (!loaded) return;
    const rows = presetState.presets.filter((p) => p.template === template);
    const activeId = presetState.active[template];
    const chosen = rows.find((p) => p.id === selectedPresetId) || rows.find((p) => p.id === activeId)
      || rows.slice().sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))[0];
    if (chosen) {
      setDraft(normalizeTemplateCustomization(chosen.customization, template));
      setLabel(chosen.label);
      setSelectedPresetId(chosen.id);
    } else {
      setDraft(defaultTemplateCustomization(template));
      setLabel(`${String(template).replace(/_/g, ' ')} custom`);
      setSelectedPresetId('');
    }
    // selectedPresetId is intentionally not a dependency: this runs on template
    // and persisted-state changes, not while the operator edits the draft.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [template, loaded, presetState]);

  const update = useCallback(<K extends keyof TemplateCustomization>(section: K, patch: Partial<TemplateCustomization[K]>) => {
    setDraft((prev) => ({ ...prev, [section]: { ...(prev[section] as any), ...(patch as any) } }));
  }, []);

  const payload = useMemo(() => {
    const flattened = customizationToPayload(draft);
    if (isStartingSixTemplate(template)) {
      const both = template === 'STARTING_SIX_BOTH' || template === 'COURT_LINEUP_BOTH';
      return {
        ...flattened,
        team: both ? 'BOTH' : previewTeam,
        mode: both ? 'both' : previewTeam === 'B' ? 'away' : 'home',
        setNumber: Math.max(1, Number(previewSet) || 1),
      };
    }
    return flattened;
  }, [draft, template, previewTeam, previewSet]);

  const previewUrl = useMemo(() => {
    const base = dataSource === 'match' && matchId
      ? `${window.location.origin}/broadcast/${matchId}/graphics?preview=1&template=${encodeURIComponent(template)}`
      : `${window.location.origin}/broadcast/preview/graphics?preview=1&demo=1&template=${encodeURIComponent(template)}`;
    try {
      const encoded = encodeURIComponent(JSON.stringify(payload));
      // Keep the URL usable; the live postMessage channel carries large payloads.
      return encoded.length <= 7000 ? `${base}&payload=${encoded}` : base;
    } catch {
      return base;
    }
  }, [dataSource, matchId, template, payload]);

  const sendPreview = useCallback(() => {
    const frame = iframeRef.current;
    if (!frame?.contentWindow) return;
    try {
      frame.contentWindow.postMessage({ type: 'qwesie:template-preview', template, payload }, window.location.origin);
    } catch { /* iframe not ready */ }
  }, [template, payload]);

  useEffect(() => {
    if (!iframeReady) return;
    const timer = window.setTimeout(sendPreview, 120);
    return () => window.clearTimeout(timer);
  }, [iframeReady, sendPreview]);

  const persist = useCallback(async (next: TemplatePresetState, message?: string) => {
    setPresetState(next);
    saveLocalTemplatePresetState(next);
    try {
      const saved = await broadcastApi.setTemplatePresets(next);
      const normalized: TemplatePresetState = {
        version: 2,
        presets: Array.isArray(saved?.presets) ? saved.presets : next.presets,
        active: saved?.active && typeof saved.active === 'object' ? saved.active : next.active,
        updatedAt: saved?.updatedAt || next.updatedAt,
      };
      setPresetState(normalized);
      saveLocalTemplatePresetState(normalized);
      if (message) notify.success(message);
      return normalized;
    } catch (error: any) {
      notify.error?.(error?.response?.data?.error?.message || 'The preset was saved locally but could not be saved to the server, so the broadcast output will not use it yet.');
      return next;
    }
  }, [notify]);

  const applyPreset = useCallback(async (preset: TemplatePreset, message = 'Preset applied to the broadcast output') => {
    const next: TemplatePresetState = {
      ...presetState,
      active: { ...presetState.active, [preset.template]: preset.id },
      updatedAt: new Date().toISOString(),
    };
    setSelectedPresetId(preset.id);
    setLabel(preset.label);
    setDraft(normalizeTemplateCustomization(preset.customization, preset.template));
    await persist(next, message);
  }, [persist, presetState]);

  const saveAsPreset = useCallback(async (asNew: boolean, duplicate = false) => {
    if (!template) return;
    const existing = !asNew && selectedPresetId ? presetState.presets.find((p) => p.id === selectedPresetId && p.template === template) : null;
    const id = existing?.id || safeId(template);
    const name = (duplicate ? `${label || template} copy` : label.trim()) || `${template} preset`;
    const preset: TemplatePreset = {
      id,
      template,
      label: name.slice(0, 80),
      customization: normalizeTemplateCustomization(draft, template),
      payload: customizationToPayload(draft),
      createdAt: existing?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const others = presetState.presets.filter((p) => p.id !== id || p.template !== template);
    const next: TemplatePresetState = {
      version: 2,
      presets: [...others, preset],
      active: { ...presetState.active, [template]: id },
      updatedAt: new Date().toISOString(),
    };
    setSelectedPresetId(id);
    setLabel(preset.label);
    await persist(next, duplicate ? 'Preset duplicated and applied' : existing ? 'Preset saved and applied' : 'New preset saved and applied');
  }, [draft, label, persist, presetState, selectedPresetId, template]);

  const deletePreset = useCallback(async () => {
    if (!selectedPresetId) return;
    const next: TemplatePresetState = {
      ...presetState,
      presets: presetState.presets.filter((p) => !(p.id === selectedPresetId && p.template === template)),
      active: { ...presetState.active, [template]: null },
      updatedAt: new Date().toISOString(),
    };
    setSelectedPresetId('');
    await persist(next, 'Preset deleted');
  }, [persist, presetState, selectedPresetId, template]);

  const clearApplied = useCallback(async () => {
    const next: TemplatePresetState = {
      ...presetState,
      active: { ...presetState.active, [template]: null },
      updatedAt: new Date().toISOString(),
    };
    await persist(next, 'Template reset to built-in defaults for the broadcast output');
    setDraft(defaultTemplateCustomization(template));
    setSelectedPresetId('');
    setLabel(`${String(template).replace(/_/g, ' ')} custom`);
  }, [persist, presetState, template]);

  const resetDraft = useCallback(() => {
    setDraft(defaultTemplateCustomization(template));
    notify.info?.('Designer reset to the template defaults (not saved yet)');
  }, [notify, template]);

  const uploadBackground = useCallback(async (file?: File | null) => {
    if (!file) return;
    setBusy(true);
    try {
      const uploaded = await uploadsApi.upload(file, 'generic');
      if (uploaded?.url) update('background', { mode: 'image', imageUrl: uploaded.url });
      notify.success('Background image uploaded');
    } catch (error: any) {
      notify.error?.(error?.response?.data?.error?.message || 'Background image upload failed');
    } finally {
      setBusy(false);
    }
  }, [notify, update]);

  const sortedMatches = useMemo(() => [...(matches as any[])].sort((a: any, b: any) => {
    const ad = new Date(a?.scheduledAt || a?.matchDate || a?.createdAt || 0).getTime();
    const bd = new Date(b?.scheduledAt || b?.matchDate || b?.createdAt || 0).getTime();
    return bd - ad;
  }), [matches]);

  const appliedId = presetState.active[template] || '';
  const selected = (templates as any[]).find((t: any) => t.id === template);

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Broadcast"
        title="Template Designer"
        description="Build, preview and apply reusable broadcast looks. Saved presets are stored on the server and merged into the real Preview/Take cue payload."
      />

      <div className="grid grid-cols-1 gap-4 2xl:grid-cols-[minmax(340px,430px)_minmax(0,1fr)]">
        <div className="space-y-3">
          <Card>
            <CardHeader><CardTitle>Template & data</CardTitle></CardHeader>
            <div className="space-y-3">
              <Field label="Template">
                <Select aria-label="Template" value={template} onChange={(e) => setTemplate(e.target.value)}>
                  {(templates as any[]).map((t: any) => <option key={t.id} value={t.id}>{t.name || t.id}</option>)}
                </Select>
                {selected?.description ? <p className="mt-1 text-xs text-fg-subtle">{selected.description}</p> : null}
              </Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Preview data">
                  <Select value={dataSource} onChange={(e) => setDataSource(e.target.value as any)}>
                    <option value="sample">Sample data</option>
                    <option value="match">Real match</option>
                  </Select>
                </Field>
                <Field label="Preview set">
                  <Input type="number" min={1} max={7} value={previewSet} onChange={(e) => setPreviewSet(Number(e.target.value) || 1)} />
                </Field>
              </div>
              {dataSource === 'match' ? (
                <Field label="Match">
                  <Select value={matchId} onChange={(e) => setMatchId(e.target.value)}>
                    <option value="">Select a match…</option>
                    {sortedMatches.map((m: any) => (
                      <option key={m.id} value={m.id}>
                        #{m.matchNumber ?? m.match_no ?? '?'} {m.homeTeamName || m.home_team_name || m.teams?.A?.name || 'Home'} vs {m.awayTeamName || m.away_team_name || m.teams?.B?.name || 'Away'} ({m.status || '—'})
                      </option>
                    ))}
                  </Select>
                  {!matchId ? <p className="mt-1 text-xs text-amber-400">Select a match to preview real players, staff and set data.</p> : null}
                </Field>
              ) : null}
              {individualSix ? (
                <Field label="Team shown">
                  <Select value={previewTeam} onChange={(e) => setPreviewTeam(e.target.value as 'A' | 'B')}>
                    <option value="A">Home team</option>
                    <option value="B">Away team</option>
                  </Select>
                </Field>
              ) : null}
            </div>
          </Card>

          <Card>
            <CardHeader><CardTitle>Presets</CardTitle></CardHeader>
            <div className="space-y-3">
              <Field label="Preset">
                <Select
                  aria-label="Preset"
                  value={selectedPresetId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSelectedPresetId(id);
                    const preset = presetsForTemplate.find((p) => p.id === id);
                    if (preset) {
                      setDraft(normalizeTemplateCustomization(preset.customization, template));
                      setLabel(preset.label);
                    }
                  }}
                >
                  <option value="">Unsaved draft</option>
                  {presetsForTemplate.map((p) => (
                    <option key={p.id} value={p.id}>{p.label}{p.id === appliedId ? ' · applied' : ''}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Preset name">
                <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Home team — Championship night" />
              </Field>
              <div className="flex flex-wrap gap-2">
                <Button variant="primary" size="sm" onClick={() => void saveAsPreset(false)} disabled={busy}>{selectedPresetId ? 'Save preset' : 'Save preset'}</Button>
                <Button variant="outline" size="sm" onClick={() => void saveAsPreset(true)} disabled={busy}>Save as new</Button>
                <Button variant="outline" size="sm" onClick={() => void saveAsPreset(true, true)} disabled={busy}>Duplicate</Button>
                <Button variant="outline" size="sm" onClick={() => void clearApplied()} disabled={busy}>Reset to default</Button>
                {selectedPresetId ? <Button variant="ghost" size="sm" onClick={() => void deletePreset()} disabled={busy}>Delete</Button> : null}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => { const preset = presetsForTemplate.find((p) => p.id === selectedPresetId); if (preset) void applyPreset(preset); else void saveAsPreset(false); }}
                  disabled={busy}
                >
                  Apply to output
                </Button>
                <Button variant="ghost" size="sm" onClick={resetDraft} disabled={busy}>Reset designer</Button>
              </div>
              <p className="text-xs text-fg-subtle">
                {appliedId
                  ? 'The applied preset is merged into every cue for this template. Explicit cue data still wins.'
                  : 'No preset is applied. The built-in template look is used until you apply a preset.'}
              </p>
            </div>
          </Card>

          <div className="space-y-2">
            <Section title="Background" defaultOpen>
              <Field label="Background treatment">
                <Select aria-label="Background treatment" value={draft.background.mode} onChange={(e) => update('background', { mode: e.target.value as any })}>
                  <option value="solid">Solid colour</option>
                  <option value="image">Image background</option>
                  <option value="transparent">Transparent (key/fill)</option>
                </Select>
              </Field>
              {draft.background.mode !== 'transparent' ? (
                <ColorField label="Background colour" value={draft.background.color} fallback={COLOR_FALLBACKS.background} onChange={(v) => update('background', { color: v })} />
              ) : null}
              {draft.background.mode === 'image' ? (
                <>
                  <Field label="Background image URL">
                    <Input value={draft.background.imageUrl} onChange={(e) => update('background', { imageUrl: e.target.value })} placeholder="https://… or upload below" />
                  </Field>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex cursor-pointer items-center rounded-[10px] border border-border-strong px-3 py-2 text-sm font-semibold">
                      Upload image
                      <input type="file" accept="image/*" className="hidden" onChange={(e) => void uploadBackground(e.target.files?.[0])} />
                    </label>
                    {busy ? <span className="text-xs text-fg-subtle">Uploading…</span> : null}
                  </div>
                  <Toggle label="Show background image" checked={draft.background.showImage} onChange={(v) => update('background', { showImage: v })} />
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="Image fit">
                      <Select value={draft.background.imageFit} onChange={(e) => update('background', { imageFit: e.target.value as any })}>
                        <option value="cover">Cover</option>
                        <option value="contain">Contain</option>
                      </Select>
                    </Field>
                    <Field label="Image position">
                      <Input value={draft.background.imagePosition} onChange={(e) => update('background', { imagePosition: e.target.value })} placeholder="center" />
                    </Field>
                  </div>
                </>
              ) : null}
              <ColorField label="Overlay colour" value={draft.background.overlayColor} fallback="#000000" onChange={(v) => update('background', { overlayColor: v })} />
              <NumberField label="Overlay opacity" value={draft.background.overlayOpacity} min={0} max={0.95} step={0.05} suffix="0 = none, 0.95 = almost solid" onChange={(v) => update('background', { overlayOpacity: v ?? 0 })} />
            </Section>

            {support.colors ? (
              <Section title="Colours" description="Leave a colour blank to inherit the team or built-in template colour.">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {([
                    ['accent', 'Accent / primary highlight'],
                    ['primary', 'Primary'],
                    ['secondary', 'Secondary'],
                    ['text', 'Body text'],
                    ['heading', 'Headings'],
                    ['muted', 'Muted text'],
                    ['card', 'Player card background'],
                    ['panel', 'Information panel background'],
                    ['border', 'Cards / outlines'],
                    ['separator', 'Separators'],
                    ['libero', 'Libero highlight'],
                    ['teamA', 'Home team override'],
                    ['teamB', 'Away team override'],
                  ] as Array<[keyof TemplateCustomization['colors'], string]>).map(([key, name]) => (
                    <ColorField
                      key={key}
                      label={name}
                      value={draft.colors[key]}
                      fallback={COLOR_FALLBACKS[key] || '#38bdf8'}
                      onChange={(v) => update('colors', { [key]: v } as any)}
                    />
                  ))}
                </div>
              </Section>
            ) : null}

            <Section title="Typography">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Field label="Body font">
                  <Select value={draft.typography.fontFamily} onChange={(e) => update('typography', { fontFamily: e.target.value })}>
                    {FONT_OPTIONS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
                  </Select>
                </Field>
                <Field label="Heading font">
                  <Select value={draft.typography.headingFontFamily} onChange={(e) => update('typography', { headingFontFamily: e.target.value })}>
                    {FONT_OPTIONS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
                  </Select>
                </Field>
                {support.startingSix ? (
                  <Field label="Player name font">
                    <Select value={draft.typography.playerNameFontFamily} onChange={(e) => update('typography', { playerNameFontFamily: e.target.value })}>
                      {FONT_OPTIONS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
                    </Select>
                  </Field>
                ) : null}
                <NumberField label="Heading size (px)" value={draft.typography.headingSize} min={12} max={220} onChange={(v) => update('typography', { headingSize: v })} />
                <NumberField label="Body size (px)" value={draft.typography.bodySize} min={8} max={120} onChange={(v) => update('typography', { bodySize: v })} />
                {support.startingSix ? <NumberField label="Player name size (px)" value={draft.typography.playerNameSize} min={8} max={120} onChange={(v) => update('typography', { playerNameSize: v })} /> : null}
                <NumberField label="Heading weight" value={draft.typography.headingWeight || null} min={100} max={900} step={100} onChange={(v) => update('typography', { headingWeight: v ?? 0 })} />
                <NumberField label="Body weight" value={draft.typography.fontWeight || null} min={100} max={900} step={100} onChange={(v) => update('typography', { fontWeight: v ?? 0 })} />
                <NumberField label="Letter spacing (px)" value={draft.typography.letterSpacing} min={-2} max={20} step={0.5} onChange={(v) => update('typography', { letterSpacing: v })} />
                <NumberField label="Heading letter spacing (px)" value={draft.typography.headingLetterSpacing} min={-2} max={20} step={0.5} onChange={(v) => update('typography', { headingLetterSpacing: v })} />
                <NumberField label="Line height" value={draft.typography.lineHeight} min={0.6} max={2.4} step={0.05} onChange={(v) => update('typography', { lineHeight: v })} />
                <Field label="Text alignment">
                  <Select value={draft.typography.align} onChange={(e) => update('typography', { align: e.target.value as any })}>
                    <option value="left">Left</option>
                    <option value="center">Centre</option>
                    <option value="right">Right</option>
                  </Select>
                </Field>
              </div>
            </Section>

            {support.images ? (
              <Section title="Photos & logos">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <Toggle label="Show team logos" checked={draft.images.showLogos} onChange={(v) => update('images', { showLogos: v })} />
                  <Toggle label="Show player photos" checked={draft.images.showPhotos} onChange={(v) => update('images', { showPhotos: v })} />
                  <Field label="Photo shape">
                    <Select value={draft.images.shape} onChange={(e) => update('images', { shape: e.target.value as any })}>
                      <option value="rounded">Rounded frame</option>
                      <option value="circle">Circular portrait</option>
                      <option value="square">Square</option>
                      <option value="cutout">Cut-out style</option>
                    </Select>
                  </Field>
                  <Field label="Photo fit">
                    <Select value={draft.images.fit} onChange={(e) => update('images', { fit: e.target.value as any })}>
                      <option value="cover">Cover</option>
                      <option value="contain">Contain</option>
                    </Select>
                  </Field>
                  <Field label="Photo position">
                    <Input value={draft.images.position} onChange={(e) => update('images', { position: e.target.value })} placeholder="center 18%" />
                  </Field>
                  <ColorField label="Photo frame colour" value={draft.images.frameColor} fallback="#ffffff" onChange={(v) => update('images', { frameColor: v })} />
                  <NumberField label="Frame thickness (px)" value={draft.images.frameWidth} min={0} max={20} onChange={(v) => update('images', { frameWidth: v ?? 0 })} />
                  <NumberField label="Photo corner radius (px)" value={draft.images.radius} min={0} max={80} onChange={(v) => update('images', { radius: v ?? 0 })} />
                </div>
              </Section>
            ) : null}

            {support.layout ? (
              <Section title="Layout & sections">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {support.startingSix ? (
                    <Field label="Design">
                      <Select value={draft.layout.design || 'shield'} onChange={(e) => update('layout', { design: e.target.value as any })}>
                        <option value="shield">Shield (new)</option>
                        <option value="wood">Wood (legacy)</option>
                      </Select>
                    </Field>
                  ) : null}
                  {support.startingSix ? (
                    <Field label="Card info">
                      <Select value={draft.layout.cardInfo || 'none'} onChange={(e) => update('layout', { cardInfo: e.target.value as any })}>
                        <option value="none">None</option>
                        <option value="physical">Physical (height/age)</option>
                        <option value="season">Season stats (fallback to physical)</option>
                      </Select>
                    </Field>
                  ) : null}
                  <Field label="Card style">
                    <Select value={draft.layout.cardStyle} onChange={(e) => update('layout', { cardStyle: e.target.value as any })}>
                      <option value="glass">Glass</option>
                      <option value="solid">Solid</option>
                      <option value="outline">Outline</option>
                      <option value="minimal">Minimal</option>
                    </Select>
                  </Field>
                  <Field label="Card alignment">
                    <Select value={draft.layout.align} onChange={(e) => update('layout', { align: e.target.value as any })}>
                      <option value="left">Left</option>
                      <option value="center">Centre</option>
                      <option value="right">Right</option>
                    </Select>
                  </Field>
                  <ColorField label="Card background" value={draft.layout.cardBackground} fallback="#121826" onChange={(v) => update('layout', { cardBackground: v })} />
                  <ColorField label="Card border" value={draft.layout.cardBorderColor} fallback="#334155" onChange={(v) => update('layout', { cardBorderColor: v })} />
                  <NumberField label="Card border thickness (px)" value={draft.layout.cardBorderWidth} min={0} max={12} onChange={(v) => update('layout', { cardBorderWidth: v ?? 0 })} />
                  <NumberField label="Card radius (px)" value={draft.layout.cardRadius} min={0} max={80} onChange={(v) => update('layout', { cardRadius: v ?? 0 })} />
                  <NumberField label="Space between cards (px)" value={draft.layout.gap} min={0} max={80} onChange={(v) => update('layout', { gap: v ?? 0 })} />
                  <NumberField label="Outer padding (px)" value={draft.layout.padding} min={0} max={140} onChange={(v) => update('layout', { padding: v })} />
                  <Field label="Player card columns">
                    <Select value={String(draft.layout.columns)} onChange={(e) => update('layout', { columns: Number(e.target.value) === 6 ? 6 : 3 })}>
                      <option value="3">3 columns / 2 rows</option>
                      <option value="6">6 columns / 1 row</option>
                    </Select>
                  </Field>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <Toggle label="Show heading" checked={draft.layout.showHeading} onChange={(v) => update('layout', { showHeading: v })} />
                  <Toggle label="Show team names" checked={draft.layout.showTeamNames} onChange={(v) => update('layout', { showTeamNames: v })} />
                  <Toggle label="Show libero" checked={draft.layout.showLibero} onChange={(v) => update('layout', { showLibero: v })} />
                  <Toggle label="Show staff" checked={draft.layout.showStaff} onChange={(v) => update('layout', { showStaff: v })} />
                </div>
              </Section>
            ) : null}

            <Section title="Text overrides">
              <Field label="Title">
                <Input value={draft.text.title} onChange={(e) => update('text', { title: e.target.value })} placeholder="Starting Six" />
              </Field>
              <Field label="Subtitle">
                <Input value={draft.text.subtitle} onChange={(e) => update('text', { subtitle: e.target.value })} placeholder="Template default (competition, venue, division…)" />
              </Field>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Field label="Note">
                  <Input value={draft.text.note} onChange={(e) => update('text', { note: e.target.value })} placeholder="Optional note" />
                </Field>
                <Field label="Footer">
                  <Input value={draft.text.footer} onChange={(e) => update('text', { footer: e.target.value })} placeholder="Optional footer" />
                </Field>
              </div>
            </Section>
          </div>
        </div>

        <div className="space-y-3">
          <Card className="2xl:sticky 2xl:top-3">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle>Live preview</CardTitle>
                <div className="flex items-center gap-2">
                  <Button size="sm" variant="outline" onClick={() => setIframeKey((k) => k + 1)}>Reload preview</Button>
                  <Button size="sm" variant="outline" onClick={() => window.open(previewUrl, '_blank')}>Open</Button>
                </div>
              </div>
            </CardHeader>
            <div className="space-y-2">
              <div className="overflow-hidden rounded-lg border border-border bg-black" style={{ aspectRatio: '16 / 9' }}>
                <iframe
                  key={iframeKey}
                  ref={iframeRef}
                  title="Template preview"
                  src={previewUrl}
                  onLoad={() => { setIframeReady(true); window.setTimeout(sendPreview, 80); }}
                  className="h-full w-full"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-fg-subtle">
                <span>{dataSource === 'sample' ? 'Sample data' : (matchId ? 'Live match data' : 'Select a match')} · 1920×1080 · updates live</span>
                <span>{appliedId ? 'Preset applied to output' : 'Built-in defaults'}</span>
              </div>
              {isStartingSixTemplate(template) ? (
                <p className="text-xs text-fg-subtle">
                  Starting Six shows the saved six for the previewed set, with substitutions, rotations and libero replacements replayed from match events. The libero is shown separately from the six rotational slots.
                </p>
              ) : null}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
