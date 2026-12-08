import { prisma } from '../config/database.js';
import {
  generateOutputToken,
  hashOutputToken,
  openOutputToken,
  outputTokenPrefix,
  sealOutputToken,
} from '../utils/outputToken.js';

export const OUTPUT_MODES = ['full', 'overlay', 'clean', 'preview'] as const;
export type OutputMode = (typeof OUTPUT_MODES)[number];

export const OUTPUT_MODE_LABELS: Record<OutputMode, string> = {
  full: 'Full scoreboard',
  overlay: 'Overlay graphics',
  clean: 'Clean transparent',
  preview: 'Preview',
};

export const OUTPUT_MODE_DESCRIPTIONS: Record<OutputMode, string> = {
  full: 'Complete presentation: scoreboard plus the active broadcast graphic.',
  overlay: 'Active broadcast graphics only (lower thirds, line-ups, cues), transparent.',
  clean: 'Scoreboard only on a transparent background, ready to composite over video.',
  preview: 'Same composition as Full, with a checkerboard backdrop and a preview badge.',
};

export function normalizeOutputMode(value: unknown): OutputMode {
  const raw = String(value || '').trim().toLowerCase();
  return (OUTPUT_MODES as readonly string[]).includes(raw) ? (raw as OutputMode) : 'full';
}

function matchSummary(match: any) {
  if (!match) return null;
  return {
    id: match.id,
    status: match.status,
    revision: match.revision ?? 0,
    homeTeamName: match.homeTeamName,
    awayTeamName: match.awayTeamName,
    court: match.court ?? null,
    scheduledAt: match.scheduledAt ?? null,
  };
}

function shapeOutput(row: any) {
  const token = openOutputToken(row.tokenSealed);
  return {
    id: row.id,
    name: row.name,
    matchId: row.matchId,
    mode: normalizeOutputMode(row.mode),
    modeLabel: OUTPUT_MODE_LABELS[normalizeOutputMode(row.mode)],
    enabled: !!row.enabled && !row.revokedAt,
    revoked: !!row.revokedAt,
    revokedAt: row.revokedAt ?? null,
    lastSeenAt: row.lastSeenAt ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    tokenPrefix: row.tokenPrefix,
    token: token || null,
    match: matchSummary(row.match),
  };
}

const OUTPUT_INCLUDE = {
  match: {
    select: {
      id: true,
      status: true,
      revision: true,
      homeTeamName: true,
      awayTeamName: true,
      court: true,
      scheduledAt: true,
    },
  },
} as any;

export class BroadcastOutputService {
  static async list(matchId?: string | null) {
    const where: any = {};
    if (matchId) where.matchId = String(matchId);
    const rows = await (prisma as any).broadcastOutput.findMany({
      where,
      include: OUTPUT_INCLUDE,
      orderBy: [{ createdAt: 'desc' }],
    });
    return rows.map(shapeOutput);
  }

  static async create(input: { name?: string | null; matchId: string; mode?: string | null }) {
    const matchId = String(input.matchId || '').trim();
    if (!matchId) throw new OutputHttpError(400, 'A match is required for a broadcast output');
    const match = await prisma.match.findUnique({
      where: { id: matchId },
      select: { id: true, homeTeamName: true, awayTeamName: true },
    });
    if (!match) throw new OutputHttpError(404, 'Match not found');

    const mode = normalizeOutputMode(input.mode);
    const name = String(input.name || '').trim().slice(0, 80)
      || `${OUTPUT_MODE_LABELS[mode]} — ${match.homeTeamName} vs ${match.awayTeamName}`;

    const token = generateOutputToken();
    const row = await (prisma as any).broadcastOutput.create({
      data: {
        name,
        matchId,
        mode,
        tokenHash: hashOutputToken(token),
        tokenPrefix: outputTokenPrefix(token),
        tokenSealed: sealOutputToken(token),
        enabled: true,
      },
      include: OUTPUT_INCLUDE,
    });
    return shapeOutput(row);
  }

  static async update(id: string, input: { name?: string | null; mode?: string | null; enabled?: boolean | null }) {
    const existing = await (prisma as any).broadcastOutput.findUnique({ where: { id } });
    if (!existing) throw new OutputHttpError(404, 'Output not found');

    const data: any = {};
    if (input.name !== undefined && input.name !== null) {
      const name = String(input.name).trim().slice(0, 80);
      if (!name) throw new OutputHttpError(400, 'Output name cannot be empty');
      data.name = name;
    }
    if (input.mode !== undefined && input.mode !== null) data.mode = normalizeOutputMode(input.mode);
    if (input.enabled !== undefined && input.enabled !== null) {
      if (existing.revokedAt) {
        throw new OutputHttpError(409, 'This token has been revoked. Regenerate the token to use the output again.');
      }
      data.enabled = !!input.enabled;
    }
    if (!Object.keys(data).length) return shapeOutput({ ...existing, match: null });

    const row = await (prisma as any).broadcastOutput.update({ where: { id }, data, include: OUTPUT_INCLUDE });
    return shapeOutput(row);
  }

  /** Rotate the capability token and make the output usable again. */
  static async regenerate(id: string) {
    const existing = await (prisma as any).broadcastOutput.findUnique({ where: { id } });
    if (!existing) throw new OutputHttpError(404, 'Output not found');
    const token = generateOutputToken();
    const row = await (prisma as any).broadcastOutput.update({
      where: { id },
      data: {
        tokenHash: hashOutputToken(token),
        tokenPrefix: outputTokenPrefix(token),
        tokenSealed: sealOutputToken(token),
        enabled: true,
        revokedAt: null,
      },
      include: OUTPUT_INCLUDE,
    });
    return shapeOutput(row);
  }

  /** Invalidate the token immediately. The row stays visible for the operator. */
  static async revoke(id: string) {
    const existing = await (prisma as any).broadcastOutput.findUnique({ where: { id } });
    if (!existing) throw new OutputHttpError(404, 'Output not found');
    const row = await (prisma as any).broadcastOutput.update({
      where: { id },
      data: { enabled: false, revokedAt: new Date() },
      include: OUTPUT_INCLUDE,
    });
    return shapeOutput(row);
  }

  static async remove(id: string) {
    const existing = await (prisma as any).broadcastOutput.findUnique({ where: { id } });
    if (!existing) throw new OutputHttpError(404, 'Output not found');
    await (prisma as any).broadcastOutput.delete({ where: { id } });
    return { id };
  }

  /**
   * Resolve a capability token for the public renderer. Only the bound match is
   * exposed, and only when the token is enabled and has not been revoked.
   */
  static async resolvePublic(token: string) {
    const clean = String(token || '').trim();
    if (!clean || clean.length < 20 || clean.length > 120) {
      throw new OutputHttpError(404, 'Output not found');
    }
    const row = await (prisma as any).broadcastOutput.findUnique({
      where: { tokenHash: hashOutputToken(clean) },
      include: OUTPUT_INCLUDE,
    });
    if (!row || !row.enabled || row.revokedAt || !row.match) {
      throw new OutputHttpError(404, 'Output not found or disabled');
    }

    // Throttle last-seen writes: overlays re-resolve periodically.
    const seen = row.lastSeenAt ? new Date(row.lastSeenAt).getTime() : 0;
    if (!seen || Date.now() - seen > 15_000) {
      try {
        await (prisma as any).broadcastOutput.update({
          where: { id: row.id },
          data: { lastSeenAt: new Date() },
        });
      } catch {
        // Last-seen is informational only; never fail the renderer for it.
      }
    }

    return {
      id: row.id,
      name: row.name,
      mode: normalizeOutputMode(row.mode),
      modeLabel: OUTPUT_MODE_LABELS[normalizeOutputMode(row.mode)],
      matchId: row.matchId,
      match: matchSummary(row.match),
    };
  }
}

export class OutputHttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
