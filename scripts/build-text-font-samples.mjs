// Run with node --experimental-strip-types scripts/build-text-font-samples.mjs
import { readFile, writeFile } from 'node:fs/promises';
import fontkit from '@pdf-lib/fontkit';
import { textFonts } from '../lib/tools/image/text-options.ts';

const samples = {};
for (const [id, name, , url] of textFonts) {
  let font = fontkit.create(await readFile(`public${url}`));
  if (font.variationAxes?.wght) font = font.getVariation({ wght: 400 });
  const { glyphs, positions, advanceWidth } = font.layout(name);
  const factor = 24 / font.unitsPerEm;
  let advance = 0;
  const paths = glyphs.map((glyph, index) => {
    const position = positions[index];
    const path = glyph.path.transform(factor, 0, 0, -factor,
      (advance + position.xOffset) * factor + 2, 25 - position.yOffset * factor);
    advance += position.xAdvance;
    return path.toSVG();
  });
  samples[id] = { width: Math.ceil(advanceWidth * factor) + 4, path: paths.join('') };
}
await writeFile('lib/tools/image/text-font-samples.json', JSON.stringify(samples, null, 2) + '\n');
