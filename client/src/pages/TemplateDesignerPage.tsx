import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { PageHeader } from '../components/ui/PageHeader.js';
import { Card, CardHeader, CardTitle } from '../components/ui/Card.js';
import { Button } from '../components/ui/Button.js';
import { Input, Label, Select } from '../components/ui/Input.js';
import { broadcastApi, matchApi } from '../services/api.js';
import { previewPortrait } from '../utils/previewPortrait.js';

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

function sampleMatch() {
  const elwak = '#0ea5e9';
  const navy = '#1d4ed8';
  const player = (id: string, jerseyNumber: number, name: string, position: string, color: string) => ({
    id, jerseyNumber, name, position,
    photoUrl: previewPortrait({ initials: name.split(/\s+/).map((s) => s[0]).join(''), label: jerseyNumber, color }),
    thumbUrl: previewPortrait({ initials: name.split(/\s+/).map((s) => s[0]).join(''), label: jerseyNumber, color }),
  });
  const aPlayers = [
    player('a1', 1, 'Ama Serwaa', 'OH', elwak), player('a2', 4, 'Nia Boateng', 'MB', elwak), player('a3', 7, 'Efua Mensah', 'S', elwak),
    player('a4', 9, 'Akosua Owusu', 'OPP', elwak), player('a5', 11, 'Adwoa Asante', 'OH', elwak), player('a6', 14, 'Yaa Adjei', 'L', elwak),
  ];
  const bPlayers = [
    player('b1', 2, 'Kojo Mensah', 'OH', navy), player('b2', 5, 'Yaw Owusu', 'MB', navy), player('b3', 8, 'Kwame Asare', 'S', navy),
    player('b4', 10, 'Kofi Addo', 'OPP', navy), player('b5', 12, 'Papa Nkrumah', 'OH', navy), player('b6', 18, 'Kojo Darko', 'L', navy),
  ];
  const withStats = (p: any, s: any) => ({ ...p, stats: s });
  return {
    id: 'sample-match',
    status: 'LIVE',
    scheduledAt: new Date().toISOString(),
    home_team_name: 'El Wak Wings', away_team_name: 'Navy Sharks',
    current_set: 2, home_sets_won: 1, away_sets_won: 0, home_score: 18, away_score: 15,
    teams: {
      A: { id: 'team-a', name: 'El Wak Wings', shortName: 'ELW', primaryColor: elwak, logoUrl: '', coachName: 'Coach Mensah', onCourt: aPlayers.slice(0,6), lineup: aPlayers.slice(0,6), roster: aPlayers, bench: [], players: aPlayers.map((p,i)=>withStats(p,{points:10-i, kills:6, blocks:2, aces:1, digs:4, reception:5, assists:3})), sets: 1, score: 18, timeouts: 1, substitutions: 2, stats: { kills: 18, blocks: 4, aces: 3, errors: 6, reception: 12, assists: 14, digs: 10 } },
      B: { id: 'team-b', name: 'Navy Sharks', shortName: 'NAV', primaryColor: navy, logoUrl: '', coachName: 'Coach Owusu', onCourt: bPlayers.slice(0,6), lineup: bPlayers.slice(0,6), roster: bPlayers, bench: [], players: bPlayers.map((p,i)=>withStats(p,{points:9-i, kills:5, blocks:2, aces:1, digs:3, reception:4, assists:2})), sets: 0, score: 15, timeouts: 0, substitutions: 1, stats: { kills: 15, blocks: 3, aces: 2, errors: 7, reception: 10, assists: 12, digs: 8 } },
    },
    sets: [
      { set: 1, home: 25, away: 21, status: 'COMPLETED' },
      { set: 2, home: 18, away: 15, status: 'IN_PROGRESS' },
    ],
    match: { tournament: 'Greater Accra League', venue: 'El Wak Stadium', court: '1', phase: 'League' },
  };
}

export default function TemplateDesignerPage() {
  const { data: templates = [] } = useQuery({ queryKey: ['broadcast-templates'], queryFn: broadcastApi.getTemplates });
  const { data: matches = [] } = useQuery({ queryKey: ['matches-for-designer'], queryFn: async () => { try { return await (matchApi as any).getAll?.() ?? (matchApi as any).list?.() ?? []; } catch { return []; } } });
  const [template, setTemplate] = useState('MATCH_INTRO');
  const [dataSource, setDataSource] = useState<'sample' | 'match'>('sample');
  const [matchId, setMatchId] = useState('');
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

  const selected = (templates as any[]).find((t: any) => t.id === template);
  const effectiveMatchId = dataSource === 'match' ? matchId : 'preview';
  const previewUrl = useMemo(() => {
    const base = effectiveMatchId && effectiveMatchId !== 'preview'
      ? `${window.location.origin}/broadcast/${effectiveMatchId}/graphics?preview=1&template=${encodeURIComponent(template)}`
      : `${window.location.origin}/broadcast/preview/graphics?preview=1&demo=1&template=${encodeURIComponent(template)}`;
    return base;
  }, [effectiveMatchId, template]);

  const save = () => {
    const next = { ...presets, [template]: { template, label: label.trim() || template, payload, updatedAt: new Date().toISOString() } };
    setPresets(next); savePresets(next);
  };
  const reset = () => {
    const next = { ...presets }; delete next[template]; setPresets(next); savePresets(next);
    setLabel(''); setTitle(''); setSubtitle(''); setNote(''); setAccent(''); setShowLogos(true); setShowPhotos(true);
  };
  const copyPayload = async () => { try { await navigator.clipboard.writeText(JSON.stringify({ template, payload }, null, 2)); } catch {} };

  const sortedMatches = [...(matches as any[])].sort((a: any, b: any) => {
    const ad = new Date(a?.scheduledAt || a?.matchDate || a?.createdAt || 0).getTime();
    const bd = new Date(b?.scheduledAt || b?.matchDate || b?.createdAt || 0).getTime();
    return bd - ad;
  });

  return (
    <div className="space-y-5">
      <PageHeader eyebrow="Broadcast" title="Template Designer" description="Customize template defaults and preview them. Preview works without a live match (sample data by default)." />
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <Card className="xl:col-span-1">
          <CardHeader><CardTitle>Template settings</CardTitle></CardHeader>
          <div className="space-y-3">
            <div>
              <Label>Data source</Label>
              <Select value={dataSource} onChange={(e) => setDataSource(e.target.value as any)}>
                <option value="sample">Sample data (default)</option>
                <option value="match">Pick a match</option>
              </Select>
            </div>
            {dataSource === 'match' && (
              <div>
                <Label>Match</Label>
                <Select value={matchId} onChange={(e)=>setMatchId(e.target.value)}>
                  <option value="">Select a match…</option>
                  {sortedMatches.map((m: any) => (
                    <option key={m.id} value={m.id}>#{m.matchNumber ?? m.match_no ?? '?'} {m.homeTeamName || m.home_team_name || m.teams?.A?.name || 'Home'} vs {m.awayTeamName || m.away_team_name || m.teams?.B?.name || 'Away'} ({m.status || '—'})</option>
                  ))}
                </Select>
              </div>
            )}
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
            <p className="text-xs text-fg-subtle">Lightweight designer (payload defaults + preview). Saved locally; applied automatically when cues/graphics are triggered.</p>
          </div>
        </Card>

        <Card className="xl:col-span-2">
          <CardHeader><CardTitle>Preview</CardTitle></CardHeader>
          <div className="space-y-2">
            <div className="flex gap-2 flex-wrap">
              <Button size="sm" variant="outline" onClick={() => window.open(previewUrl, '_blank')}>Open in new tab</Button>
            </div>
            <div className="text-xs text-fg-subtle break-all">{previewUrl}</div>
            <div className="rounded-lg border border-border overflow-hidden bg-black aspect-video">
              <iframe title="Template preview" src={previewUrl} className="w-full h-full" />
            </div>
            <div className="text-xs text-fg-subtle">{dataSource === 'sample' ? 'Using built-in sample data. Switch to “Pick a match” for real data.' : (matchId ? 'Using selected match data.' : 'Select a match to preview real data.')}</div>
          </div>
        </Card>
      </div>
    </div>
  );
}
