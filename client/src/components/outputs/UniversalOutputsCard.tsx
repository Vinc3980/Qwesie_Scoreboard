import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Copy, ExternalLink, Link2, Plus, RefreshCw, RotateCcw, ShieldOff, Trash2 } from 'lucide-react';
import { Button } from '../ui/Button.js';
import { Input, Label, Select } from '../ui/Input.js';
import { useNotification } from '../../contexts/NotificationContext.js';
import { broadcastOutputApi, matchApi, type BroadcastOutput, type BroadcastOutputMode } from '../../services/api.js';
import { copyToClipboard } from '../../utils/clipboard.js';
import { withOverlayBg } from '../../utils/overlay.js';

type Props = {
  matchId?: string;
  baseUrl?: string;
};

const MODE_OPTIONS: Array<{ value: BroadcastOutputMode; label: string }> = [
  { value: 'full', label: 'Full scoreboard (scorebug + graphics)' },
  { value: 'overlay', label: 'Overlay graphics only' },
  { value: 'clean', label: 'Clean transparent scoreboard' },
  { value: 'preview', label: 'Preview (checkerboard)' },
];

function outputUrl(base: string, token: string | null) {
  if (!token) return null;
  const origin = (base || (typeof window !== 'undefined' ? window.location.origin : '')).replace(/\/+$/, '');
  return `${origin}/broadcast/output/${encodeURIComponent(token)}`;
}

function relativeTime(value?: string | null) {
  if (!value) return '—';
  const t = new Date(value).getTime();
  if (!Number.isFinite(t)) return '—';
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  if (s < 45) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h}h ago`;
  return new Date(value).toLocaleDateString();
}

function statusOf(o: BroadcastOutput) {
  if (o.revoked) return { label: 'Revoked', cls: 'border-danger/40 text-danger bg-danger-subtle' };
  if (!o.enabled) return { label: 'Disabled', cls: 'border-warning/40 text-warning bg-warning-subtle' };
  if (o.lastSeenAt && Date.now() - new Date(o.lastSeenAt).getTime() < 90_000) return { label: 'Live', cls: 'border-success/40 text-success bg-success-subtle' };
  return { label: 'Ready', cls: 'border-border text-fg-muted bg-surface-alt' };
}

export const UniversalOutputsCard: React.FC<Props> = ({ matchId, baseUrl }) => {
  const notify = useNotification();
  const [outputs, setOutputs] = useState<BroadcastOutput[]>([]);
  const [matches, setMatches] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [mode, setMode] = useState<BroadcastOutputMode>('full');
  const [targetMatchId, setTargetMatchId] = useState(matchId || '');
  const [revealed, setRevealed] = useState<Record<string, string>>({});

  useEffect(() => { if (matchId) setTargetMatchId(matchId); }, [matchId]);

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const list = await broadcastOutputApi.list(matchId || undefined);
      setOutputs(list);
      setRevealed((prev) => {
        const next = { ...prev };
        for (const o of list) if (o.token) next[o.id] = o.token;
        return next;
      });
    } catch (e: any) {
      if (!quiet) notify.error(e?.message || 'Could not load broadcast outputs');
    } finally {
      if (!quiet) setLoading(false);
    }
  }, [matchId, notify]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { const t = window.setInterval(() => void load(true), 15_000); return () => window.clearInterval(t); }, [load]);

  useEffect(() => {
    let alive = true;
    if (matchId) return () => { alive = false; };
    matchApi.listMatches()
      .then((rows) => { if (alive) setMatches(rows || []); })
      .catch(() => { /* optional convenience only */ });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchId]);

  const create = async () => {
    if (!targetMatchId) return notify.info('Choose the match this output belongs to.');
    setBusy('create');
    try {
      const out = await broadcastOutputApi.create({ name: name.trim() || undefined, matchId: targetMatchId, mode });
      if (out.token) setRevealed((p) => ({ ...p, [out.id]: out.token as string }));
      setName('');
      await load(true);
      notify.success('Broadcast output created. Copy the URL into your production software.');
    } catch (e: any) {
      notify.error(e?.message || 'Could not create output');
    } finally { setBusy(null); }
  };

  const copy = async (url: string) => {
    const ok = await copyToClipboard(url);
    if (ok) notify.success('Output URL copied');
    else notify.error('Copy failed. Select the URL and copy it manually.');
  };

  const regenerate = async (o: BroadcastOutput) => {
    if (!window.confirm(`Regenerate the token for "${o.name}"? The current URL stops working immediately.`)) return;
    setBusy(`${o.id}:regen`);
    try {
      const next = await broadcastOutputApi.regenerate(o.id);
      if (next.token) setRevealed((p) => ({ ...p, [o.id]: next.token as string }));
      await load(true);
      notify.success('Token regenerated. Update the URL in your production software.');
    } catch (e: any) { notify.error(e?.message || 'Could not regenerate token'); }
    finally { setBusy(null); }
  };

  const toggle = async (o: BroadcastOutput) => {
    setBusy(`${o.id}:toggle`);
    try {
      await broadcastOutputApi.update(o.id, { enabled: !o.enabled });
      await load(true);
      notify.success(o.enabled ? 'Output disabled' : 'Output enabled');
    } catch (e: any) { notify.error(e?.message || 'Could not update output'); }
    finally { setBusy(null); }
  };

  const revoke = async (o: BroadcastOutput) => {
    if (!window.confirm(`Revoke the token for "${o.name}"? Any open output using it will stop resolving.`)) return;
    setBusy(`${o.id}:revoke`);
    try {
      await broadcastOutputApi.revoke(o.id);
      setRevealed((p) => { const n = { ...p }; delete n[o.id]; return n; });
      await load(true);
      notify.success('Token revoked');
    } catch (e: any) { notify.error(e?.message || 'Could not revoke token'); }
    finally { setBusy(null); }
  };

  const remove = async (o: BroadcastOutput) => {
    if (!window.confirm(`Delete "${o.name}"? This removes the output from the list.`)) return;
    setBusy(`${o.id}:delete`);
    try {
      await broadcastOutputApi.remove(o.id);
      setOutputs((rows) => rows.filter((r) => r.id !== o.id));
      notify.success('Output deleted');
    } catch (e: any) { notify.error(e?.message || 'Could not delete output'); }
    finally { setBusy(null); }
  };

  const matchLabel = (o: BroadcastOutput) => o.match
    ? `#${o.match.court || '—'} · ${o.match.homeTeamName} vs ${o.match.awayTeamName}`
    : o.matchId;

  const base = useMemo(() => baseUrl || (typeof window !== 'undefined' ? window.location.origin : ''), [baseUrl]);

  return (
    <div className="rounded-xl border border-border p-4 bg-surface-raised space-y-3 text-fg">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Link2 className="w-4 h-4 text-fg" />
            <h3 className="font-bold text-fg text-base">Universal broadcast outputs</h3>
          </div>
          <p className="text-xs text-fg-muted mt-1">
            Token-protected browser URLs for OBS, vMix, Wirecast, XSplit or any tool with a browser/web input.
            Each output is read-only and scoped to one match.
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={() => void load()} disabled={loading}>
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />Refresh
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-2 items-end">
        {!matchId && (
          <div>
            <Label>Match</Label>
            <Select value={targetMatchId} onChange={(e) => setTargetMatchId(e.target.value)}>
              <option value="">Select match…</option>
              {matches.map((m: any) => (
                <option key={m.id} value={m.id}>
                  {m.matchNumber ? `#${m.matchNumber} ` : ''}{m.homeTeamName || m.teams?.A?.name || 'Home'} vs {m.awayTeamName || m.teams?.B?.name || 'Away'}
                </option>
              ))}
            </Select>
          </div>
        )}
        <div className={matchId ? 'md:col-span-2' : ''}>
          <Label>Name</Label>
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="Program scorebug" />
        </div>
        <div>
          <Label>Mode</Label>
          <Select value={mode} onChange={(e) => setMode(e.target.value as BroadcastOutputMode)}>
            {MODE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </Select>
        </div>
        <Button onClick={create} disabled={busy === 'create' || !targetMatchId}>
          <Plus className="w-4 h-4" />Create output
        </Button>
      </div>

      {matchId && <div className="text-xs text-fg-muted">Outputs below are filtered to the current match. <a className="underline text-fg" href="/help/broadcast-outputs" target="_blank" rel="noreferrer">Open the browser-output setup guide</a>.</div>}

      {!outputs.length ? (
        <div className="rounded-lg border border-border bg-surface-alt p-3 text-sm text-fg-muted">
          {loading ? 'Loading outputs…' : 'No universal outputs yet. Create one above and copy its URL into your production software.'}
        </div>
      ) : (
        <div className="space-y-2">
          {outputs.map((o) => {
            const token = revealed[o.id] || o.token;
            const url = outputUrl(base, token);
            const status = statusOf(o);
            return (
              <div key={o.id} className="rounded-lg border border-border bg-surface-alt p-3 space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-fg truncate">{o.name}</span>
                      <span className={`text-[11px] px-2 py-0.5 rounded-full border ${status.cls}`}>{status.label}</span>
                      <span className="text-[11px] px-2 py-0.5 rounded-full border border-border text-fg-muted">{o.modeLabel}</span>
                    </div>
                    <div className="text-xs text-fg-muted mt-0.5">{matchLabel(o)} · created {new Date(o.createdAt).toLocaleDateString()} · last activity {relativeTime(o.lastSeenAt)}</div>
                  </div>
                  <div className="text-[11px] font-mono text-fg-muted">token {o.tokenPrefix}…</div>
                </div>

                {url && !o.revoked ? (
                  <div className="text-xs font-mono break-all text-fg bg-surface-sunken rounded px-2 py-1.5 border border-border">{url}</div>
                ) : (
                  <div className="text-xs text-fg-muted bg-surface-sunken rounded px-2 py-1.5 border border-border">
                    {o.revoked ? 'Token revoked. Regenerate to issue a new URL.' : 'URL unavailable. Regenerate the token to issue a new one.'}
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="secondary" disabled={!url || o.revoked} onClick={() => url && void copy(url)}>
                    <Copy className="w-4 h-4" />Copy output URL
                  </Button>
                  <Button size="sm" variant="outline" disabled={!url || o.revoked} onClick={() => url && window.open(withOverlayBg(url, 'checker'), '_blank', 'noopener,noreferrer')}>
                    <ExternalLink className="w-4 h-4" />Open preview
                  </Button>
                  <Button size="sm" variant="outline" disabled={busy === `${o.id}:regen`} onClick={() => void regenerate(o)}>
                    <RotateCcw className="w-4 h-4" />Regenerate token
                  </Button>
                  {!o.revoked && (
                    <Button size="sm" variant="ghost" disabled={busy === `${o.id}:toggle`} onClick={() => void toggle(o)}>
                      {o.enabled ? 'Disable' : 'Enable'}
                    </Button>
                  )}
                  {!o.revoked && (
                    <Button size="sm" variant="ghost" disabled={busy === `${o.id}:revoke`} onClick={() => void revoke(o)}>
                      <ShieldOff className="w-4 h-4" />Revoke
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" disabled={busy === `${o.id}:delete`} onClick={() => void remove(o)}>
                    <Trash2 className="w-4 h-4" />Delete
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default UniversalOutputsCard;
