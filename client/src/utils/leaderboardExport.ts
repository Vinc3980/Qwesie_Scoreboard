import type { LeaderboardThemeConfig } from '@qwesie/shared';

export interface ExportRow {
  [key: string]: any;
  rank?: number;
  playerId?: string;
  name?: string;
  teamName?: string;
  teamShortName?: string;
  teamLogoUrl?: string | null;
  photoUrl?: string | null;
  index?: number;
  indexPerSet?: number;
  perSet?: number;
  matchesPlayed?: number;
  setsPlayed?: number;
  trend?: number | null;
  trendDirection?: string | null;
  position?: string | null;
  value?: number;
}

export interface ExportOptions {
  title: string;
  subtitle?: string | null;
  rows: ExportRow[];
  theme?: Partial<LeaderboardThemeConfig> | null;
  formula?: string | null;
  coverage?: string | null;
  columns?: Array<{ key: keyof ExportRow; label: string; digits?: number }>;
}

export function downloadBlob(name: string, blob: Blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function csvCell(value: any) {
  const s = value == null ? '' : String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function leaderboardCsv(opts: ExportOptions): string {
  const cols = opts.columns || [
    { key: 'rank', label: 'rank' },
    { key: 'name', label: 'player' },
    { key: 'teamName', label: 'team' },
    { key: 'position', label: 'position' },
    { key: 'index', label: 'index' },
    { key: 'indexPerSet', label: 'index_per_set' },
    { key: 'matchesPlayed', label: 'matches' },
    { key: 'setsPlayed', label: 'sets' },
    { key: 'trend', label: 'trend' },
  ];
  const lines = [cols.map(c => csvCell(c.label)).join(',')];
  for (const r of opts.rows) lines.push(cols.map(c => csvCell(r[c.key])).join(','));
  return lines.join('\n');
}

export function exportLeaderboardCsv(name: string, opts: ExportOptions) {
  downloadBlob(name, new Blob([leaderboardCsv(opts)], { type: 'text/csv;charset=utf-8;' }));
}

function fitName(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let s = text;
  while (s.length > 3 && ctx.measureText(s + '…').width > maxWidth) s = s.slice(0, -1);
  return s + '…';
}

export function renderLeaderboardCanvas(opts: ExportOptions): HTMLCanvasElement {
  const W = 1920, H = 1080;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const theme = opts.theme || {};
  const colors = (theme.colors || {}) as any;
  const bg = colors.background && !String(colors.background).startsWith('rgba') ? colors.background : '#0b1220';
  const text = colors.text || '#ffffff';
  const muted = colors.mutedText || '#9fb0c8';
  const accent = colors.accent || '#f59e0b';
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W * 0.25, 0, 0, W * 0.25, 0, W * 0.7);
  glow.addColorStop(0, 'rgba(245,158,11,0.16)');
  glow.addColorStop(1, 'rgba(245,158,11,0)');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = accent; ctx.fillRect(64, 56, 8, 108);
  ctx.fillStyle = accent; ctx.font = '800 22px Inter, system-ui, sans-serif';
  ctx.fillText('PERFORMANCE INDEX', 92, 82);
  ctx.fillStyle = text; ctx.font = '900 58px Inter, system-ui, sans-serif';
  ctx.fillText(opts.title, 92, 140);
  if (opts.subtitle) {
    ctx.fillStyle = muted; ctx.font = '600 26px Inter, system-ui, sans-serif';
    ctx.fillText(opts.subtitle, 92, 176);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(64, 198); ctx.lineTo(W - 64, 198); ctx.stroke();

  const cols = opts.columns || [
    { key: 'rank', label: '#' },
    { key: 'name', label: 'Player' },
    { key: 'teamName', label: 'Team' },
    { key: 'position', label: 'Pos' },
    { key: 'index', label: 'Index', digits: 2 },
    { key: 'indexPerSet', label: 'Index / Set', digits: 2 },
    { key: 'matchesPlayed', label: 'MP' },
    { key: 'trend', label: 'Trend', digits: 2 },
  ] as Array<{ key: keyof ExportRow; label: string; digits?: number }>;
  const left = 64, right = W - 64, rowTop = 224, rowH = Math.min(78, Math.floor((H - rowTop - 96) / Math.max(1, opts.rows.length)));
  const widths = [70, 720, 320, 100, 180, 190, 90, 120];
  const startX: number[] = [];
  let x = left + 20;
  for (let i = 0; i < cols.length; i += 1) { startX.push(x); x += widths[i] || 140; }
  ctx.fillStyle = 'rgba(255,255,255,0.06)'; ctx.fillRect(left, rowTop, right - left, 44);
  ctx.fillStyle = muted; ctx.font = '800 18px Inter, system-ui, sans-serif';
  cols.forEach((c, i) => ctx.fillText(String(c.label).toUpperCase(), startX[i], rowTop + 29));

  opts.rows.forEach((r, i) => {
    const y = rowTop + 44 + i * rowH;
    if (i === 0) { ctx.fillStyle = 'rgba(245,158,11,0.14)'; ctx.fillRect(left, y, right - left, rowH); }
    else if (i % 2) { ctx.fillStyle = 'rgba(255,255,255,0.035)'; ctx.fillRect(left, y, right - left, rowH); }
    const mid = y + rowH / 2 + 9;
    cols.forEach((c, ci) => {
      const raw = r[c.key];
      const digits = c.digits;
      const val = typeof raw === 'number' && digits != null ? raw.toFixed(digits) : (raw == null ? '' : String(raw));
      if (c.key === 'rank') { ctx.fillStyle = accent; ctx.font = '900 32px Inter, system-ui, sans-serif'; }
      else if (c.key === 'name') { ctx.fillStyle = text; ctx.font = '800 28px Inter, system-ui, sans-serif'; }
      else if (c.key === 'index' || c.key === 'indexPerSet') { ctx.fillStyle = accent; ctx.font = '900 30px Inter, system-ui, sans-serif'; }
      else { ctx.fillStyle = muted; ctx.font = '700 24px Inter, system-ui, sans-serif'; }
      const maxWidth = (widths[ci] || 140) - 16;
      ctx.fillText(fitName(ctx, val, maxWidth), startX[ci], mid);
    });
  });

  ctx.fillStyle = muted; ctx.font = '600 20px Inter, system-ui, sans-serif';
  if (opts.formula) ctx.fillText(fitName(ctx, opts.formula, W - 420), 64, H - 44);
  if (opts.coverage) {
    ctx.textAlign = 'right'; ctx.fillText(opts.coverage, W - 64, H - 44); ctx.textAlign = 'left';
  }
  return canvas;
}

export async function canvasToBlob(canvas: HTMLCanvasElement, type = 'image/png', quality?: number): Promise<Blob | null> {
  return new Promise(resolve => canvas.toBlob(resolve, type, quality));
}

export async function exportLeaderboardPng(name: string, opts: ExportOptions) {
  const canvas = renderLeaderboardCanvas(opts);
  const blob = await canvasToBlob(canvas, 'image/png');
  if (blob) downloadBlob(name, blob);
}

function dataUrlBytes(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] || '';
  const bin = atob(base64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

/** Minimal single-page PDF wrapping a JPEG rendering of the board. */
function pdfFromJpeg(jpeg: Uint8Array, width: number, height: number): Blob {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (data: Uint8Array | string) => {
    const bytes = typeof data === 'string' ? enc.encode(data) : data;
    chunks.push(bytes); length += bytes.length;
  };
  push('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');
  const obj = (id: number, body: string, stream?: Uint8Array) => {
    offsets[id] = length;
    push(`${id} 0 obj\n${body}\n`);
    if (stream) { push('stream\n'); push(stream); push('\nendstream\n'); }
    push('endobj\n');
  };
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`);
  obj(4, `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>`, jpeg);
  const content = `q ${width} 0 0 ${height} 0 0 cm /Im0 Do Q`;
  obj(5, `<< /Length ${content.length} >>`, enc.encode(content));
  const xref = length;
  push(`xref\n0 6\n0000000000 65535 f \n`);
  for (let i = 1; i <= 5; i += 1) push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  push(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(chunks as BlobPart[], { type: 'application/pdf' });
}

export async function exportLeaderboardPdf(name: string, opts: ExportOptions) {
  const canvas = renderLeaderboardCanvas(opts);
  const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
  const blob = pdfFromJpeg(dataUrlBytes(dataUrl), canvas.width, canvas.height);
  downloadBlob(name, blob);
}

export async function exportLeaderboard(kind: 'png' | 'pdf' | 'csv', name: string, opts: ExportOptions) {
  if (kind === 'csv') { exportLeaderboardCsv(name, opts); return; }
  if (kind === 'pdf') { await exportLeaderboardPdf(name, opts); return; }
  await exportLeaderboardPng(name, opts);
}
