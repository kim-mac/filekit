import { readFile, writeFile } from 'node:fs/promises';
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import sharp from 'sharp';

const target = name => new URL(name, import.meta.url);
const font = fontkit.create(await readFile(target('../../../public/fonts/pdf/Lato-Regular.ttf')));
const text = [
  ['Draft preview', 25, 34, 18],
  ['Office hours', 130, 162, 42],
  ['Monday through Friday', 130, 235, 28],
  ['Bring your confirmation code.', 130, 277, 28],
  ['Please arrive ten minutes early.', 130, 319, 28],
];
const paths = text.flatMap(([line, x, y, size]) => {
  const scale = size / font.unitsPerEm;
  const { glyphs, positions } = font.layout(line);
  let pen = x;
  return glyphs.map((glyph, index) => {
    const position = positions[index];
    const left = pen + position.xOffset * scale;
    pen += position.xAdvance * scale;
    return `<path d="${glyph.path.scale(1, -1).toSVG()}" transform="translate(${left},${y - position.yOffset * scale}) scale(${scale})"/>`;
  });
});
const screenshot = `<svg xmlns="http://www.w3.org/2000/svg" width="840" height="450">
  <rect width="840" height="450" fill="#edf2f1"/>
  <rect y="53" width="840" height="397" fill="#fff"/>
  <rect x="102" y="96" width="636" height="268" rx="10" fill="#fafbf9" stroke="#c9d5ce"/>
  <g fill="#182b24">${paths.join('')}</g>
</svg>`;
await writeFile(target('screenshot.png'), await sharp(Buffer.from(screenshot)).png().toBuffer());
for (const name of ['rotated', 'multilingual']) {
  const pdf = await PDFDocument.load(await readFile(target(`../pdf/ocr-${name}.pdf`)));
  const resources = pdf.getPage(0).node.Resources();
  const images = resources.lookup(PDFName.of('XObject'));
  const image = images.lookup(images.keys()[0]);
  if (!(image instanceof PDFRawStream)) throw new Error('Missing fixture image');
  await writeFile(target(`${name}.jpg`), image.getContents());
}
