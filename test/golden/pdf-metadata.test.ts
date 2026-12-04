import {
  decodePDFRawStream, PDFDict, PDFDocument, PDFName, PDFRawStream, PDFStream, PDFString,
} from 'pdf-lib';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { expect, it } from 'vitest';
import { emptyPdfMetadata, validatePdfMetadata } from '../../lib/tools/pdf/metadata';
import { pdfPages } from '../../lib/tools/pdf/pages';
import { readPdfMetadata, writePdfMetadata } from '../../lib/workers/pdf/metadata';
import { exportPdf } from '../../lib/workers/pdf/export';
import { writePdf } from '../../lib/workers/pdf/write';

const name = PDFName.of;
const asBlob = async (pdf: PDFDocument) => new Blob([new Uint8Array(await pdf.save())], { type: 'application/pdf' });

const xmp = `<x:xmpmeta xmlns:x="adobe:ns:meta/">
  <r:RDF xmlns:r="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
    <r:Description r:about="" xmlns:d="http://purl.org/dc/elements/1.1/"
      xmlns:pdf="http://ns.adobe.com/pdf/1.3/" xmlns:xmp="http://ns.adobe.com/xap/1.0/"
      xmlns:custom="urn:example:metadata"
      xmp:CreatorTool="Drawing software">
      <d:title><r:Alt><r:li xml:lang="fr">Autre</r:li><r:li xml:lang="x-default">Art &amp; science</r:li></r:Alt></d:title>
      <d:creator><r:Seq><r:li>Jane Doe</r:li><r:li>José Silva</r:li></r:Seq></d:creator>
      <d:description><r:Alt><r:li xml:lang="x-default">Document subject</r:li></r:Alt></d:description>
      <pdf:Keywords>vector, editable</pdf:Keywords>
      <pdf:Producer>PDF producer</pdf:Producer>
      <xmp:CreateDate>2024-08-20T12:15:30-05:00</xmp:CreateDate>
      <xmp:ModifyDate>2024-08-21</xmp:ModifyDate>
      <custom:Revision>Approved revision 3</custom:Revision>
    </r:Description>
  </r:RDF>
</x:xmpmeta>`;

const packet = (pdf: PDFDocument, text = xmp) =>
  pdf.context.register(pdf.context.flateStream(new TextEncoder().encode(text), { Type: 'Metadata', Subtype: 'XML' }));

it('exports the original PDF bytes unless metadata or page content changes', async () => {
  const pdf = await PDFDocument.create({ updateMetadata: false });
  const page = pdf.addPage();
  page.drawText('Keep this text');
  pdf.setTitle('Private title');
  pdf.catalog.set(name('Metadata'), packet(pdf));
  const original = new Blob([new Uint8Array(await pdf.save({ useObjectStreams: false }))], { type: 'application/pdf' });
  const request = { sources: { original }, primary: 'original', initial: pdfPages('original', 1),
    originalPdf: original, baseName: 'retitled', commands: [], groups: [[0]], strip: false };
  const noRenderer = async (): Promise<never> => { throw new Error('Unexpected rasterization'); };
  const unchanged = await exportPdf(request, () => {}, noRenderer);
  expect(unchanged.name).toBe('retitled.pdf');
  expect(Buffer.from(await unchanged.blob.arrayBuffer())).toEqual(Buffer.from(await original.arrayBuffer()));

  const stripped = await exportPdf({ ...request, strip: true }, () => {}, noRenderer);
  expect(await readPdfMetadata(stripped.blob)).toEqual(emptyPdfMetadata());
  expect(stripped.blob.size).toBeLessThan(original.size);
  expect(Buffer.from(await stripped.blob.arrayBuffer()).includes('/ObjStm')).toBe(true);
});

it('losslessly compresses unfiltered streams when a PDF must be rewritten', async () => {
  const pdf = await PDFDocument.create({ updateMetadata: false });
  const page = pdf.addPage();
  const contents = new TextEncoder().encode('q 10 10 100 100 re S Q\n'.repeat(150));
  const stream = pdf.context.register(pdf.context.stream(contents));
  page.node.addContentStream(stream);
  const original = await asBlob(pdf);

  const bytes = await writePdf({ original }, pdfPages('original', 1), 'original', true);
  expect(bytes.length).toBeLessThan(original.size);
  const output = await PDFDocument.load(bytes, { updateMetadata: false });
  const compressed = output.context.lookup(stream);
  if (!(compressed instanceof PDFRawStream)) throw new Error('Expected a PDF content stream.');
  expect(compressed.dict.get(name('Filter'))).toBe(name('FlateDecode'));
  expect(Buffer.from(decodePDFRawStream(compressed).decode())).toEqual(Buffer.from(contents));
});

it('reads Unicode PDF Info fields and falls back to XMP for missing or invalid Info values', async () => {
  const pdf = await PDFDocument.create({ updateMetadata: false });
  pdf.addPage();
  pdf.setAuthor('李 奈々');
  pdf.setModificationDate(new Date('2026-03-06T23:45:00Z'));
  const info = pdf.context.lookup(pdf.context.trailerInfo.Info, PDFDict);
  info.set(name('CreationDate'), PDFString.of('D:20250231'));
  pdf.catalog.set(name('Metadata'), packet(pdf));

  expect(await readPdfMetadata(await asBlob(pdf))).toEqual({
    title: 'Art & science', author: '李 奈々', subject: 'Document subject', keywords: 'vector, editable',
    creator: 'Drawing software', producer: 'PDF producer',
    creationDate: '2024-08-20T17:15:30.000Z', modificationDate: '2026-03-06T23:45:00.000Z',
  });
});

it('validates calendar dates and requires a time zone for timestamps', () => {
  expect(validatePdfMetadata({ ...emptyPdfMetadata(), creationDate: '2024-02-29' })).toBeUndefined();
  expect(validatePdfMetadata({ ...emptyPdfMetadata(), creationDate: '2023-02-29' })).toContain('Creation date');
  expect(validatePdfMetadata({ ...emptyPdfMetadata(), modificationDate: '2024-12-01T09:15' })).toContain('Modification date');
});

it('writes all editable values and clears empty fields without restoring old XMP values', async () => {
  const pdf = await PDFDocument.create({ updateMetadata: false });
  const page = pdf.addPage();
  pdf.setAuthor('Old author');
  const info = pdf.context.lookup(pdf.context.trailerInfo.Info, PDFDict);
  info.set(name('Custom'), PDFString.of('Unchanged Info data'));
  pdf.catalog.set(name('Metadata'), packet(pdf));
  page.node.set(name('Metadata'), packet(pdf, '<page/>'));
  const changes = {
    ...emptyPdfMetadata(), title: 'Résumé 🍊', subject: 'Revised & approved', keywords: 'red; green, blue',
    creator: 'Editor', producer: 'Publisher', creationDate: '2024-02-29', modificationDate: '2024-03-01T09:15-05:00',
  };

  writePdfMetadata(pdf, changes);

  const output = await asBlob(pdf);
  expect(await readPdfMetadata(output)).toEqual({
    ...changes, creationDate: '2024-02-29T00:00:00.000Z', modificationDate: '2024-03-01T14:15:00.000Z',
  });
  const reopened = await PDFDocument.load(await output.arrayBuffer(), { updateMetadata: false });
  expect(reopened.context.lookup(reopened.context.trailerInfo.Info, PDFDict).get(name('Custom'))?.toString())
    .toBe('(Unchanged Info data)');
  expect(reopened.getPage(0).node.has(name('Metadata'))).toBe(true);
  reopened.context.trailerInfo.Info = undefined;
  expect(await readPdfMetadata(await asBlob(reopened))).toEqual({
    ...changes, creationDate: '2024-02-29T00:00:00.000Z', modificationDate: '2024-03-01T14:15:00.000Z',
  });
  const reader = getDocument({ data: new Uint8Array(await output.arrayBuffer()) });
  try {
    const { info: result, metadata } = await (await reader.promise).getMetadata();
    expect(result).toMatchObject({ Title: changes.title, Subject: changes.subject, Keywords: changes.keywords });
    expect(result).not.toHaveProperty('Author');
    expect(metadata?.getRaw()).toContain('<custom:Revision>Approved revision 3</custom:Revision>');
    expect(metadata?.getRaw()).not.toContain('Jane Doe');
  } finally {
    await reader.destroy();
  }
});

it('keeps Info available when the XMP packet is malformed', async () => {
  const pdf = await PDFDocument.create({ updateMetadata: false });
  pdf.addPage();
  pdf.setAuthor('Local author');
  pdf.catalog.set(name('Metadata'), packet(pdf, '<corrupt><title>Unreadable'));

  expect(await readPdfMetadata(await asBlob(pdf))).toEqual({ ...emptyPdfMetadata(), author: 'Local author' });
});

it('replays metadata edits on PDF export and gives the removal option precedence', async () => {
  const pdf = await PDFDocument.create({ updateMetadata: false });
  pdf.addPage();
  pdf.addPage();
  pdf.setTitle('Original title');
  pdf.catalog.set(name('Metadata'), packet(pdf));
  const original = await asBlob(pdf);
  const pages = [{ ...pdfPages('original', 2)[1], rotation: 90 as const }];
  const metadata = { ...await readPdfMetadata(original), title: 'Selected page' };

  const edited = await writePdf({ original }, pages, 'original', false, undefined, undefined, { metadata });
  const stripped = await writePdf({ original }, pages, 'original', true, undefined, undefined, { metadata });
  expect(await readPdfMetadata(new Blob([new Uint8Array(edited)]))).toEqual(metadata);
  expect(await readPdfMetadata(new Blob([new Uint8Array(stripped)]))).toEqual(emptyPdfMetadata());
  expect((await PDFDocument.load(edited, { updateMetadata: false })).getPage(0).getRotation().angle).toBe(90);
  expect((await readPdfMetadata(original)).title).toBe('Original title');
});

it('removes document and object metadata while preserving page text, forms, and links', async () => {
  const pdf = await PDFDocument.create({ updateMetadata: false });
  const page = pdf.addPage([320, 480]);
  page.drawText('Selectable text', { x: 25, y: 350 });
  pdf.setTitle('Private title');
  const orphan = packet(pdf, '<removed/>');
  const infoRef = pdf.context.trailerInfo.Info;
  pdf.catalog.set(name('Metadata'), packet(pdf));
  page.node.set(name('Metadata'), pdf.context.register(pdf.context.stream(new TextEncoder().encode('<page/>'))));
  const form = pdf.getForm().createTextField('Name');
  form.addToPage(page, { x: 25, y: 180, width: 80, height: 20 });
  form.setText('Customer value');
  const widget = form.acroField.getWidgets()[0];
  widget.dict.set(name('Metadata'), packet(pdf, '<widget/>'));
  const link = pdf.context.obj({
    Type: 'Annot', Subtype: 'Link', Rect: [25, 300, 100, 340],
    A: { S: 'URI', URI: PDFString.of('https://example.com/') },
    Metadata: packet(pdf, '<link/>'),
  });
  page.node.addAnnot(pdf.context.register(link));
  const image = await pdf.embedPng(new Uint8Array(Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/ttEAAAAASUVORK5CYII=', 'base64',
  )));
  page.drawImage(image, { x: 25, y: 220, width: 35, height: 35 });
  await pdf.flush();
  const stream = pdf.context.lookup(image.ref, PDFStream);
  stream.dict.set(name('Metadata'), packet(pdf, '<image/>'));
  // A resource may use /Metadata as its name without being a metadata packet.
  page.node.Resources()?.lookup(name('XObject'), PDFDict).set(name('Metadata'), image.ref);
  const pattern = pdf.context.register(pdf.context.stream('0 0 8 8 re f', {
    PatternType: 1, PaintType: 1, TilingType: 1, BBox: [0, 0, 8, 8], XStep: 8, YStep: 8, Resources: {},
  }));
  page.node.Resources()?.set(name('Pattern'), pdf.context.obj({ Metadata: pattern }));

  writePdfMetadata(pdf, null);

  const output = await asBlob(pdf);
  expect(await readPdfMetadata(output)).toEqual(emptyPdfMetadata());
  const reopened = await PDFDocument.load(await output.arrayBuffer(), { updateMetadata: false });
  expect(reopened.context.trailerInfo.Info).toBeUndefined();
  expect(reopened.context.lookup(infoRef)).toBeUndefined();
  expect(reopened.context.lookup(orphan)).toBeUndefined();
  expect(reopened.catalog.has(name('Metadata'))).toBe(false);
  expect(reopened.getPage(0).node.has(name('Metadata'))).toBe(false);
  const reopenedForm = reopened.getForm().getTextField('Name');
  expect(reopenedForm.getText()).toBe('Customer value');
  expect(reopenedForm.acroField.getWidgets()[0].dict.has(name('Metadata'))).toBe(false);
  expect(reopened.getPage(0).node.Resources()?.lookup(name('XObject'), PDFDict).has(name('Metadata'))).toBe(true);
  expect(reopened.getPage(0).node.Resources()?.lookup(name('Pattern'), PDFDict).get(name('Metadata'))).toBe(pattern);
  expect(reopened.context.lookup(pattern)).toBeInstanceOf(PDFStream);
  expect(reopened.context.enumerateIndirectObjects().some(([, object]) =>
    object instanceof PDFStream && (object.dict.get(name('Type')) === name('Metadata') || object.dict.has(name('Metadata'))),
  )).toBe(false);
  const reader = getDocument({ data: new Uint8Array(await output.arrayBuffer()), useSystemFonts: true });
  try {
    const rendered = await (await reader.promise).getPage(1);
    expect((await rendered.getTextContent()).items).toEqual(expect.arrayContaining([
      expect.objectContaining({ str: 'Selectable text' }),
    ]));
    expect(await rendered.getAnnotations()).toEqual(expect.arrayContaining([
      expect.objectContaining({ subtype: 'Link', url: 'https://example.com/' }),
    ]));
  } finally {
    await reader.destroy();
  }
});
