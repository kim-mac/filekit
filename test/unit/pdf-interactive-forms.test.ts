import { readFile } from 'node:fs/promises';
import { localEngine } from '@embedpdf/engine';
import { expect, it } from 'vitest';
import { decodePDFRawStream, PDFContentStream, PDFDict, PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import { writePdf } from '../../lib/workers/pdf/write';
import { pdfPages } from '../../lib/tools/pdf/pages';

const fixture = (name: string) => readFile(new URL(`../fixtures/pdf/${name}.pdf`, import.meta.url));
const loadFont = async (file: string) => new Uint8Array(await readFile(new URL(`../../public/fonts/pdf/${file}`, import.meta.url))).buffer;

it.each([
  ['form-mixed', 'acroform', 8],
  ['form-widget-only', 'none', 1],
  ['form-xfa', 'xfa', 0],
  ['form-hybrid', 'xfa', 8],
] as const)('reads the document form and widgets in %s', async (name, kind, count) => {
  const wasm = await readFile(new URL('../../node_modules/@embedpdf/engine-runtime-wasm32/lib/embedpdf.wasm', import.meta.url));
  const engine = localEngine({ runtime: { prefer: 'wasm', wasmBinary: new Uint8Array(wasm) } });
  try {
    const document = await engine.open({ kind: 'bytes', bytes: new Uint8Array(await fixture(name)) });
    const form = await document.forms.list();
    expect(form.formKind).toBe(kind);
    expect(form.fields).toHaveLength(count);
    if (name === 'form-widget-only') {
      expect(form.fields[0]).toMatchObject({ kind: 'text', value: 'Existing', origin: 'recovered' });
    }
    if (name === 'form-mixed') {
      expect(form.fields).toEqual(expect.arrayContaining([
        expect.objectContaining({ name: 'Notes', value: 'Existing notes', kind: 'text' }),
        expect.objectContaining({ name: 'Days', kind: 'listbox' }),
        expect.objectContaining({ name: 'Approval', kind: 'signature' }),
      ]));
      expect((await document.pages.list()).pages[1].rotation).toBe(90);
    }
    await document.close();
  } finally {
    await engine.destroy();
  }
});

it('flattens interactive forms with empty signatures and cleans up the widget references', async () => {
  const original = new Blob([new Uint8Array(await fixture('form-mixed'))]);
  const result = await writePdf({ original }, pdfPages('original', 2), 'original', false, undefined, undefined, {
    flattenFields: true,
    loadFont,
  });
  const document = await PDFDocument.load(result);
  expect(document.getForm().getFields()).toHaveLength(0);
  for (const page of document.getPages()) {
    const annots = page.node.Annots()?.asArray() ?? [];
    expect(annots.filter(ref => document.context.lookupMaybe(ref, PDFDict)?.lookup(PDFName.of('Subtype')) === PDFName.of('Widget'))).toHaveLength(0);
    expect(annots.filter(ref => document.context.lookup(ref) === undefined)).toHaveLength(0);
  }
});

it('uses an inherited checked value when a widget has no appearance state', async () => {
  const document = await PDFDocument.create();
  const paper = document.addPage([200, 280]);
  const field = document.getForm().createCheckBox('Consent');
  field.addToPage(paper, { x: 25, y: 120, width: 15, height: 15 });
  field.check();
  const widget = field.acroField.getWidgets()[0];
  const appearances = widget.getNormalAppearance() as PDFDict;
  const checked = appearances.lookup(widget.getOnValue()!);
  if (!(checked instanceof PDFContentStream)) throw new Error('Missing test widget appearance.');
  widget.dict.delete(PDFName.of('AS'));
  const source = new Blob([new Uint8Array(await document.save({ updateFieldAppearances: false }))]);
  const result = await writePdf({ source }, pdfPages('source', 1), 'source', false, undefined, undefined,
    { flattenFields: true, loadFont });
  const flattened = await PDFDocument.load(result);
  const resources = flattened.getPage(0).node.Resources()?.lookup(PDFName.of('XObject'), PDFDict);
  const stream = resources?.entries().map(([, reference]) => flattened.context.lookup(reference))
    .find(entry => entry instanceof PDFRawStream);
  expect(stream).toBeDefined();
  expect(decodePDFRawStream(stream!).decode()).toEqual(checked.getUnencodedContents());
});
