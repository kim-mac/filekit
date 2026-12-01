import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { openFormSpotDocument } from '../../lib/workers/pdf/form-spot-document';
import { formTextPlacement } from '../../lib/tools/pdf/form-spots';

const wasm = await readFile(new URL('../../node_modules/@embedpdf/engine-runtime-wasm32/lib/embedpdf.wasm', import.meta.url));

async function spots(name: string, page = 0) {
  const bytes = await readFile(new URL(`../fixtures/pdf/${name}.pdf`, import.meta.url));
  const source = await openFormSpotDocument(new Uint8Array(bytes), { wasmBinary: new Uint8Array(wasm) });
  try {
    return source.spots(page);
  } finally {
    source.close();
  }
}

it.each(['flat-vector', 'flat-word', 'flat-scan'])('locates blank fields in %s', async name => {
  const result = await spots(name);
  expect(result.map(spot => spot.kind).sort()).toEqual(['box', 'box', 'checkbox', 'line', 'radio']);
  expect(result.find(spot => spot.kind === 'box')?.box.width).toBeGreaterThan(60);
});

it('suppresses targets on a low-confidence page', async () => {
  expect(await spots('flat-vector', 1)).toEqual([]);
});

it('insets text inside boxes and aligns a line target to the printed baseline', () => {
  const box = { x: 40, y: 100, width: 120, height: 18 };
  const field = formTextPlacement({ kind: 'box', box });
  expect(field.x).toBe(43);
  expect(field.width).toBe(114);
  expect(field.fontSize).toBe(11);
  expect(field.baseline).toBeGreaterThan(111);
  expect(field.baseline).toBeLessThan(116);
  expect(formTextPlacement({ kind: 'line', box: { ...box, height: 0 } }).baseline).toBe(100);
});
