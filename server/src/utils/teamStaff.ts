import { resolveStoredUrl } from '../storage/index.js';

export type TeamStaffRow = { role: string; name: string; photoUrl?: string | null };

/**
 * Build the ordered, non-empty staff list for a team.
 *
 * Only roles that actually have a saved name are returned; the Starting Six
 * graphic never renders empty or placeholder staff rows. Additional staff come
 * from the saved `staffJson` array and keep their saved order.
 */
export function staffMembers(team: any): TeamStaffRow[] {
  const rows: TeamStaffRow[] = [];
  const seen = new Set<string>();
  const add = (role: string, name: any, photoUrl?: string | null) => {
    const value = String(name || '').trim();
    if (!value) return;
    // Primary fields and the free-form staff list can describe the same person.
    // Never show the same role/name twice on air.
    const key = `${role.toLowerCase()}|${value.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    rows.push({ role, name: value, ...(photoUrl ? { photoUrl } : {}) });
  };
  add('Team Manager', team?.managerName);
  add('Assistant Manager', team?.assistantManagerName);
  add('Head Coach', team?.coachName, resolveStoredUrl(team?.coachPhotoKey) || null);
  add('Assistant Coach', team?.assistantCoachName);
  const extra = Array.isArray(team?.staffJson) ? team.staffJson : [];
  for (const row of extra) {
    const role = String(row?.role || '').trim();
    const name = String(row?.name || '').trim();
    if (role && name) add(role, name);
  }
  return rows;
}
