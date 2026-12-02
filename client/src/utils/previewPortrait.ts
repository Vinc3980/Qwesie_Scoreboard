/**
 * Local, dependency-free portrait art for preview/screenshot data. These are
 * deliberately abstract silhouettes (no third-party imagery) so the broadcast
 * previews show the intended composition without hitting the network.
 */
export function previewPortrait(input: {
  initials: string;
  label?: string | number;
  color: string;
  jersey?: boolean;
  skin?: string;
}): string {
  const initials = String(input.initials || '?').slice(0, 3).toUpperCase();
  const label = input.label == null ? '' : String(input.label);
  const skin = input.skin || '#a9704f';
  const jersey = input.jersey === false ? '#1f2937' : input.color;
  const svg = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" role="img">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${input.color}" stop-opacity="0.95"/>
      <stop offset="1" stop-color="#0b1220"/>
    </linearGradient>
    <linearGradient id="shirt" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${jersey}"/>
      <stop offset="1" stop-color="#0f172a"/>
    </linearGradient>
  </defs>
  <rect width="200" height="200" fill="url(#bg)"/>
  <circle cx="100" cy="150" r="88" fill="rgba(255,255,255,0.06)"/>
  <circle cx="100" cy="76" r="38" fill="${skin}"/>
  <path d="M94 44c20-8 40 4 42 24-16-2-30-6-42-24z" fill="#1f2937" opacity="0.85"/>
  <path d="M28 200c6-52 34-78 72-78s66 26 72 78z" fill="url(#shirt)"/>
  <path d="M72 200c4-28 12-46 28-52 16 6 24 24 28 52z" fill="rgba(255,255,255,0.16)"/>
  <text x="100" y="167" font-family="Arial, Helvetica, sans-serif" font-size="42" font-weight="700" fill="#ffffff" text-anchor="middle" opacity="0.95">${label}</text>
  <text x="100" y="192" font-family="Arial, Helvetica, sans-serif" font-size="15" font-weight="700" letter-spacing="2" fill="#ffffff" text-anchor="middle" opacity="0.72">${initials}</text>
</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/**
 * Build a set lineup from display names in rotation order. Index 0 is P1.
 * The court graphic maps each slot through the canonical Stage 13 layout.
 */
export function previewSetLineups(
  players: Array<{ id: string; jerseyNumber: number; name: string; position?: string | null; photoUrl?: string | null; thumbUrl?: string | null; isCaptain?: boolean; isLibero?: boolean }>,
): Array<{ setNumber: number; slots: any[] }> {
  return Array.from({ length: 5 }, (_, setIndex) => {
    const setNumber = setIndex + 1;
    // Rotate the visual slot mapping each set while keeping the same squad.
    const rotation = setIndex % 6;
    const slots = players.map((player, index) => {
      const rotationPos = ((index + rotation) % 6) + 1;
      return { ...player, rotationPos };
    });
    return { setNumber, slots };
  });
}
