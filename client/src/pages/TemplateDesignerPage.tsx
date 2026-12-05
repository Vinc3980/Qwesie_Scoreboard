import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { PageHeader } from '../components/ui/PageHeader.js';
import { Card, CardHeader, CardTitle } from '../components/ui/Card.js';
import { Button } from '../components/ui/Button.js';
import { Input, Label, Select } from '../components/ui/Input.js';
import { broadcastApi } from '../services/api.js';
import { useSearchParams } from 'react-router-dom';

const STORAGE_KEY = 'qwesie.templateDesigner.presets';

type TemplatePreset = {
  template: string;
  label?: string;
  payload?: Record<string, any>;
  updatedAt?: string;
};

function loadPresets(): Record<string, TemplatePreset> {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}'); } catch { return {}; }
}
function savePresets(p: Record<string, TemplatePreset>) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(p));
}

export default function TemplateDesignerPage() {
  const [search] = useSearchParams();
  const [matchId, setMatchId] = useState(search.get('matchId') || '');
  const { data: templates = [] } = useQuery({ queryKey: ['broadcast-templates'], queryFn: broadcastApi.getTemplates });
  const [template, setTemplate] = useState('MATCH_INTRO');
  const [presets, setPresets] = useState<Record<string, TemplatePreset>>(() => loadPresets());
  const [label, setLabel] = useState('');
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [note, setNote] = useState('');
  const [showLogos, setShowLogos] = useState(true);
  const [showPhotos, setShowPhotos] = useState(true);
  const [accent, setAccent] = useState('');

  useEffect(() => {
    const p = presets[template];
    setLabel(p?.label || '');
    setTitle(String(p?.payload?.title || ''));
    setSubtitle(String(p?.payload?.subtitle || ''));
    setNote(String(p?.payload?.note || ''));
    setShowLogos(p?.payload?.showLogos !== false);
    setShowPhotos(p?.payload?.showPhotos !== false);
    setAccent(String(p?.payload?.accentColor || ''));
  }, [template]); // eslint-disable-line react-hooks/exhaustive-deps

  const payload = useMemo(() => {
    const out: Record<string, any> = {};
    if (title.trim()) out.title = title.trim();
    if (subtitle.trim()) out.subtitle = subtitle.trim();
    if (note.trim()) out.note = note.trim();
    if (accent.trim()) out.accentColor = accent.trim();
    out.showLogos = showLogos;
    out.showPhotos = showPhotos;
    return out;
  }, [title, subtitle, note, accent, showLogos, showPhotos]);

  const previewUrl = useMemo(() => {
    if (!matchId) return '';
    return `${window.location.origin}/broadcast/${matchId}/graphics?preview=1&template=${encodeURIComponent(template)}`;
  }, [matchId, template]);

  const save = () => {
    const next = { ...presets, [template]: { template, label: label.trim() || template, payload, updatedAt: new Date().toISOString() } };
    setPresets(next); savePresets(next);
  };
  const reset = () => {
    const next = { ...presets }; delete next[template]; setPresets(next); savePresets(next);
    setLabel(''); setTitle(''); setSubtitle(''); setNote(''); setAccent(''); setShowLogos(true); setShowPhotos(true);
  };
  const copyPayload = async () => {
    try { await navigator.clipboard.writeText(JSON.stringify({ template, payload }, null, 2)); } catch {}
  };

  const selected = (templates as any[]).find((t: any) => t.id === template);

  return (
    <div className="space-y-5">
      <PageHeader eyebrow="Broadcast" title="Template Designer" description="Customize template defaults and preview them. Saved presets are stored locally (per browser) and can be reused when triggering graphics." />
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <Card className="xl:col-span-1">
          <CardHeader><CardTitle>Template settings</CardTitle></CardHeader>
          <div className="space-y-3">
            <div><Label>Match ID (for preview)</Label><Input value={matchId} onChange={(e)=>setMatchId(e.target.value)} placeholder="Paste match ID" /></div>
            <div>
              <Label>Template</Label>
              <Select value={template} onChange={(e) => setTemplate(e.target.value)}>
                {(templates as any[]).map((t: any) => <option key={t.id} value={t.id}>{t.name || t.id}</option>)}
              </Select>
              {selected?.description ? <p className="text-xs text-fg-subtle mt-1">{selected.description}</p> : null}
            </div>
            <div><Label>Preset label</Label><Input value={label} onChange={(e)=>setLabel(e.target.value)} placeholder="My match intro preset" /></div>
            <div><Label>Title override</Label><Input value={title} onChange={(e)=>setTitle(e.target.value)} placeholder="Optional title" /></div>
            <div><Label>Subtitle override</Label><Input value={subtitle} onChange={(e)=>setSubtitle(e.target.value)} placeholder="Optional subtitle" /></div>
            <div><Label>Note / footer</Label><Input value={note} onChange={(e)=>setNote(e.target.value)} placeholder="Optional note" /></div>
            <div><Label>Accent color</Label><div className="flex items-center gap-2"><input type="color" value={accent || '#1e3a5f'} onChange={(e)=>setAccent(e.target.value)} className="h-10 w-12 rounded border border-border bg-transparent p-1" /><Input value={accent} onChange={(e)=>setAccent(e.target.value)} placeholder="#1e3a5f" /></div></div>
            <div className="grid grid-cols-2 gap-2">
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={showLogos} onChange={(e)=>setShowLogos(e.target.checked)} /> Show logos</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={showPhotos} onChange={(e)=>setShowPhotos(e.target.checked)} /> Show photos</label>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" onClick={save}>Save preset</Button>
              <Button variant="outline" onClick={reset}>Reset template</Button>
              <Button variant="outline" onClick={copyPayload}>Copy payload JSON</Button>
            </div>
            <p className="text-xs text-fg-subtle">This is a lightweight designer (payload defaults + preview). Full per-template layout editing can be layered on top later.</p>
          </div>
        </Card>

        <Card className="xl:col-span-2">
          <CardHeader><CardTitle>Preview</CardTitle></CardHeader>
          {!matchId ? (
            <div className="text-sm text-fg-muted">Select an active match in Live Control to preview real template data.</div>
          ) : (
            <div className="space-y-2">
              <div className="text-xs text-fg-subtle break-all">{previewUrl}</div>
              <div className="rounded-lg border border-border overflow-hidden bg-black aspect-video">
                <iframe title="Template preview" src={previewUrl} className="w-full h-full" />
              </div>
              <div className="text-xs text-fg-subtle">Preview uses the selected match. Payload overrides are saved as presets; apply them when triggering graphics where supported.</div>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
