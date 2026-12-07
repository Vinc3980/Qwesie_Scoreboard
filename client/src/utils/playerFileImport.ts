import {
  isPlayerImportTargetField,
  normalizeHeader,
  parseDelimitedText,
  parsePdfTextToRows,
  parsePlayerJson,
} from '@qwesie/shared';

export type PlayerFileFormat = 'csv' | 'xlsx' | 'xls' | 'json' | 'pdf';

export type PlayerFileExtraction = {
  /** Format that was actually parsed (not just the extension that was supplied). */
  format: PlayerFileFormat;
  fileName: string;
  headers: string[];
  rows: Record<string, string>[];
  notes: string[];
  warnings: string[];
  errors: string[];
  previewText?: string;
  pageCount?: number;
  textPageCount?: number;
  scannedPages?: number[];
  sheetNames?: string[];
};

const TARGET_FIELDS = new Set<string>([
  'teamCode', 'team', 'id', 'firstName', 'lastName', 'name', 'displayName',
  'jerseyNumber', 'position', 'isCaptain', 'isLibero', 'heightCm', 'dateOfBirth',
  'photoUrl', 'photoKey',
]);

/**
 * Proposes a target field for every source column. Duplicate targets are left
 * unmapped so the operator has to choose, rather than silently dropping data.
 */
export function defaultMappingFor(headers: string[]): Record<string, string> {
  const mapping: Record<string, string> = {};
  const used = new Set<string>();
  for (const header of headers) {
    const normalized = normalizeHeader(header);
    if (TARGET_FIELDS.has(normalized) && !used.has(normalized)) {
      mapping[header] = normalized;
      used.add(normalized);
    } else {
      mapping[header] = '';
    }
  }
  return mapping;
}

export function fileFormatFromName(name: string): PlayerFileFormat | null {
  const ext = String(name || '').toLowerCase().split('.').pop() || '';
  if (ext === 'csv' || ext === 'txt' || ext === 'tsv') return 'csv';
  if (ext === 'xlsx' || ext === 'xlsm') return 'xlsx';
  if (ext === 'xls') return 'xls';
  if (ext === 'json') return 'json';
  if (ext === 'pdf') return 'pdf';
  return null;
}

export function isSupportedPlayerFile(name: string): boolean {
  return fileFormatFromName(name) !== null;
}

function decodeText(bytes: Uint8Array): string {
  let text = new TextDecoder('utf-8').decode(bytes).replace(/^\uFEFF/, '');
  if (text.includes('\uFFFD')) {
    try {
      const fallback = new TextDecoder('windows-1252').decode(bytes).replace(/^\uFEFF/, '');
      if (!fallback.includes('\uFFFD')) return fallback;
    } catch { /* ignore */ }
  }
  return text;
}

function hasMagic(bytes: Uint8Array, magic: number[]): boolean {
  return magic.every((b, i) => bytes[i] === b);
}

const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-
const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04]; // PK..
const OLE_MAGIC = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

function dedupeHeaders(headers: string[]): string[] {
  const seen = new Map<string, number>();
  return headers.map((h) => {
    const count = (seen.get(h) || 0) + 1;
    seen.set(h, count);
    return count > 1 ? `${h} (${count})` : h;
  });
}

function sheetRowsToObjects(matrix: any[][], sheetName: string, notes: string[], warnings: string[], knownHeaders: string[]) {
  const nonEmpty = (matrix || []).filter((row) => Array.isArray(row) && row.some((c) => String(c ?? '').trim() !== ''));
  if (!nonEmpty.length) {
    notes.push(`Sheet "${sheetName}" is empty.`);
    return [] as Record<string, string>[];
  }

  const first = nonEmpty[0];
  const looksLikeHeader = first.some((cell) => {
    const normalized = normalizeHeader(String(cell ?? ''));
    return TARGET_FIELDS.has(normalized);
  });

  let columnHeaders: string[];
  let dataRows: any[][];
  if (looksLikeHeader) {
    columnHeaders = dedupeHeaders(first.map((cell, i) => String(cell ?? '').trim() || `Column ${i + 1}`));
    while (columnHeaders.length > 0 && /^Column \d+$/.test(columnHeaders[columnHeaders.length - 1])) columnHeaders.pop();
    dataRows = nonEmpty.slice(1);
    notes.push(`Sheet "${sheetName}": detected a header row with ${columnHeaders.length} column(s).`);
  } else {
    const columns = Math.max(...nonEmpty.map((row) => row.length));
    columnHeaders = Array.from({ length: columns }, (_, i) => `Column ${i + 1}`);
    dataRows = nonEmpty;
    warnings.push(`Sheet "${sheetName}" has no recognizable header row. Every row was kept and columns must be mapped manually.`);
  }

  for (const header of columnHeaders) {
    if (!knownHeaders.includes(header)) knownHeaders.push(header);
  }

  const rows: Record<string, string>[] = [];
  for (const raw of dataRows) {
    const row: Record<string, string> = {};
    let hasValue = false;
    columnHeaders.forEach((header, i) => {
      const value = String(raw?.[i] ?? '').trim();
      if (value) hasValue = true;
      row[header] = value;
    });
    if (hasValue) rows.push(row);
  }
  return rows;
}

async function extractSpreadsheet(file: File, format: 'xlsx' | 'xls'): Promise<PlayerFileExtraction> {
  const notes: string[] = [];
  const warnings: string[] = [];
  const errors: string[] = [];
  const headers: string[] = [];
  const rows: Record<string, string>[] = [];
  let sheetNames: string[] = [];
  try {
    const mod: any = await import('xlsx');
    const XLSX = mod?.default ?? mod;
    const workbook = XLSX.read(new Uint8Array(await file.arrayBuffer()), { type: 'array', cellDates: false });
    sheetNames = workbook.SheetNames || [];
    if (!sheetNames.length) errors.push('The workbook does not contain any sheets.');
    for (const sheetName of sheetNames) {
      const sheet = workbook.Sheets[sheetName];
      if (!sheet) continue;
      const matrix: any[][] = XLSX.utils.sheet_to_json(sheet, {
        header: 1,
        raw: false,
        defval: '',
        blankrows: false,
        dateNF: 'yyyy-mm-dd',
      });
      rows.push(...sheetRowsToObjects(matrix, sheetName, notes, warnings, headers));
    }
    if (!errors.length) notes.push(`Read ${rows.length} row(s) from ${sheetNames.length} sheet(s).`);
  } catch (e: any) {
    errors.push(`Could not read this ${format === 'xls' ? 'Excel 97-2003' : 'Excel'} file: ${e?.message || e}`);
  }
  return {
    format, fileName: file.name, headers, rows, notes, warnings, errors,
    sheetNames,
  };
}

type PdfTextItem = { str: string; x: number; y: number; width: number; height: number };

function pdfLinesFromItems(items: any[]): string[] {
  const groups: { y: number; items: PdfTextItem[] }[] = [];
  for (const item of items) {
    if (!item || typeof item.str !== 'string' || !item.str.trim()) continue;
    const transform = Array.isArray(item.transform) ? item.transform : [];
    const x = Number(transform[4] ?? 0);
    const y = Number(transform[5] ?? 0);
    const height = Math.abs(Number(item.height ?? transform[3] ?? 0)) || 10;
    const width = Number(item.width ?? 0) || item.str.length * height * 0.5;
    let group = groups.find((g) => Math.abs(g.y - y) <= 2.5);
    if (!group) {
      group = { y, items: [] };
      groups.push(group);
    }
    group.items.push({ str: item.str, x, y, width, height });
  }

  groups.sort((a, b) => b.y - a.y);
  return groups.map((group) => {
    group.items.sort((a, b) => a.x - b.x);
    let line = '';
    let cursor: number | null = null;
    for (const item of group.items) {
      if (cursor != null) {
        const gap = item.x - cursor;
        if (gap > item.height * 0.9) line += '   ';
        else if (gap > item.height * 0.12) line += ' ';
      }
      line += item.str;
      cursor = item.x + item.width;
    }
    return line.replace(/\s+$/g, '');
  }).filter((line) => line.trim() !== '');
}

async function extractPdf(file: File): Promise<PlayerFileExtraction> {
  const notes: string[] = [];
  const warnings: string[] = [];
  const errors: string[] = [];
  let pageCount = 0;
  let textPageCount = 0;
  let scannedPages: number[] = [];
  const lines: string[] = [];
  try {
    const mod: any = await import('pdfjs-dist');
    const pdfjs = mod?.getDocument ? mod : (mod?.default ?? mod);
    if (!pdfjs?.getDocument) throw new Error('PDF reader failed to load');
    if (pdfjs.GlobalWorkerOptions) {
      const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
    }

    const data = new Uint8Array(await file.arrayBuffer());
    const doc = await pdfjs.getDocument({ data, isEvalSupported: false }).promise;
    pageCount = doc.numPages || 0;
    const maxPages = Math.min(pageCount, 40);
    if (pageCount > maxPages) {
      warnings.push(`This PDF has ${pageCount} pages; only the first ${maxPages} were read. Split the file if later pages contain players.`);
    }
    for (let pageNumber = 1; pageNumber <= maxPages; pageNumber += 1) {
      const page = await doc.getPage(pageNumber);
      const content = await page.getTextContent();
      const pageLines = pdfLinesFromItems(content.items || []);
      const visibleChars = pageLines.join('').replace(/\s/g, '').length;
      if (visibleChars < 20) {
        scannedPages.push(pageNumber);
      } else {
        textPageCount += 1;
        lines.push(...pageLines);
      }
    }
    await doc.destroy();
  } catch (e: any) {
    errors.push(`Could not read this PDF: ${e?.message || e}. Text-based PDFs are supported; scanned/image-only PDFs need OCR outside this app.`);
  }

  if (scannedPages.length) {
    warnings.push(`Page(s) ${scannedPages.join(', ')} contain no extractable text (likely scanned images). OCR is not available in this workflow; use a text-based PDF, CSV or Excel for those pages.`);
  }
  if (pageCount && !textPageCount) {
    warnings.push('No text could be extracted from this PDF at all. It may be a scanned document.');
  } else if (pageCount) {
    notes.push(`Extracted text from ${textPageCount} of ${pageCount} page(s).`);
  }

  const parsed = parsePdfTextToRows(lines.join('\n'));
  notes.push(...parsed.notes);
  warnings.push(...parsed.warnings.map((w) => w.message));
  const previewText = lines.join('\n').slice(0, 4000);

  return {
    format: 'pdf',
    fileName: file.name,
    headers: parsed.headers,
    rows: parsed.rows,
    notes,
    warnings,
    errors,
    previewText,
    pageCount,
    textPageCount,
    scannedPages,
  };
}

async function extractJson(file: File, text: string): Promise<PlayerFileExtraction> {
  const parsed = parsePlayerJson(text);
  return {
    format: 'json',
    fileName: file.name,
    headers: parsed.headers,
    rows: parsed.rows,
    notes: [],
    warnings: parsed.warnings.map((w) => w.message),
    errors: parsed.errors.map((e) => e.message),
    previewText: text.slice(0, 2000),
  };
}

function extractDelimited(text: string, fileName: string): PlayerFileExtraction {
  const parsed = parseDelimitedText(text);
  const notes: string[] = [];
  const errors: string[] = [];
  if (!parsed.rows.length) errors.push('No data rows were found in this delimited file.');
  else notes.push(`Detected ${parsed.delimiter === '\t' ? 'tab' : parsed.delimiter === ';' ? 'semicolon' : 'comma'}-separated text with ${parsed.headers.length} column(s).`);
  return {
    format: 'csv',
    fileName,
    headers: parsed.headers,
    rows: parsed.rows,
    notes,
    warnings: [],
    errors,
    previewText: text.slice(0, 2000),
  };
}

/**
 * Reads a team sheet and returns parsed rows. The format is decided from the
 * file's actual content (magic bytes) plus its extension, and every parse is
 * attempted for real — an accepted extension alone is not treated as support.
 */
export async function extractPlayerFile(file: File): Promise<PlayerFileExtraction> {
  const name = file.name || 'team-sheet';
  const declared = fileFormatFromName(name);
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch (e: any) {
    return { format: declared || 'csv', fileName: name, headers: [], rows: [], notes: [], warnings: [], errors: [`Could not read the file: ${e?.message || e}`] };
  }

  const lower = name.toLowerCase();
  const looksPdf = hasMagic(bytes, PDF_MAGIC);
  const looksZip = hasMagic(bytes, ZIP_MAGIC);
  const looksOle = hasMagic(bytes, OLE_MAGIC);

  if (lower.endsWith('.docx')) {
    return {
      format: declared || 'csv', fileName: name, headers: [], rows: [], notes: [], warnings: [],
      errors: ['DOCX team sheets are not supported. Save the table as CSV or Excel, or use a text-based PDF.'],
    };
  }

  if (looksPdf) return extractPdf(file);
  if (declared === 'pdf') {
    return {
      format: 'pdf', fileName: name, headers: [], rows: [], notes: [], warnings: [],
      errors: ['This file has a .pdf extension but is not a valid PDF document.'],
    };
  }

  if (declared === 'xlsx' || (looksZip && lower.endsWith('.xlsx'))) {
    if (!looksZip) {
      return {
        format: 'xlsx', fileName: name, headers: [], rows: [], notes: [], warnings: [],
        errors: ['This file has a .xlsx extension but is not a valid Excel workbook.'],
      };
    }
    return extractSpreadsheet(file, 'xlsx');
  }

  if (declared === 'xls' || looksOle) {
    if (!looksOle) {
      return {
        format: 'xls', fileName: name, headers: [], rows: [], notes: [], warnings: [],
        errors: ['This file has a .xls extension but is not a valid Excel 97-2003 workbook.'],
      };
    }
    return extractSpreadsheet(file, 'xls');
  }

  const text = decodeText(bytes);
  const trimmed = text.trim();
  if (declared === 'json' || trimmed.startsWith('{') || trimmed.startsWith('[')) {
    return extractJson(file, text);
  }

  if (!trimmed) {
    return { format: 'csv', fileName: name, headers: [], rows: [], notes: [], warnings: [], errors: ['The file is empty.'] };
  }

  const extraction = extractDelimited(text, name);
  if (!declared) {
    extraction.notes.unshift('Unrecognized file extension; the file was parsed as delimited text.');
  }
  return extraction;
}
