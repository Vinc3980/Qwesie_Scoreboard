import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { ScaledStage, ConnectionGuard, OutputErrorBoundary } from '../components/broadcast/index.js';
import { useOutputStream } from '../hooks/useOutputStream.js';
import { broadcastOutputApi, type BroadcastOutput, type BroadcastOutputMode } from '../services/api.js';
import { GraphicsInner, ScorebugInner, isFullScreenGraphic, normStatus, usePreloadMatchImages } from './CourtOutputPage.js';
import { parseOverlayBg } from '../utils/overlay.js';

type Resolved = Pick<BroadcastOutput, 'id' | 'name' | 'mode' | 'modeLabel' | 'matchId' | 'match'>;

const CLIENT_TYPE: Record<BroadcastOutputMode, 'all' | 'graphics' | 'scorebug'> = {
  full: 'all',
  overlay: 'graphics',
  clean: 'scorebug',
  preview: 'all',
};

const MODE_HINT: Record<BroadcastOutputMode, string> = {
  full: 'Scoreboard + active broadcast graphic',
  overlay: 'Broadcast graphics layer',
  clean: 'Scoreboard only (transparent)',
  preview: 'Preview composition',
};

/**
 * Tokenized universal broadcast output.
 *
 * A capability token resolves to exactly one match and one presentation mode.
 * The page is read-only, never renders admin controls, and keeps the existing
 * Socket.IO match/scene stream so score, sets, line-ups, officials, cues and
 * graphic visibility stay live. Server-side scene state is authoritative; the
 * socket snapshot on (re)connect restores the latest state.
 */
export const BroadcastOutputPage: React.FC = () => {
  const { token } = useParams<{ token: string }>();
  const [search] = useSearchParams();
  const debug = search.get('debug') === '1';
  const requestedBg = parseOverlayBg(search.get('bg'));

  const [config, setConfig] = useState<Resolved | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const [everResolved, setEverResolved] = useState(false);
  const configRef = useRef<Resolved | null>(null);

  useEffect(() => { configRef.current = config; }, [config]);

  useEffect(() => {
    if (!token) { setLinkError('This output link is missing its token.'); return; }
    let alive = true;
    let timer: number | null = null;

    const load = async () => {
      try {
        const resolved = await broadcastOutputApi.resolvePublic(token);
        if (!alive) return;
        setConfig(resolved);
        setEverResolved(true);
        setLinkError(null);
      } catch (e: any) {
        if (!alive) return;
        const status = e?.status ?? e?.response?.status;
        if (status === 404) {
          // Definitive: the token was revoked/disabled or no longer exists.
          // Stop rendering the last composition; keep polling so re-enabling
          // the same token restores it without reloading the source.
          setConfig(null);
          setLinkError('This output link is invalid, disabled or has been revoked.');
        } else if (!configRef.current) {
          // Keep the last good composition on a transient network blip; only
          // surface a hard failure when the token has never resolved.
          setLinkError(e?.message || 'Could not load this broadcast output.');
        }
      } finally {
        if (alive) timer = window.setTimeout(load, 20_000);
      }
    };
    void load();
    return () => { alive = false; if (timer) window.clearTimeout(timer); };
  }, [token]);

  const mode: BroadcastOutputMode = config?.mode || 'full';
  // A preview defaults to a checkerboard so operators can see the alpha edge;
  // every other mode stays genuinely transparent unless ?bg= is supplied.
  const bg = useMemo(() => {
    if (search.get('bg')) return requestedBg;
    return mode === 'preview' ? 'checker' : 'transparent';
  }, [mode, requestedBg, search]);

  const stream = useOutputStream({
    matchId: config?.matchId || undefined,
    clientType: config ? CLIENT_TYPE[mode] : 'other',
    debug,
  });
  usePreloadMatchImages(stream.match);

  const status = normStatus(stream.match, config?.match?.status || null);
  const revision = stream.revision;
  const fullScreen = isFullScreenGraphic(stream.scene, status);
  const scorebugVisible = stream.scene?.scorebug?.visible !== false;

  const debugChip = (
    <ConnectionGuard
      debug={debug}
      live={stream.live}
      connected={stream.connected}
      revision={revision}
      matchId={config?.matchId}
      status={status || null}
      court={config?.match?.court || null}
      scene={stream.scene?.scene || null}
      scorebugVisible={scorebugVisible}
      lastError={lastError || stream.lastError}
      lastSnapshotAt={stream.lastSnapshotAt}
    />
  );

  if (!config) {
    // A revoked/disabled output after it was live must go transparent on air,
    // not leave the last score or an error card in the program feed.
    if (everResolved || !linkError) {
      return (
        <ScaledStage hideCursor bg={bg}>
          {debug && linkError ? (
            <div style={{ position: 'absolute', bottom: 24, left: 24, padding: '10px 14px', borderRadius: 8, background: 'rgba(17,24,39,0.92)', color: '#fff', fontSize: 16, fontWeight: 700, pointerEvents: 'none' }}>
              {linkError}
            </div>
          ) : <div />}
        </ScaledStage>
      );
    }
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-surface text-fg p-6">
        <div className="max-w-md w-full rounded-2xl border border-border bg-surface-raised p-6 text-center space-y-2">
          <div className="text-lg font-bold">Broadcast output unavailable</div>
          <p className="text-sm text-fg-muted">{linkError}</p>
          <p className="text-xs text-fg-muted">Ask the QWESIE TV operator to check the output in Broadcast Outputs and regenerate the link if needed.</p>
        </div>
      </div>
    );
  }

  const stage = (
    <ScaledStage match={stream.match || undefined} brand={stream.scene?.brand} hideCursor bg={bg}>
      <div style={{ width: 1920, height: 1080, position: 'relative', background: 'transparent', fontFamily: '"Barlow Condensed", Inter, sans-serif' }}>
        <OutputErrorBoundary onError={setLastError} resetKey={`${revision}:${mode}:${stream.scene?.version ?? 0}`}>
          {(mode === 'full' || mode === 'preview') && (
            <>
              <GraphicsInner stream={stream} status={status} />
              <ScorebugInner stream={stream} status={status} hiddenByGraphic={fullScreen} />
            </>
          )}
          {mode === 'overlay' && <GraphicsInner stream={stream} status={status} />}
          {mode === 'clean' && <ScorebugInner stream={stream} status={status} />}
        </OutputErrorBoundary>

        {mode === 'preview' && (
          <div style={{ position: 'absolute', top: 20, right: 20, zIndex: 60, pointerEvents: 'none', display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ background: 'rgba(180,83,9,0.94)', color: '#fff', padding: '8px 14px', borderRadius: 8, fontWeight: 800, letterSpacing: '0.1em', fontSize: 14 }}>
              PREVIEW · {config.name}
            </span>
          </div>
        )}
        {debugChip}
      </div>
    </ScaledStage>
  );

  return (
    <>
      {debug && (
        <div className="fixed bottom-2 left-2 z-[70] rounded-md border border-border bg-surface-raised/95 px-2 py-1 text-[11px] text-fg-muted">
          {MODE_HINT[mode]} · <span className="text-fg">{config.modeLabel}</span> · token {config.id.slice(0, 6)}…
        </div>
      )}
      {stage}
    </>
  );
};

export default BroadcastOutputPage;
