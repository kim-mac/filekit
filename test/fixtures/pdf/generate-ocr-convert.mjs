import { readFile, writeFile } from 'node:fs/promises';
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import sharp from 'sharp';

const target = name => new URL(name, import.meta.url);
const [width, height] = [612, 792];
const lato = fontkit.create(await readFile(target('../../../public/fonts/pdf/Lato-Regular.ttf')));
const arabicFont = new URL(import.meta.resolve('@embedpdf/default-fallback-fonts/fonts/NotoNaskhArabic-Regular.ttf'));
const arabic = fontkit.create(await readFile(arabicFont));
const english = [
  'Riverside Field Notes',
  'Monday, October 12, 2026',
  'The river station opened after sunrise.',
  'We checked the rain gauge and recorded the water level.',
  'A flock of swallows crossed the wooden bridge.',
  'At noon, the temperature reached 19 degrees Celsius.',
  'The afternoon team collected three water samples.',
  'Each sample was labeled with the site and time.',
  'The trail remained open until early evening.',
  'Please return the clipboard to the station office.',
];
const multilingual = [
  'Morning at the river station',
  'The water level remained steady after the rain.',
  'Mañana en la estación del río',
  'El nivel del agua se mantuvo estable después de la lluvia.',
  'José anotó la temperatura y guardó las muestras.',
];
const arabicLines = [
  'محطة النهر',
  'وصل الفريق عند شروق الشمس',
  'سجل الباحث درجة حرارة الماء',
  'جمع الفريق ثلاث عينات من النهر',
  'بقي مستوى المياه مستقرا طوال اليوم',
];
const searchable = 'Already searchable text stays in place.';

function paths(lines, font = lato) {
  return lines.flatMap((line, index) => {
    const baseline = index === 0 ? 150 : 200 + (index - 1) * 36;
    const size = index === 0 ? 32 : 19;
    const scale = size / font.unitsPerEm;
    const run = font.layout(line);
    let advance = run.direction === 'rtl' ? (width - 62) / scale - run.advanceWidth : 62 / scale;
    return run.glyphs.map((glyph, i) => {
      const position = run.positions[i];
      const x = (advance + position.xOffset) * scale;
      const y = baseline - position.yOffset * scale;
      advance += position.xAdvance;
      return { d: glyph.path.scale(1, -1).toSVG(), x, y, scale };
    }).filter(({ d }) => d);
  });
}

function svgPath({ d, x, y, scale }) {
  return `<path d="${d}" transform="translate(${x},${y}) scale(${scale})"/>`;
}

async function makeScan(lines, { rotation = 0, font = lato } = {}) {
  const turned = rotation === 90;
  const size = turned ? [height, width] : [width, height];
  const transform = turned ? `translate(${height},0) rotate(90)` : `rotate(${rotation},${width / 2},${height / 2})`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size[0] * 3}" height="${size[1] * 3}" viewBox="0 0 ${size.join(' ')}">
  <rect width="100%" height="100%" fill="#f9f8f4"/>
  <g fill="#292929" transform="${transform}">${paths(lines, font).map(svgPath).join('')}</g>
</svg>`;
  const pixels = await sharp(Buffer.from(svg)).greyscale().blur(.45).raw().toBuffer({ resolveWithObject: true });
  let seed = 32633;
  for (let i = 0; i < pixels.data.length; i++) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    const dust = (seed >>> 24) === 0 ? 18 : 0;
    pixels.data[i] = Math.max(0, Math.min(255, pixels.data[i] + ((seed >>> 20) % 11) - 5 - dust));
  }
  const raw = { width: pixels.info.width, height: pixels.info.height, channels: pixels.info.channels };
  return { size, jpeg: await sharp(pixels.data, { raw }).jpeg({ quality: 76 }).toBuffer() };
}

async function addScan(doc, { size, jpeg }) {
  const page = doc.addPage(size);
  const image = await doc.embedJpg(jpeg);
  page.drawImage(image, { x: 0, y: 0, width: size[0], height: size[1] });
}

async function save(name, doc) {
  doc.setTitle(name);
  doc.setAuthor('FileKit');
  const date = new Date('2026-10-12T12:00:00Z');
  doc.setCreationDate(date);
  doc.setModificationDate(date);
  await writeFile(target(`${name}.pdf`), await doc.save());
}

const skewed = await makeScan(english, { rotation: 2 });
for (const [name, image] of [
  ['ocr-scan', skewed],
  ['ocr-rotated', await makeScan(english, { rotation: 90 })],
  ['ocr-multilingual', await makeScan(multilingual)],
  ['ocr-arabic', await makeScan(arabicLines, { font: arabic })],
]) {
  const doc = await PDFDocument.create();
  await addScan(doc, image);
  await save(name, doc);
}

const outlined = await PDFDocument.create();
const outlinePage = outlined.addPage([width, height]);
for (const { d, x, y, scale } of paths(english)) {
  outlinePage.drawSvgPath(d, { x, y: height - y, scale, color: rgb(.15, .15, .15) });
}
await save('ocr-outlined', outlined);

const mixed = await PDFDocument.create();
mixed.addPage([width, height]).drawText(searchable, { x: 62, y: 640, size: 20 });
await addScan(mixed, skewed);
await save('ocr-mixed', mixed);

await writeFile(target('ocr-expected.json'), `${JSON.stringify({
  english: english.join('\n'), multilingual: multilingual.join('\n'), arabic: arabicLines.join('\n'), searchable,
}, null, 2)}\n`);

const structured = await PDFDocument.create();
const regular = await structured.embedFont(StandardFonts.Helvetica);
const bold = await structured.embedFont(StandardFonts.HelveticaBold);
const italic = await structured.embedFont(StandardFonts.HelveticaOblique);
const page = structured.addPage([width, height]);
const label = (text, x, y, size = 12, font = regular, sheet = page) => sheet.drawText(text, { x, y, size, font });
label('Field Survey', 52, 724, 26, bold);
label('Findings', 52, 672, 18, bold);
let x = 52;
for (const [text, font] of [['Observations', bold], [' from the ', regular], ['river', italic], [' station.', regular]]) {
  label(text, x, 640, 12, font);
  x += font.widthOfTextAtSize(text, 12);
}
for (const [index, text] of ['• Check the water level', '• Record the wind speed', '1. Collect a sample', '2. Label the container'].entries()) {
  label(text, 66, 612 - index * 18);
}
for (const [index, cells] of [['Site', 'Depth'], ['North', '4 metres'], ['South', '7 metres']].entries()) {
  const y = 510 - index * 23;
  label(cells[0], 60, y, 12, index === 0 ? bold : regular);
  label(cells[1], 157, y, 12, index === 0 ? bold : regular);
}
for (const y of [526, 503, 480, 457]) page.drawLine({ start: { x: 52, y }, end: { x: 253, y }, thickness: .6 });
for (const x of [52, 149, 253]) page.drawLine({ start: { x, y: 457 }, end: { x, y: 526 }, thickness: .6 });
const figure = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="288" height="132" viewBox="0 0 288 132">
  <rect width="288" height="132" fill="#e8edf0"/><circle cx="208" cy="37" r="19" fill="#f3bc65"/>
  <path d="M0 102L75 55l70 38 57-31 86 45v25H0z" fill="#467262"/>
  <path d="M209 132H85l96-43 27-9-36 34z" fill="#a7cdd4"/>
</svg>`)).removeAlpha().png().toBuffer();
page.drawImage(await structured.embedPng(figure), { x: 52, y: 365, width: 144, height: 66 });
label('End of survey.', 52, 337);
const appendix = structured.addPage([width, height]);
label('Appendix', 52, 724, 24, bold, appendix);
label('Calibration notes.', 52, 680, 12, regular, appendix);
await save('convert-structured', structured);

const columns = await PDFDocument.create();
const sheet = columns.addPage([width, height]);
const columnFont = await columns.embedFont(StandardFonts.Helvetica);
const titleFont = await columns.embedFont(StandardFonts.HelveticaBold);
sheet.drawText('Two-column report', { x: 52, y: 724, size: 23, font: titleFont });
const left = ['Left column starts here.', 'Left column continues.', 'Left column ends here.'];
const right = ['Right column starts here.', 'Right column continues.', 'Right column ends here.'];
// Interleave content-stream items so reading order requires a layout pass.
for (const [index, line] of right.entries()) {
  const y = 665 - index * 26;
  sheet.drawText(line, { x: 333, y, size: 12, font: columnFont });
  sheet.drawText(left[index], { x: 52, y, size: 12, font: columnFont });
}
const footer = 'End of report.';
sheet.drawText(footer, { x: (width - columnFont.widthOfTextAtSize(footer, 12)) / 2, y: 549, size: 12, font: columnFont });
await save('convert-columns', columns);
