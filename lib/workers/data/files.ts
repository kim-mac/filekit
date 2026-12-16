import * as XLSX from 'xlsx';
import { zipSync, type Zippable } from 'fflate';
import type { Cell, FileInfo, Format, Table } from '../../tools/data/types';

export const limit = 2_000_000;
export const tooLarge = 'Use up to 25 MB, 250,000 rows, 512 columns and 2 million cells per workspace.';

export function unique(names: string[]) {
  const used = new Set<string>();
  const suffix = new Map<string,number>();
  return names.map(name => {
    let key = name, i = suffix.get(name) ?? 1;
    while (used.has(key)) key = name + '_' + ++i;
    suffix.set(name,i);
    used.add(key);
    return key;
  });
}

export function table(matrix: Cell[][], headers = true): Table {
  const width = matrix.reduce((max, row) => Math.max(max, row.length), 0);
  if (!width) throw Error('This sheet has no data.');
  if (width > 512 || matrix.length > 250001 || width * matrix.length > limit) throw Error(tooLarge);
  const header = headers ? matrix[0] : null;
  const columns = unique(Array.from({ length: width }, (_, i) => String(header?.[i] ?? '') || 'Column ' + (i + 1)));
  return { columns, header, rows: headers ? matrix.slice(1) : matrix };
}

function decode(bytes: Uint8Array) {
  for (const [encoding, a, b] of [['UTF-16LE',255,254], ['UTF-16BE',254,255]] as const) {
    if (bytes[0] === a && bytes[1] === b) return { encoding, text: new TextDecoder(encoding).decode(bytes) };
  }
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return { encoding: bytes[0] === 239 && bytes[1] === 187 && bytes[2] === 191 ? 'UTF-8 BOM' : 'UTF-8', text };
  } catch {
    return { encoding: 'Windows-1252', text: new TextDecoder('windows-1252').decode(bytes) };
  }
}

// Keep text literal (including leading zeros and formula-looking strings).
function delimited(text: string, tsv: boolean) {
  const counts = new Map([',',';','\t','|'].map(c => [c, 0]));
  let quoted = false;
  for (const c of text) {
    if (c === '"') quoted = !quoted;
    if (quoted) continue;
    if (/[\r\n]/.test(c)) break;
    if (counts.has(c)) counts.set(c, counts.get(c)! + 1);
  }
  const sep = tsv ? '\t' : [...counts].sort((a,b) => b[1]-a[1])[0][0];
  const rows: string[][] = [];
  let row: string[] = [], value = '', cells = 0;
  quoted = false;
  for (let i = 0; i <= text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (!c) throw Error('Check the closing quotes in this file.');
      if (c !== '"') value += c;
      else if (text[i+1] === '"') { value += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && !value) quoted = true;
    else if (!c || c === sep || c === '\n' || c === '\r') {
      if (!c && !row.length && !value && /[\r\n]$/.test(text)) break;
      row.push(value);
      if (++cells > limit || row.length > 512 || rows.length > 250000) throw Error(tooLarge);
      value = '';
      if (c !== sep) {
        rows.push(row);
        row = [];
        if (c === '\r' && text[i+1] === '\n') i++;
      }
    } else value += c;
  }
  return { data: table(rows), delimiter: sep === '\t' ? 'Tab' : sep === ',' ? 'Comma' : sep === ';' ? 'Semicolon' : 'Pipe' };
}

// Read ZIP directory metadata without expanding workbook XML into memory.
function checkWorkbookSize(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i,true) !== 0x06054b50) continue;
    let pos = view.getUint32(i+16,true), total = 0;
    for (let j = 0; j < view.getUint16(i+10,true); j++) {
      if (pos+46 > i || view.getUint32(pos,true) !== 0x02014b50) throw Error('Invalid workbook directory.');
      total += view.getUint32(pos+24,true);
      if (total > 128_000_000) throw Error('Choose a workbook under 128 MB uncompressed.');
      pos += 46 + view.getUint16(pos+28,true) + view.getUint16(pos+30,true) + view.getUint16(pos+32,true);
    }
    return;
  }
  throw Error('Choose a complete Excel workbook.');
}

export async function parse(file: File) {
  const ext = file.name.split('.').pop()!.toLowerCase();
  if (!file.size || file.size > 25_000_000) throw Error(file.size ? tooLarge : 'This file is empty.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const sheets: string[] = [], tables: Table[] = [];
  let encoding = 'Excel';
  if (ext === 'xls' || ext === 'xlsx') {
    if (!(bytes[0] === 80 && bytes[1] === 75 || ext === 'xls' && bytes[0] === 208)) throw Error('Choose a valid Excel workbook.');
    if (bytes[0] === 80) checkWorkbookSize(bytes);
    const book = XLSX.read(bytes, { dense: true, cellFormula: false, cellHTML: false, sheetRows: 250002 });
    let cells = 0;
    for (const name of book.SheetNames) {
      const sheet = book.Sheets[name];
      if (!sheet['!ref']) continue;
      const { e } = XLSX.utils.decode_range(sheet['!ref']);
      cells += (e.r+1)*(e.c+1);
      if (e.r > 250000 || e.c >= 512 || cells > limit) throw Error(tooLarge);
      tables.push(table(XLSX.utils.sheet_to_json<Cell[]>(sheet, { header: 1, defval: null, blankrows: false })));
      sheets.push(name);
    }
    if (!tables.length) throw Error('No data sheets found.');
  } else {
    const decoded = decode(bytes);
    encoding = decoded.encoding;
    sheets.push('Sheet1');
    if (ext === 'json') {
      const objects = JSON.parse(decoded.text);
      if (!Array.isArray(objects) || !objects.every(v => v && typeof v === 'object' && !Array.isArray(v)))
        throw Error('Choose a JSON array of objects.');
      const keys = [...new Set(objects.flatMap(v => Object.keys(v)))];
      if (objects.length > 250000 || keys.length > 512 || keys.length * objects.length > limit) throw Error(tooLarge);
      tables.push(table([keys, ...objects.map(obj => keys.map(k => {
        const v = Object.hasOwn(obj,k) ? obj[k] : null;
        return v && typeof v === 'object' ? JSON.stringify(v) : v;
      }))]));
    } else if (ext === 'csv' || ext === 'tsv') {
      const { data, delimiter } = delimited(decoded.text, ext === 'tsv');
      encoding += ' · ' + delimiter;
      tables.push(data);
    } else throw Error('Choose CSV, TSV, XLS, XLSX or JSON.');
  }
  const info: FileInfo = { name: file.name, ext, encoding, sheets, rows: tables[0].rows.length };
  return { info, tables, format: (ext === 'xls' ? 'xlsx' : ext) as Format };
}

type Output = { name: string; data: Table };
function encode(parts: Output[], format: Format): Uint8Array<ArrayBuffer> {
  const matrix = (data: Table) => data.header ? [data.header, ...data.rows] : data.rows;
  if (format === 'xlsx') {
    const book = XLSX.utils.book_new();
    for (const { name, data } of parts)
      XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(matrix(data)), name);
    return new Uint8Array(XLSX.write(book, { type: 'array', bookType: 'xlsx', compression: true }));
  }
  const { data } = parts[0];
  if (format === 'json') return new TextEncoder().encode(JSON.stringify(data.rows.map(row =>
    Object.fromEntries(data.columns.map((key,i) => [key, row[i] ?? null])))));
  const sep = format === 'csv' ? ',' : '\t';
  const escape = (v: Cell) => {
    const s = String(v ?? '');
    return s.includes(sep) || /["\r\n]/.test(s) ? '"' + s.replaceAll('"','""') + '"' : s;
  };
  return new TextEncoder().encode(matrix(data).map(row => row.map(escape).join(sep)).join('\r\n') + '\r\n');
}

export function save(parts: Output[], format: Format, split: boolean) {
  if (!split && (format === 'xlsx' || parts.length === 1)) return new Blob([encode(parts, format)]);
  const files: Zippable = Object.create(null);
  const names = unique(parts.map(p => p.name.replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(0,100) || 'Blank'));
  parts.forEach(({data},i) => {
    files[names[i] + '.' + format] = encode([{ name: 'Sheet1', data }], format);
  });
  return new Blob([new Uint8Array(zipSync(files))], { type: 'application/zip' });
}
