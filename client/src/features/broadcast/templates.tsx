import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { sanitizeLeaderboardThemeConfig, defaultLeaderboardThemeConfig } from '@qwesie/shared';
import { TeamLogo } from '../../components/broadcast/TeamLogo.js';
import { FitFrame } from '../../components/broadcast/FitFrame.js';
import {
  CoachCard,
  FallbackAvatar,
  LiberoCard,
  NamePlate,
  PlayerPortrait,
  SlantedPlate,
  TeamLogoPlate,
  WoodCourt,
} from './graphics.js';
import {
  STARTING_SIX_COLORS,
  STARTING_SIX_ENTER_ORDER,
  asAccentSource,
  asCourtStyle,
  asPlateShape,
  colorWithAlpha,
  formatJersey,
  readableAccentOnDark,
  readablePlateAccent,
  slotPoint,
  startingSixLineup,
  getBothTeamsCourtPoint,
} from './startingSixModel.js';

type AnyMatch = any;
type AnyScene = any;

const EASE = [0.22, 1, 0.36, 1] as const;
const SAFE = { x: 96, y: 54 }; // title-safe margins on 1920x1080

function asText(v: any): string | null {
  if (v == null) return null;
  const s = String(v).trim();
  return s || null;
}
function num(v: any, d = 0) { const n = Number(v); return Number.isFinite(n) ? n : d; }
function clamp(n: number, a: number, b: number) { return Math.max(a, Math.min(b, n)); }

function useCountUp(value: number, duration = 700) {
  const [v, setV] = useState(0);
  const fromRef = useRef(0);
  useEffect(() => {
    const from = fromRef.current;
    const to = Number.isFinite(value) ? value : 0;
    const start = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const p = clamp((t - start) / duration, 0, 1);
      const e = 1 - Math.pow(1 - p, 3);
      const cur = from + (to - from) * e;
      setV(p >= 1 ? to : Math.round(cur));
      if (p < 1) raf = requestAnimationFrame(tick); else fromRef.current = to;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);
  return v;
}

const CountUpValue: React.FC<{ value: number; duration?: number }> = ({ value, duration = 700 }) => {
  const n = useCountUp(Number(value), duration);
  return <>{n}</>;
};

function useCountdown(endsAt?: string | null) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(t);
  }, []);
  if (!endsAt) return null;
  const end = new Date(endsAt).getTime();
  if (!Number.isFinite(end)) return null;
  const ms = Math.max(0, end - now);
  const total = Math.ceil(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return { ms, total, label: `${m}:${String(s).padStart(2, '0')}` };
}

const Fade: React.FC<{ delay?: number; y?: number; children: React.ReactNode; style?: React.CSSProperties }> = ({ delay = 0, y = 18, children, style }) => (
  <motion.div initial={{ opacity: 0, y }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease: EASE, delay }} style={style}>{children}</motion.div>
);

const HeaderBand: React.FC<{ match: AnyMatch; title: string; subtitle?: string | null; right?: React.ReactNode }> = ({ match, title, subtitle, right }) => {
  const tname = asText(match?.tournament);
  return (
    <Fade delay={0}>
      <div style={{ height: 118, display: 'flex', alignItems: 'stretch', background: 'linear-gradient(90deg, rgba(10,14,22,0.98), rgba(18,24,38,0.96))', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
        <div style={{ width: 10, background: 'linear-gradient(180deg,var(--team-a),var(--team-b))' }} />
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', padding: '0 28px', gap: 18 }}>
          <div style={{ width: 64, height: 64, borderRadius: 10, background: 'rgba(255,255,255,0.06)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 30, fontWeight: 800, color: '#fff', border: '1px solid rgba(255,255,255,0.08)' }}>QT</div>
          <div style={{ minWidth: 0 }}>
            {tname ? <div style={{ fontSize: 24, color: 'var(--broadcast-muted)', letterSpacing: '0.18em', textTransform: 'uppercase' }}>{tname}</div> : null}
            <div style={{ fontSize: 52, fontWeight: 800, lineHeight: 1, letterSpacing: '0.02em', textTransform: 'uppercase' }}>{title}</div>
            {subtitle ? <div style={{ fontSize: 28, color: '#d6deea', marginTop: 2 }}>{subtitle}</div> : null}
          </div>
        </div>
        {right ? <div style={{ display: 'flex', alignItems: 'center', paddingRight: 28 }}>{right}</div> : null}
      </div>
    </Fade>
  );
};

const TeamBlock: React.FC<{ match: AnyMatch; side: 'A'|'B'; align?: 'left'|'right'; big?: boolean }> = ({ match, side, align = 'left', big = false }) => {
  const t = match?.teams?.[side] || {};
  const color = side === 'A' ? 'var(--team-a)' : 'var(--team-b)';
  const tcolor = side === 'A' ? 'var(--team-a-text)' : 'var(--team-b-text)';
  const name = asText(t.name) || asText(t.shortName) || side;
  const short = asText(t.shortName) || name;
  const right = align === 'right';
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 18, justifyContent: right ? 'flex-end' : 'flex-start', flexDirection: right ? 'row-reverse' : 'row' }}>
      {asText(t.logoUrl) || asText(name) ? <TeamLogo src={asText(t.logoUrl)} name={name} shortName={short} color={color} textColor={tcolor} size={big ? 120 : 88} /> : null}
      <div style={{ textAlign: right ? 'right' : 'left', minWidth: 0 }}>
        <div style={{ fontSize: big ? 68 : 54, fontWeight: 800, lineHeight: 0.95, letterSpacing: '0.02em', textTransform: 'uppercase', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 560 }}>{name}</div>
        {asText(t.shortName) && asText(t.shortName) !== name ? <div style={{ fontSize: 30, color: 'var(--broadcast-muted)', letterSpacing: '0.12em' }}>{t.shortName}</div> : null}
      </div>
    </div>
  );
};

const StatCompareRow: React.FC<{ label: string; a: number; b: number; pct?: boolean; delay?: number }> = ({ label, a, b, pct = false, delay = 0 }) => {
  const va = useCountUp(a); const vb = useCountUp(b);
  const total = Math.max(1, a + b);
  const pa = (a / total) * 100; const pb = (b / total) * 100;
  const fmt = (v: number, raw: number) => pct ? `${raw.toFixed ? raw.toFixed(0) : v}%` : String(v);
  return (
    <Fade delay={delay}>
      <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr 140px', alignItems: 'center', gap: 18, padding: '10px 0' }}>
        <div style={{ fontSize: 58, fontWeight: 800, textAlign: 'right', color: 'var(--team-a)' }} className="tabular-score">{pct ? `${a.toFixed(0)}%` : va}</div>
        <div>
          <div style={{ textAlign: 'center', fontSize: 30, color: 'var(--broadcast-muted)', letterSpacing: '0.16em', textTransform: 'uppercase', marginBottom: 8 }}>{label}</div>
          <div style={{ height: 18, background: 'rgba(255,255,255,0.08)', display: 'flex', overflow: 'hidden' }}>
            <motion.div initial={{ width: 0 }} animate={{ width: `${pa}%` }} transition={{ duration: 0.7, ease: EASE, delay: delay + 0.1 }} style={{ height: '100%', background: 'var(--team-a)' }} />
            <motion.div initial={{ width: 0 }} animate={{ width: `${pb}%` }} transition={{ duration: 0.7, ease: EASE, delay: delay + 0.1 }} style={{ height: '100%', background: 'var(--team-b)' }} />
          </div>
        </div>
        <div style={{ fontSize: 58, fontWeight: 800, textAlign: 'left', color: 'var(--team-b)' }} className="tabular-score">{pct ? `${b.toFixed(0)}%` : vb}</div>
      </div>
    </Fade>
  );
};

function computeStats(match: AnyMatch) {
  const A = match?.teams?.A?.stats || {}; const B = match?.teams?.B?.stats || {};
  const atkPct = (s: any) => {
    const k = num(s.kill), e = num(s.error);
    const den = k + e;
    return den > 0 ? Math.round((k / den) * 100) : null;
  };
  const sideOut = (s: any) => {
    if (s.sideout_attempts != null && s.sideout_wins != null) {
      const a = num(s.sideout_attempts), w = num(s.sideout_wins);
      return a > 0 ? Math.round((w / a) * 100) : (s.side_out != null ? num(s.side_out) : null);
    }
    return s.side_out != null ? num(s.side_out) : null;
  };
  return {
    killsA: num(A.kill), killsB: num(B.kill),
    atkA: atkPct(A), atkB: atkPct(B),
    acesA: num(A.ace), acesB: num(B.ace),
    blocksA: num(A.block), blocksB: num(B.block),
    digsA: num(A.dig), digsB: num(B.dig),
    errA: num(A.error), errB: num(B.error),
    soA: sideOut(A), soB: sideOut(B),
    ptsA: num(match?.teams?.A?.score), ptsB: num(match?.teams?.B?.score),
  };
}

function playedSets(match: AnyMatch) {
  const hist = Array.isArray(match?.setHistory) ? match.setHistory : null;
  if (hist && hist.length) return hist.filter((s: any) => s && (s.scoreA > 0 || s.scoreB > 0 || s.winner != null || s.number < (match.current_set || 99)));
  const a = match?.set_scores?.A || []; const b = match?.set_scores?.B || [];
  return a.map((sa: number, i: number) => ({ number: i + 1, scoreA: sa, scoreB: b[i] || 0, winner: sa > b[i] ? 'A' : b[i] > sa ? 'B' : null })).filter((s: any) => s.scoreA > 0 || s.scoreB > 0);
}

function getPlayers(team: any): any[] {
  const onCourt = Array.isArray(team?.onCourt) ? team.onCourt : (Array.isArray(team?.lineup) ? team.lineup : []);
  const list = [...onCourt, ...(Array.isArray(team?.bench) ? team.bench : [])];
  const seen = new Set<string>();
  return list.filter((p) => p && (p.name || p.jerseyNumber != null || p.id)).filter((p) => { const k = String(p.id || p.jerseyNumber || p.name); if (seen.has(k)) return false; seen.add(k); return true; });
}

function deriveTopPerformer(match: AnyMatch) {
  const candidates: any[] = [];
  (['A','B'] as const).forEach((side) => {
    const team = match?.teams?.[side];
    getPlayers(team).forEach((p) => {
      const st = p.stats || p.matchStats || {};
      const kills = num(st.kill ?? st.kills); const aces = num(st.ace ?? st.aces); const blocks = num(st.block ?? st.blocks); const digs = num(st.dig ?? st.digs); const pts = kills + aces + blocks;
      if (pts > 0 || digs > 0) candidates.push({ side, name: asText(p.name), jersey: p.jerseyNumber, pts, kills, aces, blocks, digs, team: asText(team?.shortName) || asText(team?.name) });
    });
  });
  candidates.sort((x,y)=> (y.pts - x.pts) || (y.kills - x.kills));
  return candidates[0] && candidates[0].name ? candidates[0] : null;
}

function getTimeoutCaller(match: AnyMatch, scene: AnyScene) {
  // try last event
  const le = match?.lastEvent; const payload = le?.payload || {}; const t = String(le?.action || payload?.type || '').toUpperCase();
  if (t.includes('TIMEOUT')) {
    const side = (le?.team || (payload.teamSide === 'HOME' ? 'A' : payload.teamSide === 'AWAY' ? 'B' : null));
    if (side === 'A' || side === 'B') return side as 'A'|'B';
  }
  // fallback from payload
  const ps = scene?.payload?.team || scene?.payload?.side;
  if (ps === 'A' || ps === 'B') return ps;
  return null;
}

const SceneShell: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div style={{ position: 'absolute', inset: 0, color: '#fff', fontFamily: '"Barlow Condensed", Inter, sans-serif' }}>
    <div style={{ position: 'absolute', left: SAFE.x, top: SAFE.y, right: SAFE.x, bottom: SAFE.y, display: 'flex', flexDirection: 'column', overflow: 'hidden', background: 'rgba(8,12,20,0.72)', border: '1px solid rgba(255,255,255,0.08)' }}>
      {children}
    </div>
  </div>
);

export const SetBreakScene: React.FC<{ match: AnyMatch; scene?: AnyScene }> = ({ match }) => {
  const sets = playedSets(match);
  const last = sets[sets.length - 1];
  const stats = computeStats(match);
  const top = deriveTopPerformer(match);
  const aSets = num(match?.teams?.A?.sets), bSets = num(match?.teams?.B?.sets);
  return (
    <SceneShell>
      <HeaderBand match={match} title="Set Break" subtitle={last ? `Set ${last.number} Result` : 'Between Sets'} right={<div style={{ fontSize: 44, fontWeight: 800, letterSpacing: '0.08em' }}><span style={{ color: 'var(--team-a)' }}>{aSets}</span> <span style={{ color: '#7b879b' }}>-</span> <span style={{ color: 'var(--team-b)' }}>{bSets}</span></div>} />
      <div style={{ flex: 1, display: 'grid', gridTemplateColumns: '1.15fr 1fr', gap: 28, padding: 28 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <Fade delay={0.05}>
            <div style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', padding: 22, display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', gap: 16 }}>
              <TeamBlock match={match} side="A" big />
              <div style={{ textAlign: 'center', padding: '10px 22px', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)' }}>
                <div style={{ fontSize: 24, color: 'var(--broadcast-muted)', letterSpacing: '0.18em' }}>{last ? `SET ${last.number}` : 'SETS'}</div>
                <div style={{ fontSize: 110, fontWeight: 800, lineHeight: 1 }} className="tabular-score">{last ? <>{last.scoreA} <span style={{ color: '#6b778c' }}>-</span> {last.scoreB}</> : <>{aSets}-{bSets}</>}</div>
              </div>
              <TeamBlock match={match} side="B" align="right" big />
            </div>
          </Fade>
          {sets.length ? (
            <Fade delay={0.12}>
              <div style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', padding: 18 }}>
                <div style={{ fontSize: 28, color: 'var(--broadcast-muted)', letterSpacing: '0.16em', marginBottom: 10 }}>SET-BY-SET</div>
                <div style={{ display: 'grid', gap: 8 }}>
                  {sets.slice(0,5).map((s: any, i: number) => (
                    <div key={s.number} style={{ display: 'grid', gridTemplateColumns: '120px 1fr 120px', alignItems: 'center', padding: '8px 10px', background: 'rgba(255,255,255,0.03)', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                      <div style={{ fontSize: 46, fontWeight: 800, textAlign: 'right', color: 'var(--team-a)' }} className="tabular-score">{s.scoreA}</div>
                      <div style={{ textAlign: 'center', fontSize: 26, color: '#9fb0c8', letterSpacing: '0.12em' }}>SET {s.number}{s.winner ? ` · ${s.winner}` : ''}</div>
                      <div style={{ fontSize: 46, fontWeight: 800, textAlign: 'left', color: 'var(--team-b)' }} className="tabular-score">{s.scoreB}</div>
                    </div>
                  ))}
                </div>
              </div>
            </Fade>
          ) : null}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <Fade delay={0.16}>
            <div style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', padding: 18 }}>
              <div style={{ fontSize: 28, color: 'var(--broadcast-muted)', letterSpacing: '0.16em', marginBottom: 8 }}>MATCH STATS</div>
              <div style={{ display: 'grid', gap: 6 }}>
                <StatCompareRow label="Kills" a={stats.killsA} b={stats.killsB} delay={0.18} />
                <StatCompareRow label="Aces" a={stats.acesA} b={stats.acesB} delay={0.22} />
                <StatCompareRow label="Blocks" a={stats.blocksA} b={stats.blocksB} delay={0.26} />
                <StatCompareRow label="Errors" a={stats.errA} b={stats.errB} delay={0.3} />
              </div>
            </div>
          </Fade>
          {top ? (
            <Fade delay={0.34}>
              <div style={{ background: 'linear-gradient(90deg, rgba(255,255,255,0.05), rgba(255,255,255,0.02))', border: '1px solid rgba(255,255,255,0.08)', padding: 18, display: 'flex', alignItems: 'center', gap: 16 }}>
                <div style={{ width: 8, alignSelf: 'stretch', background: top.side === 'A' ? 'var(--team-a)' : 'var(--team-b)' }} />
                <div>
                  <div style={{ fontSize: 26, color: 'var(--broadcast-muted)', letterSpacing: '0.16em' }}>TOP PERFORMER</div>
                  <div style={{ fontSize: 48, fontWeight: 800, lineHeight: 1.05 }}>{top.jersey != null ? `#${top.jersey} ` : ''}{top.name} {top.team ? <span style={{ color: '#9fb0c8', fontSize: 34 }}>· {top.team}</span> : null}</div>
                  <div style={{ fontSize: 30, color: '#d6deea', marginTop: 4 }}>{top.pts} PTS · {top.kills} K · {top.aces} A · {top.blocks} B</div>
                </div>
              </div>
            </Fade>
          ) : null}
        </div>
      </div>
    </SceneShell>
  );
};

export const TimeoutScene: React.FC<{ match: AnyMatch; scene?: AnyScene }> = ({ match, scene }) => {
  const cd = useCountdown(scene?.timerEndsAt);
  const caller = getTimeoutCaller(match, scene);
  const cTeam = caller ? match?.teams?.[caller] : null;
  const key = caller ? (caller === 'A' ? 'side_out' : 'side_out') : null; // show a key stat: side-out% or errors depending; choose meaningful
  const stats = computeStats(match);
  const sideOutCaller = caller ? (caller === 'A' ? stats.soA : stats.soB) : null;
  const errCaller = caller ? (caller === 'A' ? stats.errA : stats.errB) : null;
  return (
    <SceneShell>
      <HeaderBand match={match} title="Timeout" subtitle={cTeam ? `Called by ${asText(cTeam.shortName) || asText(cTeam.name)}` : null} right={cd ? <div style={{ background: '#fff', color: '#0b101a', padding: '10px 18px', fontSize: 48, fontWeight: 800 }} className="tabular-score">{cd.label}</div> : null} />
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 28 }}>
        <Fade delay={0.06} style={{ width: '100%', maxWidth: 1320 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 360px 1fr', alignItems: 'stretch', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }}>
            <div style={{ padding: 22, borderRight: '1px solid rgba(255,255,255,0.08)', display: 'flex', alignItems: 'center' }}>
              <TeamBlock match={match} side="A" big />
            </div>
            <div style={{ padding: 22, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.25)' }}>
              <div style={{ fontSize: 30, color: 'var(--broadcast-muted)', letterSpacing: '0.2em' }}>SCORE</div>
              <div style={{ fontSize: 110, fontWeight: 800, lineHeight: 1 }} className="tabular-score"><span style={{ color: 'var(--team-a)' }}>{match?.teams?.A?.score ?? 0}</span> <span style={{ color: '#6b778c' }}>-</span> <span style={{ color: 'var(--team-b)' }}>{match?.teams?.B?.score ?? 0}</span></div>
              <div style={{ fontSize: 34, color: '#d6deea', marginTop: 4 }}>SET {match?.current_set ?? '-'} · SETS {match?.teams?.A?.sets ?? 0}-{match?.teams?.B?.sets ?? 0}</div>
              {cTeam ? <div style={{ marginTop: 12, padding: '8px 14px', background: caller === 'A' ? 'var(--team-a)' : 'var(--team-b)', color: caller === 'A' ? 'var(--team-a-text)' : 'var(--team-b-text)', fontSize: 30, fontWeight: 800, letterSpacing: '0.08em' }}>TIMEOUT · {asText(cTeam.shortName) || asText(cTeam.name)}</div> : null}
              {(sideOutCaller != null || errCaller != null) ? <div style={{ marginTop: 10, fontSize: 30, color: '#d6deea' }}>{sideOutCaller != null ? `Side-out ${sideOutCaller}%` : `Errors ${errCaller}`}</div> : null}
            </div>
            <div style={{ padding: 22, borderLeft: '1px solid rgba(255,255,255,0.08)', display: 'flex', alignItems: 'center', justifyContent: 'flex-end' }}>
              <TeamBlock match={match} side="B" align="right" big />
            </div>
          </div>
        </Fade>
      </div>
    </SceneShell>
  );
};

export const MatchStatsScene: React.FC<{ match: AnyMatch }> = ({ match }) => {
  const s = computeStats(match);
  const rows: Array<{ label: string; a: number | null; b: number | null; pct?: boolean }> = [
    { label: 'Points', a: s.ptsA, b: s.ptsB },
    { label: 'Kills', a: s.killsA, b: s.killsB },
    { label: 'Attack %', a: s.atkA, b: s.atkB, pct: true },
    { label: 'Aces', a: s.acesA, b: s.acesB },
    { label: 'Blocks', a: s.blocksA, b: s.blocksB },
    { label: 'Digs', a: s.digsA, b: s.digsB },
    { label: 'Errors', a: s.errA, b: s.errB },
    { label: 'Side-out %', a: s.soA, b: s.soB, pct: true },
  ].filter(r => r.a != null && r.b != null) as any;
  return (
    <SceneShell>
      <HeaderBand match={match} title="Match Statistics" subtitle={`Set ${match?.current_set ?? '-'} · Sets ${match?.teams?.A?.sets ?? 0}-${match?.teams?.B?.sets ?? 0}`} />
      <div style={{ flex: 1, padding: 28, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <Fade delay={0.05}>
          <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr 140px', alignItems: 'center', gap: 18, padding: '6px 0', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
            <div style={{ textAlign: 'right', fontSize: 40, fontWeight: 800, color: 'var(--team-a)' }}>{asText(match?.teams?.A?.shortName) || 'A'}</div>
            <div />
            <div style={{ textAlign: 'left', fontSize: 40, fontWeight: 800, color: 'var(--team-b)' }}>{asText(match?.teams?.B?.shortName) || 'B'}</div>
          </div>
        </Fade>
        <div style={{ flex: 1, display: 'grid', alignContent: 'start', gap: 2 }}>
          {rows.map((r, i) => <StatCompareRow key={r.label} label={r.label} a={Number(r.a)} b={Number(r.b)} pct={!!r.pct} delay={0.08 + i * 0.05} />)}
          {!rows.length ? <Fade delay={0.1}><div style={{ fontSize: 34, color: 'var(--broadcast-muted)' }}>No recorded statistics available.</div></Fade> : null}
        </div>
      </div>
    </SceneShell>
  );
};

const PlayerChip: React.FC<{ p: any; side: 'A'|'B'; showPos?: boolean; delay?: number; compact?: boolean }> = ({ p, side, showPos, delay = 0, compact }) => {
  const name = asText(p?.name); const jersey = p?.jerseyNumber ?? p?.number;
  if (!name && jersey == null) return null;
  const color = side === 'A' ? 'var(--team-a)' : 'var(--team-b)';
  const tcolor = side === 'A' ? 'var(--team-a-text)' : 'var(--team-b-text)';
  const markers = [p?.isCaptain ? 'C' : null, p?.isLibero ? 'L' : null].filter(Boolean).join(' · ');
  const pos = asText(p?.position);
  const numSize = compact ? 40 : 54;
  const nameSize = compact ? 26 : 34;
  const posSize = compact ? 18 : 24;
  const pad = compact ? '6px 8px' : '10px 12px';
  return (
    <Fade delay={delay}>
      <div style={{ display: 'flex', alignItems: 'center', gap: compact ? 8 : 12, padding: pad, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', minWidth: 0 }}>
        {jersey != null ? <div style={{ minWidth: numSize, width: numSize, height: numSize, background: color, color: tcolor, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: compact ? 24 : 34, fontWeight: 800, flexShrink: 0 }} className="tabular-score">{jersey}</div> : null}
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: nameSize, fontWeight: 800, lineHeight: 1.05, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{name || `#${jersey}`}{markers ? <span style={{ fontSize: compact ? 16 : 22, marginLeft: 6, color: '#ffd166', verticalAlign: 'middle' }}>{markers}</span> : null}</div>
          {showPos && (pos || markers) ? <div style={{ fontSize: posSize, color: 'var(--broadcast-muted)', letterSpacing: '0.08em', textTransform: 'uppercase', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{pos || ''}</div> : null}
        </div>
      </div>
    </Fade>
  );
};

export const LineupsScene: React.FC<{ match: AnyMatch }> = ({ match }) => {
  const sideBlock = (side: 'A'|'B', delayBase: number) => {
    const t = match?.teams?.[side]; const lineup = (Array.isArray((t as any)?.onCourt) ? (t as any).onCourt : (Array.isArray(t?.lineup) ? t.lineup : [])).slice(0,6);
    if (!lineup.length) return null;
    const color = side === 'A' ? 'var(--team-a)' : 'var(--team-b)';
    return (
      <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        <Fade delay={delayBase}><div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', background: color, color: side === 'A' ? 'var(--team-a-text)' : 'var(--team-b-text)' }}>
          {asText(t.logoUrl) ? <TeamLogo src={asText(t.logoUrl)} name={asText(t.name)||side} shortName={asText(t.shortName)||side} size={48} color="rgba(255,255,255,0.18)" textColor={side==='A'?'var(--team-a-text)':'var(--team-b-text)'} /> : null}
          <div style={{ fontSize: 44, fontWeight: 800, textTransform: 'uppercase' }}>{asText(t.name) || side}</div>
        </div></Fade>
        <div style={{ padding: 14, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderTop: 'none', display: 'grid', gap: 8 }}>
          {lineup.map((p: any, i: number) => <PlayerChip key={p?.id || i} p={p} side={side} showPos delay={delayBase + 0.05 + i * 0.04} />)}
        </div>
      </div>
    );
  };
  const a = sideBlock('A', 0.05); const b = sideBlock('B', 0.1);
  return (
    <SceneShell>
      <HeaderBand match={match} title="Starting Lineups" subtitle={`Set ${match?.current_set ?? '-'}`} />
      <div style={{ flex: 1, padding: 28, display: 'grid', gridTemplateColumns: a && b ? '1fr 1fr' : '1fr', gap: 24, alignContent: 'start' }}>
        {a}{b}
        {!a && !b ? <Fade delay={0.1}><div style={{ fontSize: 34, color: 'var(--broadcast-muted)' }}>No starting lineup data available.</div></Fade> : null}
      </div>
    </SceneShell>
  );
};

export const HeadToHeadScene: React.FC<{ match: AnyMatch }> = ({ match }) => {
  const sets = playedSets(match);
  const s = computeStats(match);
  return (
    <SceneShell>
      <HeaderBand match={match} title="Head To Head" subtitle={`Sets ${match?.teams?.A?.sets ?? 0}-${match?.teams?.B?.sets ?? 0}`} />
      <div style={{ flex: 1, padding: 28, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <Fade delay={0.05}><div style={{ padding: 18, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', gap: 12 }}>
            <TeamBlock match={match} side="A" />
            <div style={{ fontSize: 90, fontWeight: 800 }} className="tabular-score"><span style={{ color: 'var(--team-a)' }}>{match?.teams?.A?.sets ?? 0}</span><span style={{ color: '#6b778c' }}>-</span><span style={{ color: 'var(--team-b)' }}>{match?.teams?.B?.sets ?? 0}</span></div>
            <TeamBlock match={match} side="B" align="right" />
          </div></Fade>
          {sets.length ? <Fade delay={0.12}><div style={{ padding: 16, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', display: 'grid', gap: 6 }}>
            <div style={{ fontSize: 26, color: 'var(--broadcast-muted)', letterSpacing: '0.16em' }}>SET SCORES</div>
            {sets.slice(0,5).map((st: any) => <div key={st.number} style={{ display: 'grid', gridTemplateColumns: '1fr 100px 1fr', fontSize: 40, fontWeight: 800 }} className="tabular-score"><div style={{ textAlign: 'right', color: 'var(--team-a)' }}>{st.scoreA}</div><div style={{ textAlign: 'center', fontSize: 24, color: '#9fb0c8', alignSelf: 'center' }}>S{st.number}</div><div style={{ color: 'var(--team-b)' }}>{st.scoreB}</div></div>)}
          </div></Fade> : null}
        </div>
        <div style={{ padding: 16, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', display: 'grid', alignContent: 'start', gap: 4 }}>
          <div style={{ fontSize: 26, color: 'var(--broadcast-muted)', letterSpacing: '0.16em', marginBottom: 6 }}>COMPARISON</div>
          <StatCompareRow label="Points" a={s.ptsA} b={s.ptsB} delay={0.1} />
          <StatCompareRow label="Kills" a={s.killsA} b={s.killsB} delay={0.14} />
          <StatCompareRow label="Aces" a={s.acesA} b={s.acesB} delay={0.18} />
          <StatCompareRow label="Blocks" a={s.blocksA} b={s.blocksB} delay={0.22} />
          {s.soA != null && s.soB != null ? <StatCompareRow label="Side-out %" a={s.soA} b={s.soB} pct delay={0.26} /> : null}
        </div>
      </div>
    </SceneShell>
  );
};

export const PlayerSpotlightScene: React.FC<{ match: AnyMatch }> = ({ match }) => {
  // pick top performer with real name as spotlight if available
  const top = deriveTopPerformer(match);
  const player = top ? (() => {
    // find full player record
    const team = match?.teams?.[top.side];
    const rec = getPlayers(team).find(p => asText(p.name) === top.name) || {};
    return { ...top, ...rec, teamName: asText(team?.name), photo: asText(rec.photoUrl || rec.photo || rec.image) };
  })() : null;
  if (!player) {
    return <SceneShell><HeaderBand match={match} title="Player Spotlight" /><div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Fade delay={0.1}><div style={{ fontSize: 34, color: 'var(--broadcast-muted)' }}>No player data available.</div></Fade></div></SceneShell>;
  }
  const color = player.side === 'A' ? 'var(--team-a)' : 'var(--team-b)';
  const tcolor = player.side === 'A' ? 'var(--team-a-text)' : 'var(--team-b-text)';
  const statItems = [['Points', player.pts], ['Kills', player.kills], ['Aces', player.aces], ['Blocks', player.blocks], ['Digs', player.digs]].filter(([,v]) => Number(v) > 0);
  return (
    <SceneShell>
      <HeaderBand match={match} title="Player Spotlight" subtitle={player.teamName || undefined} />
      <div style={{ flex: 1, padding: 28, display: 'grid', gridTemplateColumns: '520px 1fr', gap: 28 }}>
        <Fade delay={0.06}>
          <div style={{ height: '100%', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', padding: 24, display: 'flex', flexDirection: 'column', gap: 14 }}>
            {player.photo ? <img src={player.photo} alt="" loading="lazy" decoding="async" style={{ width: '100%', aspectRatio: '3/4', objectFit: 'cover', background: '#111827' }} /> : <div style={{ width: '100%', aspectRatio: '3/4', background: 'linear-gradient(180deg, rgba(255,255,255,0.06), rgba(255,255,255,0.02))', border: '1px solid rgba(255,255,255,0.08)' }} />}
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              {player.jersey != null ? <div style={{ minWidth: 64, height: 64, background: color, color: tcolor, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 40, fontWeight: 800 }} className="tabular-score">{player.jersey}</div> : null}
              <div>
                <div style={{ fontSize: 54, fontWeight: 800, lineHeight: 1 }}>{player.name}</div>
                {asText(player.position) ? <div style={{ fontSize: 30, color: 'var(--broadcast-muted)', textTransform: 'uppercase', letterSpacing: '0.1em' }}>{asText(player.position)}</div> : null}
              </div>
            </div>
          </div>
        </Fade>
        <div style={{ display: 'grid', alignContent: 'start', gap: 16 }}>
          <Fade delay={0.12}><div style={{ fontSize: 30, color: 'var(--broadcast-muted)', letterSpacing: '0.18em' }}>KEY PERFORMANCE</div></Fade>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
            {statItems.map(([k,v], i) => <Fade key={String(k)} delay={0.16 + i * 0.05}><div style={{ padding: 18, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}><div style={{ fontSize: 26, color: 'var(--broadcast-muted)', letterSpacing: '0.14em', textTransform: 'uppercase' }}>{k}</div><div style={{ fontSize: 80, fontWeight: 800, lineHeight: 1 }} className="tabular-score"><CountUpValue value={Number(v)} /></div></div></Fade>)}
          </div>
        </div>
      </div>
    </SceneShell>
  );
};

export const MatchMomentumScene: React.FC<{ match: AnyMatch }> = ({ match }) => {
  const sets = playedSets(match);
  const maxScore = Math.max(25, ...sets.flatMap((s: any) => [num(s.scoreA), num(s.scoreB)]));
  const points = sets.length ? sets : [{ number: match?.current_set || 1, scoreA: num(match?.teams?.A?.score), scoreB: num(match?.teams?.B?.score) }];
  // simple momentum bars per set (visual progression) + lead indicator
  const aSets = num(match?.teams?.A?.sets), bSets = num(match?.teams?.B?.sets);
  return (
    <SceneShell>
      <HeaderBand match={match} title="Match Momentum" subtitle={`Sets ${aSets}-${bSets}`} />
      <div style={{ flex: 1, padding: 28, display: 'grid', gridTemplateRows: 'auto 1fr', gap: 18 }}>
        <Fade delay={0.05}><div style={{ display: 'flex', gap: 18, alignItems: 'center' }}>
          <div style={{ fontSize: 40, fontWeight: 800, color: 'var(--team-a)' }}>{asText(match?.teams?.A?.shortName) || 'A'}</div>
          <div style={{ flex: 1, height: 2, background: 'rgba(255,255,255,0.12)' }} />
          <div style={{ fontSize: 40, fontWeight: 800, color: 'var(--team-b)' }}>{asText(match?.teams?.B?.shortName) || 'B'}</div>
        </div></Fade>
        <div style={{ display: 'grid', alignContent: 'center', gap: 14 }}>
          {points.map((s: any, i: number) => {
            const a = num(s.scoreA), b = num(s.scoreB); const tot = Math.max(1, a + b);
            return (
              <Fade key={s.number || i} delay={0.08 + i * 0.06}>
                <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr 120px', alignItems: 'center', gap: 14 }}>
                  <div style={{ fontSize: 48, fontWeight: 800, textAlign: 'right', color: 'var(--team-a)' }} className="tabular-score">{a}</div>
                  <div>
                    <div style={{ textAlign: 'center', fontSize: 24, color: '#9fb0c8', letterSpacing: '0.14em', marginBottom: 6 }}>SET {s.number}</div>
                    <div style={{ height: 22, background: 'rgba(255,255,255,0.08)', display: 'flex', overflow: 'hidden' }}>
                      <motion.div initial={{ width: 0 }} animate={{ width: `${(a/tot)*100}%` }} transition={{ duration: 0.7, ease: EASE, delay: 0.12 + i*0.06 }} style={{ height: '100%', background: 'var(--team-a)' }} />
                      <motion.div initial={{ width: 0 }} animate={{ width: `${(b/tot)*100}%` }} transition={{ duration: 0.7, ease: EASE, delay: 0.12 + i*0.06 }} style={{ height: '100%', background: 'var(--team-b)' }} />
                    </div>
                  </div>
                  <div style={{ fontSize: 48, fontWeight: 800, color: 'var(--team-b)' }} className="tabular-score">{b}</div>
                </div>
              </Fade>
            );
          })}
        </div>
      </div>
    </SceneShell>
  );
};

export const FinalScene: React.FC<{ match: AnyMatch }> = ({ match }) => {
  const winnerSide = match?.winner === 'A' || match?.winner === 'B' ? match.winner : (num(match?.teams?.A?.sets) > num(match?.teams?.B?.sets) ? 'A' : num(match?.teams?.B?.sets) > num(match?.teams?.A?.sets) ? 'B' : null);
  const winner = winnerSide ? match?.teams?.[winnerSide] : null;
  const sets = playedSets(match);
  const top = deriveTopPerformer(match);
  return (
    <SceneShell>
      <HeaderBand match={match} title="Final Result" subtitle={winner ? `${asText(winner.name) || winnerSide} wins` : undefined} />
      <div style={{ flex: 1, padding: 28, display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: 24 }}>
        <Fade delay={0.06}>
          <div style={{ height: '100%', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', padding: 24, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 18 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', gap: 16 }}>
              <TeamBlock match={match} side="A" big />
              <div style={{ textAlign: 'center', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', padding: '14px 22px' }}>
                <div style={{ fontSize: 26, color: 'var(--broadcast-muted)', letterSpacing: '0.18em' }}>FINAL</div>
                <div style={{ fontSize: 120, fontWeight: 800, lineHeight: 1 }} className="tabular-score"><span style={{ color: 'var(--team-a)' }}>{match?.teams?.A?.sets ?? 0}</span><span style={{ color: '#6b778c' }}>-</span><span style={{ color: 'var(--team-b)' }}>{match?.teams?.B?.sets ?? 0}</span></div>
              </div>
              <TeamBlock match={match} side="B" align="right" big />
            </div>
            {winner ? <div style={{ textAlign: 'center', fontSize: 64, fontWeight: 800, color: winnerSide === 'A' ? 'var(--team-a)' : 'var(--team-b)', textTransform: 'uppercase' }}>{asText(winner.name)} WINS</div> : null}
          </div>
        </Fade>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {sets.length ? <Fade delay={0.12}><div style={{ padding: 18, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }}>
            <div style={{ fontSize: 26, color: 'var(--broadcast-muted)', letterSpacing: '0.16em', marginBottom: 8 }}>SET SCORES</div>
            <div style={{ display: 'grid', gap: 6 }}>{sets.map((s: any) => <div key={s.number} style={{ display: 'grid', gridTemplateColumns: '1fr 100px 1fr', fontSize: 44, fontWeight: 800 }} className="tabular-score"><div style={{ textAlign: 'right', color: 'var(--team-a)' }}>{s.scoreA}</div><div style={{ textAlign: 'center', fontSize: 24, color: '#9fb0c8', alignSelf: 'center' }}>S{s.number}</div><div style={{ color: 'var(--team-b)' }}>{s.scoreB}</div></div>)}</div>
          </div></Fade> : null}
          {top ? <Fade delay={0.18}><div style={{ padding: 18, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }}>
            <div style={{ fontSize: 26, color: 'var(--broadcast-muted)', letterSpacing: '0.16em' }}>MVP / TOP PERFORMER</div>
            <div style={{ fontSize: 46, fontWeight: 800, marginTop: 4 }}>{top.jersey != null ? `#${top.jersey} ` : ''}{top.name}</div>
            <div style={{ fontSize: 30, color: '#d6deea' }}>{top.pts} PTS · {top.kills} K · {top.aces} A · {top.blocks} B</div>
          </div></Fade> : null}
        </div>
      </div>
    </SceneShell>
  );
};

export const BreakSlateScene: React.FC<{ match: AnyMatch; scene?: AnyScene }> = ({ match, scene }) => {
  const cd = useCountdown(scene?.timerEndsAt);
  const payload = scene?.payload || {};
  const sponsor = asText(payload.sponsor) || asText(payload.sponsorText);
  const next = asText(payload.nextFixture) || asText(payload.nextMatch) || asText(payload.next);
  return (
    <SceneShell>
      <HeaderBand match={match} title="We'll Be Right Back" subtitle={asText(match?.tournament) ? undefined : 'Broadcast Break'} right={cd ? <div style={{ fontSize: 46, fontWeight: 800 }} className="tabular-score">{cd.label}</div> : null} />
      <div style={{ flex: 1, padding: 28, display: 'grid', gridTemplateRows: '1fr auto auto', gap: 18 }}>
        <Fade delay={0.06} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 120, fontWeight: 800, letterSpacing: '0.04em', textTransform: 'uppercase' }}>We’ll Be Right Back</div>
            <div style={{ fontSize: 40, color: '#d6deea', marginTop: 8 }}>{asText(match?.teams?.A?.shortName) || asText(match?.teams?.A?.name)} vs {asText(match?.teams?.B?.shortName) || asText(match?.teams?.B?.name)}</div>
          </div>
        </Fade>
        {next ? <Fade delay={0.14}><div style={{ padding: '14px 18px', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', fontSize: 34 }}><span style={{ color: 'var(--broadcast-muted)', letterSpacing: '0.14em' }}>NEXT: </span>{next}</div></Fade> : null}
        <Fade delay={0.18}><div style={{ padding: '14px 18px', background: 'linear-gradient(90deg, rgba(255,255,255,0.05), rgba(255,255,255,0.02))', border: '1px solid rgba(255,255,255,0.08)', display: 'flex', alignItems: 'center', gap: 16 }}>
          <div style={{ fontSize: 26, color: 'var(--broadcast-muted)', letterSpacing: '0.16em' }}>SPONSOR</div>
          <div style={{ height: 1, flex: 1, background: 'rgba(255,255,255,0.12)' }} />
          <div style={{ fontSize: 34, fontWeight: 700 }}>{sponsor || 'Broadcast Partner'}</div>
        </div></Fade>
      </div>
    </SceneShell>
  );
};

function allPlayers(match: AnyMatch) {
  const out: any[] = [];
  (['A', 'B'] as const).forEach((side) => {
    const team = match?.teams?.[side];
    getPlayers(team).forEach((p) => {
      const st = p.stats || p.matchStats || {};
      out.push({
        side,
        teamName: asText(team?.shortName) || asText(team?.name) || side,
        teamColor: side === 'A' ? 'var(--team-a)' : 'var(--team-b)',
        id: p.id,
        name: asText(p.name),
        jersey: p.jerseyNumber ?? p.number,
        position: asText(p.position),
        photo: asText(p.photoUrl || p.photo || p.image),
        kills: num(st.kill ?? st.kills),
        aces: num(st.ace ?? st.aces),
        blocks: num(st.block ?? st.blocks),
        digs: num(st.dig ?? st.digs),
        assists: num(st.assist ?? st.assists),
        errors: num(st.error ?? st.errors),
        points: num(st.points) || (num(st.kill ?? st.kills) + num(st.ace ?? st.aces) + num(st.block ?? st.blocks)),
      });
    });
  });
  return out.filter(p => p.name || p.jersey != null);
}

function resolveSpotlightPlayer(match: AnyMatch, payload: any) {
  const list = allPlayers(match);
  if (!list.length) return null;
  const p = payload || {};
  const byId = p.playerId ? list.find(x => String(x.id) === String(p.playerId)) : null;
  if (byId) return byId;
  const bySideJersey = (p.side || p.team) && p.jerseyNumber != null
    ? list.find(x => String(x.side) === String(p.side || p.team) && String(x.jersey) === String(p.jerseyNumber))
    : null;
  if (bySideJersey) return bySideJersey;
  const byName = p.name ? list.find(x => (x.name || '').toLowerCase() === String(p.name).toLowerCase()) : null;
  if (byName) return byName;
  const ranked = [...list].sort((a, b) => (b.points - a.points) || (b.kills - a.kills) || (b.blocks - a.blocks));
  return ranked[0] || null;
}

export const TeamIntroScene: React.FC<{ match: AnyMatch }> = ({ match }) => {
  const subtitle = [asText(match?.tournament), asText(match?.division)].filter(Boolean).join(' · ') || null;
  const refs = Array.isArray((match as any)?.officials) ? (match as any).officials : [];
  const refLine = refs.length ? refs.map((r: any) => [r?.role, r?.name].filter(Boolean).join(': ')).join('  •  ') : '';
  const ref1 = asText((match as any)?.referee1);
  const ref2 = asText((match as any)?.referee2);
  const officialsLine = refLine || [ref1 ? `1st Referee: ${ref1}` : '', ref2 ? `2nd Referee: ${ref2}` : ''].filter(Boolean).join('  •  ');
  const side = (s: 'A' | 'B', delay: number) => {
    const tm = match?.teams?.[s] || {};
    const color = s === 'A' ? 'var(--team-a)' : 'var(--team-b)';
    const tcolor = s === 'A' ? 'var(--team-a-text)' : 'var(--team-b-text)';
    const name = asText(tm.name) || s;
    const roster = getPlayers(tm);
    const compact = roster.length > 6;
    return (
      <div style={{ minHeight: 0, height: '100%', display: 'flex' }}>
        <div style={{ flex: 1, minHeight: 0, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <div style={{ padding: compact ? '10px 14px' : 14, background: color, color: tcolor, display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0 }}>
            <TeamLogo src={asText(tm.logoUrl)} name={name} shortName={asText(tm.shortName) || name} color="rgba(255,255,255,0.18)" textColor={tcolor} size={compact ? 60 : 72} />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: compact ? 40 : 48, fontWeight: 800, lineHeight: 1, textTransform: 'uppercase' }}>{name}</div>
              {asText(tm.shortName) ? <div style={{ fontSize: compact ? 18 : 22, letterSpacing: '0.14em', opacity: 0.9 }}>{asText(tm.shortName)}</div> : null}
            </div>
          </div>
          <FitFrame minScale={0.62} style={{ flex: 1, minHeight: 0 }}>
            <div style={{ padding: 8, display: 'grid', gridTemplateColumns: compact ? '1fr 1fr' : '1fr', gap: 4, alignContent: 'start', minHeight: 0 }}>
              {roster.map((p: any, i: number) => <PlayerChip key={p?.id || i} p={p} side={s} showPos compact={compact} delay={delay + 0.02 + i * 0.015} />)}
              {!roster.length ? <div style={{ fontSize: 28, color: 'var(--broadcast-muted)' }}>Roster not available.</div> : null}
            </div>
          </FitFrame>
        </div>
      </div>
    );
  };
  return (
    <SceneShell>
      <HeaderBand match={match} title="Team Introduction" subtitle={subtitle} />
      <div style={{ flex: 1, minHeight: 0, padding: '18px 24px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18, overflow: 'hidden' }}>
        {side('A', 0.05)}
        {side('B', 0.1)}
      </div>
      {refLine ? <div style={{ padding: '8px 24px 14px', fontSize: 20, color: '#d6deea', letterSpacing: '0.06em', borderTop: '1px solid rgba(255,255,255,0.08)', background: 'rgba(0,0,0,0.18)', flexShrink: 0 }}>OFFICIALS: {refLine}</div> : null}
      {officialsLine ? <div style={{ padding: '0 36px 20px', fontSize: 20, color: '#d6deea', textAlign: 'center' }}><span style={{ color: 'var(--broadcast-muted)', letterSpacing: '0.08em' }}>OFFICIALS </span>{officialsLine}</div> : null}
    </SceneShell>
  );
};

export const SetResultScene: React.FC<{ match: AnyMatch; scene?: AnyScene; payload?: any }> = ({ match, scene, payload }) => {
  const sets = playedSets(match);
  const requestedSet = Number(payload?.setNumber || scene?.payload?.setNumber || 0);
  const last = (requestedSet ? sets.find((s: any) => Number(s.number) === requestedSet) : null) || sets[sets.length - 1];
  const setStats = payload?.setStats || scene?.payload?.setStats || null;
  const sNum = last?.number || requestedSet || match?.current_set || 1;
  const scoreA = last?.scoreA ?? setStats?.scoreA ?? 0;
  const scoreB = last?.scoreB ?? setStats?.scoreB ?? 0;
  const winnerSide = last?.winner || setStats?.winner || (scoreA > scoreB ? 'A' : scoreB > scoreA ? 'B' : null);
  const winner = winnerSide ? match?.teams?.[winnerSide] : null;
  const aSets = num(match?.teams?.A?.sets), bSets = num(match?.teams?.B?.sets);
  const statRows: Array<[string, any, any, (v:any)=>string]> = [
    ['Points', setStats?.teams?.A?.points ?? scoreA, setStats?.teams?.B?.points ?? scoreB, (v) => String(v ?? '-')],
    ['Kills', setStats?.teams?.A?.kills, setStats?.teams?.B?.kills, (v) => v == null ? '-' : String(v)],
    ['Aces', setStats?.teams?.A?.aces, setStats?.teams?.B?.aces, (v) => v == null ? '-' : String(v)],
    ['Blocks', setStats?.teams?.A?.blocks, setStats?.teams?.B?.blocks, (v) => v == null ? '-' : String(v)],
    ['Errors', setStats?.teams?.A?.errors, setStats?.teams?.B?.errors, (v) => v == null ? '-' : String(v)],
    ['Atk Eff', setStats?.teams?.A?.attackEfficiency, setStats?.teams?.B?.attackEfficiency, (v) => v == null ? '-' : Number(v).toFixed(3)],
    ['Timeouts', setStats?.teams?.A?.timeoutsUsed, setStats?.teams?.B?.timeoutsUsed, (v) => v == null ? '-' : String(v)],
    ['Subs', setStats?.teams?.A?.substitutionsUsed, setStats?.teams?.B?.substitutionsUsed, (v) => v == null ? '-' : String(v)],
  ];
  const topA = Array.isArray(setStats?.topScorers?.A) ? setStats.topScorers.A.slice(0, 2) : [];
  const topB = Array.isArray(setStats?.topScorers?.B) ? setStats.topScorers.B.slice(0, 2) : [];
  return (
    <SceneShell>
      <HeaderBand match={match} title={`Set ${sNum} Result`} subtitle={winner ? `${asText(winner.shortName) || asText(winner.name)} wins the set` : 'Completed set summary'} />
      <div style={{ flex: 1, padding: 28, display: 'grid', gridTemplateColumns: '1.05fr 0.95fr', gap: 24, alignItems: 'stretch' }}>
        <Fade delay={0.06}>
          <div style={{ height: '100%', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', padding: 26, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 18 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', gap: 18 }}>
              <TeamBlock match={match} side="A" big />
              <div style={{ textAlign: 'center', padding: '18px 28px', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)' }}>
                <div style={{ fontSize: 26, color: 'var(--broadcast-muted)', letterSpacing: '0.18em' }}>{`SET ${sNum}`}</div>
                <div style={{ fontSize: 124, fontWeight: 800, lineHeight: 1 }} className="tabular-score">{scoreA} <span style={{ color: '#6b778c' }}>-</span> {scoreB}</div>
                <div style={{ fontSize: 34, color: '#d6deea', marginTop: 4 }}>SETS {aSets}-{bSets}</div>
              </div>
              <TeamBlock match={match} side="B" align="right" big />
            </div>
            {winner ? <div style={{ textAlign: 'center', fontSize: 52, fontWeight: 800, color: winnerSide === 'A' ? 'var(--team-a)' : 'var(--team-b)', textTransform: 'uppercase' }}>{asText(winner.name)} takes the set</div> : null}
          </div>
        </Fade>
        <Fade delay={0.12}>
          <div style={{ height: '100%', padding: 18, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ fontSize: 28, color: 'var(--broadcast-muted)', letterSpacing: '0.16em' }}>SET STATS</div>
            {statRows.map(([label, av, bv, fmt], i) => (
              <motion.div key={label} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: EASE, delay: 0.16 + i * 0.05 }} style={{ display: 'grid', gridTemplateColumns: '90px 1fr 90px', alignItems: 'center', gap: 10, padding: '6px 0', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                <div style={{ textAlign: 'right', fontSize: 36, fontWeight: 800, color: 'var(--team-a)' }} className="tabular-score">{fmt(av)}</div>
                <div style={{ textAlign: 'center', fontSize: 22, color: '#9fb0c8', letterSpacing: '0.12em', textTransform: 'uppercase' }}>{label}</div>
                <div style={{ fontSize: 36, fontWeight: 800, color: 'var(--team-b)' }} className="tabular-score">{fmt(bv)}</div>
              </motion.div>
            ))}
            {(topA.length > 0 || topB.length > 0) && (
              <div style={{ marginTop: 4, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div style={{ fontSize: 22, color: '#d6deea' }}><div style={{ color: 'var(--broadcast-muted)', fontSize: 18, letterSpacing: '0.1em' }}>TOP SCORERS {asText(match?.teams?.A?.shortName) || 'A'}</div>{topA.map((p:any,i:number)=><div key={i}>{p.jerseyNumber!=null?`#${p.jerseyNumber} `:''}{p.name} <span style={{ color: 'var(--team-a)' }}>{p.points} pts</span></div>)}</div>
                <div style={{ fontSize: 22, color: '#d6deea' }}><div style={{ color: 'var(--broadcast-muted)', fontSize: 18, letterSpacing: '0.1em' }}>TOP SCORERS {asText(match?.teams?.B?.shortName) || 'B'}</div>{topB.map((p:any,i:number)=><div key={i}>{p.jerseyNumber!=null?`#${p.jerseyNumber} `:''}{p.name} <span style={{ color: 'var(--team-b)' }}>{p.points} pts</span></div>)}</div>
              </div>
            )}
          </div>
        </Fade>
      </div>
    </SceneShell>
  );
};

export const SetAnalysisScene: React.FC<{ match: AnyMatch; scene?: AnyScene; payload?: any }> = ({ match, scene, payload }) => {
  const sets = playedSets(match);
  const requestedSet = Number(payload?.setNumber || scene?.payload?.setNumber || 0);
  const focus = (requestedSet ? sets.find((s: any) => Number(s.number) === requestedSet) : null) || sets[sets.length - 1];
  const sNum = focus?.number || requestedSet || match?.current_set || 1;
  const current = match?.current_set || sets.length + 1;
  const aSets = num(match?.teams?.A?.sets), bSets = num(match?.teams?.B?.sets);
  const setStats = payload?.setStats || scene?.payload?.setStats || null;
  const statRows: Array<[string, any, any, (v:any)=>string]> = [
    ['Points', setStats?.teams?.A?.points ?? focus?.scoreA, setStats?.teams?.B?.points ?? focus?.scoreB, (v) => v == null ? '-' : String(v)],
    ['Kills', setStats?.teams?.A?.kills, setStats?.teams?.B?.kills, (v) => v == null ? '-' : String(v)],
    ['Aces', setStats?.teams?.A?.aces, setStats?.teams?.B?.aces, (v) => v == null ? '-' : String(v)],
    ['Blocks', setStats?.teams?.A?.blocks, setStats?.teams?.B?.blocks, (v) => v == null ? '-' : String(v)],
    ['Errors', setStats?.teams?.A?.errors, setStats?.teams?.B?.errors, (v) => v == null ? '-' : String(v)],
    ['Atk Eff', setStats?.teams?.A?.attackEfficiency, setStats?.teams?.B?.attackEfficiency, (v) => v == null ? '-' : Number(v).toFixed(3)],
    ['Timeouts', setStats?.teams?.A?.timeoutsUsed, setStats?.teams?.B?.timeoutsUsed, (v) => v == null ? '-' : String(v)],
    ['Subs', setStats?.teams?.A?.substitutionsUsed, setStats?.teams?.B?.substitutionsUsed, (v) => v == null ? '-' : String(v)],
  ];
  const topA = Array.isArray(setStats?.topScorers?.A) ? setStats.topScorers.A.slice(0, 3) : [];
  const topB = Array.isArray(setStats?.topScorers?.B) ? setStats.topScorers.B.slice(0, 3) : [];
  return (
    <SceneShell>
      <HeaderBand match={match} title="Set Analysis" subtitle={`Set ${sNum} · Sets ${aSets}-${bSets}`} />
      <div style={{ flex: 1, padding: 28, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
        <div style={{ display: 'grid', gap: 10, alignContent: 'start' }}>
          <Fade delay={0.05}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', padding: 14, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }}>
              <TeamBlock match={match} side="A" />
              <div style={{ textAlign: 'center' }}>
                <div style={{ fontSize: 22, color: 'var(--broadcast-muted)', letterSpacing: '0.16em' }}>SET {sNum}</div>
                <div style={{ fontSize: 74, fontWeight: 800 }} className="tabular-score"><span style={{ color: 'var(--team-a)' }}>{focus?.scoreA ?? 0}</span><span style={{ color: '#6b778c' }}>-</span><span style={{ color: 'var(--team-b)' }}>{focus?.scoreB ?? 0}</span></div>
              </div>
              <TeamBlock match={match} side="B" align="right" />
            </div>
          </Fade>
          <Fade delay={0.1}><div style={{ fontSize: 24, color: 'var(--broadcast-muted)', letterSpacing: '0.16em' }}>SET PROGRESSION</div></Fade>
          {sets.length ? sets.slice(0, 5).map((s: any, i: number) => (
            <motion.div key={s.number || i} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: EASE, delay: 0.12 + i * 0.05 }} style={{ display: 'grid', gridTemplateColumns: '110px 1fr 110px', alignItems: 'center', gap: 12, padding: '8px 10px', background: Number(s.number) === Number(sNum) ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }}>
              <div style={{ fontSize: 40, fontWeight: 800, textAlign: 'right', color: 'var(--team-a)' }} className="tabular-score">{s.scoreA}</div>
              <div style={{ textAlign: 'center', fontSize: 22, color: '#9fb0c8', letterSpacing: '0.12em' }}>SET {s.number}{s.winner ? ` · ${s.winner} WON` : (s.number === current ? ' · IN PROGRESS' : '')}</div>
              <div style={{ fontSize: 40, fontWeight: 800, color: 'var(--team-b)' }} className="tabular-score">{s.scoreB}</div>
            </motion.div>
          )) : <Fade delay={0.12}><div style={{ fontSize: 28, color: 'var(--broadcast-muted)' }}>No completed set data available yet.</div></Fade>}
        </div>
        <div style={{ display: 'grid', gap: 8, alignContent: 'start', padding: 18, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }}>
          <div style={{ fontSize: 24, color: 'var(--broadcast-muted)', letterSpacing: '0.16em' }}>KEY STATS · SET {sNum}</div>
          {statRows.map(([label, av, bv, fmt], i) => (
            <motion.div key={label} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: EASE, delay: 0.1 + i * 0.05 }} style={{ display: 'grid', gridTemplateColumns: '90px 1fr 90px', alignItems: 'center', gap: 10, padding: '6px 0', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
              <div style={{ textAlign: 'right', fontSize: 34, fontWeight: 800, color: 'var(--team-a)' }} className="tabular-score">{fmt(av)}</div>
              <div style={{ textAlign: 'center', fontSize: 20, color: '#9fb0c8', letterSpacing: '0.12em', textTransform: 'uppercase' }}>{label}</div>
              <div style={{ fontSize: 34, fontWeight: 800, color: 'var(--team-b)' }} className="tabular-score">{fmt(bv)}</div>
            </motion.div>
          ))}
          {(topA.length > 0 || topB.length > 0) && (
            <div style={{ marginTop: 6, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, fontSize: 20, color: '#d6deea' }}>
              <div><div style={{ color: 'var(--broadcast-muted)', fontSize: 17, letterSpacing: '0.1em' }}>TOP SCORERS {asText(match?.teams?.A?.shortName) || 'A'}</div>{topA.map((p:any,i:number)=><div key={i}>{p.jerseyNumber!=null?`#${p.jerseyNumber} `:''}{p.name} <span style={{ color: 'var(--team-a)' }}>{p.points}</span></div>)}</div>
              <div><div style={{ color: 'var(--broadcast-muted)', fontSize: 17, letterSpacing: '0.1em' }}>TOP SCORERS {asText(match?.teams?.B?.shortName) || 'B'}</div>{topB.map((p:any,i:number)=><div key={i}>{p.jerseyNumber!=null?`#${p.jerseyNumber} `:''}{p.name} <span style={{ color: 'var(--team-b)' }}>{p.points}</span></div>)}</div>
            </div>
          )}
        </div>
      </div>
    </SceneShell>
  );
};

export const TopPerformersScene: React.FC<{ match: AnyMatch }> = ({ match }) => {
  const players = allPlayers(match);
  const cats = [
    { key: 'points', label: 'Points' },
    { key: 'kills', label: 'Kills' },
    { key: 'aces', label: 'Aces' },
    { key: 'blocks', label: 'Blocks' },
    { key: 'digs', label: 'Digs' },
  ] as const;
  const leaders = cats.map(c => ({ ...c, p: [...players].sort((a: any, b: any) => (b[c.key] - a[c.key]))[0] })).filter(x => x.p && (x.p[x.key] > 0 || x.key === 'points'));
  return (
    <SceneShell>
      <HeaderBand match={match} title="Top Performers" subtitle="Leaders by category" />
      <div style={{ flex: 1, padding: 28, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16, alignContent: 'start' }}>
        {leaders.length ? leaders.map((l, i) => (
          <Fade key={l.key} delay={0.06 + i * 0.05}>
            <div style={{ padding: 18, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', borderTop: `4px solid ${l.p.teamColor}` }}>
              <div style={{ fontSize: 24, color: 'var(--broadcast-muted)', letterSpacing: '0.14em', textTransform: 'uppercase' }}>{l.label}</div>
              <div style={{ fontSize: 72, fontWeight: 800, lineHeight: 1, margin: '6px 0' }} className="tabular-score">{l.p[l.key]}</div>
              <div style={{ fontSize: 40, fontWeight: 800 }}>{l.p.jersey != null ? `#${l.p.jersey} ` : ''}{l.p.name || 'Player'}</div>
              <div style={{ fontSize: 26, color: '#d6deea' }}>{l.p.teamName}</div>
            </div>
          </Fade>
        )) : <Fade delay={0.1}><div style={{ fontSize: 32, color: 'var(--broadcast-muted)' }}>No player performance data available yet.</div></Fade>}
      </div>
    </SceneShell>
  );
};

export const PlayerLeaderboardScene: React.FC<{ match: AnyMatch }> = ({ match }) => {
  const rows = [...allPlayers(match)].sort((a, b) => (b.points - a.points) || (b.kills - a.kills) || (b.aces - a.aces)).slice(0, 8);
  return (
    <SceneShell>
      <HeaderBand match={match} title="Player Performance Leaderboard" subtitle="Match contributions" />
      <div style={{ flex: 1, padding: 28 }}>
        <div style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '70px 1fr 120px 90px 90px 90px 90px', gap: 8, padding: '12px 16px', fontSize: 22, color: 'var(--broadcast-muted)', letterSpacing: '0.12em', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
            <div>#</div><div>PLAYER</div><div style={{ textAlign: 'right' }}>PTS</div><div style={{ textAlign: 'right' }}>K</div><div style={{ textAlign: 'right' }}>A</div><div style={{ textAlign: 'right' }}>B</div><div style={{ textAlign: 'right' }}>D</div>
          </div>
          {rows.length ? rows.map((p, i) => (
            <Fade key={`${p.side}-${p.id || p.jersey || p.name || i}`} delay={0.06 + i * 0.04}>
              <div style={{ display: 'grid', gridTemplateColumns: '70px 1fr 120px 90px 90px 90px 90px', gap: 8, padding: '12px 16px', alignItems: 'center', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                <div style={{ fontSize: 28, fontWeight: 800, color: p.teamColor }}>{i + 1}</div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 34, fontWeight: 800, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.jersey != null ? `#${p.jersey} ` : ''}{p.name || 'Player'}</div>
                  <div style={{ fontSize: 22, color: '#9fb0c8' }}>{p.teamName}{p.position ? ` · ${p.position}` : ''}</div>
                </div>
                <div style={{ textAlign: 'right', fontSize: 40, fontWeight: 800 }} className="tabular-score">{p.points}</div>
                <div style={{ textAlign: 'right', fontSize: 32, fontWeight: 700 }} className="tabular-score">{p.kills}</div>
                <div style={{ textAlign: 'right', fontSize: 32, fontWeight: 700 }} className="tabular-score">{p.aces}</div>
                <div style={{ textAlign: 'right', fontSize: 32, fontWeight: 700 }} className="tabular-score">{p.blocks}</div>
                <div style={{ textAlign: 'right', fontSize: 32, fontWeight: 700 }} className="tabular-score">{p.digs}</div>
              </div>
            </Fade>
          )) : <div style={{ padding: 18, fontSize: 30, color: 'var(--broadcast-muted)' }}>No player performance data available yet.</div>}
        </div>
      </div>
    </SceneShell>
  );
};

const SpotlightStat: React.FC<{ label: string; value: number; delay: number }> = ({ label, value, delay }) => {
  const v = useCountUp(Number(value));
  return (
    <Fade delay={delay}>
      <div style={{ padding: 18, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}>
        <div style={{ fontSize: 26, color: 'var(--broadcast-muted)', letterSpacing: '0.14em', textTransform: 'uppercase' }}>{label}</div>
        <div style={{ fontSize: 80, fontWeight: 800, lineHeight: 1 }} className="tabular-score">{v}</div>
      </div>
    </Fade>
  );
};

export const PlayerSpotlightTemplateScene: React.FC<{ match: AnyMatch; scene?: AnyScene; payload?: any }> = ({ match, scene, payload }) => {
  const resolved = resolveSpotlightPlayer(match, payload ?? scene?.payload ?? {});
  if (!resolved) return <SceneShell><HeaderBand match={match} title="Player Spotlight" /><div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Fade delay={0.1}><div style={{ fontSize: 34, color: 'var(--broadcast-muted)' }}>No player data available.</div></Fade></div></SceneShell>;
  const color = resolved.side === 'A' ? 'var(--team-a)' : 'var(--team-b)';
  const tcolor = resolved.side === 'A' ? 'var(--team-a-text)' : 'var(--team-b-text)';
  const candidates = [['Points', resolved.points], ['Kills', resolved.kills], ['Aces', resolved.aces], ['Blocks', resolved.blocks], ['Digs', resolved.digs]] as Array<[string, number]>;
  const positive = candidates.filter(([, v]) => Number(v) > 0);
  const statItems = (positive.length ? positive : candidates).slice(0, 5);
  return (
    <SceneShell>
      <HeaderBand match={match} title="Player Spotlight" subtitle={resolved.teamName || undefined} />
      <div style={{ flex: 1, padding: 28, display: 'grid', gridTemplateColumns: '520px 1fr', gap: 28 }}>
        <Fade delay={0.06}>
          <div style={{ height: '100%', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', padding: 24, display: 'flex', flexDirection: 'column', gap: 14 }}>
            {resolved.photo ? <img src={resolved.photo} alt="" loading="lazy" decoding="async" style={{ width: '100%', aspectRatio: '3/4', objectFit: 'cover', background: '#111827' }} /> : <div style={{ width: '100%', aspectRatio: '3/4', background: 'linear-gradient(180deg, rgba(255,255,255,0.06), rgba(255,255,255,0.02))', border: '1px solid rgba(255,255,255,0.08)' }} />}
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              {resolved.jersey != null ? <div style={{ minWidth: 64, height: 64, background: color, color: tcolor, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 40, fontWeight: 800 }} className="tabular-score">{resolved.jersey}</div> : null}
              <div>
                <div style={{ fontSize: 54, fontWeight: 800, lineHeight: 1 }}>{resolved.name || 'Player'}</div>
                {resolved.position ? <div style={{ fontSize: 30, color: 'var(--broadcast-muted)', textTransform: 'uppercase', letterSpacing: '0.1em' }}>{resolved.position}</div> : null}
              </div>
            </div>
          </div>
        </Fade>
        <div style={{ display: 'grid', alignContent: 'start', gap: 16 }}>
          <Fade delay={0.12}><div style={{ fontSize: 30, color: 'var(--broadcast-muted)', letterSpacing: '0.18em' }}>KEY PERFORMANCE</div></Fade>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
            {statItems.map(([k, v], i) => <SpotlightStat key={String(k)} label={String(k)} value={Number(v)} delay={0.16 + i * 0.05} />)}
          </div>
        </div>
      </div>
    </SceneShell>
  );
};

export const PlayerActionLowerThird: React.FC<{ match: AnyMatch; scene?: AnyScene; payload?: any }> = ({ match, scene, payload }) => {
  const p = payload ?? scene?.payload ?? {};
  const side = p.team === 'A' || p.team === 'B' ? p.team : (p.side === 'A' || p.side === 'B' ? p.side : null);
  const team = side ? match?.teams?.[side] : null;
  const name = asText(p.playerName) || asText(p.name) || 'Player';
  const jersey = p.jerseyNumber ?? p.jersey ?? null;
  const photo = asText(p.photoUrl || p.thumbUrl || p.photo);
  const action = String(p.action || p.label || 'POINT').toUpperCase();
  const actionLabel = ({ KILL: 'KILL', ACE: 'ACE', BLOCK: 'BLOCK', ATTACK_ERROR: 'OPP ERROR', POINT: 'POINT' } as any)[action] || action.replace(/_/g, ' ');
  const aScore = num(match?.teams?.A?.score);
  const bScore = num(match?.teams?.B?.score);
  const aSets = num(match?.teams?.A?.sets);
  const bSets = num(match?.teams?.B?.sets);
  const color = side === 'A' ? 'var(--team-a)' : side === 'B' ? 'var(--team-b)' : '#f59e0b';
  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', fontFamily: '"Barlow Condensed", Inter, sans-serif' }}>
      <motion.div initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 30 }} transition={{ duration: 0.28, ease: EASE }} style={{ position: 'absolute', left: 96, right: 96, bottom: 72, display: 'flex', justifyContent: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'stretch', background: 'rgba(8,12,20,0.94)', border: '1px solid rgba(255,255,255,0.12)', boxShadow: '0 12px 40px rgba(0,0,0,0.45)', minWidth: 760, maxWidth: 1320 }}>
          <div style={{ width: 10, background: color }} />
          {photo ? <img src={photo} alt="" style={{ width: 112, height: 112, objectFit: 'cover', background: '#111827' }} /> : <div style={{ width: 112, height: 112, background: 'rgba(255,255,255,0.06)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 42, fontWeight: 800, color }}>{jersey != null ? `#${jersey}` : '•'}</div>}
          <div style={{ padding: '14px 20px', display: 'flex', flexDirection: 'column', justifyContent: 'center', minWidth: 0, flex: 1 }}>
            <div style={{ fontSize: 24, color: '#9fb0c8', letterSpacing: '0.16em', textTransform: 'uppercase' }}>{asText(team?.shortName || team?.name) || side || ''} • {actionLabel}</div>
            <div style={{ fontSize: 52, fontWeight: 800, lineHeight: 1.05, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{jersey != null ? <span style={{ color }}>#{jersey} </span> : null}{name}</div>
          </div>
          <div style={{ padding: '14px 24px', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', borderLeft: '1px solid rgba(255,255,255,0.1)', minWidth: 220 }}>
            <div style={{ fontSize: 22, color: '#9fb0c8', letterSpacing: '0.14em' }}>MATCH</div>
            <div style={{ fontSize: 54, fontWeight: 800, lineHeight: 1 }} className="tabular-score"><span style={{ color: 'var(--team-a)' }}>{aScore}</span><span style={{ color: '#6b778c' }}>-</span><span style={{ color: 'var(--team-b)' }}>{bScore}</span></div>
            <div style={{ fontSize: 22, color: '#9fb0c8' }}>SETS {aSets}-{bSets}</div>
          </div>
        </div>
      </motion.div>
    </div>
  );
};

export const SubstitutionGraphic: React.FC<{ match: AnyMatch; scene?: AnyScene; payload?: any }> = ({ match, scene, payload }) => {
  const p = payload ?? scene?.payload ?? {};
  const side = p.team === 'A' || p.team === 'B' ? p.team : (p.side === 'A' || p.side === 'B' ? p.side : null);
  const team: any = side ? (match?.teams as any)?.[side] : null;
  const color = side === 'A' ? 'var(--team-a)' : side === 'B' ? 'var(--team-b)' : '#f59e0b';
  const items = Array.isArray(p.items) && p.items.length ? p.items : [{ out: p.out, in: p.in, playerOutId: p.playerOutId, playerInId: p.playerInId }];
  const resolveP = (ref: any, id?: string) => {
    if (ref && typeof ref === 'object') return ref;
    const pool = [...(team?.onCourt || team?.lineup || []), ...(team?.bench || [])];
    return pool.find((x: any) => String(x?.id || x?.playerId) === String(id || ref?.id || ref)) || ref || {};
  };
  const rows = items.slice(0, 2).map((it: any) => ({ out: resolveP(it.out, it.playerOutId), in: resolveP(it.in, it.playerInId) }));
  const subsUsed = p.subsUsed ?? team?.substitutionsUsed ?? team?.subsUsed ?? 0;
  const subsLimit = p.subsLimit ?? team?.substitutionsPerSet ?? team?.subsLimit ?? 6;
  const label = p.variant === 'libero' ? (p.direction === 'out' ? 'LIBERO OUT' : 'LIBERO IN') : 'SUBSTITUTION';
  const photo = (pl: any) => asText(pl?.photoUrl || pl?.thumbUrl || pl?.photo);
  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', fontFamily: '"Barlow Condensed", Inter, sans-serif' }}>
      <motion.div initial={{ opacity: 0, y: 50 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 30 }} transition={{ duration: 0.28, ease: EASE }} style={{ position: 'absolute', left: 80, right: 80, bottom: 64, display: 'flex', justifyContent: 'center' }}>
        <div style={{ minWidth: 980, maxWidth: 1400, background: 'rgba(8,12,20,0.95)', border: '1px solid rgba(255,255,255,0.12)', boxShadow: '0 12px 40px rgba(0,0,0,0.45)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 18px', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
            <div style={{ width: 8, height: 28, background: color }} />
            {team?.logoUrl ? <img src={team.logoUrl} alt="" style={{ width: 34, height: 34, objectFit: 'contain' }} /> : null}
            <div style={{ fontSize: 28, fontWeight: 800, letterSpacing: '0.08em' }}>{asText(team?.shortName || team?.name || side || '')}</div>
            <div style={{ fontSize: 22, color: '#9fb0c8', letterSpacing: '0.16em' }}>{label}</div>
            <div style={{ marginLeft: 'auto', fontSize: 24, color: '#9fb0c8' }}>Sub {subsUsed}/{subsLimit}</div>
          </div>
          <div style={{ display: 'grid', gap: 8, padding: 14 }}>
            {rows.map((r: any, i: number) => (
              <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr 80px 1fr', gap: 10, alignItems: 'stretch' }}>
                {[{ pl: r.out, dir: 'OUT', accent: '#ef4444', arrow: '▲' }, { pl: r.in, dir: 'IN', accent: '#22c55e', arrow: '▼' }].map((x: any, j: number) => (
                  <React.Fragment key={j}>
                    {j === 1 ? <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 34, color: '#9fb0c8' }}>→</div> : null}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', minWidth: 0 }}>
                      <div style={{ width: 8, alignSelf: 'stretch', background: x.accent }} />
                      {photo(x.pl) ? <img src={photo(x.pl) || undefined} alt="" style={{ width: 72, height: 72, objectFit: 'cover' }} /> : <div style={{ width: 72, height: 72, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 28, fontWeight: 800, color: '#9fb0c8', background: 'rgba(255,255,255,0.04)' }}>#{x.pl?.jerseyNumber ?? '-'}</div>}
                      <div style={{ minWidth: 0, padding: '8px 10px 8px 0' }}>
                        <div style={{ fontSize: 18, color: x.accent, fontWeight: 800, letterSpacing: '0.12em' }}>{x.dir}</div>
                        <div style={{ fontSize: 36, fontWeight: 800, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}><span style={{ color }}>#{x.pl?.jerseyNumber ?? '-'}</span> {asText(x.pl?.name) || 'Player'}</div>
                      </div>
                    </div>
                  </React.Fragment>
                ))}
              </div>
            ))}
          </div>
        </div>
      </motion.div>
    </div>
  );
};

function teamRoster(match: AnyMatch, side: 'A' | 'B') {
  const t = match?.teams?.[side] || {};
  const lineup = Array.isArray((t as any).onCourt) ? (t as any).onCourt : (Array.isArray(t.lineup) ? t.lineup : []);
  const bench = Array.isArray(t.bench) ? t.bench : [];
  const seen = new Set<string>();
  return [...lineup, ...bench].filter((p: any) => p && (p.id || p.name || p.jerseyNumber != null)).filter((p: any) => {
    const k = String(p.id || `${p.jerseyNumber}-${p.name}`);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export const MatchIntroTeams: React.FC<{ match: AnyMatch; scene?: AnyScene }> = ({ match }) => {
  const tA = match?.teams?.A || {}; const tB = match?.teams?.B || {};
  const when = asText(match?.scheduledAt || match?.match_date || match?.started_at);
  const court = asText(match?.court);
  const comp = [asText(match?.tournament), asText(match?.division)].filter(Boolean).join(' • ');
  const refs = Array.isArray((match as any)?.officials) ? (match as any).officials : [];
  const refLine = refs.map((r: any) => [r?.role, r?.name].filter(Boolean).join(': ')).filter(Boolean).join('  •  ');
  const ref1 = asText((match as any)?.referee1);
  const ref2 = asText((match as any)?.referee2);
  const fallbackRefLine = [ref1 ? `1st Referee: ${ref1}` : '', ref2 ? `2nd Referee: ${ref2}` : ''].filter(Boolean).join('  •  ');
  const officialsLine = refLine || fallbackRefLine;
  const side = (sideKey: 'A' | 'B', align: 'left' | 'right', delay: number) => {
    const t = sideKey === 'A' ? tA : tB;
    const color = sideKey === 'A' ? 'var(--team-a)' : 'var(--team-b)';
    const tcolor = sideKey === 'A' ? 'var(--team-a-text)' : 'var(--team-b-text)';
    const right = align === 'right';
    return (
      <Fade delay={delay}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18, alignItems: right ? 'flex-end' : 'flex-start', textAlign: right ? 'right' : 'left' }}>
          <TeamLogo src={asText(t.logoUrl)} name={asText(t.name) || sideKey} shortName={asText(t.shortName) || sideKey} color={color} textColor={tcolor} size={140} />
          <div style={{ fontSize: 72, fontWeight: 800, lineHeight: 0.95, textTransform: 'uppercase', maxWidth: 620 }}>{asText(t.name) || sideKey}</div>
          {asText(t.coachName) ? <div style={{ fontSize: 32, color: '#d6deea' }}><span style={{ color: 'var(--broadcast-muted)', letterSpacing: '0.12em' }}>COACH </span>{asText(t.coachName)}</div> : null}
        </div>
      </Fade>
    );
  };
  return (
    <SceneShell>
      <HeaderBand match={match} title="Match Introduction" subtitle={comp || null} />
      <div style={{ flex: 1, padding: 36, display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', gap: 28 }}>
        {side('A', 'left', 0.06)}
        <Fade delay={0.1}><div style={{ textAlign: 'center', padding: '24px 28px', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.1)' }}>
          <div style={{ fontSize: 84, fontWeight: 800, lineHeight: 1 }}>VS</div>
          {court ? <div style={{ fontSize: 28, color: '#d6deea', marginTop: 8 }}>{court}</div> : null}
          {when ? <div style={{ fontSize: 24, color: 'var(--broadcast-muted)', marginTop: 4 }}>{new Date(when).toLocaleString()}</div> : null}
        </div></Fade>
        {side('B', 'right', 0.14)}
      </div>
      {refLine ? <div style={{ padding: '10px 28px 18px', fontSize: 22, color: '#d6deea', letterSpacing: '0.06em', borderTop: '1px solid rgba(255,255,255,0.08)', background: 'rgba(0,0,0,0.18)' }}>OFFICIALS: {refLine}</div> : null}
      {officialsLine ? <div style={{ padding: '0 36px 24px', fontSize: 22, color: '#d6deea', textAlign: 'center' }}><span style={{ color: 'var(--broadcast-muted)', letterSpacing: '0.08em' }}>OFFICIALS </span>{officialsLine}</div> : null}
    </SceneShell>
  );
};

export const TeamSquadProfiles: React.FC<{ match: AnyMatch; scene?: AnyScene; payload?: any }> = ({ match, scene, payload }) => {
  const p = payload || scene?.payload || {};
  const side = (p.team === 'B' ? 'B' : 'A') as 'A' | 'B';
  const team = match?.teams?.[side] || {};
  const roster = teamRoster(match, side);
  const pageSize = Math.max(1, Math.min(3, Number(p.pageSize) || 3));
  const requestedPage = Math.max(0, Number(p.page) || 0);
  const totalPages = Math.max(1, Math.ceil(roster.length / pageSize));
  const [autoPage, setAutoPage] = React.useState(0);
  React.useEffect(() => { setAutoPage(0); }, [side, roster.length, requestedPage]);
  React.useEffect(() => {
    if (p.page != null) return; // explicit page: don't auto-cycle
    if (totalPages <= 1) return;
    const t = window.setInterval(() => setAutoPage((n) => (n + 1) % totalPages), 5000);
    return () => window.clearInterval(t);
  }, [p.page, totalPages, side, roster.length]);
  const page = p.page != null ? Math.min(requestedPage, totalPages - 1) : (autoPage % totalPages);
  const safePage = Math.min(page, totalPages - 1);
  const slice = roster.slice(safePage * pageSize, safePage * pageSize + pageSize);
  const color = side === 'A' ? 'var(--team-a)' : 'var(--team-b)';
  const tcolor = side === 'A' ? 'var(--team-a-text)' : 'var(--team-b-text)';
  const badgeAccent = readablePlateAccent(asText(team.primaryColor) || (side === 'A' ? '#38bdf8' : '#c084fc'));
  return (
    <SceneShell>
      <HeaderBand match={match} title={`${asText(team.shortName) || asText(team.name) || side} Squad`} subtitle={`Page ${safePage + 1} / ${totalPages}`} />
      <div style={{ flex: 1, padding: 28, display: 'grid', gridTemplateColumns: `repeat(${Math.max(1, slice.length)}, 1fr)`, gap: 20 }}>
        {slice.map((pl: any, i: number) => (
          <Fade key={pl.id || i} delay={0.06 + i * 0.08}>
            <div style={{ height: '100%', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
              <FallbackAvatar photo={asText(pl.thumbUrl || pl.photoUrl)} name={asText(pl.name)} size={360} style={{ width: '100%', height: 420, fontSize: 96 }} color="rgba(255,255,255,0.06)" />
              <div style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 10, flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <PlayerPortrait player={pl} size={64} ringColor={color} ringWidth={3} accent={badgeAccent} />
                  <NamePlate player={pl} accent={badgeAccent} shape="slanted" width={320} showPosition nameMode="full" />
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', fontSize: 22, color: '#d6deea' }}>
                  {pl.isCaptain ? <span style={{ padding: '2px 8px', border: '1px solid rgba(255,209,102,0.5)', color: '#ffd166' }}>CAPTAIN</span> : null}
                  {pl.isLibero ? <span style={{ padding: '2px 8px', border: '1px solid rgba(96,165,250,0.5)', color: '#93c5fd' }}>LIBERO</span> : null}
                  {pl.heightCm ? <span>{pl.heightCm} cm</span> : null}
                  {pl.dateOfBirth ? (() => { const d = new Date(pl.dateOfBirth); if (Number.isNaN(d.getTime())) return null; const now = new Date(); let age = now.getFullYear() - d.getFullYear(); const m = now.getMonth() - d.getMonth(); if (m < 0 || (m === 0 && now.getDate() < d.getDate())) age--; return age >= 0 ? <span>{age} yrs</span> : null; })() : null}
                </div>
              </div>
            </div>
          </Fade>
        ))}
        {!slice.length ? <div style={{ fontSize: 34, color: 'var(--broadcast-muted)' }}>No roster data available.</div> : null}
      </div>
    </SceneShell>
  );
};

export const TeamRosterGrid: React.FC<{ match: AnyMatch; scene?: AnyScene; payload?: any }> = ({ match, scene, payload }) => {
  const p = payload || scene?.payload || {};
  const side = (p.team === 'B' ? 'B' : 'A') as 'A' | 'B';
  const team = match?.teams?.[side] || {};
  const roster = teamRoster(match, side);
  const color = side === 'A' ? 'var(--team-a)' : 'var(--team-b)';
  const tcolor = side === 'A' ? 'var(--team-a-text)' : 'var(--team-b-text)';
  const badgeAccent = readablePlateAccent(asText(team.primaryColor) || (side === 'A' ? '#38bdf8' : '#c084fc'));
  return (
    <SceneShell>
      <HeaderBand match={match} title={`${asText(team.shortName) || asText(team.name) || side} Roster`} subtitle={asText(team.coachName) ? `Coach: ${asText(team.coachName)}` : null} />
      <div style={{ flex: 1, padding: 24, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, alignContent: 'start' }}>
        {roster.map((pl: any, i: number) => (
          <Fade key={pl.id || i} delay={0.03 + i * 0.02}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 10px', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}>
              <PlayerPortrait player={pl} size={52} ringColor={color} ringWidth={2} accent={badgeAccent} />
              <SlantedPlate
                shape="slanted"
                style={{ background: STARTING_SIX_COLORS.plate, minWidth: 58, padding: '4px 10px', boxShadow: '0 6px 14px rgba(0,0,0,0.28)' }}
              >
                <div style={{ color: badgeAccent, fontSize: 28, fontWeight: 900, fontStyle: 'italic', lineHeight: 1, textAlign: 'center', fontVariantNumeric: 'tabular-nums' }}>{formatJersey(pl.jerseyNumber)}</div>
              </SlantedPlate>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: 30, fontWeight: 800, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{asText(pl.name) || 'Player'}</div>
                <div style={{ fontSize: 20, color: 'var(--broadcast-muted)', textTransform: 'uppercase' }}>{[asText(pl.position), pl.isCaptain ? 'Captain' : null, pl.isLibero ? 'Libero' : null, pl.dateOfBirth ? (() => { const d=new Date(pl.dateOfBirth); if(Number.isNaN(d.getTime())) return null; const now=new Date(); let age=now.getFullYear()-d.getFullYear(); const mo=now.getMonth()-d.getMonth(); if(mo<0||(mo===0&&now.getDate()<d.getDate())) age--; return age>=0?`${age} yrs`:null; })() : null].filter(Boolean).join(' · ')}</div>
              </div>
            </div>
          </Fade>
        ))}
        {!roster.length ? <div style={{ fontSize: 30, color: 'var(--broadcast-muted)' }}>No roster data available.</div> : null}
      </div>
    </SceneShell>
  );
};


export const StartingSixCourtBoth: React.FC<{ match: AnyMatch; scene?: AnyScene; payload?: any }> = ({ match, scene, payload }) => {
  const p = { ...(scene?.payload || {}), ...(payload || {}) };
  const setNumber = Math.max(1, Number(p.setNumber) || Number(match?.current_set) || 1);
  const build = (side: 'A'|'B') => {
    const team = (match as any)?.teams?.[side] || {};
    const resolved = (p as any)?.resolvedLineups?.[side === 'A' ? 'home' : 'away'];
    const slots = startingSixLineup(team, setNumber);
    const byPos = new Map<number, any>();
    for (const s of slots) byPos.set(Number((s as any).pos ?? (s as any).position), s.player || null);
    // Prefer server-resolved lineup when present
    if (resolved?.starters && Array.isArray(resolved.starters)) {
      for (const s of resolved.starters) {
        const pos = Number(s.position);
        const rp = s.player || null;
        if (rp) byPos.set(pos, { ...rp, name: rp.name, jerseyNumber: rp.jerseyNumber, photoUrl: rp.photoUrl || rp.thumbUrl });
      }
    }
    const ordered = [4,3,2,5,6,1].map((pos) => ({ position: pos, player: byPos.get(pos) || null }));
    const filled = ordered.filter(s => s.player && (asText(s.player?.name) || s.player?.jerseyNumber != null || s.player?.id || s.player?.playerId)).length;
    const name = asText(resolved?.name) || asText(team.name) || asText(team.shortName) || side;
    const logo = asText(resolved?.logoUrl) || asText(team.logoUrl);
    const color = asText(resolved?.primaryColor) || asText(team.primaryColor) || (side==='A' ? '#38bdf8' : '#c084fc');
    return { side, team, slots: ordered, filled, name, short: asText(resolved?.shortName) || asText(team.shortName) || name, logo, color };
  };
  const A = build('A');
  const B = build('B');
  const title = [asText((match as any)?.tournament), asText((match as any)?.division)].filter(Boolean).join(' · ');
  const missing = [
    ...(A.filled < 6 ? [`${A.name} starting six not set for Set ${setNumber}` ] : []),
    ...(B.filled < 6 ? [`${B.name} starting six not set for Set ${setNumber}` ] : []),
  ];

  const PlayerNode = ({ pl, color }: { pl: any; color: string }) => {
    const name = asText(pl?.name) || asText(pl?.displayName);
    const jersey = pl?.jerseyNumber ?? pl?.number ?? null;
    const photo = asText(pl?.photoUrl || pl?.thumbUrl || pl?.imageUrl);
    const pos = asText(pl?.position);
    const captain = !!pl?.isCaptain;
    const libero = !!pl?.isLibero;
    const surname = name ? (name.split(/\s+/).filter(Boolean).slice(-1)[0] || name) : '';
    const missingSlot = !name && jersey == null;
    return (
      <div style={{ display:'flex', flexDirection:'column', alignItems:'center', gap:6, transform:'translate(-50%,-50%)', width:170 }}>
        <div style={{ width:76, height:76, borderRadius:999, border:`3px solid ${missingSlot ? 'rgba(255,255,255,0.35)' : color}`, background: missingSlot ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.10)', overflow:'hidden', display:'flex', alignItems:'center', justifyContent:'center', boxShadow:'0 8px 24px rgba(0,0,0,0.35)', position:'relative' }}>
          {photo ? <img src={photo} alt={name || ''} style={{ width:'100%', height:'100%', objectFit:'cover' }} onError={(e:any)=>{ e.currentTarget.style.display='none'; }} /> : <span style={{ fontSize:28, fontWeight:800, color:'#fff' }}>{jersey ?? (missingSlot ? '?' : '-')}</span>}
          {jersey != null ? <div style={{ position:'absolute', right:-6, bottom:-6, minWidth:28, height:28, borderRadius:999, background:color, color:'#081018', fontSize:16, fontWeight:900, display:'flex', alignItems:'center', justifyContent:'center', border:'2px solid #081018', padding:'0 5px' }}>{jersey}</div> : null}
        </div>
        <div style={{ background:'rgba(8,12,20,0.90)', border:`1px solid ${missingSlot ? 'rgba(255,255,255,0.18)' : color}`, padding:'5px 10px', minWidth:118, maxWidth:170, textAlign:'center' }}>
          <div style={{ fontSize:13, color: missingSlot ? '#fca5a5' : '#cbd5e1', lineHeight:1.1, whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{missingSlot ? 'Missing' : [pos, captain ? 'C' : null, libero ? 'L' : null].filter(Boolean).join(' · ') || '\u2014'}</div>
          <div style={{ fontSize:20, fontWeight:800, lineHeight:1.15, whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis', color: missingSlot ? '#fecaca' : '#fff' }}>{missingSlot ? 'No player set' : (surname || name || 'Player')}</div>
        </div>
      </div>
    );
  };

  const renderSide = (S:any) => S.slots.map((slot:any) => {
    const xy = getBothTeamsCourtPoint(S.side, slot.position);
    return <div key={`${S.side}-${slot.position}` } style={{ position:'absolute', left:`${xy.x}%`, top:`${xy.y}%` }}><PlayerNode pl={slot.player} color={S.color} /></div>;
  });

  return (
    <SceneShell>
      <HeaderBand match={match} title="Starting Lineups" subtitle={`Set ${setNumber}${title ? ' · ' + title : ''}`} />
      <div style={{ flex:1, minHeight:0, padding:'16px 24px 20px', display:'grid', gridTemplateColumns:'1fr', gap:10 }}>
        {missing.length ? <div style={{ background:'rgba(127,29,29,0.45)', border:'1px solid rgba(248,113,113,0.45)', color:'#fecaca', padding:'8px 12px', fontSize:20, fontWeight:700 }}>{missing.join(' | ')}</div> : null}
        <div style={{ position:'relative', flex:1, minHeight:0, border:'2px solid rgba(255,255,255,0.25)', background:'linear-gradient(90deg, rgba(56,189,248,0.10), rgba(15,23,42,0.16) 48%, rgba(15,23,42,0.16) 52%, rgba(192,132,252,0.10))', overflow:'hidden' }}>
          <div style={{ position:'absolute', top:0, bottom:0, left:'50%', width:4, transform:'translateX(-50%)', background:'rgba(255,255,255,0.85)', boxShadow:'0 0 12px rgba(255,255,255,0.35)' }} />
          <div style={{ position:'absolute', top:'8%', bottom:'8%', left:'33%', width:2, background:'rgba(255,255,255,0.28)' }} />
          <div style={{ position:'absolute', top:'8%', bottom:'8%', left:'67%', width:2, background:'rgba(255,255,255,0.28)' }} />
          <div style={{ position:'absolute', left:'4%', right:'4%', top:'8%', bottom:'8%', border:'2px solid rgba(255,255,255,0.28)' }} />
          <div style={{ position:'absolute', top:12, left:16, display:'flex', alignItems:'center', gap:10, background:'rgba(0,0,0,0.35)', padding:'8px 12px', border:'1px solid rgba(255,255,255,0.12)' }}>
            {A.logo ? <img src={A.logo} alt="" style={{ width:36, height:36, objectFit:'contain' }} /> : <div style={{ width:36, height:36, borderRadius:6, background:A.color }} />}
            <div style={{ minWidth:0 }}>
              <div style={{ fontSize:30, fontWeight:800, color:A.color, lineHeight:1 }}>{A.name}</div>
              <div style={{ fontSize:14, color:'#cbd5e1', letterSpacing:'0.08em' }}>HOME</div>
            </div>
          </div>
          <div style={{ position:'absolute', top:12, right:16, display:'flex', alignItems:'center', gap:10, background:'rgba(0,0,0,0.35)', padding:'8px 12px', border:'1px solid rgba(255,255,255,0.12)' }}>
            <div style={{ minWidth:0, textAlign:'right' }}>
              <div style={{ fontSize:30, fontWeight:800, color:B.color, lineHeight:1 }}>{B.name}</div>
              <div style={{ fontSize:14, color:'#cbd5e1', letterSpacing:'0.08em' }}>AWAY</div>
            </div>
            {B.logo ? <img src={B.logo} alt="" style={{ width:36, height:36, objectFit:'contain' }} /> : <div style={{ width:36, height:36, borderRadius:6, background:B.color }} />}
          </div>
          {renderSide(A)}
          {renderSide(B)}
        </div>
      </div>
    </SceneShell>
  );
};

export const StartingSixCourt: React.FC<{ match: AnyMatch; scene?: AnyScene; payload?: any }> = ({ match, scene, payload }) => {
  const p = { ...(scene?.payload || {}), ...(payload || {}) };
  const sideRaw = String(p.side || p.team || 'A').toUpperCase();
  const side = (sideRaw === 'B' || sideRaw === 'AWAY' ? 'B' : 'A') as 'A' | 'B';
  const team = match?.teams?.[side] || {};
  const setNumber = Math.max(1, Number(p.setNumber) || Number(match?.current_set) || 1);
  const courtStyle = asCourtStyle(p.courtStyle);
  const plateShape = asPlateShape(p.plateShape);
  const accentSource = asAccentSource(p.accentSource);
  const reducedMotion = useReducedMotion();

  const customAccent = asText(p.accentColor);
  const teamHex = asText(team.primaryColor) || (side === 'A' ? '#38bdf8' : '#c084fc');
  const accentHex = customAccent && /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(customAccent)
    ? customAccent
    : accentSource === 'theme' ? STARTING_SIX_COLORS.themeAccent : teamHex;
  const accent = accentHex;
  const plateAccent = readablePlateAccent(accentHex, 4.5);
  const headerAccent = readableAccentOnDark(accentHex, 4.5);

  const slots = useMemo(() => startingSixLineup(team, setNumber), [team, setNumber]);
  const filledCount = slots.filter((s) => s?.player && ((s.player as any).name || (s.player as any).jerseyNumber != null || (s.player as any).id || (s.player as any).playerId)).length;
  const roster = useMemo(() => teamRoster(match, side), [match, side]);
  const liberos = useMemo(() => {
    if (p.showLibero === false) return [];
    const onCourt = new Set(slots.map((slot) => slot.player?.id).filter(Boolean));
    const limit = Math.max(1, Math.min(2, Number(p.liberoCount) || 2));
    return roster.filter((pl: any) => pl?.isLibero && !onCourt.has(pl?.id)).slice(0, limit);
  }, [p.showLibero, p.liberoCount, roster, slots]);

  const coachName = asText(team.coachName);
  const assistantName = asText(team.assistantCoachName);
  const assistantPhoto = asText((team as any).assistantCoachPhotoUrl);
  const showCoach = p.showCoach !== false && !!coachName;
  const showAssistant = p.showAssistantCoach !== false && !!assistantName;
  const competitionLogo = asText((match as any)?.competitionLogoUrl);
  const tournament = asText((match as any)?.tournament) || asText((match as any)?.competitionName);
  const showCompetition = p.showCompetitionLogo !== false && !!(competitionLogo || tournament);
  const showPosition = p.showPositionTags !== false;

  // Preload portraits/logos before the graphic is taken to air.
  useEffect(() => {
    if (typeof Image === 'undefined') return;
    const urls = new Set<string>();
    slots.forEach((slot) => {
      const photo = asText(slot.player?.photoUrl) || asText(slot.player?.thumbUrl);
      if (photo) urls.add(photo);
    });
    [team.logoUrl, team.coachPhotoUrl, assistantPhoto, competitionLogo].forEach((url) => {
      const value = asText(url);
      if (value) urls.add(value);
    });
    liberos.forEach((pl: any) => {
      const photo = asText(pl?.photoUrl) || asText(pl?.thumbUrl);
      if (photo) urls.add(photo);
    });
    urls.forEach((url) => { const img = new Image(); img.src = url; });
  }, [slots, team.logoUrl, team.coachPhotoUrl, assistantPhoto, competitionLogo, liberos]);

  const motionConfig = p.motion || {};
  const animate = motionConfig.enabled !== false && !reducedMotion;
  const headerDuration = animate ? Math.max(0, Number(motionConfig.headerMs ?? 620) / 1000) : 0;
  const courtDuration = animate ? Math.max(0, Number(motionConfig.courtMs ?? 700) / 1000) : 0;
  const playerStagger = animate ? Math.max(0, Number(motionConfig.staggerMs ?? 90) / 1000) : 0;
  const playerDuration = animate ? Math.max(0, Number(motionConfig.playerMs ?? 620) / 1000) : 0;
  const cardDuration = animate ? Math.max(0, Number(motionConfig.cardMs ?? 520) / 1000) : 0;
  const playerStart = animate ? 0.18 : 0;
  const cardStart = animate ? 0.42 : 0;

  const teamName = asText(team.name) || asText(team.shortName) || (side === 'A' ? 'TEAM A' : 'TEAM B');

  return (
    <div
      data-testid="starting-six-court"
      data-team={side}
      data-set={setNumber}
      style={{
        position: 'absolute',
        inset: 0,
        overflow: 'hidden',
        background: STARTING_SIX_COLORS.background,
        color: STARTING_SIX_COLORS.text,
        fontFamily: '"Barlow Condensed", Inter, sans-serif',
      }}
    >
      <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(1100px 760px at 48% 46%, ${colorWithAlpha(accentHex, 0.22)}, transparent 68%), radial-gradient(720px 500px at 84% 16%, ${colorWithAlpha(accentHex, 0.10)}, transparent 70%), linear-gradient(155deg, #05070c 0%, #0a0f18 55%, #05070c 100%)` }} />
      <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(ellipse at 50% 50%, transparent 58%, rgba(0,0,0,0.52) 100%)' }} />

      <motion.div
        initial={animate ? { opacity: 0, x: -140 } : { opacity: 1, x: 0 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: headerDuration, ease: EASE }}
        style={{ position: 'absolute', left: 96, top: 56, display: 'flex', alignItems: 'center', gap: 22, maxWidth: 1200 }}
      >
        <TeamLogoPlate team={team} shape={plateShape} size={88} accent={accent} />
        <div style={{ width: 6, height: 94, background: accent, boxShadow: `0 0 22px ${colorWithAlpha(accentHex, 0.55)}` }} />
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 76, fontWeight: 900, fontStyle: 'italic', textTransform: 'uppercase', lineHeight: 0.86, letterSpacing: '-0.015em', textShadow: '0 10px 26px rgba(0,0,0,0.55)' }}>Starting Six</div>
          <div style={{ marginTop: 12, fontSize: 24, fontWeight: 700, letterSpacing: '0.32em', textTransform: 'uppercase', color: headerAccent, maxWidth: 720, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{teamName}</div>
        </div>
        {p.showSetChip !== false ? (
          <SlantedPlate
            shape={plateShape}
            style={{ marginLeft: 26, background: 'rgba(255,255,255,0.08)', border: `1px solid ${colorWithAlpha(accentHex, 0.42)}`, padding: '8px 18px' }}
          >
            <div style={{ fontSize: 14, letterSpacing: '0.28em', color: headerAccent, fontWeight: 700, lineHeight: 1 }}>SET</div>
            <div style={{ fontSize: 42, fontWeight: 900, fontStyle: 'italic', lineHeight: 0.95, fontVariantNumeric: 'tabular-nums' }}>{setNumber}</div>
          </SlantedPlate>
        ) : null}
      </motion.div>

      <motion.div
        initial={animate ? { opacity: 0, scale: 0.965 } : { opacity: 1, scale: 1 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: courtDuration, delay: animate ? 0.08 : 0, ease: EASE }}
        style={{ position: 'absolute', left: 92, top: 248, width: 1148, height: 700, transformOrigin: 'center' }}
      >
        <WoodCourt variant={courtStyle} accent={accent}>
          {slots.map((slot) => {
            const player = slot.player;
            const point = slotPoint(slot.pos);
            const order = Math.max(0, STARTING_SIX_ENTER_ORDER.indexOf(slot.pos));
            const delay = playerStart + order * playerStagger;
            const position = asText(player?.position);
            return (
              <div
                key={slot.pos}
                data-pos={`P${slot.pos}`}
                style={{ position: 'absolute', left: `${point.left}%`, top: `${point.top}%`, transform: 'translate(-50%, -50%)', width: 278, display: 'flex', flexDirection: 'column', alignItems: 'center' }}
              >
                <motion.div
                  initial={animate ? { opacity: 0, scale: 0.55 } : { opacity: 1, scale: 1 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={animate ? { type: 'spring', stiffness: 250, damping: 19, delay } : { duration: 0 }}
                  style={{ zIndex: 1 }}
                >
                  <PlayerPortrait
                    player={player || { name: `P${slot.pos}` }}
                    size={128}
                    ringColor={STARTING_SIX_COLORS.ring}
                    ringWidth={4}
                    accent={plateAccent}
                  />
                </motion.div>
                <motion.div
                  initial={animate ? { opacity: 0, x: -52 } : { opacity: 1, x: 0 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: playerDuration, delay: animate ? delay + 0.1 : 0, ease: EASE }}
                  style={{ marginTop: -16, zIndex: 2 }}
                >
                  <NamePlate
                    player={player}
                    pos={slot.pos}
                    position={position}
                    accent={plateAccent}
                    shape={plateShape}
                    showPosition={showPosition}
                  />
                </motion.div>
              </div>
            );
          })}
        </WoodCourt>
      </motion.div>

      <motion.div
        initial={animate ? { opacity: 0, x: 130 } : { opacity: 1, x: 0 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: cardDuration, delay: cardStart, ease: EASE }}
        style={{ position: 'absolute', right: 96, top: 250, width: 532, display: 'flex', flexDirection: 'column', gap: 16 }}
      >
        {showCoach ? <CoachCard name={coachName} photo={asText(team.coachPhotoUrl)} accent={accent} /> : null}
        {showAssistant ? <CoachCard name={assistantName} photo={assistantPhoto} accent={accent} label="Assistant Coach" compact /> : null}
        {liberos.length ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ fontSize: 13, letterSpacing: '0.24em', color: headerAccent, fontWeight: 700 }}>LIBERO{liberos.length > 1 ? 'S' : ''}</div>
            {liberos.map((pl: any, i: number) => <LiberoCard key={pl?.id || i} player={pl} accent={accent} />)}
          </div>
        ) : null}
      </motion.div>

      {showCompetition ? (
        <motion.div
          initial={animate ? { opacity: 0, y: 24 } : { opacity: 1, y: 0 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: cardDuration, delay: animate ? cardStart + 0.12 : 0, ease: EASE }}
          style={{ position: 'absolute', right: 96, bottom: 54, display: 'flex', alignItems: 'center', gap: 16, maxWidth: 560 }}
        >
          {competitionLogo ? (
            <div style={{ height: 84, minWidth: 140, display: 'flex', alignItems: 'center', justifyContent: 'flex-end' }}>
              <img src={competitionLogo} alt={tournament || ''} loading="eager" decoding="async" style={{ maxHeight: 84, maxWidth: 360, objectFit: 'contain' }} />
            </div>
          ) : tournament ? (
            <div style={{ textAlign: 'right', minWidth: 0 }}>
              <div style={{ fontSize: 12, letterSpacing: '0.24em', color: STARTING_SIX_COLORS.muted, fontWeight: 700 }}>COMPETITION</div>
              <div
                title={tournament}
                style={{
                  fontSize: 22,
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                  lineHeight: 1.12,
                  maxWidth: 340,
                  display: '-webkit-box',
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: 'vertical',
                  overflow: 'hidden',
                }}
              >{tournament}</div>
            </div>
          ) : null}
        </motion.div>
      ) : null}
      {filledCount < 6 ? (
        <div style={{ position: 'absolute', left: 96, bottom: 24, zIndex: 30, background: 'rgba(180,83,9,0.94)', color: '#fff', padding: '10px 16px', fontSize: 22, fontWeight: 800, letterSpacing: '0.02em', borderRadius: 4 }}>
          Starting six not fully set for Set {setNumber} ({filledCount}/6). Set lineup in Match Setup.
        </div>
      ) : null}
    </div>
  );
};

export const LeaderboardGraphic: React.FC<{ match: AnyMatch; scene?: AnyScene; payload?: any }> = ({ match, scene, payload }) => {
  const p = payload || scene?.payload || {};
  const competitionId = p.competitionId || (match as any)?.competitionId;
  const [data, setData] = useState<any>(null);
  const [theme, setTheme] = useState(() => sanitizeLeaderboardThemeConfig(p.leaderboardTheme || p.themeConfig || undefined));
  useEffect(() => { setTheme(sanitizeLeaderboardThemeConfig(p.leaderboardTheme || p.themeConfig || undefined)); }, [JSON.stringify(p.leaderboardTheme || p.themeConfig || null)]);
  useEffect(() => {
    if (p.leaderboardTheme || p.themeConfig) return;
    if (p.themeId) {
      let alive = true;
      fetch('/api/v1/public/leaderboards/themes/' + encodeURIComponent(p.themeId)).then(r=>r.json()).then(r=>{ if(alive && r?.data?.config) setTheme(sanitizeLeaderboardThemeConfig(r.data.config)); }).catch(()=>{});
      return () => { alive = false; };
    }
    if (competitionId) {
      let alive = true;
      fetch('/api/v1/public/leaderboards/themes/resolve?competitionId=' + encodeURIComponent(competitionId)).then(r=>r.json()).then(r=>{ if(alive && r?.data?.config) setTheme(sanitizeLeaderboardThemeConfig(r.data.config)); }).catch(()=>{});
      return () => { alive = false; };
    }
  }, [p.themeId, p.leaderboardTheme, p.themeConfig, competitionId]);
  useEffect(() => {
    if (p.resolvedStandings) { setData(p.resolvedStandings); return; }
    if (!competitionId) return;
    let alive = true;
    fetch('/api/v1/public/competitions/' + encodeURIComponent(competitionId) + '/standings?division=' + encodeURIComponent(p.division || '')).then(r => r.json()).then(r => { if (alive) setData(r.data); }).catch(() => {});
    return () => { alive = false; };
  }, [competitionId, p.division, JSON.stringify(p.resolvedStandings || null)]);
  const allRows = data?.rows || [];
  const cfgCols = (theme.columns?.length ? theme.columns : ['played','won','lost','matchPoints']).slice(0, 8);
  const fitAll = p.fitAll ?? theme.layout.fitAll;
  const limit = fitAll ? Math.min(20, allRows.length || 20) : Math.max(4, Math.min(20, p.limit || theme.layout.rowsPerPage || 10));
  const rows = allRows.slice(0, limit);
  const rowH = theme.layout.rowHeight || 56;
  const gap = 8;
  const available = 820;
  const needed = rows.length * rowH + Math.max(0, rows.length - 1) * gap;
  const fitScale = fitAll ? Math.max(0.35, Math.min(1, available / Math.max(1, needed))) : 1;
  const colLabels: any = { played:'P', won:'W', lost:'L', setsFor:'SF', setsAgainst:'SA', setRatio:'SR', pointsFor:'PF', pointsAgainst:'PA', pointRatio:'PR', matchPoints:'Pts', form:'Form' };
  const val = (r: any, k: string) => k === 'setRatio' ? (r.setRatio ?? 0).toFixed(2) : k === 'pointRatio' ? (r.pointRatio ?? 0).toFixed(2) : k === 'form' ? (r.form || []).slice(-5).join('') : (r[k] ?? '-');
  const nameFor = (r: any) => theme.names.mode === 'short' ? (r.shortName || r.teamName) : theme.names.mode === 'code' ? (r.shortName || r.teamName || '').slice(0,3).toUpperCase() : r.teamName;
  const zoneFor = (rank: number) => theme.zones.find(z => rank <= z.toRank);
  const logoRadius = theme.logos.shape === 'circle' ? '999px' : theme.logos.shape === 'square' ? '4px' : '10px';
  const gridCols = `56px ${theme.logos.show ? `${theme.logos.size}px ` : ''}1fr ${cfgCols.map(k => k === 'form' ? '100px' : '72px').join(' ')}`;
  const title = p.title || theme.layout.title || 'LEADERBOARD';
  const subtitle = p.subtitle ?? theme.layout.subtitle ?? (data?.competitionName ? data.competitionName + (p.division ? ' • ' + p.division : '') : null);
  return (
    <div style={{ width: 1920, height: 1080, background: theme.layout.backgroundMode === 'transparent' ? 'transparent' : theme.colors.background, color: theme.colors.text, fontFamily: theme.typography.fontFamily, position: 'relative', overflow: 'hidden' }}>
      {theme.layout.backgroundMode === 'image' && theme.layout.backgroundImage && <img src={theme.layout.backgroundImage} alt="" style={{ position:'absolute', inset:0, width:'100%', height:'100%', objectFit:'cover', opacity:0.35 }} />}
      <div style={{ position:'relative', zIndex:1, height:'100%', display:'flex', flexDirection:'column', padding: theme.layout.safeArea ? 48 : 24 }}>
        {theme.layout.showTitle && <div style={{ display:'flex', justifyContent:'space-between', alignItems:'end', marginBottom: 20 }}>
          <div>
            <div style={{ fontSize: theme.typography.titleSize, fontWeight: 800, textTransform: theme.typography.uppercase ? 'uppercase' : 'none', letterSpacing: theme.typography.uppercase ? 2 : 0 }}>{title}</div>
            {theme.layout.showSubtitle && subtitle && <div style={{ fontSize: Math.max(20, theme.typography.titleSize * 0.45), color: theme.colors.mutedText, marginTop: 4 }}>{subtitle}</div>}
          </div>
          {theme.layout.sponsorText && <div style={{ fontSize: 22, color: theme.colors.mutedText }}>{theme.layout.sponsorText}</div>}
        </div>}
        <div style={{ display:'grid', gridTemplateColumns: gridCols, gap: 12, padding: '10px 16px', background: theme.colors.headerBg, fontSize: theme.typography.headerSize, fontWeight: 700, color: theme.colors.mutedText, textTransform: 'uppercase' }}>
          <div>#</div>{theme.logos.show && <div></div>}<div>Team</div>{cfgCols.map(c => <div key={c} style={{ textAlign: c==='form' ? 'left' : 'right' }}>{colLabels[c] || c}</div>)}
        </div>
        <div style={{ flex:1, overflow:'hidden', marginTop: 8 }}>
          <div style={{ display:'grid', gap, alignContent:'start', transform:`scale(${fitScale})`, transformOrigin:'top left', width:`${100/fitScale}%` }}>
            {rows.map((r: any, i: number) => {
              const zone = zoneFor(r.rank);
              const bg = zone?.color || (r.rank === 1 ? theme.colors.leaderHighlight : (i % 2 ? theme.colors.rowAltBg : theme.colors.rowBg));
              return (
                <Fade key={r.teamId || i} delay={theme.animation.enabled ? Math.min(0.6, i * (theme.animation.staggerMs/1000)) : 0}>
                  <div style={{ display:'grid', gridTemplateColumns: gridCols, gap: 12, alignItems:'center', minHeight: rowH, padding: '8px 16px', background: bg, borderLeft: zone ? `4px solid ${theme.colors.accent}` : '4px solid transparent', fontSize: theme.typography.rowSize }}>
                    <div style={{ fontWeight: 800, color: theme.colors.accent }}>{r.rank}</div>
                    {theme.logos.show && <div style={{ width: theme.logos.size, height: theme.logos.size, borderRadius: logoRadius, overflow:'hidden', background:'rgba(255,255,255,0.08)' }}>{r.teamLogoUrl ? <img src={r.teamLogoUrl} alt="" style={{ width:'100%', height:'100%', objectFit:'cover' }} /> : null}</div>}
                    <div style={{ fontWeight: 800, whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{nameFor(r)}</div>
                    {cfgCols.map(c => <div key={c} style={{ textAlign: c==='form' ? 'left' : 'right', fontWeight: c==='matchPoints' ? 800 : 600, color: c==='matchPoints' ? theme.colors.accent : theme.colors.text }}>{String(val(r,c))}</div>)}
                  </div>
                </Fade>
              );
            })}
            {!rows.length && <div style={{ fontSize: 32, color: theme.colors.mutedText, padding: 24 }}>No standings available.</div>}
          </div>
        </div>
      </div>
    </div>
  );
};

export const FixturesGraphic: React.FC<{ match: AnyMatch; scene?: AnyScene; payload?: any }> = ({ match, scene, payload }) => {
  const p = payload || scene?.payload || {};
  const competitionId = p.competitionId || (match as any)?.competitionId;
  const [data, setData] = useState<any>(p.resolvedFixtures || null);
  useEffect(() => {
    if (p.resolvedFixtures) { setData(p.resolvedFixtures); return; }
    if (!competitionId) return;
    let alive = true;
    const preset = String(p.preset || 'today').toLowerCase();
    if (preset === 'results') {
      fetch('/api/v1/public/competitions/' + encodeURIComponent(competitionId) + '/fixtures?status=COMPLETED&limit=' + encodeURIComponent(String(p.limit || 8))).then(r => r.json()).then(r => { if (alive) setData(r.data); }).catch(() => {});
    } else {
      const today = new Date(); today.setHours(0,0,0,0);
      const end = new Date(today); end.setDate(end.getDate()+1);
      fetch('/api/v1/public/competitions/' + encodeURIComponent(competitionId) + '/fixtures?from=' + encodeURIComponent(today.toISOString()) + '&to=' + encodeURIComponent(end.toISOString())).then(r => r.json()).then(r => { if (alive) setData(r.data); }).catch(() => {});
    }
    return () => { alive = false; };
  }, [competitionId, p.preset, p.limit, JSON.stringify(p.resolvedFixtures || null)]);
  const items = (data?.items || []).slice(0, p.limit || 8);
  return (
    <SceneShell>
      <HeaderBand match={match} title={p.title || "Today's Fixtures"} subtitle={null} />
      <div style={{ flex: 1, padding: 28, display: 'grid', gap: 8, alignContent: 'start' }}>
        {items.map((m: any, i: number) => (
          <Fade key={m.id || i} delay={0.04 + i * 0.03}>
            <div style={{ display: 'grid', gridTemplateColumns: '110px 1fr 90px 1fr 120px', gap: 12, alignItems: 'center', padding: '10px 14px', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}>
              <div style={{ fontSize: 24, color: '#9fb0c8' }}>{m.scheduledAt ? new Date(m.scheduledAt).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}) : '--:--'}</div>
              <div style={{ fontSize: 32, fontWeight: 800, textAlign: 'right', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{m.homeTeam?.shortName || m.homeTeamName}</div>
              <div style={{ fontSize: 34, fontWeight: 800, textAlign: 'center', color: 'var(--broadcast-accent)' }}>{(m.status==='COMPLETED'||m.status==='LIVE') ? (m.setsWonHome + '-' + m.setsWonAway) : 'vs'}</div>
              <div style={{ fontSize: 32, fontWeight: 800, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{m.awayTeam?.shortName || m.awayTeamName}</div>
              <div style={{ fontSize: 20, color: '#9fb0c8', textAlign: 'right' }}>{m.court || m.status}</div>
            </div>
          </Fade>
        ))}
        {!items.length && <div style={{ fontSize: 32, color: 'var(--broadcast-muted)' }}>No fixtures today.</div>}
      </div>
    </SceneShell>
  );
};

export const PlayerLeadersGraphic: React.FC<{ match: AnyMatch; scene?: AnyScene; payload?: any }> = ({ match, scene, payload }) => {
  const p = payload || scene?.payload || {};
  const competitionId = p.competitionId || (match as any)?.competitionId;
  const category = p.category || 'points';
  const theme = sanitizeLeaderboardThemeConfig(p.leaderboardTheme || p.themeConfig || undefined);
  const [data, setData] = useState<any>(null);
  useEffect(() => { if (p.resolvedLeaders) { setData(p.resolvedLeaders); return; } if (!competitionId) return; let alive=true; fetch('/api/v1/public/leaderboards/competition/' + encodeURIComponent(competitionId) + '/players?category=' + encodeURIComponent(category) + '&limit=' + encodeURIComponent(p.limit||20) + (p.division ? '&division='+encodeURIComponent(p.division):'')).then(r=>r.json()).then(r=>{ if(alive) setData(r.data); }).catch(()=>{}); return ()=>{alive=false}; }, [competitionId, category, p.division, p.limit, JSON.stringify(p.resolvedLeaders || null)]);
  const allRows = data?.rows || [];
  const fitAll = p.fitAll ?? theme.layout.fitAll;
  const limit = fitAll ? Math.min(20, allRows.length || 20) : Math.max(4, Math.min(20, p.limit || theme.layout.rowsPerPage || 10));
  const rows = allRows.slice(0, limit);
  const rowH = Math.max(52, theme.layout.rowHeight);
  const gap = 8; const needed = rows.length * rowH + Math.max(0, rows.length-1)*gap;
  const fitScale = fitAll ? Math.max(0.35, Math.min(1, 820 / Math.max(1, needed))) : 1;
  const label: any = { points:'Top Scorers', kills:'Top Killers', aces:'Top Aces', blocks:'Top Blockers', digs:'Top Digs', assists:'Top Assists', attackErrors:'Most Attack Errors', pointsPerSet:'Points / Set', killEfficiency:'Kill Efficiency' };
  const logoRadius = theme.logos.shape === 'circle' ? '999px' : theme.logos.shape === 'square' ? '4px' : '10px';
  return (
    <div style={{ width:1920, height:1080, background: theme.layout.backgroundMode==='transparent' ? 'transparent' : theme.colors.background, color: theme.colors.text, fontFamily: theme.typography.fontFamily, overflow:'hidden' }}>
      <div style={{ padding: theme.layout.safeArea ? 48 : 24, height:'100%', display:'flex', flexDirection:'column' }}>
        <div style={{ fontSize: theme.typography.titleSize, fontWeight:800, marginBottom: 18 }}>{label[category] || 'Player Leaders'}{p.division ? <span style={{ fontSize: theme.typography.titleSize*0.45, color: theme.colors.mutedText, marginLeft: 16 }}>{p.division}</span> : null}</div>
        <div style={{ flex:1, overflow:'hidden' }}>
          <div style={{ display:'grid', gap, transform:`scale(${fitScale})`, transformOrigin:'top left', width:`${100/fitScale}%` }}>
            {rows.map((r:any,i:number)=>(
              <Fade key={r.playerId||i} delay={theme.animation.enabled ? Math.min(0.6, i*(theme.animation.staggerMs/1000)) : 0}>
                <div style={{ display:'grid', gridTemplateColumns:`56px ${theme.logos.show?`${theme.logos.size}px`:''} ${theme.logos.show?`${theme.logos.size}px`:''} 1fr 1fr 110px`, gap:12, alignItems:'center', minHeight:rowH, padding:'8px 14px', background: i===0?theme.colors.leaderHighlight:(i%2?theme.colors.rowAltBg:theme.colors.rowBg) }}>
                  <div style={{ fontSize: Math.max(20, theme.typography.rowSize), fontWeight:800, color: theme.colors.accent }}>{r.rank}</div>
                  {theme.logos.show && <FallbackAvatar photo={r.photoUrl} name={r.name} size={theme.logos.size} style={{ borderRadius: logoRadius }} />}
                  {theme.logos.show && <div style={{ width:theme.logos.size, height:theme.logos.size, borderRadius: logoRadius, overflow:'hidden', background:'rgba(255,255,255,0.08)' }}>{r.teamLogoUrl ? <img src={r.teamLogoUrl} alt="" style={{ width:'100%', height:'100%', objectFit:'cover' }} /> : null}</div>}
                  <div style={{ fontSize: theme.typography.rowSize, fontWeight:800, whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{r.name}</div>
                  <div style={{ fontSize: Math.max(18, theme.typography.rowSize*0.75), color: theme.colors.mutedText, whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{r.teamShortName||r.teamName}</div>
                  <div style={{ fontSize: Math.max(22, theme.typography.rowSize), fontWeight:800, color: theme.colors.accent, textAlign:'right' }}>{Math.round((r.value||0)*100)/100}</div>
                </div>
              </Fade>
            ))}
            {!rows.length && <div style={{ fontSize:32, color: theme.colors.mutedText }}>No player data available.</div>}
          </div>
        </div>
        {data?.coverage?.pct != null && <div style={{ fontSize:16, color: theme.colors.mutedText, marginTop: 8 }}>Data coverage: {data.coverage.pct}%</div>}
      </div>
    </div>
  );
};

export const PlayerLeadersGridGraphic: React.FC<{ match: AnyMatch; scene?: AnyScene; payload?: any }> = ({ match, scene, payload }) => {
  const p = payload || scene?.payload || {};
  const competitionId = p.competitionId || (match as any)?.competitionId;
  const cats: string[] = p.categories?.length ? p.categories : ['points','aces','blocks','kills'];
  const [all, setAll] = useState<Record<string,any>>(p.resolvedLeadersGrid || {});
  useEffect(() => { if (p.resolvedLeadersGrid) { setAll(p.resolvedLeadersGrid); return; } if (!competitionId) return; let alive=true; Promise.all(cats.map(c=>fetch('/api/v1/public/leaderboards/competition/'+encodeURIComponent(competitionId)+'/players?category='+encodeURIComponent(c)+'&limit=5'+(p.division?'&division='+encodeURIComponent(p.division):'')).then(r=>r.json()).then(r=>[c,r.data]).catch(()=>[c,null]))).then(entries=>{ if(alive) setAll(Object.fromEntries(entries)); }); return ()=>{alive=false}; }, [competitionId, cats.join(','), p.division, JSON.stringify(p.resolvedLeadersGrid || null)]);
  const label: any = { points:'Top Scorers', kills:'Kills', aces:'Aces', blocks:'Blocks', digs:'Digs', assists:'Assists' };
  return <SceneShell><HeaderBand match={match} title="Player Leaders" subtitle={p.division||null} /><div style={{flex:1,padding:24,display:'grid',gridTemplateColumns:'1fr 1fr',gap:16}}>{cats.slice(0,4).map((c,i)=><Fade key={c} delay={0.05+i*0.05}><div style={{background:'rgba(255,255,255,0.03)',border:'1px solid rgba(255,255,255,0.08)',padding:14}}><div style={{fontSize:28,fontWeight:800,color:'var(--broadcast-accent)',marginBottom:8}}>{label[c]||c}</div>{(all[c]?.rows||[]).slice(0,5).map((r:any,ri:number)=><div key={r.playerId||ri} style={{display:'grid',gridTemplateColumns:'30px 1fr 50px',gap:8,padding:'4px 0',fontSize:24,borderBottom:'1px solid rgba(255,255,255,0.06)'}}><span style={{color:'#9fb0c8'}}>{r.rank}</span><span style={{whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{r.name}</span><span style={{textAlign:'right',fontWeight:800}}>{Math.round((r.value||0)*10)/10}</span></div>)}</div></Fade>)}</div></SceneShell>;
};

export const LeaderboardCombinedGraphic: React.FC<{ match: AnyMatch; scene?: AnyScene; payload?: any }> = ({ match, scene, payload }) => {
  const p = payload || scene?.payload || {};
  const competitionId = p.competitionId || (match as any)?.competitionId;
  const [data, setData] = useState<any>(p.resolvedCombined || null);
  useEffect(() => { if (p.resolvedCombined) { setData(p.resolvedCombined); return; } if (!competitionId) return; let alive=true; fetch('/api/v1/public/leaderboards/competition/'+encodeURIComponent(competitionId)+'/combined'+(p.division?'?division='+encodeURIComponent(p.division):'')).then(r=>r.json()).then(r=>{ if(alive) setData(r.data); }).catch(()=>{}); return ()=>{alive=false}; }, [competitionId, p.division, JSON.stringify(p.resolvedCombined || null)]);
  const rows = (data?.standings?.rows||[]).slice(0,8);
  const leaders = data?.leaders || {};
  const label: any = { points:'Scorers', aces:'Aces', blocks:'Blocks', kills:'Kills' };
  return <SceneShell><HeaderBand match={match} title="Season Summary" subtitle={data?.standings?.competitionName || null} />
    <div style={{flex:1,padding:24,display:'grid',gridTemplateColumns:'1.2fr 1fr',gap:20}}>
      <div><div style={{fontSize:28,fontWeight:800,marginBottom:8,color:'var(--broadcast-accent)'}}>Standings</div>{rows.map((r:any,i:number)=><div key={r.teamId||i} style={{display:'grid',gridTemplateColumns:'40px 1fr 50px 50px',gap:8,padding:'6px 0',borderBottom:'1px solid rgba(255,255,255,0.06)',fontSize:24}}><span>{r.rank}</span><span style={{whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{r.teamName}</span><span style={{color:'#9fb0c8'}}>{r.played}</span><span style={{fontWeight:800,textAlign:'right'}}>{r.matchPoints}</span></div>)}</div>
      <div style={{display:'grid',gap:12}}>{['points','aces','blocks','kills'].map(c=><div key={c}><div style={{fontSize:24,fontWeight:800,color:'var(--broadcast-accent)'}}>{label[c]}</div>{(leaders[c]?.rows||[]).slice(0,3).map((r:any,ri:number)=><div key={r.playerId||ri} style={{display:'grid',gridTemplateColumns:'24px 1fr 40px',fontSize:20,color:'#d6deea'}}><span>{r.rank}</span><span style={{whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{r.name}</span><span style={{textAlign:'right'}}>{Math.round(r.value||0)}</span></div>)}</div>)}</div>
    </div></SceneShell>;
};

export const PlayerTop10Graphic: React.FC<{ match: AnyMatch; scene?: AnyScene; payload?: any }> = ({ match, scene, payload }) => {
  const p = payload || scene?.payload || {};
  const competitionId = p.competitionId || (match as any)?.competitionId;
  const award = p.mode === 'award' || !!p.award;
  const matchId = p.matchId || (match as any)?.id;
  const [data, setData] = useState<any>(null);
  const [theme, setTheme] = useState(() => sanitizeLeaderboardThemeConfig(p.leaderboardTheme || p.themeConfig || undefined));
  useEffect(() => { setTheme(sanitizeLeaderboardThemeConfig(p.leaderboardTheme || p.themeConfig || undefined)); }, [JSON.stringify(p.leaderboardTheme || p.themeConfig || null)]);
  useEffect(() => {
    if (p.leaderboardTheme || p.themeConfig) return;
    const k = p.themeId
      ? '/api/v1/public/leaderboards/themes/' + encodeURIComponent(p.themeId)
      : competitionId ? '/api/v1/public/leaderboards/themes/resolve?competitionId=' + encodeURIComponent(competitionId) : null;
    if (!k) return;
    let alive = true;
    fetch(k).then(r => r.json()).then(r => { if (alive && r?.data?.config) setTheme(sanitizeLeaderboardThemeConfig(r.data.config)); }).catch(() => {});
    return () => { alive = false; };
  }, [p.themeId, p.leaderboardTheme, p.themeConfig, competitionId]);

  useEffect(() => {
    if (p.resolvedTop10) { setData(p.resolvedTop10); return; }
    let alive = true;
    if (award) {
      if (!matchId) { setData(null); return () => { alive = false; }; }
      fetch('/api/v1/public/leaderboards/match/' + encodeURIComponent(matchId) + '/player-of-the-match')
        .then(r => r.json()).then(r => { if (alive) setData(r.data); }).catch(() => {});
      return () => { alive = false; };
    }
    if (!competitionId) { setData(null); return () => { alive = false; }; }
    const qs = new URLSearchParams({ category: 'performanceIndex', limit: String(Math.max(1, Math.min(10, p.limit || 10))) });
    if (p.division) qs.set('division', String(p.division));
    if (p.divisionId) qs.set('divisionId', String(p.divisionId));
    if (p.position) qs.set('position', String(p.position));
    if (p.minSets != null) qs.set('minSets', String(p.minSets));
    if (p.provisional) qs.set('provisional', 'true');
    fetch('/api/v1/public/leaderboards/competition/' + encodeURIComponent(competitionId) + '/players?' + qs.toString())
      .then(r => r.json()).then(r => { if (alive) setData(r.data); }).catch(() => {});
    return () => { alive = false; };
  }, [award, matchId, competitionId, p.division, p.divisionId, p.position, p.minSets, p.provisional, p.limit, JSON.stringify(p.resolvedTop10 || null)]);

  const allRows: any[] = award
    ? (data?.player ? [data.player] : [])
    : ((data?.rows as any[]) || []);
  const paged = !award && (!!p.paged || p.mode === 'paged');
  const perPage = paged ? Math.max(1, Math.min(10, Number(p.perPage) || 5)) : allRows.length;
  const pageCount = Math.max(1, Math.ceil(allRows.length / Math.max(1, perPage)));
  const initialPage = paged ? Math.max(0, Math.min(pageCount - 1, Number(p.page) || 0)) : 0;
  const [page, setPage] = useState(initialPage);
  useEffect(() => { setPage(initialPage); }, [initialPage, paged, perPage, allRows.length]);
  useEffect(() => {
    if (!paged || pageCount <= 1) return;
    const dwellSec = Math.max(2, Number(p.dwellSeconds ?? p.pageDwellSec ?? theme.animation?.pageDwellSec ?? 8));
    const t = window.setInterval(() => setPage((cur) => (cur + 1) % pageCount), dwellSec * 1000);
    return () => window.clearInterval(t);
  }, [paged, pageCount, p.dwellSeconds, p.pageDwellSec, theme.animation?.pageDwellSec]);
  const rows = paged ? allRows.slice(page * perPage, page * perPage + perPage) : allRows;
  const fitAll = p.fitAll !== false && (p.fitAll === true || theme.layout.fitAll || rows.length <= 5);
  // Fit every row on one 1080p screen: reserve space for the header (~129),
  // the column header (44) and the footer (~41), then divide what is left.
  const verticalPad = theme.layout.safeArea ? 112 : 56;
  const rowsArea = 1080 - verticalPad - 216;
  const fitRowH = Math.floor((rowsArea - Math.max(0, rows.length - 1) * 8) / Math.max(1, rows.length));
  const rowH = Math.max(46, Math.min(theme.layout.rowHeight || 70, fitAll ? fitRowH : 82));
  const accent = theme.colors.accent;
  const title = p.title || (award ? 'PLAYER OF THE MATCH' : 'TOP 10 PERFORMERS');
  const subtitle = p.subtitle || (award
    ? [data?.player?.teamName, (match as any)?.tournament].filter(Boolean).join(' • ')
    : [data?.competitionName, p.division].filter(Boolean).join(' • ')) || null;
  const arrow = (dir: string | null) => dir === 'up' ? '▲' : dir === 'down' ? '▼' : dir === 'flat' ? '■' : '';
  const arrowColor = (dir: string | null) => dir === 'up' ? '#34d399' : dir === 'down' ? '#f87171' : '#94a3b8';
  const formula = (data?.formula || []) as Array<{ label: string; weight: number; sign: number }>;
  const formulaText = formula.length
    ? formula.map(t => `${t.sign < 0 ? '−' : ''}${t.label}×${t.weight}`).join('  ')
    : null;

  return (
    <div style={{ width: 1920, height: 1080, position: 'relative', overflow: 'hidden', background: theme.layout.backgroundMode === 'transparent' ? 'transparent' : theme.colors.background, color: theme.colors.text, fontFamily: theme.typography.fontFamily }}>
      {theme.layout.backgroundMode === 'image' && theme.layout.backgroundImage && <img src={theme.layout.backgroundImage} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: 0.35 }} />}
      <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(1200px 620px at 22% 0%, ' + colorWithAlpha(accent, 0.16) + ', transparent 70%)' }} />
      <div style={{ position: 'relative', zIndex: 1, height: '100%', display: 'flex', flexDirection: 'column', padding: theme.layout.safeArea ? 56 : 28 }}>
        <Fade delay={0}>
          <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', borderBottom: `1px solid ${colorWithAlpha(accent, 0.35)}`, paddingBottom: 14, marginBottom: 18 }}>
            <div>
              <div style={{ fontSize: theme.typography.headerSize + 4, letterSpacing: '0.34em', color: accent, fontWeight: 800 }}>{award ? 'AWARD' : 'PERFORMANCE INDEX'}</div>
              <div style={{ fontSize: theme.typography.titleSize, fontWeight: 900, fontStyle: 'italic', textTransform: theme.typography.uppercase ? 'uppercase' : 'none', lineHeight: 1.02 }}>{title}</div>
              {subtitle && <div style={{ fontSize: Math.max(22, theme.typography.titleSize * 0.4), color: theme.colors.mutedText, marginTop: 4 }}>{subtitle}</div>}
            </div>
            {paged && <div style={{ fontSize: 24, color: theme.colors.mutedText, fontWeight: 700 }}>PAGE {page + 1}/{Math.max(1, Math.ceil(allRows.length / perPage))}</div>}
          </div>
        </Fade>
        <div style={{ display: 'grid', gridTemplateColumns: '78px 64px minmax(0, 1fr) 92px 132px 132px 96px 74px', gap: 14, alignItems: 'center', padding: '10px 18px', background: theme.colors.headerBg, color: theme.colors.mutedText, fontSize: theme.typography.headerSize, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', borderLeft: `5px solid ${accent}` }}>
          <div>#</div><div></div><div>Player</div><div>Team</div><div style={{ textAlign: 'right' }}>Index</div><div style={{ textAlign: 'right' }}>Index / Set</div><div style={{ textAlign: 'right' }}>MP</div><div style={{ textAlign: 'right' }}>Trend</div>
        </div>
        <div style={{ flex: 1, overflow: 'hidden', marginTop: 10 }}>
          <div style={{ display: 'grid', gap: 8 }}>
            {rows.map((r: any, i: number) => {
              const zone = theme.zones.find(z => r.rank <= z.toRank);
              const bg = zone?.color || (r.rank === 1 ? theme.colors.leaderHighlight : (i % 2 ? theme.colors.rowAltBg : theme.colors.rowBg));
              return (
                <Fade key={r.playerId || i} delay={theme.animation.enabled ? Math.min(0.8, 0.04 + i * (theme.animation.staggerMs / 1000)) : 0}>
                  <div style={{ display: 'grid', gridTemplateColumns: '78px 64px minmax(0, 1fr) 92px 132px 132px 96px 74px', gap: 14, alignItems: 'center', minHeight: rowH, padding: '6px 18px', background: bg, borderLeft: `5px solid ${zone ? accent : 'transparent'}`, fontSize: theme.typography.rowSize }}>
                    <div style={{ fontSize: theme.typography.rowSize + 8, fontWeight: 900, color: accent }}>{r.rank}</div>
                    <PlayerPortrait player={r} size={Math.min(58, rowH - 14)} ringColor={accent} ringWidth={2} />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 800, textTransform: theme.typography.uppercase ? 'uppercase' : 'none', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.name || 'Unknown player'}</div>
                      {r.position && <div style={{ fontSize: 16, color: theme.colors.mutedText, letterSpacing: '0.14em', fontWeight: 700 }}>{r.position}</div>}
                    </div>
                    <TeamLogo src={r.teamLogoUrl} name={r.teamName} shortName={r.teamShortName} color={accent} size={46} />
                    <div style={{ textAlign: 'right', fontWeight: 900, color: accent, fontSize: theme.typography.rowSize + 4 }}>{Number(r.index || 0).toFixed(2)}</div>
                    <div style={{ textAlign: 'right', fontWeight: 800 }}>{Number(r.indexPerSet ?? r.perSet ?? 0).toFixed(2)}</div>
                    <div style={{ textAlign: 'right', color: theme.colors.mutedText, fontWeight: 700 }}>{r.matchesPlayed ?? 0}</div>
                    <div title={r.trend != null ? `${r.trend > 0 ? '+' : ''}${r.trend}` : 'No previous round'} style={{ textAlign: 'right', color: arrowColor(r.trendDirection), fontWeight: 900, fontSize: 26 }}>{arrow(r.trendDirection)}</div>
                  </div>
                </Fade>
              );
            })}
            {!rows.length && <div style={{ fontSize: 38, color: theme.colors.mutedText, padding: 28 }}>No performance data available.</div>}
          </div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 24, alignItems: 'center', paddingTop: 12, borderTop: `1px solid ${colorWithAlpha(accent, 0.25)}`, color: theme.colors.mutedText, fontSize: 17 }}>
          <div style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{formulaText ? `Index = ${formulaText}` : 'Performance index'}</div>
          <div style={{ display: 'flex', gap: 18, alignItems: 'center', flexShrink: 0 }}>
            {data?.coverage?.pct != null && <span style={{ color: data.lowCoverage ? '#fbbf24' : theme.colors.mutedText }}>Data coverage {data.coverage.pct}%</span>}
            {theme.layout.sponsorText && <span>{theme.layout.sponsorText}</span>}
          </div>
        </div>
      </div>
    </div>
  );
};

export const SCENE_COMPONENTS: Record<string, React.FC<any>> = {
  SET_BREAK: SetBreakScene,
  TIMEOUT: TimeoutScene,
  MATCH_STATS: MatchStatsScene,
  LINEUPS: LineupsScene,
  HEAD_TO_HEAD: HeadToHeadScene,
  PLAYER_SPOTLIGHT: PlayerSpotlightTemplateScene,
  MATCH_MOMENTUM: MatchMomentumScene,
  FINAL: FinalScene,
  BREAK_SLATE: BreakSlateScene,
};

// Back-compat named exports / map for existing routes and preview tooling
export const MatchIntroGraphic = (props: any) => <MatchIntroTeams {...props} />;
export const TeamIntroGraphic = TeamIntroScene;
export const StartingLineupGraphic = (props: any) => <LineupsScene {...props} />;
export const PlayerSpotlightGraphic = PlayerSpotlightTemplateScene;
export const TeamComparisonGraphic = (props: any) => <HeadToHeadScene {...props} />;
export const MatchStatisticsGraphic = (props: any) => <MatchStatsScene {...props} />;
export const SetResultGraphic = SetResultScene;
export const SetAnalysisGraphic = SetAnalysisScene;
export const MatchMomentumGraphic = (props: any) => <MatchMomentumScene {...props} />;
export const TopPerformersGraphic = TopPerformersScene;
export const PlayerLeaderboardGraphic = PlayerLeaderboardScene;
export const FinalMatchResultGraphic = (props: any) => <FinalScene {...props} />;

export const TEMPLATE_COMPONENTS: Record<string, React.FC<any>> = {
  ...SCENE_COMPONENTS,
  MATCH_INTRO: MatchIntroGraphic,
  TEAM_INTRO: TeamIntroGraphic,
  STARTING_LINEUP: StartingLineupGraphic,
  STARTING_SIX_COURT: StartingSixCourt,
  COURT_LINEUP_BOTH: StartingSixCourtBoth,
  TEAM_SQUAD_PROFILES: TeamSquadProfiles,
  TEAM_ROSTER_GRID: TeamRosterGrid,
  PLAYER_SPOTLIGHT: PlayerSpotlightGraphic,
  PLAYER_ACTION: PlayerActionLowerThird,
  SUBSTITUTION: SubstitutionGraphic,
  SERVER: PlayerActionLowerThird,
  PLAYER_LEADERBOARD: PlayerLeaderboardGraphic,
  TEAM_COMPARISON: TeamComparisonGraphic,
  MATCH_STATISTICS: MatchStatisticsGraphic,
  SET_ANALYSIS: SetAnalysisGraphic,
  SET_RESULT: SetResultGraphic,
  MATCH_MOMENTUM: MatchMomentumGraphic,
  TOP_PERFORMERS: TopPerformersGraphic,
  FINAL_MATCH_RESULT: FinalMatchResultGraphic,
  LEADERBOARD: LeaderboardGraphic,
  FIXTURES: FixturesGraphic,
  PLAYER_LEADERS: PlayerLeadersGraphic,
  PLAYER_LEADERS_GRID: PlayerLeadersGridGraphic,
  LEADERBOARD_COMBINED: LeaderboardCombinedGraphic,
  PLAYER_TOP10: PlayerTop10Graphic,
};
