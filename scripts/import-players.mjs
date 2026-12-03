#!/usr/bin/env node
/**
 * Simple roster import script using the new Players import API.
 * Usage:
 *   node scripts/import-players.mjs --file roster.csv --teamId <id> --base http://localhost:5000 --token <jwt>
 *   node scripts/import-players.mjs --file roster.csv --teamCode HOM --base http://localhost:5000 --token <jwt>
 */
import fs from 'node:fs';

const args = process.argv.slice(2);
const get = (k, d='') => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] ?? d : d; };
const file = get('file');
const teamId = get('teamId');
const base = get('base', 'http://localhost:5000').replace(/\/$/, '');
const token = get('token', process.env.AUTH_TOKEN || '');
const dryRun = args.includes('--dry-run');
const mode = get('mode', 'merge');

if (!file) { console.error('Missing --file'); process.exit(1); }
const text = fs.readFileSync(file, 'utf8');
const res = await fetch(`${base}/api/v1/players/import`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  body: JSON.stringify({ text, teamId: teamId || undefined, dryRun, mode, confirmCreateUnknownPlayers: true }),
});
const json = await res.json();
if (!res.ok || !json.success) {
  console.error('Import failed', json.error || json);
  process.exit(1);
}
console.log(JSON.stringify(json.data.summary, null, 2));
const invalid = (json.data.rows || []).filter(r => !r.valid);
if (invalid.length) {
  console.error('Invalid rows:');
  for (const r of invalid) console.error(`Row ${r.rowNumber}:`, r.errors.map(e => e.message).join('; '));
  process.exit(dryRun ? 0 : 2);
}
