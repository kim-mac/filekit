import { readFile, writeFile } from 'node:fs/promises';
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, PDFName, PDFString, degrees, rgb } from 'pdf-lib';
import sharp from 'sharp';

const target = name => new URL(`${name}.pdf`, import.meta.url);
const save = async (name, doc) => writeFile(target(name), await doc.save());
const dark = rgb(.15, .15, .15);
const width = 432, height = 480;
const font = fontkit.create(await readFile(new URL('../../../public/fonts/pdf/Lato-Regular.ttf', import.meta.url)));
const labels = [['Community Garden', 32, 46, 20], ['Plot request', 32, 68, 12], ['Applicant', 32, 107, 11],
  ['Plot name', 32, 150, 11], ['Volunteer', 49, 198, 11], ['Weekends', 49, 232, 11], ['Signature', 32, 288, 11]];
const textPaths = labels.map(([text, x, y, size]) => {
  const run = font.layout(text);
  let advance = 0;
  const scale = size / font.unitsPerEm;
  return run.glyphs.map((glyph, i) => {
    const pos = run.positions[i];
    const item = { d: glyph.path.scale(1, -1).toSVG(), x: x + (advance + pos.xOffset) * scale, y: y - pos.yOffset * scale, scale };
    advance += pos.xAdvance;
    return item;
  }).filter(item => item.d);
}).flat();

const flat = await PDFDocument.create();
const paper = flat.addPage([width, height]);
for (const path of textPaths) {
  paper.drawSvgPath(path.d, { x: path.x, y: height - path.y, scale: path.scale, color: dark });
}
for (const [x, y, w, h] of [[104, 92, 230, 24], [104, 135, 170, 22], [32, 187, 12, 12]]) {
  paper.drawRectangle({ x, y: height - y - h, width: w, height: h, borderWidth: 1, borderColor: dark });
}
paper.drawCircle({ x: 38, y: height - 228, size: 6, borderWidth: 1, borderColor: dark });
paper.drawLine({ start: { x: 104, y: height - 288 }, end: { x: 318, y: height - 288 }, thickness: 1, color: dark });
const ambiguous = flat.addPage([width, height]);
ambiguous.drawRectangle({ x: 100, y: 100, width: 130, height: 22, borderWidth: 1 });
await save('flat-vector', flat);

const scan = await PDFDocument.create();
const scanned = scan.addPage([width, height]);
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="864" height="960" viewBox="0 0 432 480">
<rect width="432" height="480" fill="#faf9f6"/>
<g fill="#262626">${textPaths.map(({ d, x, y, scale }) =>
  `<path d="${d}" transform="translate(${x},${y}) scale(${scale})"/>`).join('')}</g>
<g stroke="#626262" stroke-width="1.15" fill="none">
<rect x="104" y="92" width="230" height="24"/><rect x="104" y="135" width="170" height="22"/>
<rect x="32" y="187" width="12" height="12"/><circle cx="38" cy="228" r="6"/><path d="M104 288H318"/>
</g></svg>`;
const jpeg = await sharp(Buffer.from(svg)).blur(.45).jpeg({ quality: 78 }).toBuffer();
scanned.drawImage(await scan.embedJpg(jpeg), { x: 0, y: 0, width, height });
await save('flat-scan', scan);

const name = key => PDFName.of(key);
const mixed = await PDFDocument.create();
const formPage = mixed.addPage([432, 480]);
const second = mixed.addPage([432, 360]);
second.setRotation(degrees(90));
const form = mixed.getForm();
form.createTextField('Applicant').addToPage(formPage, { x: 40, y: 390, width: 200, height: 24 });
const notes = form.createTextField('Notes');
notes.enableMultiline();
notes.setText('Existing notes');
notes.addToPage(formPage, { x: 40, y: 295, width: 240, height: 60 });
form.createCheckBox('Volunteer').addToPage(formPage, { x: 42, y: 257, width: 18, height: 18 });
const radio = form.createRadioGroup('Schedule');
radio.addOptionToPage('Morning', formPage, { x: 42, y: 217, width: 18, height: 18 });
radio.addOptionToPage('Evening', formPage, { x: 96, y: 217, width: 18, height: 18 });
const drop = form.createDropdown('Plot');
drop.addOptions(['North', 'South']);
drop.select('North');
drop.addToPage(formPage, { x: 40, y: 173, width: 132, height: 24 });
const list = form.createOptionList('Days');
list.addOptions(['Monday', 'Tuesday', 'Friday']);
list.select('Monday');
list.addToPage(formPage, { x: 40, y: 70, width: 132, height: 75 });
form.createTextField('Rotated').addToPage(second, { x: 62, y: 140, width: 165, height: 28, rotate: degrees(270) });
const signature = mixed.context.register(mixed.context.obj({
  Type: 'Annot', Subtype: 'Widget', FT: 'Sig', T: PDFString.of('Approval'), F: 4,
  P: formPage.ref, Rect: [205, 105, 360, 147],
}));
formPage.node.addAnnot(signature);
form.acroForm.addField(signature);
await save('form-mixed', mixed);

const orphan = await PDFDocument.create();
const orphanPage = orphan.addPage([432, 480]);
const parent = orphan.context.register(orphan.context.obj({ FT: 'Tx', T: PDFString.of('Recovered'), V: PDFString.of('Existing') }));
const widget = orphan.context.register(orphan.context.obj({
  Type: 'Annot', Subtype: 'Widget', Parent: parent, F: 4, P: orphanPage.ref,
  Rect: [42, 310, 245, 333], DA: PDFString.of('/Helv 11 Tf 0 g'),
}));
orphanPage.node.addAnnot(widget);
await save('form-widget-only', orphan);

const xfa = await PDFDocument.create();
xfa.addPage([432, 480]);
const xfaData = xfa.context.register(xfa.context.flateStream(new TextEncoder().encode(
  '<xdp:xdp xmlns:xdp="http://ns.adobe.com/xdp/"><template xmlns="http://www.xfa.org/schema/xfa-template/3.3/"/></xdp:xdp>',
)));
xfa.getForm().acroForm.dict.set(name('XFA'), xfaData);
// pdf-lib removes XFA when getForm is called. It has already been initialized above.
await writeFile(target('form-xfa'), await xfa.save({ updateFieldAppearances: false }));
form.acroForm.dict.set(name('XFA'), mixed.context.register(mixed.context.flateStream('<template/>')));
await writeFile(target('form-hybrid'), await mixed.save({ updateFieldAppearances: false }));
