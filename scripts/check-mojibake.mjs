#!/usr/bin/env node
import fs from 'fs';
import path from 'path';

const root = process.cwd();
const IGNORE = new Set(['node_modules', 'dist', '.git', 'coverage', '.turbo']);
const TEXT = /\.(ts|tsx|js|mjs|cjs|json|md|html|css|yml|yaml|txt)$/i;
// Common UTF-8-as-latin1 mojibake sequences.
const BAD = [
  '\u00E2\u20AC\u2122', // ’
  '\u00E2\u20AC\u0153', // “
  '\u00E2\u20AC\u009D', // ”
  '\u00E2\u20AC\u201C', // –
  '\u00E2\u20AC\u201D', // —
  '\u00E2\u20AC\u00A6', // …
  '\u00E2\u20AC\u00A2', // •
  '\u00C2\u00A0',       // NBSP mojibake
];

const hits = [];
function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORE.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (TEXT.test(e.name)) {
      const t = fs.readFileSync(p, 'utf8');
      const found = BAD.filter(s => t.includes(s));
      if (found.length) hits.push({ file: path.relative(root, p), count: found.length });
      if (t.charCodeAt(0) === 0xFEFF) hits.push({ file: path.relative(root, p), count: 'BOM' });
    }
  }
}
walk(root);
if (hits.length) {
  console.error('Mojibake/BOM detected:');
  for (const h of hits) console.error(` - ${h.file} (${h.count})`);
  process.exit(1);
}
console.log('No mojibake/BOM detected.');
