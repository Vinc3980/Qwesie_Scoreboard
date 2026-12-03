export type SchedulerInput = {
  teamIds: string[];
  teamNames?: Record<string, string>;
  startDate: string;
  endDate?: string | null;
  weekdays?: number[]; // 0=Sun..6=Sat
  timeSlots: string[]; // HH:mm
  courts: Array<{ id?: string; name: string; venueId?: string | null; venueName?: string | null }>;
  matchDurationMinutes: number;
  restMinutes?: number;
  maxMatchesPerCourtPerDay?: number | null;
  blackoutDates?: string[]; // YYYY-MM-DD
  minRestDaysPerTeam?: number;
  preventSameTeamTwiceInDay?: boolean;
  doubleRoundRobin?: boolean;
  stage?: string | null;
  divisionId?: string | null;
  division?: string | null;
  category?: string | null;
  seed?: string | number;
  idempotencyToken?: string | null;
};

export type ScheduledFixture = {
  key: string;
  homeTeamId: string;
  awayTeamId: string;
  homeTeamName?: string;
  awayTeamName?: string;
  scheduledAt: string;
  court: string;
  courtId?: string | null;
  venueId?: string | null;
  venueName?: string | null;
  division?: string | null;
  divisionId?: string | null;
  category?: string | null;
  stage?: string | null;
  round: string;
  roundNumber: number;
  matchday: number;
  leg: number;
  durationMinutes: number;
};

export type SchedulerConflict = {
  type: 'TEAM_DOUBLE_BOOKED' | 'COURT_DOUBLE_BOOKED' | 'REST_VIOLATION' | 'SAME_DAY_TEAM' | 'MAX_COURT_PER_DAY' | 'BLACKOUT_DATE' | 'CATEGORY_MISMATCH';
  message: string;
  fixtureKeys: string[];
};

function hashSeed(seed: string | number | undefined) {
  const s = String(seed ?? 'default');
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function mulberry32(a: number) { return function() { let t = a += 0x6D2B79F5; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function shuffle<T>(arr: T[], rnd: () => number) { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

function parseHHmm(hhmm: string) { const [h, m] = String(hhmm || '18:00').split(':').map(Number); return { h: Number.isFinite(h) ? h : 18, m: Number.isFinite(m) ? m : 0 }; }
function ymd(d: Date) { return d.toISOString().slice(0, 10); }
function addDays(d: Date, n: number) { const x = new Date(d); x.setUTCDate(x.getUTCDate() + n); return x; }

export function generateRoundRobinSchedule(input: SchedulerInput): { fixtures: ScheduledFixture[]; conflicts: SchedulerConflict[]; seed: string; unmetConstraints: string[] } {
  const seed = String(input.seed ?? `${input.divisionId || input.division || 'div'}:${input.startDate}:${input.teamIds.join(',')}`);
  const rnd = mulberry32(hashSeed(seed));
  const teamIds = input.teamIds.filter(Boolean);
  const unmetConstraints: string[] = [];
  if (teamIds.length < 2) return { fixtures: [], conflicts: [], seed, unmetConstraints: ['At least 2 teams required'] };

  const order = input.seed ? shuffle(teamIds, rnd) : [...teamIds]; // deterministic; if seed provided shuffle, else keep given order
  if (order.length % 2 === 1) order.push('BYE');
  const n = order.length;
  const rounds: Array<Array<[string, string]>> = [];
  const arr = [...order];
  for (let r = 0; r < n - 1; r++) {
    const pairs: Array<[string, string]> = [];
    for (let i = 0; i < n / 2; i++) {
      const a = arr[i], b = arr[n - 1 - i];
      if (a !== 'BYE' && b !== 'BYE') pairs.push(r % 2 === 0 ? [a, b] : [b, a]);
    }
    rounds.push(pairs);
    arr.splice(1, 0, arr.pop() as string);
  }
  const allRounds = input.doubleRoundRobin ? [...rounds, ...rounds.map(pr => pr.map(([a, b]) => [b, a] as [string, string]))] : rounds;

  const slots = (input.timeSlots?.length ? input.timeSlots : ['18:00']).map(s => String(s));
  const courts = (input.courts?.length ? input.courts : [{ name: '1' }]).map(c => ({ name: String(c.name), id: c.id || null, venueId: c.venueId || null, venueName: c.venueName || null }));
  const start = new Date(input.startDate);
  if (Number.isNaN(start.getTime())) throw new Error('Invalid startDate');
  start.setUTCHours(0, 0, 0, 0);
  const end = input.endDate ? new Date(input.endDate) : null;
  if (end) { end.setUTCHours(23,59,59,999); }
  const allowedWeekdays = Array.isArray(input.weekdays) && input.weekdays.length ? new Set(input.weekdays) : null;
  const blackout = new Set((input.blackoutDates || []).filter(Boolean));
  const duration = Math.max(30, Number(input.matchDurationMinutes) || 90);
  const maxPerCourtDay = input.maxMatchesPerCourtPerDay ? Math.max(1, Number(input.maxMatchesPerCourtPerDay)) : null;
  const preventSameDay = input.preventSameTeamTwiceInDay !== false; // default true
  const minRestDays = Math.max(0, Number(input.minRestDaysPerTeam) || 0);

  // Build available day/slot/court slots
  const available: Array<{ date: Date; slot: string; court: typeof courts[number] }> = [];
  let cursor = new Date(start);
  const maxDays = 366;
  for (let d = 0; d < maxDays; d++) {
    if (end && cursor.getTime() > end.getTime()) break;
    const dayKey = ymd(cursor);
    const weekday = cursor.getUTCDay();
    if ((!allowedWeekdays || allowedWeekdays.has(weekday)) && !blackout.has(dayKey)) {
      for (const slot of slots) for (const court of courts) available.push({ date: new Date(cursor), slot, court });
    }
    cursor = addDays(cursor, 1);
  }

  const fixtures: ScheduledFixture[] = [];
  const conflicts: SchedulerConflict[] = [];
  const byTeamDay = new Map<string, number>(); // team:day -> count
  const byCourtDay = new Map<string, number>();
  const lastPlayedDay = new Map<string, string>();

  let slotIdx = 0;
  let matchday = 1;
  for (let ri = 0; ri < allRounds.length; ri++) {
    let matchesInDay = 0;
    const roundDateKeyRef = { key: '' };
    for (const [homeTeamId, awayTeamId] of allRounds[ri]) {
      // find next available slot satisfying constraints
      let placed = false;
      for (let i = slotIdx; i < available.length; i++) {
        const s = available[i];
        const dayKey = ymd(s.date);
        const teamAKey = `${homeTeamId}:${dayKey}`;
        const teamBKey = `${awayTeamId}:${dayKey}`;
        const courtDayKey = `${s.court.id || s.court.name}:${dayKey}`;
        if (preventSameDay && ((byTeamDay.get(teamAKey) || 0) > 0 || (byTeamDay.get(teamBKey) || 0) > 0)) continue;
        if (maxPerCourtDay && (byCourtDay.get(courtDayKey) || 0) >= maxPerCourtDay) continue;
        if (minRestDays > 0) {
          const la = lastPlayedDay.get(homeTeamId); const lb = lastPlayedDay.get(awayTeamId);
          if (la) { const diff = (new Date(dayKey).getTime() - new Date(la).getTime()) / 86400000; if (diff < minRestDays) continue; }
          if (lb) { const diff = (new Date(dayKey).getTime() - new Date(lb).getTime()) / 86400000; if (diff < minRestDays) continue; }
        }
        const { h, m } = parseHHmm(s.slot);
        const dt = new Date(s.date); dt.setUTCHours(h, m, 0, 0);
        const fx: ScheduledFixture = {
          key: `${seed}:${ri + 1}:${homeTeamId}:${awayTeamId}`,
          homeTeamId, awayTeamId,
          homeTeamName: input.teamNames?.[homeTeamId],
          awayTeamName: input.teamNames?.[awayTeamId],
          scheduledAt: dt.toISOString(),
          court: s.court.name,
          courtId: s.court.id || null,
          venueId: s.court.venueId || null,
          venueName: s.court.venueName || null,
          division: input.division || null,
          divisionId: input.divisionId || null,
          category: input.category || null,
          stage: input.stage || null,
          round: `Round ${ri + 1}`,
          roundNumber: ri + 1,
          matchday,
          leg: input.doubleRoundRobin && ri >= rounds.length ? 2 : 1,
          durationMinutes: duration,
        };
        fixtures.push(fx);
        byTeamDay.set(teamAKey, (byTeamDay.get(teamAKey) || 0) + 1);
        byTeamDay.set(teamBKey, (byTeamDay.get(teamBKey) || 0) + 1);
        byCourtDay.set(courtDayKey, (byCourtDay.get(courtDayKey) || 0) + 1);
        lastPlayedDay.set(homeTeamId, dayKey); lastPlayedDay.set(awayTeamId, dayKey);
        slotIdx = i + 1;
        if (!roundDateKeyRef.key) roundDateKeyRef.key = dayKey;
        if (roundDateKeyRef.key !== dayKey) { matchday++; roundDateKeyRef.key = dayKey; }
        matchesInDay++;
        placed = true;
        break;
      }
      if (!placed) {
        unmetConstraints.push(`Could not place ${homeTeamId} vs ${awayTeamId} in Round ${ri + 1} with current constraints`);
      }
    }
    matchday++;
    // advance slotIdx to next day boundary to keep rounds grouped by day roughly
    while (slotIdx < available.length) {
      const cur = ymd(available[Math.max(0, slotIdx - 1)]?.date || start);
      const next = ymd(available[slotIdx].date);
      if (next !== cur) break;
      slotIdx++;
    }
  }

  // conflict detection pass
  const seenTeamSlot = new Map<string, string[]>();
  const seenCourtSlot = new Map<string, string[]>();
  for (const f of fixtures) {
    const slotKey = f.scheduledAt;
    const dayKey = f.scheduledAt.slice(0,10);
    for (const tid of [f.homeTeamId, f.awayTeamId]) {
      const k = `${tid}:${slotKey}`; const arr = seenTeamSlot.get(k) || []; arr.push(f.key); seenTeamSlot.set(k, arr);
      const dk = `${tid}:${dayKey}`; const darr = seenTeamSlot.get(`day:${dk}`) || []; darr.push(f.key); seenTeamSlot.set(`day:${dk}`, darr);
    }
    const ck = `${f.courtId || f.court}:${slotKey}`; const carr = seenCourtSlot.get(ck) || []; carr.push(f.key); seenCourtSlot.set(ck, carr);
  }
  for (const [k, keys] of seenTeamSlot.entries()) {
    if (k.startsWith('day:')) continue;
    if (keys.length > 1) conflicts.push({ type: 'TEAM_DOUBLE_BOOKED', message: `Team double-booked at ${k.split(':').pop()}`, fixtureKeys: keys });
  }
  for (const [k, keys] of seenCourtSlot.entries()) {
    if (keys.length > 1) conflicts.push({ type: 'COURT_DOUBLE_BOOKED', message: `Court double-booked at ${k.split(':').slice(-1)[0]}`, fixtureKeys: keys });
  }
  if (preventSameDay) {
    for (const [k, keys] of seenTeamSlot.entries()) {
      if (!k.startsWith('day:')) continue;
      if (keys.length > 1) conflicts.push({ type: 'SAME_DAY_TEAM', message: `Team plays more than once on ${k.split(':').pop()}`, fixtureKeys: keys });
    }
  }

  return { fixtures, conflicts, seed, unmetConstraints };
}
