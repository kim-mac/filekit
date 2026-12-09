import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page, type Request } from '@playwright/test';
import { decodePDFRawStream, PDFDict, PDFDocument, PDFHexString, PDFName, PDFRawStream, PDFString, StandardFonts, rgb } from 'pdf-lib';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { chooseOption, downloadAfter, fixturePath, waitForFonts } from './helpers';

test.describe.configure({ timeout: 120_000 });

test('opens a focused editor and virtualizes a 320-page document', async ({ page }) => {
  const document = await PDFDocument.create();
  for (let index = 0; index < 320; index++) document.addPage([300, 420]);
  await page.goto('/pdf/');
  const input = page.getByLabel('PDF and image files');
  await expect(input).toBeEnabled();
  await input.setInputFiles({ name: 'large.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await document.save()) });
  await page.getByRole('tab', { name: 'Edit', exact: true }).click();
  const editor = page.getByRole('region', { name: 'PDF editor' });
  await expect(editor.getByRole('button', { name: 'Done editing' })).toBeVisible();
  await expect(editor.getByText('1 / 320', { exact: true })).toBeVisible();
  await expect.poll(() => editor.locator('[data-editor-page]').count()).toBeGreaterThan(0);
  expect(await editor.locator('[data-editor-page]').count()).toBeLessThan(12);
  const thumbnails = editor.getByRole('navigation', { name: 'Page thumbnails' });
  if (!await thumbnails.isVisible()) await editor.getByRole('button', { name: 'Page thumbnails' }).click();
  const scrollbar = thumbnails.locator('[data-slot="scroll-area-scrollbar"]');
  await expect(scrollbar.locator('[data-slot="scroll-area-thumb"]')).toBeVisible();
  const track = (await scrollbar.boundingBox())!;
  await page.mouse.click(track.x + track.width / 2, track.y + track.height - 4);
  const third = thumbnails.getByRole('button', { name: 'Go to page 3', exact: true });
  await expect(third).toHaveCount(0);
  await page.mouse.click(track.x + track.width / 2, track.y + 4);
  await third.click();
  await expect(editor.getByText('3 / 320', { exact: true })).toBeVisible();
  await editor.getByRole('button', { name: 'Done editing' }).click();
  await expect(page.getByRole('tab', { name: 'Organize' })).toBeVisible();
});
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const choose = async (page: Page, name: string) => {
  const direct = button(page, name);
  if (['Redact', 'Undo', 'Redo'].includes(name)) {
    const more = button(page, 'More');
    await expect(direct.or(more).first()).toBeVisible();
    if (!await direct.isVisible()) {
      await more.click();
      await page.getByRole('menuitem', { name, exact: true }).click();
      return;
    }
  }
  await direct.click();
};
const surface = (page: Page, number = 1) => page.locator(`[data-editor-page="${number}"]`);
const properties = (page: Page) => page.getByRole('complementary', { name: 'Object and tool properties' });

async function tool(page: Page, group: string, name: string) {
  const trigger = button(page, `${group} tools`);
  if (await trigger.isVisible()) await trigger.click();
  else await choose(page, 'More');
  await page.getByRole('menuitem', { name, exact: true }).click();
}

async function open(page: Page, file: string | { name: string; mimeType: string; buffer: Buffer }) {
  await page.goto('/pdf/');
  const input = page.getByLabel('PDF and image files');
  await expect(input).toBeEnabled();
  await input.setInputFiles(file);
  await page.getByRole('tab', { name: 'Edit', exact: true }).click();
  await expect(surface(page)).toBeVisible({ timeout: 30_000 });
  await expect(button(page, 'Text')).toBeEnabled();
}

async function gesture(page: Page, target: Locator, points: [number, number][], mobile: boolean, browser: string) {
  await target.scrollIntoViewIfNeeded();
  const box = (await target.boundingBox())!;
  const coordinates = points.map(([x, y]) => ({ x: box.x + box.width * x, y: box.y + box.height * y }));
  if (mobile && browser === 'chromium') {
    const cdp = await page.context().newCDPSession(page);
    try {
      for (const [index, point] of coordinates.entries()) {
        await cdp.send('Input.dispatchTouchEvent', { type: index ? 'touchMove' : 'touchStart', touchPoints: [point] });
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } finally {
      await cdp.detach();
    }
  } else if (mobile) {
    for (const [index, point] of coordinates.entries()) {
      await target.dispatchEvent(index ? 'pointermove' : 'pointerdown', {
        pointerType: 'touch', pointerId: 7, isPrimary: true, button: 0, buttons: 1, clientX: point.x, clientY: point.y, bubbles: true,
      });
    }
    const point = coordinates.at(-1)!;
    await target.dispatchEvent('pointerup', { pointerType: 'touch', pointerId: 7, isPrimary: true, button: 0, clientX: point.x, clientY: point.y, bubbles: true });
    if (points.length === 1) await target.dispatchEvent('click', { button: 0, clientX: point.x, clientY: point.y, bubbles: true });
  } else {
    await page.mouse.move(coordinates[0].x, coordinates[0].y);
    await page.mouse.down();
    for (const point of coordinates.slice(1)) await page.mouse.move(point.x, point.y, { steps: 4 });
    await page.mouse.up();
  }
}

async function exportPdf(page: Page) {
  const download = await downloadAfter(page, () => choose(page, 'Export PDF'), 45_000);
  return new Uint8Array(await readFile((await download.path())!));
}

async function inspect(bytes: Uint8Array) {
  const doc = getDocument({ data: bytes.slice(), useSystemFonts: true });
  try {
    const pdf = await doc.promise;
    return await Promise.all(Array.from({ length: pdf.numPages }, async (_, index) => {
      const page = await pdf.getPage(index + 1);
      const items = (await page.getTextContent()).items.flatMap(item => 'str' in item ? [item.str] : []);
      const annotations = await page.getAnnotations();
      return { text: items.join(' '), annotations };
    }));
  } finally {
    await doc.destroy();
  }
}

async function typeOnForm(page: Page) {
  await expect(button(page, 'Forms')).toBeEnabled({ timeout: 30_000 });
  await choose(page, 'Forms');
  await expect(page.getByText('This PDF has no fillable fields. You can still type on it.')).toBeVisible();
  await choose(page, 'Type on form');
  await expect(button(page, 'Toggle checkbox 1')).toBeVisible();
}

test('Type on form fits, moves, resizes, and re-edits text with matching exported geometry', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'Desktop pointer and PDF geometry coverage');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await open(page, fixturePath('pdf/flat-vector.pdf'));
  await typeOnForm(page);
  await choose(page, 'Type in box 1');
  const editor = page.getByRole('textbox', { name: 'PDF text entry' });
  const size = properties(page).getByRole('spinbutton', { name: 'Form text size (pt)' });
  const automatic = properties(page).getByRole('checkbox', { name: 'Fit text automatically' });
  await expect(size).toHaveValue('11');
  const long = 'Volunteer registration from the neighborhood association, with an additional contact';
  await editor.fill(long);
  await expect(size).toHaveValue('7');
  await editor.press('Escape');
  const formBox = (text: string) => page.getByRole('button', { name: `Form text: ${text}`, exact: true });
  const placed = formBox(long);
  await expect(placed).toBeVisible();
  await expect(placed).toHaveAttribute('aria-pressed', 'true');
  const wrapped = getDocument({ data: await exportPdf(page) });
  try {
    const wrappedPage = await (await wrapped.promise).getPage(1);
    const lines = (await wrappedPage.getTextContent()).items;
    const start = lines.find(item => 'str' in item && item.str.includes('Volunteer registration'));
    const end = lines.find(item => 'str' in item && item.str.includes('contact'));
    if (!start || !('transform' in start) || !end || !('transform' in end)) throw new Error('Wrapped text was not exported.');
    expect(start.transform[5] - end.transform[5]).toBeGreaterThan(4);
  } finally {
    await wrapped.destroy();
  }
  const original = (await placed.boundingBox())!;
  await gesture(page, placed, [[.45, .5], [.60, 2.8]], false, 'chromium');
  await expect.poll(async () => (await placed.boundingBox())!.y).toBeGreaterThan(original.y + 20);
  const moved = (await placed.boundingBox())!;
  const corner = page.getByRole('button', { name: 'Resize form text from bottom right' });
  await gesture(page, corner, [[.5, .5], [.5, 4]], false, 'chromium');
  await expect.poll(async () => (await placed.boundingBox())!.height).toBeGreaterThan(moved.height + 25);
  await placed.press('Shift+ArrowDown');
  await expect.poll(async () => (await placed.boundingBox())!.y).toBeGreaterThan(moved.y + 5);
  await placed.dblclick();
  await expect(editor).toHaveValue(long);
  await editor.fill('Updated form entry');
  await size.fill('9');
  await size.press('Enter');
  await expect(automatic).not.toBeChecked();
  await editor.press('Escape');
  const updated = formBox('Updated form entry');
  await expect(updated).toBeVisible();
  await updated.press('Delete');
  await expect(updated).toHaveCount(0);
  await choose(page, 'Undo');
  await expect(updated).toBeVisible();
  await choose(page, 'Redo');
  await expect(updated).toHaveCount(0);
  await choose(page, 'Undo');
  await expect(updated).toBeVisible();
  const paper = (await surface(page).boundingBox())!;
  const final = (await updated.boundingBox())!;
  const scale = paper.width / 432;
  const x = (final.x - paper.x) / scale;
  const y = (final.y - paper.y) / scale;
  const bytes = await exportPdf(page);
  const task = getDocument({ data: bytes });
  try {
    const document = await task.promise;
    const exported = await document.getPage(1);
    const entry = (await exported.getTextContent()).items.find(item => 'str' in item && item.str === 'Updated form entry');
    expect(entry && 'transform' in entry).toBe(true);
    if (!entry || !('transform' in entry)) throw new Error('The form entry was not drawn into the exported page.');
    expect(entry.transform[0]).toBeCloseTo(9, 1);
    expect(Math.abs(entry.transform[4] - x)).toBeLessThan(1.5);
    expect(Math.abs(480 - entry.transform[5] - y - 9 * .987)).toBeLessThan(2);
  } finally {
    await task.destroy();
  }
});

test('fills flat form spots, toggles marks, and exports on-page text even with editable annotations', async ({
  page, isMobile, browserName, context, baseURL,
}) => {
  const origin = new URL(baseURL!).origin;
  const violations = new Set<string>();
  context.on('request', request => {
    if (request.url().startsWith('blob:')) return;
    const url = new URL(request.url());
    if (url.origin !== origin || request.method() !== 'GET' || request.postDataBuffer() ||
      /flat-vector|Avery/i.test(url.pathname + url.search)) violations.add(url.href);
  });
  await open(page, fixturePath('pdf/flat-vector.pdf'));
  await typeOnForm(page);
  await choose(page, 'Type in box 1');
  const text = page.getByRole('textbox', { name: 'PDF text entry' });
  async function fillEntry(value: string) {
    await expect(text).toBeFocused();
    await text.fill(value);
    await expect(text).toHaveValue(value);
  }
  const overflow = 'Too much text\n'.repeat(25).trim();
  await expect(text).toBeFocused();
  // WebKit can drop a multiline fill. Type each line and line break as keystrokes.
  for (const [index, line] of overflow.split('\n').entries()) {
    if (index > 0) await text.press('Enter');
    await text.pressSequentially(line);
  }
  await expect(text).toHaveValue(overflow);
  await text.press('Escape');
  await expect(page.getByRole('region', { name: 'PDF editor' }).getByRole('alert')).toContainText('This entry is too long for this space.');
  await expect(text).toHaveValue(overflow);
  await fillEntry('Avery Reed');
  await text.press('Tab');
  await fillEntry('Second entry');
  await text.press('Escape');
  await expect(text).toHaveCount(0);

  const checkbox = button(page, 'Toggle checkbox 1');
  const radio = button(page, 'Toggle radio circle 1');
  await checkbox.click();
  await expect(checkbox).toHaveAttribute('aria-pressed', 'true');
  await choose(page, 'Undo');
  await expect(checkbox).toHaveAttribute('aria-pressed', 'false');
  await choose(page, 'Redo');
  await expect(checkbox).toHaveAttribute('aria-pressed', 'true');
  await radio.click();
  await expect(radio).toHaveAttribute('aria-pressed', 'true');
  await radio.click();
  await expect(radio).toHaveAttribute('aria-pressed', 'false');
  await radio.click();
  await expect(radio).toHaveAttribute('aria-pressed', 'true');

  await choose(page, 'Type on line 1');
  await fillEntry('Avery R.');
  await text.press('Escape');
  await gesture(page, surface(page), [[.55, .71]], isMobile, browserName);
  await fillEntry('Free placement');
  await text.press('Enter');
  await text.press('E');
  await text.press('Escape');

  await choose(page, 'Done editing');
  await expect(page.getByRole('tab', { name: 'Organize' })).toBeVisible();
  await choose(page, 'Rotate right');
  await page.getByRole('tab', { name: 'Edit', exact: true }).click();
  await typeOnForm(page);
  await expect(checkbox).toHaveAttribute('aria-pressed', 'true');
  await expect(radio).toHaveAttribute('aria-pressed', 'true');
  await choose(page, 'Export options');
  await page.getByText('Keep annotations editable', { exact: true }).click();
  await page.keyboard.press('Escape');
  const result = await exportPdf(page);
  const task = getDocument({ data: result, useSystemFonts: true });
  try {
    const pdf = await task.promise;
    const paper = await pdf.getPage(1);
    expect(paper.rotate).toBe(90);
    const items = (await paper.getTextContent()).items.filter(item => 'str' in item);
    const input = items.find(item => item.str === 'Avery Reed')!;
    const line = items.find(item => item.str === 'Avery R.')!;
    expect(input?.transform[4]).toBeCloseTo(107, 1);
    expect(480 - input.transform[5]).toBeCloseTo(107, 1);
    expect(480 - line.transform[5]).toBeCloseTo(288, 1);
    expect(items.map(item => item.str)).toEqual(expect.arrayContaining(['Second entry', 'Free placement', 'E']));
    expect(await paper.getAnnotations()).toEqual([]);
  } finally {
    await task.destroy();
  }
  expect([...violations]).toEqual([]);
});

test('grows new text boxes and restores the floating navbar on exit', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Desktop viewport widths');
  await open(page, fixturePath('pdf/flat-vector.pdf'));
  const editor = page.getByRole('region', { name: 'PDF editor' });
  for (const width of [1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.locator('.site-header')).toHaveCount(0);
    const panel = (await editor.boundingBox())!;
    expect(panel.x).toBeLessThanOrEqual(8);
    expect(panel.x + panel.width).toBeGreaterThanOrEqual(width - 8);
  }
  await choose(page, 'Text');
  await surface(page).click({ position: { x: 90, y: 76 } });
  const box = page.getByRole('textbox', { name: 'PDF text entry' });
  await box.fill('Hi');
  const small = (await box.boundingBox())!;
  await box.fill('This entry grows with its content');
  await expect.poll(async () => (await box.boundingBox())?.width ?? 0).toBeGreaterThan(small.width * 2);
  await box.fill('An entry wraps onto the next line when it reaches the page margin. '.repeat(5));
  await expect.poll(async () => (await box.boundingBox())?.height ?? 0).toBeGreaterThan(small.height * 2);
  const large = (await box.boundingBox())!;
  const paper = (await surface(page).boundingBox())!;
  expect(large.x + large.width).toBeLessThan(paper.x + paper.width);
  await box.press('Escape');
  await choose(page, 'Done editing');
  for (const width of [1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const workspace = (await page.locator('main.workspace').boundingBox())!;
    const nav = (await page.locator('.site-header').boundingBox())!;
    expect(Math.abs(workspace.x - nav.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(workspace.x + workspace.width - nav.x - nav.width)).toBeLessThanOrEqual(1);
  }
});

test('fills mixed AcroForms, shows signature targets, and flattens appearances', async ({ page }) => {
  await open(page, fixturePath('pdf/form-mixed.pdf'));
  await choose(page, 'Forms');
  const applicant = page.getByRole('textbox', { name: 'Applicant', exact: true });
  await applicant.fill('Avery Reed');
  await applicant.blur();
  const notes = page.getByRole('textbox', { name: 'Notes', exact: true });
  await expect(notes).toHaveValue('Existing notes');
  await notes.fill('First line\nSecond line');
  await notes.blur();
  await page.getByRole('checkbox', { name: 'Volunteer', exact: true }).check();
  await page.getByRole('radio', { name: 'Schedule: Evening', exact: true }).check();
  await chooseOption(page.getByRole('combobox', { name: 'Plot', exact: true }), { label: 'South' });
  await expect(page.getByRole('listbox', { name: 'Days', exact: true })).toBeVisible();
  await choose(page, 'Sign here: Approval');
  await chooseOption(page.getByLabel('Signature method', { exact: true }), 'type');
  await page.getByLabel('Signature text', { exact: true }).fill('Avery Reed');
  await choose(page, 'Use signature');
  await expect(page.getByText('Signature placed in the field.')).toBeVisible();
  await choose(page, 'Next page');
  const rotated = page.getByRole('textbox', { name: 'Rotated', exact: true });
  await rotated.fill('Rotated value');
  await rotated.blur();
  const bytes = await exportPdf(page);
  const form = (await PDFDocument.load(bytes)).getForm();
  expect(form.getTextField('Applicant').getText()).toBe('Avery Reed');
  expect(form.getTextField('Notes').getText()).toBe('First line\nSecond line');
  expect(form.getCheckBox('Volunteer').isChecked()).toBe(true);
  expect(form.getRadioGroup('Schedule').getSelected()).toBe('Evening');
  expect(form.getDropdown('Plot').getSelected()).toEqual(['South']);
  expect(form.getTextField('Rotated').getText()).toBe('Rotated value');
  expect(form.getSignature('Approval').acroField.getWidgets()[0].getAppearances()?.normal).toBeDefined();
  await choose(page, 'Export options');
  await page.getByText('Make fields non-editable', { exact: true }).last().click();
  await page.keyboard.press('Escape');
  const flattened = await exportPdf(page);
  const [first, second] = await inspect(flattened);
  expect(first.text).toContain('Avery Reed');
  expect(first.text).toContain('South');
  expect(first.annotations.filter(item => item.subtype === 'Widget')).toEqual([]);
  expect(second.text).toContain('Rotated value');
});

test('recovers orphan widgets and offers the XFA fallback', async ({ page }) => {
  await open(page, fixturePath('pdf/form-widget-only.pdf'));
  await choose(page, 'Forms');
  const orphan = page.getByRole('textbox', { name: 'Recovered', exact: true });
  await expect(orphan).toHaveValue('Existing');
  await orphan.fill('Repaired value');
  await orphan.blur();
  const bytes = await exportPdf(page);
  expect((await PDFDocument.load(bytes)).getForm().getTextField('Recovered').getText()).toBe('Repaired value');
  await open(page, fixturePath('pdf/form-xfa.pdf'));
  await choose(page, 'Forms');
  await expect(page.getByText("This form uses Adobe XFA, which browsers can't fill. Use 'Type on form' to add text instead.")).toBeVisible();
  await choose(page, 'Type on form');
  await expect(page.getByText('Click a marker or anywhere on the page.', { exact: false })).toBeVisible();
});

test('edits and exports text, signatures, marks, shapes and image stamps', async ({ page, isMobile, browserName, context, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const violations = new Set<string>();
  const wasm = new Set<string>();
  const verify = (request: Request) => {
    if (request.url().startsWith('blob:')) return;
    const url = new URL(request.url());
    if (url.origin !== origin || request.method() !== 'GET' || request.postDataBuffer() ||
      /mixed\.pdf|Private%20note|transparent\.png/i.test(url.pathname + url.search)) violations.add(url.href);
    if (url.pathname.endsWith('/embedpdf-3.4.0.wasm')) wasm.add(url.href);
  };
  context.on('request', verify);
  await open(page, fixturePath('pdf/mixed.pdf'));
  await page.keyboard.press('Control+f');
  await page.getByRole('searchbox').fill('First page');
  await page.getByRole('searchbox').press('Enter');
  await expect(page.getByText('1 match', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.keyboard.press('h');
  await expect(page.getByRole('region', { name: 'PDF pages', exact: true })).toHaveAttribute('data-tool', 'pan');
  await page.keyboard.press('t');
  await expect(button(page, 'Text')).toHaveAttribute('aria-pressed', 'true');
  const canvas = surface(page);
  await gesture(page, canvas, [[.28, .16]], isMobile, browserName);
  const text = page.getByRole('textbox', { name: 'PDF text entry' });
  await expect(text).toBeFocused();
  await text.pressSequentially('Private note');
  await expect(text).toHaveValue('Private note');
  await text.press('Escape');
  if (isMobile) {
    await choose(page, 'More');
    await expect(page.getByRole('menuitem', { name: 'Undo', exact: true })).toBeEnabled({ timeout: 30_000 });
    await page.keyboard.press('Escape');
  } else await expect(button(page, 'Undo')).toBeEnabled({ timeout: 30_000 });
  const x = page.getByLabel('X (pt)', { exact: true });
  await expect(x).toBeVisible();
  const initial = Number(await x.inputValue());
  await page.getByRole('region', { name: 'PDF pages', exact: true }).focus();
  await page.keyboard.press('Shift+ArrowRight');
  await expect.poll(async () => Number(await x.inputValue())).toBeCloseTo(initial + 10, 1);
  await page.keyboard.press('Control+z');
  await expect.poll(async () => Number(await x.inputValue())).toBeCloseTo(initial, 1);
  await page.keyboard.press('Control+Shift+z');
  await expect.poll(async () => Number(await x.inputValue())).toBeCloseTo(initial + 10, 1);
  await choose(page, 'Duplicate object');
  await expect.poll(async () => Number(await x.inputValue())).toBeCloseTo(initial + 20, 1);
  await page.getByRole('region', { name: 'PDF pages', exact: true }).focus();
  await page.keyboard.press('Delete');
  await page.keyboard.press('Escape');
  await expect(properties(page)).toHaveCount(0);

  await tool(page, 'Insert', 'Signature');
  await gesture(page, page.getByLabel('Signature drawing pad'), [[.15, .75], [.3, .25], [.4, .62], [.72, .45]], isMobile, browserName);
  await choose(page, 'Use signature');
  await expect(page.getByText('Click or tap a page to place the item.')).toBeVisible();
  await gesture(page, canvas, [[.21, .60]], isMobile, browserName);
  await expect(page.getByText('Click or tap a page to place the item.')).toBeHidden();
  await tool(page, 'Insert', 'Signature');
  await chooseOption(page.getByLabel('Signature method', { exact: true }), 'type');
  await page.getByLabel('Signature text', { exact: true }).fill('Jane Tester');
  await chooseOption(page.getByLabel('Script font', { exact: true }), 'vibes');
  await choose(page, 'Save signature');
  await expect(page.getByText('Saved only in this browser.')).toBeVisible();
  await choose(page, 'Use saved signature 1');
  await expect(page.getByText('Click or tap a page to place the item.')).toBeVisible();
  await gesture(page, canvas, [[.78, .40]], isMobile, browserName);
  await expect(page.getByText('Click or tap a page to place the item.')).toBeHidden();
  await tool(page, 'Insert', 'Signature');
  await expect(button(page, 'Use saved signature 1')).toBeVisible();
  await choose(page, 'Delete saved signature 1');
  await expect(button(page, 'Use saved signature 1')).toHaveCount(0);

  await tool(page, 'Annotate', 'Highlight');
  await gesture(page, canvas, [[.125, .35], [.50, .35]], isMobile, browserName);
  await tool(page, 'Annotate', 'Freehand draw');
  await gesture(page, canvas, [[.09, .43], [.13, .49], [.19, .51]], isMobile, browserName);
  await tool(page, 'Shapes', 'Rectangle');
  await gesture(page, canvas, [[.22, .69], [.57, .76]], isMobile, browserName);
  await tool(page, 'Shapes', 'Arrow');
  await gesture(page, canvas, [[.52, .72], [.73, .80]], isMobile, browserName);
  await tool(page, 'Insert', 'Image');
  await page.getByLabel('Stamp image', { exact: true }).setInputFiles(fixturePath('transparent.png'));
  await expect(page.getByText('Click or tap a page to place the item.')).toBeVisible();
  await gesture(page, canvas, [[.68, .54]], isMobile, browserName);
  await expect(page.getByText('Click or tap a page to place the item.')).toBeHidden();
  await tool(page, 'Insert', 'Checkmark stamp');
  await choose(page, 'Place stamp');
  await expect(page.getByText('Click or tap a page to place the item.')).toBeVisible();
  await gesture(page, canvas, [[.84, .62]], isMobile, browserName);
  await expect(page.getByText('Click or tap a page to place the item.')).toBeHidden();

  await choose(page, 'Export options');
  await page.getByLabel('Keep annotations editable', { exact: true }).check();
  await page.keyboard.press('Escape');
  const bytes = await exportPdf(page);
  const [first] = await inspect(bytes);
  expect(first.text).toContain('First page');
  expect(first.annotations.map(annotation => annotation.subtype)).toEqual(expect.arrayContaining([
    'FreeText', 'Highlight', 'Ink', 'Square', 'Line', 'Stamp',
  ]));
  expect(first.annotations.filter(annotation => annotation.subtype === 'Stamp')).toHaveLength(4);
  const addedText = first.annotations.find(annotation => annotation.subtype === 'FreeText');
  expect(addedText?.contentsObj.str).toBe('Private note');
  expect(addedText?.rect[0]).toBeCloseTo(initial + 10, 0);
  await choose(page, 'Done editing');
  await choose(page, 'Rotate right');
  const organizedBytes = await exportPdf(page);
  const organized = await inspect(organizedBytes);
  expect(organized[0].text).toContain('Private note');
  expect(organized[0].text).toContain('Jane Tester');
  expect(organized[0].annotations.some(annotation => annotation.subtype === 'FreeText')).toBe(false);
  expect(organized[0].annotations.filter(annotation => annotation.subtype === 'Link')).toHaveLength(2);
  expect((await PDFDocument.load(organizedBytes)).catalog.has(PDFName.of('Outlines'))).toBe(true);
  expect([...wasm]).toEqual([`${origin}/workers/pdf/embedpdf-3.4.0.wasm`]);
  expect([...violations]).toEqual([]);
});

test('fills on-page AcroForm fields and downloads them with and without flattening', async ({ page, isMobile }) => {
  const doc = await PDFDocument.create();
  const paper = doc.addPage([300, 390]);
  const fields = doc.getForm();
  fields.createTextField('Name').addToPage(paper, { x: 54, y: 300, width: 150, height: 24 });
  fields.createCheckBox('Yes').addToPage(paper, { x: 54, y: 250, width: 26, height: 26 });
  const radio = fields.createRadioGroup('Direction');
  radio.addOptionToPage('North', paper, { x: 54, y: 200, width: 26, height: 26 });
  radio.addOptionToPage('South', paper, { x: 54, y: 153, width: 26, height: 26 });
  const dropdown = fields.createDropdown('Level');
  dropdown.addOptions(['One', 'Two']);
  dropdown.addToPage(paper, { x: 54, y: 100, width: 150, height: 26 });
  await open(page, { name: 'fields.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) });
  await choose(page, 'Forms');
  if (isMobile) {
    await expect(button(page, 'Expand properties')).toBeVisible();
    await choose(page, 'Expand properties');
    const stage = (await page.getByRole('region', { name: 'PDF pages' }).boundingBox())!;
    const sheet = (await properties(page).boundingBox())!;
    expect(stage.y + stage.height).toBeLessThanOrEqual(sheet.y + 1);
  }
  const input = page.getByRole('textbox', { name: 'Name', exact: true });
  await input.fill('On-device form');
  await input.blur();
  await page.getByRole('checkbox', { name: 'Yes' }).check();
  await page.getByRole('radio', { name: /Direction.*South/ }).check();
  await chooseOption(page.getByRole('combobox', { name: 'Level' }), { label: 'Two' });
  const interactive = (await PDFDocument.load(await exportPdf(page))).getForm();
  expect(interactive.getTextField('Name').getText()).toBe('On-device form');
  expect(interactive.getCheckBox('Yes').isChecked()).toBe(true);
  expect(interactive.getRadioGroup('Direction').getSelected()).toBe('South');
  expect(interactive.getDropdown('Level').getSelected()).toEqual(['Two']);
  await page.getByLabel('Make fields non-editable', { exact: true }).check();
  const bytes = await exportPdf(page);
  expect((await PDFDocument.load(bytes)).getForm().getFields()).toHaveLength(0);
  expect((await inspect(bytes))[0].text).toContain('On-device form');
});

test('permanently removes redacted content and hidden PDF copies', async ({ page, isMobile, browserName }) => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const secret = 'FILEKIT-DISTINCT-SECRET';
  const [first, second] = [doc.addPage([300, 400]), doc.addPage([300, 400])];
  first.drawText(secret, { x: 42, y: 313, font, size: 16 });
  first.drawText('Unmarked on the edited page', { x: 42, y: 120, font, size: 13 });
  first.drawRectangle({ x: 43, y: 292, width: 48, height: 16, color: rgb(1, 0, 0) });
  first.drawImage(await doc.embedPng(await readFile(fixturePath('transparent.png'))), { x: 50, y: 296, width: 28, height: 14 });
  second.drawText('Unedited text stays selectable', { x: 36, y: 315, font, size: 14 });
  doc.setTitle(secret);
  await doc.attach(new TextEncoder().encode(secret), 'hidden-original.txt', { mimeType: 'text/plain' });
  const marker = doc.context.register(doc.context.flateStream(`% ${secret}\n`, { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 10, 10] }));
  const metadata = doc.context.register(doc.context.flateStream(secret, { Type: 'Metadata', Subtype: 'XML' }));
  const used = doc.context.register(doc.context.flateStream('0 0 4 4 re f', {
    Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 10, 10], Metadata: metadata,
  }));
  const resources = second.node.Resources()!;
  resources.set(PDFName.of('XObject'), doc.context.obj({ Hidden: marker, Keep: used }));
  second.node.addContentStream(doc.context.register(doc.context.flateStream('/Keep Do')));
  const tree = doc.context.register(doc.context.obj({ Type: 'StructTreeRoot', K: { Type: 'StructElem', ActualText: PDFString.of(secret) } }));
  doc.catalog.set(PDFName.of('StructTreeRoot'), tree);
  const outline = doc.context.obj({ Type: 'Outlines' });
  const outlineRef = doc.context.register(outline);
  const hiddenBookmark = doc.context.obj({ Title: PDFString.of(secret), Parent: outlineRef, Dest: [first.ref, 'Fit'] });
  const visibleBookmark = doc.context.obj({
    Title: PDFString.of('Unedited bookmark'), Parent: outlineRef, Dest: [second.ref, 'Fit'],
  });
  const hiddenRef = doc.context.register(hiddenBookmark);
  const visibleRef = doc.context.register(visibleBookmark);
  hiddenBookmark.set(PDFName.of('Next'), visibleRef);
  visibleBookmark.set(PDFName.of('Prev'), hiddenRef);
  outline.set(PDFName.of('First'), hiddenRef);
  outline.set(PDFName.of('Last'), visibleRef);
  doc.catalog.set(PDFName.of('Outlines'), outlineRef);
  const originalBytes = await doc.save({ useObjectStreams: false });
  const imageData = (stream: PDFRawStream) => Buffer.from(decodePDFRawStream(stream).decode()).toString('base64');
  const originalImages = (await PDFDocument.load(originalBytes)).context.enumerateIndirectObjects().flatMap(([, object]) =>
    object instanceof PDFRawStream && object.dict.get(PDFName.of('Subtype')) === PDFName.of('Image') ? [imageData(object)] : []);
  expect(originalImages.length).toBeGreaterThan(0);
  await open(page, { name: 'security.pdf', mimeType: 'application/pdf', buffer: Buffer.from(originalBytes) });
  await choose(page, 'Done editing');
  await choose(page, 'Duplicate');
  await page.getByRole('tab', { name: 'Edit', exact: true }).click();
  await choose(page, 'Redact');
  await gesture(page, surface(page), [[.04, .13], [.90, .32]], isMobile, browserName);
  await choose(page, 'Export PDF');
  await expect(page.getByRole('region', { name: 'PDF editor' }).getByRole('alert')).toContainText('Apply or remove the marked redactions');
  await choose(page, 'Apply redactions');
  const confirm = page.getByRole('dialog', { name: 'Apply redactions?' });
  await expect(confirm).toContainText('permanently removes content');
  await confirm.getByRole('button', { name: 'Confirm redactions' }).click();
  const bytes = await exportPdf(page);
  const pages = await inspect(bytes);
  expect(pages[0].text).toContain('Unmarked on the edited page');
  expect(pages[1].text).toContain('Unmarked on the edited page');
  expect(pages.every(item => !item.text.includes(secret))).toBe(true);
  expect(pages[2].text).toContain('Unedited text stays selectable');
  const output = await PDFDocument.load(bytes, { updateMetadata: false });
  expect(output.catalog.has(PDFName.of('Names'))).toBe(false);
  expect(output.catalog.has(PDFName.of('StructTreeRoot'))).toBe(false);
  expect(output.getTitle()).toBeUndefined();
  const firstBookmark = output.catalog.lookup(PDFName.of('Outlines'), PDFDict).lookup(PDFName.of('First'), PDFDict);
  const title = firstBookmark.lookup(PDFName.of('Title'));
  expect(title instanceof PDFString || title instanceof PDFHexString ? title.decodeText() : '').toBe('Unedited bookmark');
  expect(firstBookmark.has(PDFName.of('Next'))).toBe(false);
  for (const [, object] of output.context.enumerateIndirectObjects()) {
    expect(object.toString()).not.toContain(secret);
    if (object instanceof PDFRawStream) {
      if (object.dict.get(PDFName.of('Subtype')) === PDFName.of('Image')) {
        expect(originalImages).not.toContain(imageData(object));
        continue;
      }
      const stream = new TextDecoder().decode(decodePDFRawStream(object).decode());
      expect(stream).not.toContain(secret);
    }
  }
  await choose(page, 'Done editing');
  await choose(page, 'Rotate right');
  const organized = await inspect(await exportPdf(page));
  expect(organized.every(item => !item.text.includes(secret))).toBe(true);
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`Type on form markers are accessible in ${colorScheme} mode`, async ({ page }, info) => {
    test.skip(!['desktop-chromium', 'android-chromium'].includes(info.project.name), 'Desktop and mobile Chromium screenshots');
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await open(page, fixturePath('pdf/flat-vector.pdf'));
    await typeOnForm(page);
    await choose(page, 'Type in box 1');
    const text = page.getByRole('textbox', { name: 'PDF text entry' });
    await text.fill('Avery Reed');
    await text.press('Escape');
    await choose(page, 'Toggle checkbox 1');
    await expect(button(page, 'Toggle checkbox 1')).toHaveAttribute('aria-pressed', 'true');
    await waitForFonts(page);
    const { violations } = await new AxeBuilder({ page }).setLegacyMode().analyze();
    expect(violations.filter(({ impact }) => impact === 'serious' || impact === 'critical')).toEqual([]);
    await page.mouse.move(0, 0);
    await page.evaluate(() => window.scrollTo(0, 0));
    const screenshot = `pdf-type-on-form-${colorScheme}.png`;
    const capture = { fullPage: true, animations: 'disabled', scale: 'device' } as const;
    if (process.platform === 'linux' || info.config.updateSnapshots === 'all') {
      await expect(page).toHaveScreenshot(screenshot, { ...capture, maxDiffPixelRatio: .015 });
    }
  });

  test(`PDF editor is accessible in ${colorScheme} mode`, async ({ page }, info) => {
    test.skip(!['desktop-chromium', 'android-chromium'].includes(info.project.name), 'Desktop and mobile Chromium screenshots');
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await open(page, fixturePath('pdf/mixed.pdf'));
    await choose(page, 'Text');
    const paper = surface(page);
    await paper.click({ position: { x: 60, y: 62 } });
    const text = page.getByRole('textbox', { name: 'PDF text entry' });
    await text.fill('Reviewed on this device');
    await text.blur();
    await expect(properties(page).getByText('X (pt)', { exact: true })).toBeVisible();
    await waitForFonts(page);
    const original = page.viewportSize()!;
    for (const width of info.project.name === 'android-chromium' ? [360] : [360, 768, 1024, 1280, 1440]) {
      await page.setViewportSize({ width, height: original.height });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    }
    await page.setViewportSize(original);
    if (info.project.name === 'android-chromium') {
      const panel = properties(page);
      const scroll = panel.locator('[data-slot="scroll-area-viewport"]');
      const height = panel.getByRole('spinbutton', { name: 'Height (pt)', exact: true });
      await height.scrollIntoViewIfNeeded();
      await expect.poll(() => scroll.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
      const track = panel.locator('[data-slot="scroll-area-scrollbar"][data-orientation="vertical"]');
      await expect(track).toBeVisible();
      const field = (await height.boundingBox())!;
      expect((await track.boundingBox())!.x - (field.x + field.width)).toBeGreaterThanOrEqual(1);
      await scroll.evaluate(element => { element.scrollTop = 0; });
    }
    const { violations } = await new AxeBuilder({ page }).setLegacyMode().analyze();
    expect(violations.filter(({ impact }) => impact === 'serious' || impact === 'critical')).toEqual([]);
    await expect(paper).toBeVisible();
    await page.mouse.move(0, 0);
    await page.evaluate(() => window.scrollTo(0, 0));
    const screenshot = `pdf-edit-${colorScheme}.png`;
    const capture = { fullPage: true, animations: 'disabled', scale: 'device' } as const;
    if (process.platform === 'linux' || info.config.updateSnapshots === 'all') {
      await expect(page).toHaveScreenshot(screenshot, { ...capture, maxDiffPixelRatio: .015 });
    }
  });
}
