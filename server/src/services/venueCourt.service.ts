import { courtSlug, nameKey, normalizeName } from '@qwesie/shared';

type Tx = any;

function clean(v: unknown, max = 120): string {
  return normalizeName(String(v ?? '')).slice(0, max);
}

export async function findOrCreateVenue(
  tx: Tx,
  input: { name: string; city?: string | null; address?: string | null; capacity?: number | null; defaultVenueType?: string | null; country?: string | null },
) {
  const name = clean(input.name, 120);
  if (!name) return null;
  const key = nameKey(name);
  // Case-insensitive match: prefer exact nameKey, then fallback to normalized comparison.
  const candidates = await tx.venue.findMany({ where: { OR: [{ nameKey: key }, { name: { equals: name, mode: 'insensitive' } }] }, take: 20 });
  const found = candidates.find((v: any) => nameKey(v.nameKey || v.name) === key) || candidates[0];
  if (found) {
    // Fill missing nameKey/defaults opportunistically.
    const patch: any = {};
    if (!found.nameKey) patch.nameKey = key;
    if (input.city && !found.city) patch.city = clean(input.city, 80);
    if (input.address && !found.address) patch.address = clean(input.address, 200);
    if (input.country && !found.country) patch.country = clean(input.country, 80);
    if (input.capacity != null && found.capacity == null) patch.capacity = Number(input.capacity);
    if (input.defaultVenueType && !found.defaultVenueType) patch.defaultVenueType = clean(input.defaultVenueType, 30);
    if (Object.keys(patch).length) return await tx.venue.update({ where: { id: found.id }, data: patch });
    return found;
  }
  try {
    return await tx.venue.create({
      data: {
        name,
        nameKey: key,
        city: clean(input.city, 80) || null,
        address: clean(input.address, 200) || null,
        country: clean(input.country, 80) || null,
        capacity: input.capacity != null && input.capacity !== ('' as any) ? Number(input.capacity) : null,
        defaultVenueType: clean(input.defaultVenueType, 30) || null,
        active: true,
      },
    });
  } catch (_e) {
    // Race: try again
    const again = await tx.venue.findMany({ where: { name: { equals: name, mode: 'insensitive' } }, take: 10 });
    return again.find((v: any) => nameKey(v.name) === key) || again[0] || null;
  }
}

async function uniqueCourtSlug(tx: Tx, baseName: string, venueId: string | null, excludeId?: string) {
  const base = courtSlug(baseName) || 'court';
  let candidate = base;
  for (let i = 1; i <= 200; i++) {
    const existing = await tx.court.findFirst({ where: { slug: candidate, ...(excludeId ? { NOT: { id: excludeId } } : {}) }, select: { id: true } });
    if (!existing) return candidate;
    candidate = `${base}-${i + 1}`.slice(0, 48);
  }
  return `${base}-${Date.now().toString(36)}`.slice(0, 48);
}

export async function findOrCreateCourt(
  tx: Tx,
  input: { name: string; venueId?: string | null; code?: string | null; surface?: string | null },
) {
  const name = clean(input.name, 120);
  if (!name) return null;
  const key = nameKey(name);
  const venueId = input.venueId || null;
  const where: any = venueId ? { venueId } : {};
  const candidates = await tx.court.findMany({ where, take: 500, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] });
  const found = candidates.find((c: any) => nameKey(c.nameKey || c.name) === key && (venueId ? c.venueId === venueId : true))
    || (!venueId ? candidates.find((c: any) => nameKey(c.nameKey || c.name) === key) : null);
  if (found) {
    const patch: any = {};
    if (!found.nameKey) patch.nameKey = key;
    if (!found.slug) patch.slug = await uniqueCourtSlug(tx, found.name, venueId, found.id);
    if (input.code && !found.code) patch.code = clean(input.code, 40);
    if (input.surface && !found.surface) patch.surface = clean(input.surface, 40);
    if (venueId && !found.venueId) patch.venueId = venueId;
    if (Object.keys(patch).length) return await tx.court.update({ where: { id: found.id }, data: patch });
    return found;
  }
  const slug = await uniqueCourtSlug(tx, name, venueId);
  try {
    return await tx.court.create({
      data: {
        name,
        nameKey: key,
        slug,
        venueId,
        code: clean(input.code, 40) || null,
        surface: clean(input.surface, 40) || null,
        active: true,
      },
    });
  } catch (_e) {
    const again = await tx.court.findMany({ where: venueId ? { venueId } : {}, take: 500 });
    const m = again.find((c: any) => nameKey(c.name) === key);
    if (m) return m;
    // slug conflict fallback
    return await tx.court.create({ data: { name, nameKey: key, slug: await uniqueCourtSlug(tx, name + '-2', venueId), venueId, code: clean(input.code, 40) || null, surface: clean(input.surface, 40) || null, active: true } }).catch(() => null);
  }
}

export async function resolveVenueCourtForMatch(tx: Tx, data: any, existingMatch?: any) {
  const remember = data?.rememberVenueCourt !== false; // default true when creating from wizard
  let venueId: string | null | undefined = data?.venueId !== undefined ? (data.venueId || null) : undefined;
  let courtId: string | null | undefined = data?.courtId !== undefined ? (data.courtId || null) : undefined;
  const venueNameIn = clean(data?.venueName, 120);
  const courtNameIn = clean(data?.court, 120);

  let venue: any = null;
  let court: any = null;

  if (courtId) {
    court = await tx.court.findUnique({ where: { id: courtId }, include: { venue: true } }).catch(() => null);
    if (court) {
      if (venueId === undefined) venueId = court.venueId || null;
      if (!court.slug) {
        const slug = await uniqueCourtSlug(tx, court.name, court.venueId || null, court.id);
        court = await tx.court.update({ where: { id: court.id }, data: { slug, nameKey: court.nameKey || nameKey(court.name) } }).catch(() => court);
      }
    } else {
      courtId = null;
    }
  }

  if (venueId) {
    venue = await tx.venue.findUnique({ where: { id: venueId } }).catch(() => null);
    if (!venue) venueId = null;
    else if (!venue.nameKey) venue = await tx.venue.update({ where: { id: venue.id }, data: { nameKey: nameKey(venue.name) } }).catch(() => venue);
  }

  // Free-text find/create
  if (!venue && venueNameIn && remember && data?.venueName !== undefined) {
    venue = await findOrCreateVenue(tx, { name: venueNameIn, defaultVenueType: data?.venueType || null });
    if (venue) venueId = venue.id;
  } else if (!venue && venueNameIn && !remember) {
    // typed only, do not create record
    venueId = null;
  }

  if (!court && courtNameIn && data?.court !== undefined) {
    const vId = venue?.id || (typeof venueId === 'string' ? venueId : null);
    if (remember) {
      court = await findOrCreateCourt(tx, { name: courtNameIn, venueId: vId });
      if (court) {
        courtId = court.id;
        if (court.venueId && venueId === undefined) venueId = court.venueId;
      }
    } else {
      // No creation, but try to match existing record by normalized name.
      const key = nameKey(courtNameIn);
      const candidates = await tx.court.findMany({ where: vId ? { venueId: vId } : {}, take: 500 });
      court = candidates.find((c: any) => nameKey(c.nameKey || c.name) === key) || null;
      if (court) courtId = court.id;
      else courtId = null;
    }
  }

  // If court selected but venue not explicitly set, inherit court venue.
  if (court?.venueId && !venueId) venueId = court.venueId;
  if (venueId && !venue) venue = await tx.venue.findUnique({ where: { id: venueId } }).catch(() => null);

  // If courtId given but name also given inconsistently, keep court record name as source of truth.
  const courtName = court?.name || courtNameIn || (data?.court === undefined ? undefined : clean(data?.court, 120));

  return {
    venueId: venueId !== undefined ? venueId : (existingMatch?.venueId ?? undefined),
    courtId: courtId !== undefined ? courtId : (existingMatch?.courtId ?? undefined),
    courtName,
    venue: venue || null,
    court: court || null,
  };
}
