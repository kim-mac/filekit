import { expect, test } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import * as XLSX from 'xlsx';
import { defaults } from '../../lib/tools/data/types';
import { DataSession } from '../../lib/workers/data/engine';
import { parse } from '../../lib/workers/data/files';

const csv = (s:string) => new File([s],'a.csv');
const view = {query:'',sort:-1,desc:false};
const sample = 'Name;City\r\nAlice;NY\r\n  alice ;NY\r\nBob;LA';

test('quoted delimiters, embedded lines, encodings and TSV',async () => {
  for (const [file, encoding] of [
    [csv('\ufeffName;City\nZoë;"a;b\nc"'),'UTF-8 BOM'],
    [new File([Buffer.from('\ufeffName;City\nZoë;"a;b\nc"','utf16le')],'a.csv'),'UTF-16LE'],
    [new File([Buffer.from('\ufeffName;City\nZoë;"a;b\nc"','utf16le').swap16()],'a.csv'),'UTF-16BE'],
    [new File([Buffer.from('Name;City\nZoë;"a;b\nc"','latin1')],'a.csv'),'Windows-1252'],
    [new File(['Name\tCity\nZoë\t"a;b\nc"'],'a.tsv'),'Tab'],
  ] as const) {
    const {tables,info} = await parse(file);
    expect(info.encoding).toContain(encoding);
    expect(tables[0].rows).toEqual([['Zoë','a;b\nc']]);
  }
  await expect(parse(new File(['[1]'],'a.json'))).rejects.toThrow('array of objects');
});

for (const bookType of ['xls','xlsx'] as const) test(bookType + ' cached values and multiple sheets', async () => {
  const book = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([['Total'],[3]]);
  sheet.A2.f = '1+2';
  XLSX.utils.book_append_sheet(book,sheet,'First');
  XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([['b'],[2]]),'Second');
  const session = new DataSession();
  await session.add([new File([XLSX.write(book,{ type:'array',bookType })],'a.'+bookType)]);
  session.run(0,0,'convert',{...defaults,sheets:[0,1]});
  session.run(0,0,null,defaults,'apply');
  const out = XLSX.read(await session.export().arrayBuffer());
  expect(out.SheetNames).toEqual(['First','Second']);
  expect(out.Sheets.First.A2.v).toBe(3);
  expect(out.Sheets.First.A2.f).toBeUndefined();
});

for (const format of ['csv','tsv','json','xlsx'] as const) test('round-trip '+format, async () => {
  const session = new DataSession();
  await session.add([csv(sample)]);
  session.run(0,0,'convert',{...defaults,format});
  expect(session.run(0,0,null,defaults,'apply').output).toBe(format.toUpperCase());
  const result = await parse(new File([session.export()],'result.'+format));
  expect(result.tables[0]).toEqual((await parse(csv(sample))).tables[0]);
});

test('preview is read-only, apply, append in header order, deduplicate again and undo',async () => {
  const s = new DataSession();
  await s.add([csv(sample),new File(['[{"City":"NY","Name":"Alice"}]'],'b.json')]);
  s.run(0,0,'dedupe',{...defaults,keep:'last'});
  s.view(view);
  expect(s.window(0)[0].tag).toBe('Duplicate');
  expect((await s.export().text()).split('\r\n')).toHaveLength(5);
  expect(s.run(0,0,null,defaults,'apply').count).toBe(2);
  s.run(0,0,'merge',{...defaults,files:[1],source:true});
  s.view(view);
  const preview = s.window(0).map(r=>r.cells);
  expect(preview[2]).toEqual(['Alice','NY','b.json']);
  s.run(0,0,'dedupe',{...defaults,compare:'pick',columns:[0]},'apply');
  s.view(view);
  expect(s.window(0).map(r=>r.cells)).toEqual(preview);
  expect(s.run(0,0,null,defaults,'apply').count).toBe(2);
  expect(s.run(0,0,null,defaults,'undo').count).toBe(3);
  expect(s.run(0,0,null,defaults,'undo').columns).toEqual(['Name','City']);
});

for (const by of ['rows','value']) test('ZIP by '+by,async () => {
  const s = new DataSession();
  await s.add([csv(sample)]);
  s.run(0,0,'split',{...defaults,by,column:1,count:2});
  s.view(view);
  expect(s.window(0)[2].tag).toBe(by==='rows'?'Part 2':'LA.csv');
  expect(s.run(0,0,null,defaults,'apply').output).toBe('ZIP');
  const files = unzipSync(new Uint8Array(await s.export().arrayBuffer()));
  expect(Object.keys(files)).toHaveLength(2);
  expect(strFromU8(files[by==='rows'?'Part 2.csv':'LA.csv'])).toBe('Name,City\r\nBob,LA\r\n');
});

test('headers off preserves the first record and a view never changes export',async () => {
  const s = new DataSession();
  await s.add([csv('42,A\n01,B\n03,C')]);
  s.run(0,0,'convert',{...defaults,format:'json',headers:false});
  expect(s.run(0,0,null,defaults,'apply').count).toBe(3);
  s.view({...view,sort:0});
  expect(s.window(0)[0].cells[0]).toBe('01');
  expect(s.view({...view,query:'C'})).toBe(1);
  const rows = JSON.parse(await s.export().text());
  expect(rows).toHaveLength(3);
  expect(rows[0]).toEqual({'Column 1':'42','Column 2':'A'});
});

test('rejects oversized files before parsing',async () => {
  await expect(new DataSession().add([{size:25_000_001} as File])).rejects.toThrow('25 MB');
});
