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
  ShieldCoachChip,
  ShieldCourtBackdrop,
  ShieldLandscapeCourtBackdrop,
  ShieldPlayerCard,
  SlantedPlate,
  TeamLogoPlate,
  WoodCourt,
} from './graphics.js';
import {
  SHIELD_COLORS,
  STARTING_SIX_COLORS,
  STARTING_SIX_ENTER_ORDER,
  animationSpeedMultiplier,
  asAccentSource,
  asCardInfo,
  asCourtStyle,
  asDesign,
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


export const StartingSixCourtBothLegacy: React.FC<{ match: AnyMatch; scene?: AnyScene; payload?: any }> = ({ match, scene, payload }) => {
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

export const StartingSixWoodCourt: React.FC<{ match: AnyMatch; scene?: AnyScene; payload?: any }> = ({ match, scene, payload }) => {
  const p = { ...(scene?.payload || {}), ...(payload || {}) };
  const sideRaw = String(p.side || p.team || 'A').toUpperCase();
  const side = (sideRaw === 'B' || sideRaw === 'AWAY' ? 'B' : 'A') as 'A' | 'B';
  const team = match?.teams?.[side] || {};
  const setNumber = Math.max(1, Number(p.setNumber) || Number(match?.current_set) || 1);
  const courtStyle = asCourtStyle(p.courtStyle);
  const plateShape = asPlateShape(p.plateShape);
  const accentSource = asAccentSource(p.accentSource, 'team');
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

function resolveShieldSlotsAndLiberos(match: AnyMatch, side: 'A' | 'B', setNumber: number, p: any) {
  const team = (match as any)?.teams?.[side] || {};
  const resolved = (p as any)?.resolved?.[side === 'A' ? 'home' : 'away']
    || (p as any)?.resolvedLineups?.[side === 'A' ? 'home' : 'away']
    || null;
  const fallbackSlots = startingSixLineup(team, setNumber);
  const roster = teamRoster(match, side);
  const rosterById = new Map<string, any>();
  roster.forEach((pl: any) => { if (pl?.id) rosterById.set(String(pl.id), pl); });

  const resolvedSlots: any[] | null = Array.isArray(resolved?.slots) && resolved.slots.length
    ? resolved.slots
    : (Array.isArray(resolved?.starters) && resolved.starters.length ? resolved.starters : null);

  const byPos = new Map<number, any>();
  fallbackSlots.forEach((s) => { if (s.player) byPos.set(s.pos, s.player); });
  if (resolvedSlots) {
    resolvedSlots.forEach((s: any, idx: number) => {
      const pos = Number(s?.pos ?? s?.position ?? idx + 1);
      const rp = s?.player || s;
      if (pos >= 1 && pos <= 6 && rp && (rp.id || rp.playerId || rp.name || rp.jerseyNumber != null)) {
        const pid = String(rp.playerId || rp.id || '');
        const fallbackPlayer = pid ? rosterById.get(pid) : null;
        byPos.set(pos, { ...(fallbackPlayer || {}), ...rp, id: pid || fallbackPlayer?.id });
      }
    });
  }

  const slots = ([4, 3, 2, 5, 6, 1] as const).map((pos) => ({
    pos,
    player: byPos.get(pos) || null,
  }));
  const filledCount = slots.filter((s) => s.player && (asText(s.player?.name) || asText(s.player?.displayName) || s.player?.jerseyNumber != null || s.player?.id || s.player?.playerId)).length;

  const onCourtIds = new Set(slots.map((s) => String(s.player?.playerId || s.player?.id || '')).filter(Boolean));
  const liberoLimit = Math.max(1, Math.min(2, Number(p.liberoCount) || 2));
  const resolvedLiberos = Array.isArray(resolved?.liberos) ? resolved.liberos : null;
  const rawLiberos = resolvedLiberos
    ? resolvedLiberos.filter((pl: any) => !onCourtIds.has(String(pl?.playerId || pl?.id || '')))
    : roster.filter((pl: any) => pl?.isLibero && !onCourtIds.has(String(pl?.playerId || pl?.id || '')));
  const liberos = p.showLibero === false ? [] : rawLiberos.slice(0, liberoLimit);

  const defensiveSpecialists = p.showDefensiveSpecialist
    ? roster.filter((pl: any) => String(pl?.position || '').toUpperCase() === 'DS' && !pl?.isLibero && !onCourtIds.has(String(pl?.playerId || pl?.id || ''))).slice(0, 1)
    : [];

  return { team, resolved, slots, filledCount, liberos, defensiveSpecialists };
}

function resolveShieldAccent(p: any, scene: AnyScene, team: any, side: 'A' | 'B'): { accent: string; teamColor: string } {
  const customAccent = asText(p.accentColor);
  const teamColor = asText(team?.primaryColor) || (side === 'A' ? '#38bdf8' : '#c084fc');
  if (customAccent && /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(customAccent)) {
    return { accent: customAccent, teamColor };
  }
  const source = asAccentSource(p.accentSource, 'theme');
  if (source === 'team') return { accent: teamColor, teamColor };
  if (source === 'brand') {
    const brandAccent = asText((scene as any)?.brand?.accent) || asText((scene as any)?.brand?.primary);
    return { accent: brandAccent || SHIELD_COLORS.accentGreen, teamColor };
  }
  const themeAccent = asText(p.themeAccent);
  return { accent: themeAccent || SHIELD_COLORS.accentGreen, teamColor };
}

function usePreloadedImages(urls: string[]) {
  const key = urls.slice().sort().join('|');
  const [ready, setReady] = useState(urls.length === 0);
  useEffect(() => {
    if (!urls.length || typeof Image === 'undefined') { setReady(true); return; }
    let cancelled = false;
    let remaining = urls.length;
    const done = () => {
      remaining -= 1;
      if (!cancelled && remaining <= 0) setReady(true);
    };
    setReady(false);
    urls.forEach((src) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = done;
      img.onerror = done;
      img.src = src;
    });
    return () => { cancelled = true; };
  }, [key]);
  return ready;
}

export const StartingSixCourt: React.FC<{ match: AnyMatch; scene?: AnyScene; payload?: any }> = ({ match, scene, payload }) => {
  const p = { ...(scene?.payload || {}), ...(payload || {}) };
  if (asDesign(p.design) === 'wood') {
    return <StartingSixWoodCourt match={match} scene={scene} payload={payload} />;
  }

  const sideRaw = String(p.side || p.team || p.mode || 'A').toUpperCase();
  const side = (sideRaw === 'B' || sideRaw === 'AWAY' ? 'B' : 'A') as 'A' | 'B';
  const setNumber = Math.max(1, Number(p.resolved?.setNumber || p.setNumber || match?.current_set) || 1);
  const { team, resolved, slots, filledCount, liberos, defensiveSpecialists } = useMemo(
    () => resolveShieldSlotsAndLiberos(match, side, setNumber, p),
    [match, side, setNumber, JSON.stringify(p.resolved || null), p.showLibero, p.liberoCount, p.showDefensiveSpecialist],
  );

  const reducedMotion = useReducedMotion();
  const cardInfo = asCardInfo(p.cardInfo);
  const showCoach = p.showCoach !== false && p.showStaff !== false;
  const showCaptainBadge = p.showCaptainBadge !== false;
  const showLogos = p.showLogos !== false;
  const showPhotos = p.showPhotos !== false;
  const showHeading = p.showHeading !== false;
  const showTeamNames = p.showTeamNames !== false;

  const { accent, teamColor } = resolveShieldAccent(p, scene, team, side);
  const teamName = asText(resolved?.name) || asText(team?.name) || asText(team?.shortName) || (side === 'A' ? 'HOME TEAM' : 'AWAY TEAM');
  const teamLogo = asText(resolved?.logoUrl) || asText(team?.logoUrl);
  const coachName = asText(resolved?.coachName) || asText(team?.coachName);
  const coachPhoto = asText(resolved?.coachPhotoUrl) || asText(team?.coachPhotoUrl);
  const competitionLogo = asText(p.resolved?.match?.competitionLogoUrl) || asText((match as any)?.competitionLogoUrl);
  const tournament = asText(p.resolved?.match?.competition) || asText(p.resolved?.match?.tournament) || asText((match as any)?.tournament) || asText((match as any)?.competitionName);
  const titleText = asText(p.title) || 'STARTING SIX';
  const subtitleText = asText(p.subtitle);

  const bgMode = p.bgMode === 'transparent' || p.backgroundColor === 'transparent' ? 'transparent' : (p.bgMode === 'image' && p.bgImage ? 'image' : 'solid');
  const bgColor = asText(p.bgColor) || asText(p.backgroundColor);
  const showBgImage = bgMode === 'image' && p.showBgImage !== false && !!asText(p.bgImage);
  const overlayOpacity = clamp(num(p.overlayOpacity, 0.45), 0, 0.95);
  const fontFamily = asText(p.fontFamily) || '"Barlow Condensed", Inter, sans-serif';
  const headingFont = asText(p.headingFontFamily) || fontFamily;
  const playerNameFont = asText(p.playerNameFontFamily) || fontFamily;
  const headingColor = asText(p.headingColor) || asText(p.textColor) || SHIELD_COLORS.text;
  const mutedColor = asText(p.mutedColor) || SHIELD_COLORS.muted;

  const preloadUrls = useMemo(() => {
    const out = new Set<string>();
    slots.forEach((s) => { const u = asText(s.player?.photoUrl) || asText(s.player?.thumbUrl); if (u) out.add(u); });
    liberos.forEach((pl: any) => { const u = asText(pl?.photoUrl) || asText(pl?.thumbUrl); if (u) out.add(u); });
    defensiveSpecialists.forEach((pl: any) => { const u = asText(pl?.photoUrl) || asText(pl?.thumbUrl); if (u) out.add(u); });
    [teamLogo, coachPhoto, competitionLogo].forEach((u) => { if (u) out.add(u); });
    return Array.from(out);
  }, [slots, liberos, defensiveSpecialists, teamLogo, coachPhoto, competitionLogo]);
  const assetsReady = usePreloadedImages(preloadUrls);

  const motionCfg = p.motion || {};
  const animate = motionCfg.enabled !== false && !reducedMotion;
  const speed = animationSpeedMultiplier(p.animationSpeed ?? motionCfg.speed);
  const netDur = animate ? (Number(motionCfg.netMs ?? 420) / 1000) * speed : 0;
  const cardDur = animate ? (Number(motionCfg.cardMs ?? 480) / 1000) * speed : 0;
  const stagger = animate ? (Number(motionCfg.staggerMs ?? 80) / 1000) * speed : 0;
  const liberoDur = animate ? (Number(motionCfg.liberoMs ?? 440) / 1000) * speed : 0;

  // Spec positions (1920x1080 canvas). Card 224x264, centers x=640/960/1280.
  const CARD_W = 224;
  const CARD_H = 264;
  const colCenters: Record<number, number> = { 4: 640, 3: 960, 2: 1280, 5: 640, 6: 960, 1: 1280 };
  const frontTop = 128;
  const backTop = 440;
  const frontRowSlots = slots.filter((s) => s.pos === 4 || s.pos === 3 || s.pos === 2);
  const backRowSlots = slots.filter((s) => s.pos === 5 || s.pos === 6 || s.pos === 1);

  const offCourtSpecialists = [
    ...liberos.map((pl: any) => ({ player: pl, isLibero: true, isDefensiveSpecialist: false })),
    ...defensiveSpecialists.map((pl: any) => ({ player: pl, isLibero: false, isDefensiveSpecialist: true })),
  ];

  const liberoCenters = offCourtSpecialists.length <= 1 ? [960] : offCourtSpecialists.length === 2 ? [800, 1120] : [760, 960, 1160];

  return (
    <div
      data-testid="starting-six-graphic"
      data-design="shield"
      data-team={side}
      data-set={setNumber}
      data-assets-ready={assetsReady ? 'true' : 'false'}
      style={{
        position: 'absolute',
        inset: 0,
        width: 1920,
        height: 1080,
        overflow: 'hidden',
        background: bgMode === 'transparent' ? 'transparent' : (bgColor || SHIELD_COLORS.bgBottom),
        color: headingColor,
        fontFamily,
      }}
    >
      {bgMode !== 'transparent' ? (
        <>
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: bgColor
                ? 'linear-gradient(165deg, ' + bgColor + ' 0%, #040d19 100%)'
                : 'radial-gradient(ellipse at 20% 45%, ' + SHIELD_COLORS.bgTop + ' 0%, ' + SHIELD_COLORS.bgMid + ' 35%, ' + SHIELD_COLORS.bgBottom + ' 80%)',
            }}
          />
          {!bgColor ? (
            <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(135deg, transparent 45%, ' + SHIELD_COLORS.bgBottomRight + ' 100%)' }} />
          ) : null}
          {showBgImage ? (
            <>
              <img
                src={asText(p.bgImage)!}
                alt=""
                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: p.bgImageFit === 'contain' ? 'contain' : 'cover', objectPosition: asText(p.bgImagePosition) || 'center' }}
              />
              <div style={{ position: 'absolute', inset: 0, background: asText(p.overlayColor) || '#000', opacity: overlayOpacity }} />
            </>
          ) : null}
          {/* Soft diagonal light streaks on the left */}
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: 'repeating-linear-gradient(115deg, rgba(165, 243, 252, 0.035) 0 28px, transparent 28px 120px)',
              opacity: 0.55,
              WebkitMaskImage: 'linear-gradient(90deg, rgba(0,0,0,0.9) 0%, rgba(0,0,0,0.25) 45%, transparent 70%)',
              maskImage: 'linear-gradient(90deg, rgba(0,0,0,0.9) 0%, rgba(0,0,0,0.25) 45%, transparent 70%)',
              pointerEvents: 'none',
            }}
          />
          <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(ellipse at 50% 48%, transparent 45%, rgba(2, 8, 16, 0.72) 100%)', pointerEvents: 'none' }} />
        </>
      ) : null}

      <ShieldCourtBackdrop accent={accent} animate={animate} netDuration={netDur} netExitDelay={cardDur + stagger * 5 + 0.1} />

      {/* Header top left (x 64-420, y 64-230) */}
      <div style={{ position: 'absolute', left: 64, top: 64, width: 420, display: 'flex', gap: 16, alignItems: 'flex-start', zIndex: 5 }}>
        {showLogos ? (
          <div style={{ width: 88, height: 88, borderRadius: '50%', padding: 4, background: 'rgba(4,20,32,0.9)', border: '3px solid ' + teamColor, boxShadow: '0 0 16px ' + colorWithAlpha(teamColor, 0.45), display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, overflow: 'hidden' }}>
            <TeamLogo src={teamLogo} name={teamName} shortName={asText(team?.shortName) || teamName} color={teamColor} textColor="#fff" size={76} style={{ borderRadius: '50%' }} />
          </div>
        ) : null}
        <div style={{ minWidth: 0 }}>
          {showHeading ? <div style={{ fontFamily: headingFont, fontSize: 56, fontWeight: 900, fontStyle: 'italic', textTransform: 'uppercase', lineHeight: 0.92, letterSpacing: '0.01em', color: headingColor, whiteSpace: 'nowrap' }}>{titleText}</div> : null}
          {showTeamNames ? <div data-testid="starting-six-team-name" style={{ marginTop: 6, fontFamily: headingFont, fontSize: 28, fontWeight: 800, textTransform: 'uppercase', color: accent, lineHeight: 1.05, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{teamName}</div> : null}
          <div style={{ marginTop: 8, display: 'inline-flex', alignItems: 'center', gap: 8, padding: '5px 12px', borderRadius: 999, background: 'rgba(4, 20, 32, 0.72)', border: '1px solid ' + colorWithAlpha(accent, 0.55), color: headingColor, fontSize: 13, fontWeight: 800, letterSpacing: '0.1em', textTransform: 'uppercase' }}>
            <span style={{ color: mutedColor }}>Set</span>
            <span className="tabular-score" style={{ color: accent, fontSize: 16, lineHeight: 1 }}>{setNumber}</span>
          </div>
          {subtitleText ? <div style={{ marginTop: 8, fontSize: 14, color: mutedColor, fontWeight: 600 }}>{subtitleText}</div> : null}
        </div>
      </div>

      {/* Coach top right (x 1500-1856, y 64) */}
      <div style={{ position: 'absolute', left: 1500, top: 64, width: 356, display: 'flex', justifyContent: 'flex-end', zIndex: 5 }}>
        {showCoach ? (
          <ShieldCoachChip name={coachName} photo={coachPhoto} accent={accent} />
        ) : null}
      </div>

      {/* Player cards on court */}
      {frontRowSlots.map((slot) => {
        const enterIdx = STARTING_SIX_ENTER_ORDER.indexOf(slot.pos);
        const delay = netDur + 0.08 + Math.max(0, enterIdx) * stagger;
        const left = (colCenters[slot.pos] || 960) - CARD_W / 2;
        return (
          <div key={'front-' + slot.pos} style={{ position: 'absolute', left, top: frontTop, width: CARD_W, height: CARD_H, zIndex: 10 }}>
            <ShieldPlayerCard
              player={slot.player}
              pos={slot.pos}
              accent={accent}
              teamColor={teamColor}
              teamLogoUrl={teamLogo}
              teamName={teamName}
              showLogo={showLogos}
              showPhoto={showPhotos}
              showCaptainBadge={showCaptainBadge}
              cardInfo={cardInfo}
              scale={CARD_W / 240}
              animate={animate}
              delay={delay}
              exitDelay={Math.max(0, (5 - enterIdx)) * (stagger * 0.5)}
              duration={cardDur}
              fontFamily={fontFamily}
              playerNameFontFamily={playerNameFont}
              testId="starting-six-player"
            />
          </div>
        );
      })}

      {backRowSlots.map((slot) => {
        const enterIdx = STARTING_SIX_ENTER_ORDER.indexOf(slot.pos);
        const delay = netDur + 0.08 + Math.max(0, enterIdx) * stagger;
        const left = (colCenters[slot.pos] || 960) - CARD_W / 2;
        return (
          <div key={'back-' + slot.pos} style={{ position: 'absolute', left, top: backTop, width: CARD_W, height: CARD_H, zIndex: 10 }}>
            <ShieldPlayerCard
              player={slot.player}
              pos={slot.pos}
              accent={accent}
              teamColor={teamColor}
              teamLogoUrl={teamLogo}
              teamName={teamName}
              showLogo={showLogos}
              showPhoto={showPhotos}
              showCaptainBadge={showCaptainBadge}
              cardInfo={cardInfo}
              scale={CARD_W / 240}
              animate={animate}
              delay={delay}
              exitDelay={Math.max(0, (5 - enterIdx)) * (stagger * 0.5)}
              duration={cardDur}
              fontFamily={fontFamily}
              playerNameFontFamily={playerNameFont}
              testId="starting-six-player"
            />
          </div>
        );
      })}

      {/* Libero (and optional DS) outside the court, below end line */}
      {offCourtSpecialists.length > 0 ? offCourtSpecialists.map((entry, idx) => {
        const centerX = liberoCenters[idx] ?? (960 + (idx - (offCourtSpecialists.length - 1) / 2) * 220);
        const left = centerX - CARD_W / 2;
        return (
          <div key={(entry.isLibero ? 'lib-' : 'ds-') + idx} style={{ position: 'absolute', left, top: 752, width: CARD_W, height: CARD_H, zIndex: 10 }}>
            <ShieldPlayerCard
              player={entry.player}
              pos={null}
              isLibero={entry.isLibero}
              isDefensiveSpecialist={entry.isDefensiveSpecialist}
              accent={accent}
              teamColor={teamColor}
              teamLogoUrl={teamLogo}
              teamName={teamName}
              showLogo={showLogos}
              showPhoto={showPhotos}
              showCaptainBadge={showCaptainBadge}
              cardInfo={cardInfo}
              scale={CARD_W / 240}
              animate={animate}
              delay={netDur + 0.08 + 6 * stagger + idx * 0.06}
              exitDelay={0}
              duration={liberoDur}
              fontFamily={fontFamily}
              playerNameFontFamily={playerNameFont}
              testId="starting-six-libero"
            />
          </div>
        );
      }) : null}

      {filledCount === 0 && (
        <div style={{ position: 'absolute', left: 0, right: 0, top: 500, textAlign: 'center', color: 'rgba(203,213,225,0.72)', fontSize: 18, fontWeight: 700, zIndex: 6 }}>
          No lineup saved for Set {setNumber} yet.
        </div>
      )}

      <div style={{ position: 'absolute', right: 18, bottom: 14, fontSize: 11, color: 'rgba(203,213,225,0.35)', fontWeight: 700, letterSpacing: '0.08em' }} data-testid="starting-six-ready">{assetsReady ? 'ready' : 'loading'}</div>
    </div>
  );
};

export const StartingSixCourtBoth: React.FC<{ match: AnyMatch; scene?: AnyScene; payload?: any }> = ({ match, scene, payload }) => {
  const p = { ...(scene?.payload || {}), ...(payload || {}) };
  if (asDesign(p.design) === 'wood') {
    return <StartingSixCourtBothLegacy match={match} scene={scene} payload={payload} />;
  }

  const setNumber = Math.max(1, Number(p.resolved?.setNumber || p.setNumber || match?.current_set) || 1);
  const A = useMemo(() => resolveShieldSlotsAndLiberos(match, 'A', setNumber, p), [match, setNumber, JSON.stringify(p.resolved || null), p.showLibero, p.liberoCount]);
  const B = useMemo(() => resolveShieldSlotsAndLiberos(match, 'B', setNumber, p), [match, setNumber, JSON.stringify(p.resolved || null), p.showLibero, p.liberoCount]);

  const reducedMotion = useReducedMotion();
  const cardInfo = asCardInfo(p.cardInfo);
  const showCaptainBadge = p.showCaptainBadge !== false;
  const showLogos = p.showLogos !== false;
  const showPhotos = p.showPhotos !== false;
  const showCoach = p.showCoach !== false && p.showStaff !== false;
  const bgMode = p.bgMode === 'transparent' || p.backgroundColor === 'transparent' ? 'transparent' : (p.bgMode === 'image' && p.bgImage ? 'image' : 'solid');
  const bgColor = asText(p.bgColor) || asText(p.backgroundColor);
  const fontFamily = asText(p.fontFamily) || '"Barlow Condensed", Inter, sans-serif';
  const headingColor = asText(p.headingColor) || asText(p.textColor) || SHIELD_COLORS.text;

  const accA = resolveShieldAccent(p, scene, A.team, 'A');
  const accB = resolveShieldAccent(p, scene, B.team, 'B');
  const nameA = asText(A.resolved?.name) || asText(A.team?.name) || asText(A.team?.shortName) || 'HOME';
  const nameB = asText(B.resolved?.name) || asText(B.team?.name) || asText(B.team?.shortName) || 'AWAY';
  const logoA = asText(A.resolved?.logoUrl) || asText(A.team?.logoUrl);
  const logoB = asText(B.resolved?.logoUrl) || asText(B.team?.logoUrl);
  const compLogo = asText(p.resolved?.match?.competitionLogoUrl) || asText((match as any)?.competitionLogoUrl);
  const tournament = asText(p.resolved?.match?.competition) || asText((match as any)?.tournament) || asText((match as any)?.competitionName);

  const motionCfg = p.motion || {};
  const animate = motionCfg.enabled !== false && !reducedMotion;
  const speed = animationSpeedMultiplier(p.animationSpeed ?? motionCfg.speed);
  const netDur = animate ? 0.42 * speed : 0;
  const cardDur = animate ? 0.44 * speed : 0;
  const stagger = animate ? 0.05 * speed : 0;

  const bothReady = A.filledCount === 6 && B.filledCount === 6;
  const cardScale = 0.62;
  const liberoScale = 0.58;
  const cardW = Math.round(240 * cardScale);
  const cardH = Math.round(300 * cardScale);

  const preloadUrls = useMemo(() => {
    const out = new Set<string>();
    [...A.slots, ...B.slots].forEach((s) => { const u = asText(s.player?.photoUrl) || asText(s.player?.thumbUrl); if (u) out.add(u); });
    [...A.liberos, ...B.liberos].forEach((pl: any) => { const u = asText(pl?.photoUrl) || asText(pl?.thumbUrl); if (u) out.add(u); });
    [logoA, logoB, compLogo].forEach((u) => { if (u) out.add(u); });
    return Array.from(out);
  }, [A.slots, B.slots, A.liberos, B.liberos, logoA, logoB, compLogo]);
  const assetsReady = usePreloadedImages(preloadUrls);

  return (
    <div
      data-testid="starting-six-both-graphic"
      data-design="shield"
      data-set={setNumber}
      data-assets-ready={assetsReady ? 'true' : 'false'}
      style={{
        position: 'absolute',
        inset: 0,
        width: 1920,
        height: 1080,
        overflow: 'hidden',
        background: bgMode === 'transparent' ? 'transparent' : (bgColor || SHIELD_COLORS.bgBottom),
        color: headingColor,
        fontFamily,
      }}
    >
      {bgMode !== 'transparent' ? (
        <>
          <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(165deg, ${SHIELD_COLORS.bgTop} 0%, ${SHIELD_COLORS.bgMid} 52%, ${SHIELD_COLORS.bgBottom} 100%)` }} />
          <div style={{ position: 'absolute', inset: 0, background: 'repeating-linear-gradient(132deg, rgba(165, 243, 252, 0.04) 0 42px, transparent 42px 136px)' }} />
          <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(ellipse at 50% 48%, transparent 50%, rgba(2, 8, 16, 0.72) 100%)' }} />
        </>
      ) : null}

      <div style={{ position: 'absolute', left: 64, right: 64, top: 38, bottom: 38 }}>
        <FitFrame minScale={0.7} style={{ width: '100%', height: '100%' }}>
          <div style={{ width: 1792, height: 1004, display: 'flex', flexDirection: 'column' }}>
            {/* Slim header for both teams */}
            <div
              style={{
                height: 68,
                display: 'grid',
                gridTemplateColumns: '1fr auto 1fr',
                alignItems: 'center',
                gap: 20,
                paddingBottom: 10,
                borderBottom: `1px solid ${colorWithAlpha(accA.accent, 0.35)}`,
                flexShrink: 0,
              }}
            >
              <div data-testid="starting-six-team" data-side="A" style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                {showLogos ? (
                  <div style={{ width: 48, height: 48, borderRadius: '50%', padding: 2, border: `3px solid ${accA.teamColor}`, background: 'rgba(4,20,32,0.9)', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', flexShrink: 0 }}>
                    <TeamLogo src={logoA} name={nameA} shortName={asText(A.team?.shortName) || nameA} color={accA.teamColor} textColor="#fff" size={40} style={{ borderRadius: '50%' }} />
                  </div>
                ) : null}
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 30, fontWeight: 900, textTransform: 'uppercase', lineHeight: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: '#fff' }}>{nameA}</div>
                  {showCoach && asText(A.team?.coachName) ? <div style={{ fontSize: 13, color: SHIELD_COLORS.muted, fontWeight: 700 }}>Coach: {A.team.coachName}</div> : null}
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 14, justifyContent: 'center' }}>
                {compLogo ? <img src={compLogo} alt={tournament || ''} style={{ maxHeight: 42, maxWidth: 160, objectFit: 'contain' }} /> : null}
                <div style={{ textAlign: 'center' }}>
                  <div style={{ fontSize: 36, fontWeight: 900, fontStyle: 'italic', textTransform: 'uppercase', lineHeight: 0.92 }}>{asText(p.title) || 'Starting Six'}</div>
                  <div style={{ fontSize: 14, fontWeight: 800, letterSpacing: '0.16em', color: accA.accent }}>SET {setNumber}</div>
                </div>
              </div>

              <div data-testid="starting-six-team" data-side="B" style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 12, minWidth: 0 }}>
                <div style={{ minWidth: 0, textAlign: 'right' }}>
                  <div style={{ fontSize: 30, fontWeight: 900, textTransform: 'uppercase', lineHeight: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: '#fff' }}>{nameB}</div>
                  {showCoach && asText(B.team?.coachName) ? <div style={{ fontSize: 13, color: SHIELD_COLORS.muted, fontWeight: 700 }}>Coach: {B.team.coachName}</div> : null}
                </div>
                {showLogos ? (
                  <div style={{ width: 48, height: 48, borderRadius: '50%', padding: 2, border: `3px solid ${accB.teamColor}`, background: 'rgba(4,20,32,0.9)', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', flexShrink: 0 }}>
                    <TeamLogo src={logoB} name={nameB} shortName={asText(B.team?.shortName) || nameB} color={accB.teamColor} textColor="#fff" size={40} style={{ borderRadius: '50%' }} />
                  </div>
                ) : null}
              </div>
            </div>

            {!bothReady ? (
              <div data-testid="starting-six-incomplete" style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <div style={{ padding: '24px 36px', borderRadius: 14, background: 'rgba(5, 24, 36, 0.9)', border: '2px solid rgba(245, 158, 11, 0.65)', textAlign: 'center' }}>
                  <div style={{ fontSize: 30, fontWeight: 900, textTransform: 'uppercase', color: '#fde68a' }}>Starting Six Incomplete</div>
                  <div style={{ marginTop: 8, fontSize: 18, color: '#e2e8f0' }}>
                    {nameA}: {A.filledCount}/6 · {nameB}: {B.filledCount}/6 for Set {setNumber}
                  </div>
                </div>
              </div>
            ) : (
              <div style={{ flex: 1, display: 'grid', gridTemplateColumns: '176px 1fr 176px', alignItems: 'center', gap: 16, paddingTop: 14 }}>
                {/* Home Libero outside Home's left end line */}
                <div data-testid="starting-six-libero-left" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 18 }}>
                  {A.liberos.map((pl: any, idx: number) => (
                    <ShieldPlayerCard
                      key={String(pl?.playerId || pl?.id || idx)}
                      player={pl}
                      isLibero
                      accent={accA.accent}
                      teamColor={accA.teamColor}
                      teamLogoUrl={logoA}
                      teamName={nameA}
                      showLogo={showLogos}
                      showPhoto={showPhotos}
                      showCaptainBadge={showCaptainBadge}
                      cardInfo={cardInfo}
                      scale={liberoScale}
                      animate={animate}
                      delay={animate ? netDur + 6 * stagger + idx * stagger : 0}
                      duration={cardDur}
                      fontFamily={fontFamily}
                      testId="starting-six-libero"
                    />
                  ))}
                </div>

                {/* Landscape court with vertical center net and Stage 53 position map */}
                <div style={{ position: 'relative', width: '100%', height: 876 }}>
                  <ShieldLandscapeCourtBackdrop accentA={accA.teamColor} accentB={accB.teamColor} animate={animate} netDuration={netDur} />
                  {A.slots.map((slot, idx) => {
                    const xy = getBothTeamsCourtPoint('A', slot.pos);
                    return (
                      <div key={`A-${slot.pos}`} style={{ position: 'absolute', left: `${xy.x}%`, top: `${xy.y}%`, marginLeft: -Math.round(cardW / 2), marginTop: -Math.round(cardH / 2), zIndex: 4 }}>
                        <ShieldPlayerCard
                          player={slot.player}
                          pos={slot.pos}
                          accent={accA.accent}
                          teamColor={accA.teamColor}
                          teamLogoUrl={logoA}
                          teamName={nameA}
                          showLogo={showLogos}
                          showPhoto={showPhotos}
                          showCaptainBadge={showCaptainBadge}
                          cardInfo={cardInfo}
                          scale={cardScale}
                          animate={animate}
                          delay={animate ? netDur * 0.5 + idx * stagger : 0}
                          duration={cardDur}
                          fontFamily={fontFamily}
                        />
                      </div>
                    );
                  })}
                  {B.slots.map((slot, idx) => {
                    const xy = getBothTeamsCourtPoint('B', slot.pos);
                    return (
                      <div key={`B-${slot.pos}`} style={{ position: 'absolute', left: `${xy.x}%`, top: `${xy.y}%`, marginLeft: -Math.round(cardW / 2), marginTop: -Math.round(cardH / 2), zIndex: 4 }}>
                        <ShieldPlayerCard
                          player={slot.player}
                          pos={slot.pos}
                          accent={accB.accent}
                          teamColor={accB.teamColor}
                          teamLogoUrl={logoB}
                          teamName={nameB}
                          showLogo={showLogos}
                          showPhoto={showPhotos}
                          showCaptainBadge={showCaptainBadge}
                          cardInfo={cardInfo}
                          scale={cardScale}
                          animate={animate}
                          delay={animate ? netDur * 0.5 + idx * stagger : 0}
                          duration={cardDur}
                          fontFamily={fontFamily}
                        />
                      </div>
                    );
                  })}
                </div>

                {/* Away Libero outside Away's right end line */}
                <div data-testid="starting-six-libero-right" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 18 }}>
                  {B.liberos.map((pl: any, idx: number) => (
                    <ShieldPlayerCard
                      key={String(pl?.playerId || pl?.id || idx)}
                      player={pl}
                      isLibero
                      accent={accB.accent}
                      teamColor={accB.teamColor}
                      teamLogoUrl={logoB}
                      teamName={nameB}
                      showLogo={showLogos}
                      showPhoto={showPhotos}
                      showCaptainBadge={showCaptainBadge}
                      cardInfo={cardInfo}
                      scale={liberoScale}
                      animate={animate}
                      delay={animate ? netDur + 6 * stagger + idx * stagger : 0}
                      duration={cardDur}
                      fontFamily={fontFamily}
                      testId="starting-six-libero"
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        </FitFrame>
      </div>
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

/* ── New professional Starting Six broadcast graphic (replaces legacy court presentation) ── */

type ResolvedTeam = any;
type ResolvedPayload = { setNumber: number; mode: 'home'|'away'|'both'; match: any; home: ResolvedTeam; away: ResolvedTeam };

function asHexColor(v: any, fallback: string) {
  const s = asText(v);
  return s && /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(s) ? s : fallback;
}

function normalizeStaff(team: any): Array<{ role: string; name: string; photoUrl?: string | null }> {
  const out: Array<{ role: string; name: string; photoUrl?: string | null }> = [];
  const push = (role: string, name: any, photoUrl?: any) => {
    const n = asText(name);
    if (!n) return;
    out.push({ role, name: n, photoUrl: asText(photoUrl) });
  };
  push('Team Manager', team?.managerName, team?.managerPhotoUrl);
  push('Assistant Manager', team?.assistantManagerName, team?.assistantManagerPhotoUrl);
  push('Head Coach', team?.coachName, team?.coachPhotoUrl);
  push('Assistant Coach', team?.assistantCoachName, team?.assistantCoachPhotoUrl);
  const staff = Array.isArray(team?.staff) ? team.staff : [];
  for (const m of staff) {
    const role = asText(m?.role);
    const name = asText(m?.name);
    if (!role || !name) continue;
    const low = role.toLowerCase();
    if (out.some((x) => x.role.toLowerCase() === low && x.name.toLowerCase() === name.toLowerCase())) continue;
    if (['manager', 'assistant manager', 'head coach', 'assistant coach', 'coach'].includes(low)) continue;
    out.push({ role, name, photoUrl: asText(m?.photoUrl) });
  }
  return out;
}

function resolvedTeamFromMatch(match: AnyMatch, side: 'A'|'B', setNumber: number): ResolvedTeam {
  const team = (match as any)?.teams?.[side] || {};
  const slots = startingSixLineup(team, setNumber).map((s) => ({
    pos: s.pos,
    playerId: (s.player as any)?.id || (s.player as any)?.playerId || null,
    jerseyNumber: (s.player as any)?.jerseyNumber ?? (s.player as any)?.number ?? null,
    name: asText((s.player as any)?.name) || asText((s.player as any)?.displayName) || '',
    position: asText((s.player as any)?.position),
    isCaptain: !!(s.player as any)?.isCaptain,
    isLibero: !!(s.player as any)?.isLibero,
    photoUrl: asText((s.player as any)?.photoUrl) || asText((s.player as any)?.thumbUrl) || asText((s.player as any)?.imageUrl),
    thumbUrl: asText((s.player as any)?.thumbUrl) || asText((s.player as any)?.photoUrl) || null,
  }));
  const roster = [...(Array.isArray(team?.roster) ? team.roster : []), ...(Array.isArray(team?.bench) ? team.bench : [])]
    .filter((p: any, index: number, list: any[]) => {
      const id = String(p?.id || p?.playerId || index);
      return list.findIndex((other: any, otherIndex: number) => String(other?.id || other?.playerId || otherIndex) === id) === index;
    });
  const onCourtIds = new Set(slots.map((s: any) => String(s.playerId || '')).filter(Boolean));
  const liberos = roster.filter((p: any) => p?.isLibero && !onCourtIds.has(String(p?.id || p?.playerId || ''))).map((p: any) => ({
    playerId: p?.id || p?.playerId || null,
    jerseyNumber: p?.jerseyNumber ?? p?.number ?? null,
    name: asText(p?.name) || asText(p?.displayName) || '',
    position: asText(p?.position),
    isCaptain: !!p?.isCaptain,
    isLibero: true,
    photoUrl: asText(p?.photoUrl) || asText(p?.thumbUrl) || asText(p?.imageUrl),
    thumbUrl: asText(p?.thumbUrl) || asText(p?.photoUrl) || null,
  }));
  return {
    side, teamId: team?.id || null,
    name: asText(team?.name) || asText(team?.shortName) || (side === 'A' ? 'Home Team' : 'Away Team'),
    shortName: asText(team?.shortName),
    logoUrl: asText(team?.logoUrl),
    primaryColor: asText(team?.primaryColor),
    secondaryColor: asText(team?.secondaryColor),
    textColor: asText(team?.textColor),
    coachName: asText(team?.coachName),
    coachPhotoUrl: asText(team?.coachPhotoUrl),
    assistantCoachName: asText(team?.assistantCoachName),
    assistantCoachPhotoUrl: asText(team?.assistantCoachPhotoUrl),
    managerName: asText(team?.managerName),
    assistantManagerName: asText(team?.assistantManagerName),
    staff: Array.isArray(team?.staff) ? team.staff : [],
    slots, starters: slots, liberos,
  };
}

function pickResolved(match: AnyMatch, scene: AnyScene, payload: any): ResolvedPayload {
  const p = { ...(scene?.payload || {}), ...(payload || {}) };
  const r = p.resolved || null;
  const setNumber = Math.max(1, Number(r?.setNumber || p.setNumber || match?.current_set) || 1);
  const rawMode = String(r?.mode || p.mode || p.team || p.side || 'both').toLowerCase();
  const mode: 'home'|'away'|'both' = rawMode === 'a' || rawMode === 'home' ? 'home' : rawMode === 'b' || rawMode === 'away' ? 'away' : 'both';
  const home = r?.home || resolvedTeamFromMatch(match, 'A', setNumber);
  const away = r?.away || resolvedTeamFromMatch(match, 'B', setNumber);
  const matchMeta = r?.match || {
    setNumber,
    competition: asText((match as any)?.tournament) || asText((match as any)?.competition?.name),
    tournament: asText((match as any)?.tournament),
    division: asText((match as any)?.division),
    matchNumber: (match as any)?.matchNumber ?? null,
    court: asText((match as any)?.court) || asText((match as any)?.venue),
    venue: asText((match as any)?.venue),
  };
  return { setNumber, mode, match: matchMeta, home, away };
}

function displayName(p: any) { return asText(p?.name) || asText(p?.displayName) || ''; }

const StartingSixPlayerCard: React.FC<{ player: any; index: number; accent: string; cfg: any }> = ({ player, index, accent, cfg }) => {
  const name = displayName(player) || `Player ${index + 1}`;
  const jersey = formatJersey(player?.jerseyNumber ?? player?.number);
  const pos = asText(player?.position) || '—';
  const photo = asText(player?.photoUrl) || asText(player?.thumbUrl);
  const missing = !displayName(player) && player?.jerseyNumber == null && !player?.playerId;
  return (
    <motion.div data-testid="starting-six-player" data-player-id={player?.playerId || player?.id || ''} data-jersey={jersey} initial={{ opacity: 0, y: 26 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease: EASE, delay: 0.08 + index * 0.05 }}
      style={{ background: cfg.cardBg, border: cfg.cardBorderWidth > 0 ? `${cfg.cardBorderWidth}px solid ${cfg.cardBorder}` : 'none', borderRadius: cfg.cardRadius, overflow: 'hidden', minWidth: 0, boxShadow: cfg.cardStyle === 'minimal' || cfg.cardStyle === 'outline' ? 'none' : '0 18px 40px rgba(0,0,0,0.28)' }}>
      <div style={{ position: 'relative', height: cfg.photoH, background: 'linear-gradient(180deg, rgba(255,255,255,0.08), rgba(0,0,0,0.35))', padding: cfg.imageFrameWidth ? cfg.imageFrameWidth : 0 }}>
        {photo && cfg.showPhotos ? (
          <img src={photo} alt={name} style={{ width: '100%', height: '100%', objectFit: cfg.imageFit as any, objectPosition: cfg.imagePosition, display: 'block', borderRadius: cfg.photoRadius, border: cfg.imageFrameWidth ? `${cfg.imageFrameWidth}px solid ${cfg.imageFrameColor || accent}` : undefined }} onError={(e: any) => { e.currentTarget.style.display = 'none'; }} />
        ) : (
          <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: cfg.photoRadius, background: `linear-gradient(180deg, ${colorWithAlpha(accent,0.28)}, rgba(0,0,0,0.25))` }}>
            <span style={{ fontSize: 72, fontWeight: cfg.headingWeight || 900, color: 'rgba(255,255,255,0.22)', fontFamily: cfg.headingFontFamily }}>{jersey || '—'}</span>
          </div>
        )}
        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, transparent 45%, rgba(0,0,0,0.78) 100%)' }} />
        <div style={{ position: 'absolute', top: 12, left: 12, background: accent, color: '#081018', minWidth: 52, padding: '6px 10px', fontSize: 28, fontWeight: 900, lineHeight: 1, textAlign: 'center', fontFamily: cfg.headingFontFamily, boxShadow: '0 8px 18px rgba(0,0,0,0.35)' }}>{jersey}</div>
        <div style={{ position: 'absolute', top: 12, right: 12, background: 'rgba(0,0,0,0.55)', color: '#fff', padding: '6px 10px', fontSize: 15, fontWeight: 800, letterSpacing: '0.12em', textTransform: 'uppercase', border: '1px solid rgba(255,255,255,0.16)' }}>{pos}</div>
        {player?.isCaptain ? <div style={{ position: 'absolute', bottom: 12, right: 12, width: 30, height: 30, borderRadius: 999, background: '#f59e0b', color: '#111827', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, fontWeight: 900 }}>C</div> : null}
      </div>
      <div style={{ padding: '14px 14px 16px', borderTop: `3px solid ${accent}`, textAlign: cfg.textAlign as any }}>
        <div style={{ fontSize: cfg.nameSize, fontWeight: cfg.playerNameWeight, lineHeight: cfg.lineHeight || 1.02, letterSpacing: cfg.playerNameLetterSpacing ? `${cfg.playerNameLetterSpacing}px` : undefined, textTransform: 'uppercase', color: cfg.headingColor, fontFamily: cfg.playerNameFontFamily, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={name}>{name}</div>
        <div style={{ marginTop: 6, fontSize: cfg.bodySize || 15, fontWeight: 700, letterSpacing: `${cfg.letterSpacing ?? 2}px`, color: cfg.mutedColor, textTransform: 'uppercase' }}>{missing ? 'Slot not set' : (asText(player?.position) || 'Starting player')}</div>
      </div>
    </motion.div>
  );
};

const StaffPill: React.FC<{ role: string; name: string; accent: string; cfg: any; prominent?: boolean }> = ({ role, name, accent, cfg, prominent }) => (
  <div data-testid="starting-six-staff" data-role={role} style={{ minWidth: 0, padding: prominent ? '12px 16px' : '10px 14px', background: cfg.staffPanelBg, border: cfg.cardBorderWidth > 0 ? `${cfg.cardBorderWidth}px solid ${cfg.cardBorder}` : 'none', borderLeft: `5px solid ${accent}`, borderRadius: 10 }}>
    <div style={{ fontSize: cfg.bodySize ? Math.max(9, cfg.bodySize - 4) : 12, fontWeight: 800, letterSpacing: `${Math.min(4, cfg.headingLetterSpacing ?? 3)}px`, color: cfg.mutedColor, textTransform: 'uppercase', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{role}</div>
    <div style={{ marginTop: 4, fontSize: prominent ? (cfg.headingSize ? Math.max(16, Math.round(cfg.headingSize * 0.35)) : 24) : 20, fontWeight: cfg.headingWeight, color: cfg.headingColor, lineHeight: 1.1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontFamily: cfg.headingFontFamily }}>{name}</div>
  </div>
);

const StartingSixTeamPanel: React.FC<{ team: ResolvedTeam; sideLabel: string; setNumber: number; cfg: any; compact?: boolean }> = ({ team, sideLabel, setNumber, cfg, compact }) => {
  const accent = asHexColor(team?.primaryColor, cfg.accentFallback);
  const starters = (Array.isArray(team?.starters) && team.starters.length ? team.starters : Array.isArray(team?.slots) ? team.slots : []).slice(0, 6);
  while (starters.length < 6) starters.push(null);
  const liberos = Array.isArray(team?.liberos) ? team.liberos : [];
  const staff = normalizeStaff(team);
  const primaryStaff = staff.filter((s) => ['Team Manager', 'Assistant Manager', 'Head Coach', 'Assistant Coach'].includes(s.role));
  const extraStaff = staff.filter((s) => !['Team Manager', 'Assistant Manager', 'Head Coach', 'Assistant Coach'].includes(s.role));
  const displayStaff = [...primaryStaff, ...extraStaff].slice(0, compact ? 4 : 6);
  const columns = compact ? 3 : cfg.cardColumns;
  return (
    <div data-testid="starting-six-team" data-side={team?.side || ''} style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: compact ? 14 : Math.max(10, cfg.cardGap || 18) }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 18, minWidth: 0, flexDirection: cfg.cardAlign === 'right' ? 'row-reverse' : 'row' }}>
        {cfg.showLogos ? <TeamLogoPlate team={{ ...team, logoUrl: team?.logoUrl }} shape={cfg.plateShape} size={compact ? 72 : 86} accent={accent} /> : null}
        <div style={{ minWidth: 0, flex: 1, textAlign: cfg.cardAlign as any }}>
          {cfg.showHeading ? <div style={{ fontSize: compact ? 16 : 18, fontWeight: 800, letterSpacing: `${cfg.headingLetterSpacing ?? 3}px`, color: accent, textTransform: 'uppercase' }}>{sideLabel} • STARTING SIX • SET {setNumber}</div> : null}
          {cfg.showTeamNames ? <div style={{ fontSize: compact ? 52 : (cfg.headingSize || 68), fontWeight: cfg.headingWeight, lineHeight: cfg.lineHeight || 0.92, letterSpacing: cfg.headingLetterSpacing ? `${cfg.headingLetterSpacing}px` : undefined, textTransform: 'uppercase', color: cfg.headingColor, fontFamily: cfg.headingFontFamily, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{team?.name || 'Team'}</div> : null}
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gap: compact ? 12 : Math.max(6, cfg.cardGap || 14) }}>
        {starters.map((pl: any, i: number) => <StartingSixPlayerCard key={String(pl?.playerId || pl?.id || i)} player={pl} index={i} accent={accent} cfg={{ ...cfg, photoH: compact ? 250 : 330, nameSize: compact ? 28 : (cfg.playerNameSize || 30) }} />)}
      </div>
      {(cfg.showLibero || cfg.showStaff) ? (
        <div style={{ display: 'grid', gridTemplateColumns: compact || !(cfg.showLibero && cfg.showStaff) ? '1fr' : 'minmax(280px, 0.9fr) minmax(0, 2.1fr)', gap: Math.max(8, cfg.cardGap || 14), alignItems: 'stretch' }}>
          {cfg.showLibero ? (
            <div style={{ background: cfg.staffPanelBg, border: cfg.cardBorderWidth > 0 ? `${cfg.cardBorderWidth}px solid ${cfg.cardBorder}` : 'none', borderRadius: Math.min(28, Math.max(0, cfg.cardRadius || 14)), padding: 14, minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 800, letterSpacing: `${cfg.headingLetterSpacing ?? 3}px`, color: asHexColor(cfg.liberoHighlight, accent), textTransform: 'uppercase', marginBottom: 10 }}>Libero</div>
              {liberos.length ? (
                <div style={{ display: 'grid', gap: 10 }}>
                  {liberos.slice(0, 2).map((pl: any, i: number) => {
                    const photo = asText(pl?.photoUrl) || asText(pl?.thumbUrl);
                    return (
                      <div key={String(pl?.playerId || pl?.id || i)} data-testid="starting-six-libero" style={{ display: 'grid', gridTemplateColumns: '72px minmax(0,1fr)', gap: 12, alignItems: 'center', background: 'rgba(0,0,0,0.18)', border: `1px solid ${cfg.cardBorder}`, borderLeft: `5px solid ${asHexColor(cfg.liberoHighlight, accent)}`, borderRadius: 10, padding: 8 }}>
                        <div style={{ width: 72, height: 72, borderRadius: cfg.photoRadius, overflow: 'hidden', background: 'rgba(255,255,255,0.08)' }}>
                          {photo && cfg.showPhotos ? <img src={photo} alt={displayName(pl)} style={{ width:'100%', height:'100%', objectFit: cfg.imageFit as any, objectPosition: cfg.imagePosition }} onError={(e:any)=>{e.currentTarget.style.display='none';}} /> : <div style={{width:'100%',height:'100%',display:'flex',alignItems:'center',justifyContent:'center',fontSize:24,fontWeight:cfg.headingWeight,color:'#fff'}}>{formatJersey(pl?.jerseyNumber)}</div>}
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: '0.18em', color: asHexColor(cfg.liberoHighlight, accent) }}>LIBERO</div>
                          <div style={{ fontSize: cfg.playerNameSize ? Math.max(18, cfg.playerNameSize - 4) : 26, fontWeight: cfg.playerNameWeight, color: cfg.headingColor, lineHeight: cfg.lineHeight || 1.05, textTransform: 'uppercase', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontFamily: cfg.headingFontFamily }}>{displayName(pl) || 'Libero'}</div>
                          <div style={{ fontSize: cfg.bodySize || 14, color: cfg.mutedColor, fontWeight: 700 }}>#{formatJersey(pl?.jerseyNumber)} {pl?.position ? `• ${pl.position}` : ''}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : <div style={{ fontSize: 16, color: cfg.mutedColor, padding: '10px 0' }}>No libero assigned</div>}
            </div>
          ) : null}
          {cfg.showStaff ? (
            <div style={{ background: cfg.staffPanelBg, border: cfg.cardBorderWidth > 0 ? `${cfg.cardBorderWidth}px solid ${cfg.cardBorder}` : 'none', borderRadius: Math.min(28, Math.max(0, cfg.cardRadius || 14)), padding: 14, minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 800, letterSpacing: `${cfg.headingLetterSpacing ?? 3}px`, color: cfg.mutedColor, textTransform: 'uppercase', marginBottom: 10 }}>Team Management & Staff</div>
              {displayStaff.length ? (
                <div style={{ display: 'grid', gridTemplateColumns: compact ? 'repeat(2, minmax(0,1fr))' : 'repeat(4, minmax(0,1fr))', gap: 10 }}>
                  {displayStaff.map((s, i) => <StaffPill key={`${s.role}-${s.name}-${i}`} role={s.role} name={s.name} accent={i < 2 ? accent : 'rgba(255,255,255,0.5)'} cfg={cfg} prominent={i < 2} />)}
                </div>
              ) : <div style={{ fontSize: 16, color: cfg.mutedColor, padding: '10px 0' }}>No team staff assigned</div>}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};

function buildStartingSixCfg(p: any, fallbackAccent: string) {
  const accent = asHexColor(p.accentColor, fallbackAccent);
  const bgMode = p.bgMode === 'transparent' || p.bgMode === 'image' ? p.bgMode : (asText(p.bgImage) ? 'image' : 'solid');
  const bgColor = asText(p.backgroundColor) === 'transparent'
    ? 'transparent'
    : (asText(p.bgColor) || asText(p.backgroundColor) || STARTING_SIX_COLORS.background);
  const bgImage = asText(p.bgImage) || asText(p.backgroundImage);
  const showBgImage = bgMode === 'image' && p.showBgImage !== false && !!bgImage;
  const overlayColor = asText(p.overlayColor) || '#000000';
  const overlayOpacity = clamp(num(p.overlayOpacity, 0.48), 0, 0.95);
  const textColor = asText(p.textColor) || STARTING_SIX_COLORS.text;
  const headingColor = asText(p.headingColor) || textColor;
  const mutedColor = asText(p.mutedColor) || STARTING_SIX_COLORS.muted;
  const fontFamily = asText(p.fontFamily) || '"Barlow Condensed", Inter, sans-serif';
  const headingFontFamily = asText(p.headingFontFamily) || fontFamily;
  const playerNameFontFamily = asText(p.playerNameFontFamily) || headingFontFamily;
  const cardStyle = ['solid', 'outline', 'minimal'].includes(String(p.cardStyle)) ? String(p.cardStyle) : 'glass';
  const cardBg = asText(p.cardBg) || asText(p.playerCardBackground)
    || (cardStyle === 'solid' ? '#121826' : cardStyle === 'outline' || cardStyle === 'minimal' ? 'transparent' : 'rgba(255,255,255,0.06)');
  const cardBorder = asText(p.cardBorder) || asText(p.playerCardBorder) || 'rgba(255,255,255,0.14)';
  const cardBorderWidth = cardStyle === 'minimal' ? 0 : clamp(num(p.cardBorderWidth, 1), 0, 12);
  const cardRadius = clamp(num(p.cardRadius, 14), 0, 28);
  const imageFit = p.imageFit === 'contain' ? 'contain' : 'cover';
  const imagePosition = asText(p.imagePosition) || 'center 18%';
  const imageShape = ['square', 'circle', 'cutout'].includes(String(p.imageShape)) ? String(p.imageShape) : 'rounded';
  const imageRadius = clamp(num(p.imageRadius, 0), 0, 80);
  const photoRadius = imageShape === 'circle' ? 999 : imageShape === 'square' ? 0 : Math.max(imageRadius, cardRadius);
  return {
    accent, bgMode, bgColor, bgImage, showBgImage, overlayColor, overlayOpacity, textColor, headingColor, mutedColor,
    fontFamily, headingFontFamily, playerNameFontFamily, cardBg, cardBorder, cardBorderWidth, cardRadius, cardStyle,
    imageFit, imagePosition, imageShape, photoRadius,
    imageFrameColor: asText(p.imageFrameColor),
    imageFrameWidth: clamp(num(p.imageFrameWidth, 0), 0, 20),
    headingSize: num(p.headingSize, 0) || null,
    bodySize: num(p.bodySize, 0) || null,
    playerNameSize: num(p.playerNameSize, 0) || null,
    playerNameWeight: clamp(num(p.fontWeight, 0), 100, 900) || 900,
    headingWeight: clamp(num(p.headingWeight, 0), 100, 900) || 900,
    textAlign: ['center', 'right'].includes(String(p.textAlign)) ? String(p.textAlign) : 'left',
    cardAlign: ['center', 'right'].includes(String(p.cardAlign)) ? String(p.cardAlign) : 'left',
    letterSpacing: p.letterSpacing != null && p.letterSpacing !== '' ? num(p.letterSpacing, 0) : null,
    headingLetterSpacing: p.headingLetterSpacing != null && p.headingLetterSpacing !== '' ? num(p.headingLetterSpacing, 0) : null,
    lineHeight: num(p.lineHeight, 0) || null,
    cardGap: num(p.cardGap, 0) || 0,
    cardColumns: Number(p.cardColumns) === 3 ? 3 : 6,
    showLogos: p.showLogos !== false,
    showPhotos: p.showPhotos !== false,
    showHeading: p.showHeading !== false,
    showTeamNames: p.showTeamNames !== false,
    showLibero: p.showLibero !== false,
    showStaff: p.showStaff !== false,
    plateShape: asPlateShape(p.plateShape),
    liberoHighlight: asHexColor(p.liberoHighlightColor, accent),
    staffPanelBg: asText(p.staffPanelBg) || 'rgba(255,255,255,0.05)',
    title: asText(p.title) || 'Starting Six',
    subtitle: asText(p.subtitle),
    note: asText(p.note),
    footer: asText(p.footer),
    accentFallback: accent,
  };
}

export const StartingSixGraphic: React.FC<{ match: AnyMatch; scene?: AnyScene; payload?: any }> = ({ match, scene, payload }) => {
  const p = { ...(scene?.payload || {}), ...(payload || {}) };
  const resolved = pickResolved(match, scene, payload);
  const mode = resolved.mode === 'both' ? ((String(p.team || p.side || 'A').toUpperCase() === 'B' || String(p.team || p.side || '').toUpperCase() === 'AWAY') ? 'away' : 'home') : resolved.mode;
  const team = mode === 'away' ? resolved.away : resolved.home;
  const sideLabel = mode === 'away' ? 'AWAY' : 'HOME';
  const cfg = buildStartingSixCfg(p, asHexColor(team?.primaryColor, mode === 'away' ? '#c084fc' : '#38bdf8'));
  const setNumber = resolved.setNumber;
  const matchMeta = resolved.match || {};
  const comp = asText(matchMeta.competition) || asText(matchMeta.tournament) || asText((match as any)?.tournament) || 'MATCH';
  const subtitleParts = [asText(matchMeta.venue) || asText(matchMeta.court), asText(matchMeta.division)].filter(Boolean);
  const subtitleLine = cfg.subtitle || subtitleParts.join(' • ');
  const paddingY = clamp(num(p.contentPadding, SAFE.y), 24, 110);
  const paddingX = clamp(num(p.contentPadding, SAFE.x), 24, 140);
  return (
    <div data-testid="starting-six-graphic" style={{ position: 'absolute', inset: 0, width: 1920, height: 1080, overflow: 'hidden', color: cfg.textColor, fontFamily: cfg.fontFamily, background: cfg.bgMode === 'transparent' ? 'transparent' : cfg.bgColor }}>
      {cfg.showBgImage ? <img src={cfg.bgImage!} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: asText(p.bgImageFit) === 'contain' ? 'contain' : 'cover', objectPosition: asText(p.bgImagePosition) || 'center' }} /> : null}
      {cfg.bgMode !== 'transparent' || cfg.showBgImage ? <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(135deg, ${cfg.overlayColor} 0%, rgba(0,0,0,${Math.max(0, cfg.overlayOpacity - 0.12)}) 55%, rgba(0,0,0,${cfg.overlayOpacity}) 100%)` }} /> : null}
      <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(ellipse at top left, ${colorWithAlpha(asHexColor(team?.primaryColor, cfg.accent), 0.28)}, transparent 45%)` }} />
      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 8, background: `linear-gradient(90deg, ${asHexColor(team?.primaryColor, cfg.accent)}, ${asHexColor(team?.secondaryColor, '#ffffff')})` }} />
      <div style={{ position: 'relative', zIndex: 2, height: '100%', padding: `${paddingY}px ${paddingX}px ${Math.max(20, paddingY - 6)}px`, display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 24 }}>
          <div style={{ textAlign: cfg.cardAlign as any }}>
            <div style={{ fontSize: cfg.bodySize || 18, fontWeight: 800, letterSpacing: `${cfg.headingLetterSpacing ?? 5}px`, color: cfg.mutedColor, textTransform: 'uppercase' }}>{comp}</div>
            {cfg.showHeading ? <div style={{ marginTop: 4, fontSize: cfg.headingSize || 72, fontWeight: cfg.headingWeight, lineHeight: cfg.lineHeight || 0.88, letterSpacing: cfg.headingLetterSpacing ? `${cfg.headingLetterSpacing}px` : undefined, textTransform: 'uppercase', fontFamily: cfg.headingFontFamily, color: cfg.headingColor }}>{cfg.title}</div> : null}
            {subtitleLine ? <div style={{ marginTop: 8, fontSize: cfg.bodySize || 24, color: cfg.mutedColor, fontWeight: 600 }}>{subtitleLine}</div> : null}
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ display: 'inline-block', padding: '10px 18px', background: asHexColor(team?.primaryColor, cfg.accent), color: '#081018', fontSize: cfg.bodySize || 24, fontWeight: 900, letterSpacing: '0.14em', textTransform: 'uppercase' }}>Set {setNumber}</div>
            {matchMeta.matchNumber ? <div style={{ marginTop: 10, fontSize: 20, color: cfg.mutedColor, fontWeight: 700, letterSpacing: '0.12em' }}>MATCH {matchMeta.matchNumber}</div> : null}
          </div>
        </div>
        <div style={{ flex: 1, minHeight: 0 }}>
          <StartingSixTeamPanel team={team} sideLabel={sideLabel} setNumber={setNumber} cfg={{ ...cfg, accentFallback: asHexColor(team?.primaryColor, cfg.accent) }} />
        </div>
        {cfg.note || cfg.footer ? <div style={{ display: 'flex', justifyContent: 'space-between', gap: 24, fontSize: cfg.bodySize ? Math.max(12, cfg.bodySize - 6) : 18, color: cfg.mutedColor, borderTop: `1px solid ${asText(p.separatorColor) || 'rgba(255,255,255,0.12)'}`, paddingTop: 10 }}><span>{cfg.note}</span><span>{cfg.footer}</span></div> : null}
      </div>
    </div>
  );
};

export const StartingSixBothGraphic: React.FC<{ match: AnyMatch; scene?: AnyScene; payload?: any }> = ({ match, scene, payload }) => {
  const p = { ...(scene?.payload || {}), ...(payload || {}) };
  const resolved = pickResolved(match, scene, payload);
  const cfg = buildStartingSixCfg(p, '#38bdf8');
  const setNumber = resolved.setNumber;
  const matchMeta = resolved.match || {};
  const comp = asText(matchMeta.competition) || asText(matchMeta.tournament) || asText((match as any)?.tournament) || 'MATCH';
  const subtitleParts = [asText(matchMeta.venue) || asText(matchMeta.court), asText(matchMeta.division)].filter(Boolean);
  const TeamMini: React.FC<{ team: ResolvedTeam; sideLabel: string; align: 'left'|'right' }> = ({ team, sideLabel, align }) => {
    const teamOverride = align === 'left' ? asText(p.teamAColor) : asText(p.teamBColor);
    const accent = asHexColor(teamOverride, asHexColor(team?.primaryColor, align === 'left' ? '#38bdf8' : '#c084fc'));
    const starters = (Array.isArray(team?.starters) && team.starters.length ? team.starters : Array.isArray(team?.slots) ? team.slots : []).slice(0, 6);
    while (starters.length < 6) starters.push(null);
    const liberos = Array.isArray(team?.liberos) ? team.liberos : [];
    const staff = normalizeStaff(team).slice(0, 4);
    // Two rows of three keeps the combined frame balanced: each team gets a
    // generous 6-player block instead of six cramped cards above empty space.
    const panelCols = 3 as number;
    return (
      <div data-testid="starting-six-team" data-side={team?.side || (align === 'left' ? 'A' : 'B')} style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: Math.max(8, cfg.cardGap || 12), background: 'rgba(255,255,255,0.03)', border: cfg.cardBorderWidth > 0 ? `${cfg.cardBorderWidth}px solid ${cfg.cardBorder}` : 'none', borderRadius: Math.min(36, Math.max(0, cfg.cardRadius || 18)), padding: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexDirection: align === 'right' ? 'row-reverse' : 'row' }}>
          {cfg.showLogos ? <TeamLogo src={asText(team?.logoUrl)} name={team?.name || sideLabel} shortName={team?.shortName || team?.name || sideLabel} color={accent} textColor="#081018" size={72} /> : null}
          <div style={{ minWidth: 0, textAlign: align === 'right' ? 'right' : 'left' }}>
            {cfg.showHeading ? <div style={{ fontSize: cfg.bodySize ? Math.max(10, cfg.bodySize - 6) : 14, fontWeight: 800, letterSpacing: `${cfg.headingLetterSpacing ?? 3}px`, color: accent, textTransform: 'uppercase' }}>{sideLabel}</div> : null}
            {cfg.showTeamNames ? <div style={{ fontSize: cfg.headingSize ? Math.round(cfg.headingSize * 0.62) : 44, fontWeight: cfg.headingWeight, lineHeight: cfg.lineHeight || 0.95, letterSpacing: cfg.headingLetterSpacing ? `${cfg.headingLetterSpacing}px` : undefined, textTransform: 'uppercase', color: cfg.headingColor, fontFamily: cfg.headingFontFamily, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{team?.name || sideLabel}</div> : null}
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${panelCols}, minmax(0, 1fr))`, gap: Math.max(6, cfg.cardGap || 10) }}>
          {starters.map((pl: any, i: number) => <StartingSixPlayerCard key={String(pl?.playerId || pl?.id || `${sideLabel}-${i}`)} player={pl} index={i} accent={accent} cfg={{ ...cfg, photoH: panelCols === 6 ? 130 : 190, nameSize: panelCols === 6 ? 18 : 22 }} />)}
        </div>
        {(cfg.showLibero || cfg.showStaff) ? (
          <div style={{ display: 'grid', gridTemplateColumns: cfg.showLibero && cfg.showStaff ? 'minmax(0, 0.9fr) minmax(0, 1.1fr)' : '1fr', gap: Math.max(6, cfg.cardGap || 10) }}>
            {cfg.showLibero ? <div style={{ background: cfg.staffPanelBg, border: cfg.cardBorderWidth > 0 ? `${cfg.cardBorderWidth}px solid ${cfg.cardBorder}` : 'none', borderRadius: 12, padding: 10 }}>
              <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: `${cfg.headingLetterSpacing ?? 2}px`, color: accent, textTransform: 'uppercase', marginBottom: 8 }}>Libero</div>
              {liberos.length ? liberos.slice(0,1).map((pl: any, i: number) => (
                <div key={String(pl?.playerId || i)} style={{ display:'flex', alignItems:'center', gap:10, minWidth:0 }}>
                  <div style={{ width: 52, height: 52, borderRadius: cfg.photoRadius, overflow:'hidden', background:'rgba(255,255,255,0.08)', flex:'0 0 auto' }}>
                    {asText(pl?.photoUrl) && cfg.showPhotos ? <img src={asText(pl?.photoUrl)!} alt="" style={{ width:'100%', height:'100%', objectFit: cfg.imageFit as any, objectPosition: cfg.imagePosition }} /> : <div style={{width:'100%',height:'100%',display:'flex',alignItems:'center',justifyContent:'center',fontWeight:cfg.headingWeight}}>{formatJersey(pl?.jerseyNumber)}</div>}
                  </div>
                  <div style={{ minWidth:0 }}>
                    <div style={{ fontSize: 20, fontWeight: cfg.playerNameWeight, textTransform:'uppercase', whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis', fontFamily: cfg.headingFontFamily, color: cfg.headingColor }}>{displayName(pl) || 'Libero'}</div>
                    <div style={{ fontSize: cfg.bodySize ? Math.max(9, cfg.bodySize - 8) : 12, color: cfg.mutedColor, fontWeight: 700 }}>#{formatJersey(pl?.jerseyNumber)} • LIBERO</div>
                  </div>
                </div>
              )) : <div style={{ fontSize: 14, color: cfg.mutedColor }}>No libero assigned</div>}
            </div> : null}
            {cfg.showStaff ? <div style={{ background: cfg.staffPanelBg, border: cfg.cardBorderWidth > 0 ? `${cfg.cardBorderWidth}px solid ${cfg.cardBorder}` : 'none', borderRadius: 12, padding: 10 }}>
              <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: `${cfg.headingLetterSpacing ?? 2}px`, color: cfg.mutedColor, textTransform: 'uppercase', marginBottom: 8 }}>Management</div>
              <div style={{ display:'grid', gridTemplateColumns:'repeat(2, minmax(0,1fr))', gap: 8 }}>
                {staff.length ? staff.map((s, i) => (
                  <div key={`${s.role}-${i}`} style={{ minWidth:0 }}>
                    <div style={{ fontSize: 10, fontWeight: 800, letterSpacing:'0.12em', color: cfg.mutedColor, textTransform:'uppercase', whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{s.role}</div>
                    <div style={{ fontSize: 16, fontWeight: cfg.headingWeight, color: cfg.headingColor, whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{s.name}</div>
                  </div>
                )) : <div style={{ fontSize: 14, color: cfg.mutedColor }}>No staff assigned</div>}
              </div>
            </div> : null}
          </div>
        ) : null}
      </div>
    );
  };
  const paddingY = clamp(num(p.contentPadding, SAFE.y), 24, 110);
  const paddingX = clamp(num(p.contentPadding, SAFE.x), 24, 140);
  const subtitleLine = cfg.subtitle || subtitleParts.join(' • ');
  return (
    <div data-testid="starting-six-both-graphic" style={{ position: 'absolute', inset: 0, width: 1920, height: 1080, overflow: 'hidden', color: cfg.textColor, fontFamily: cfg.fontFamily, background: cfg.bgMode === 'transparent' ? 'transparent' : cfg.bgColor }}>
      {cfg.showBgImage ? <img src={cfg.bgImage!} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: asText(p.bgImageFit) === 'contain' ? 'contain' : 'cover', objectPosition: asText(p.bgImagePosition) || 'center' }} /> : null}
      {cfg.bgMode !== 'transparent' || cfg.showBgImage ? <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(180deg, rgba(0,0,0,${Math.max(0,cfg.overlayOpacity-0.1)}) 0%, rgba(0,0,0,${cfg.overlayOpacity}) 100%)` }} /> : null}
      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 8, background: `linear-gradient(90deg, ${asText(p.teamAColor) || '#38bdf8'}, #ffffff, ${asText(p.teamBColor) || '#c084fc'})` }} />
      <div style={{ position: 'relative', zIndex: 2, height: '100%', padding: `${paddingY}px ${paddingX}px ${Math.max(20, paddingY - 6)}px`, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 24 }}>
          <div style={{ textAlign: cfg.cardAlign as any }}>
            <div style={{ fontSize: cfg.bodySize || 18, fontWeight: 800, letterSpacing: `${cfg.headingLetterSpacing ?? 5}px`, color: cfg.mutedColor, textTransform: 'uppercase' }}>{comp}</div>
            {cfg.showHeading ? <div style={{ marginTop: 4, fontSize: cfg.headingSize || 64, fontWeight: cfg.headingWeight, lineHeight: cfg.lineHeight || 0.9, letterSpacing: cfg.headingLetterSpacing ? `${cfg.headingLetterSpacing}px` : undefined, textTransform: 'uppercase', fontFamily: cfg.headingFontFamily, color: cfg.headingColor }}>{cfg.title}</div> : null}
            {subtitleLine ? <div style={{ marginTop: 8, fontSize: cfg.bodySize || 22, color: cfg.mutedColor, fontWeight: 600 }}>{subtitleLine}</div> : null}
          </div>
          <div style={{ padding: '10px 18px', background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.14)', fontSize: cfg.bodySize || 24, fontWeight: 900, letterSpacing: '0.14em', textTransform: 'uppercase', color: cfg.headingColor }}>Set {setNumber}</div>
        </div>
        <div style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18 }}>
          <TeamMini team={resolved.home} sideLabel="HOME" align="left" />
          <TeamMini team={resolved.away} sideLabel="AWAY" align="right" />
        </div>
      </div>
    </div>
  );
};

export const TEMPLATE_COMPONENTS: Record<string, React.FC<any>> = {
  ...SCENE_COMPONENTS,
  MATCH_INTRO: MatchIntroGraphic,
  TEAM_INTRO: TeamIntroGraphic,
  STARTING_LINEUP: StartingLineupGraphic,
  STARTING_SIX: StartingSixGraphic,
  STARTING_SIX_BOTH: StartingSixBothGraphic,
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

