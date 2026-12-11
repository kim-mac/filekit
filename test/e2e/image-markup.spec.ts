import { expect, test, type Locator, type Page } from '@playwright/test';
import sharp from 'sharp';
import { chooseOption, downloadResult, setImageOutput, toolTab, waitForImage } from './helpers';

async function drag(page: Page, target: Locator, from: [number, number], to: [number, number]) {
  await target.scrollIntoViewIfNeeded();
  const bounds = (await target.boundingBox())!;
  const [x, y] = [bounds.x + bounds.width * from[0], bounds.y + bounds.height * from[1]];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * to[0], bounds.y + bounds.height * to[1], { steps: 5 });
  await page.mouse.up();
}

test('opens Markup and its variants from discovery', async ({ page, isMobile }) => {
  for (const [path, kind] of [['highlight-image', 'Highlight'], ['screenshot-arrow', 'Arrow']]) {
    await page.goto('/tools/' + path + '/');
    await expect(toolTab(page, 'Markup')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('button', { name: kind, exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: 'Add item', exact: true })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'About Markup type' })).toBeEnabled();
  }
  await page.goto('/images/');
  const tools = page.getByRole('tablist', { name: 'Available tools' }).getByRole('tab');
  const names = await tools.evaluateAll(tabs => tabs.map(tab => tab.getAttribute('aria-label') || tab.textContent?.trim()));
  expect(names.slice(names.indexOf('Text'), names.indexOf('Text') + 5)).toEqual(['Text', 'Watermark', 'Combine', 'Favicon', 'Markup']);
  const search = page.getByRole('button', { name: 'Search FileKit' });
  if (isMobile) await search.click();
  else await search.press('Control+k');
  await page.getByRole('combobox', { name: 'Search categories, tools, and actions' }).fill('markup');
  await page.getByRole('option', { name: 'Markup', exact: true }).click();
  await expect(page).toHaveURL('/tools/annotate-image/');
});

test('draws, edits, and exports Markup between Crop and Beautify', async ({ page, isMobile }) => {
  test.setTimeout(120_000);
  await page.goto('/images/');
  const input = await sharp({ create: { width: 800, height: 600, channels: 3, background: '#f8f5ec' } }).png().toBuffer();
  await page.getByLabel('Image files').setInputFiles({ name: 'markup.png', mimeType: 'image/png', buffer: input });
  await waitForImage(page, 'markup.png');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const field = (name: string) => page.getByRole('spinbutton', { name, exact: true });
  const set = async (name: string, value: number) => {
    await field(name).fill(String(value));
    await field(name).press('Tab');
    await expect(field(name)).toHaveValue(String(value));
  };
  const dimensions = page.locator('.preview-dimensions');
  await toolTab(page, 'Crop').click();
  await page.getByRole('radio', { name: '1:1', exact: true }).check();
  await button('Apply crop').click();
  await expect(dimensions).toHaveText('600 × 600 px');
  await toolTab(page, 'Markup').click();

  const canvas = page.getByRole('group', { name: 'Markup canvas' });
  const list = page.getByRole('list', { name: 'Markup items' });
  const item = (name: string) => list.getByRole('button', { name, exact: true });
  const picker = page.getByRole('group', { name: 'Markup type' });
  const add = async (name: string) => {
    await picker.getByRole('button', { name, exact: true }).click();
    await button('Add item').click();
  };
  if (isMobile) await add('Box');
  else await drag(page, canvas, [.12, .12], [.35, .3]);
  await expect(item('Box')).toHaveAttribute('aria-pressed', 'true');
  await button('Blue').click();
  await set('Corner radius', 8);
  await set('Width', 124);
  await set('Horizontal position', 36);
  await set('Vertical position', 36);
  if (!isMobile) {
    await button('Resize markup item').press('ArrowRight');
    await expect(field('Width')).toHaveValue('125');
    await button('Box on canvas').press('ArrowDown');
    await expect(field('Vertical position')).toHaveValue('37');
  }
  await expect(canvas.locator('canvas')).toBeVisible();

  for (const kind of ['Circle', 'Arrow', 'Highlight', 'Pen', 'Magnify', 'Number', 'Number', 'Number']) await add(kind);
  for (const name of ['Box', 'Circle', 'Arrow', 'Highlight', 'Pen', 'Magnify', 'Number 1', 'Number 2', 'Number 3']) {
    await expect(item(name)).toBeVisible();
  }
  await item('Arrow').click();
  await set('Arrowhead size', 36);
  await item('Magnify').click();
  await expect(field('Magnification')).toHaveValue('2');
  await set('Magnification', 3);
  await set('Size', 144);
  if (isMobile) await set('Source horizontal position', 250);
  else {
    const source = button('Move magnify source');
    await drag(page, source, [.5, .5], [.02, .5]);
    await expect(field('Source horizontal position')).not.toHaveValue('300');
  }

  const row = (name: string) => list.getByRole('listitem').filter({ has: button(name) });
  await row('Circle').getByRole('button', { name: 'Hide item' }).click();
  await expect(row('Circle').getByRole('button', { name: 'Show item' })).toBeVisible();
  await row('Number 1').getByRole('button', { name: 'Delete item' }).click();
  await expect(item('Number 3')).toHaveCount(0);
  await expect(item('Number 2')).toBeVisible();
  await button('Undo markup edit').click();
  await expect(item('Number 3')).toBeVisible();
  await button('Redo markup edit').click();
  await expect(item('Number 3')).toHaveCount(0);
  await expect(list.getByRole('listitem')).toHaveCount(8);

  await button('Apply markup').click();
  await expect(list).toHaveCount(0);
  await expect(button('Compare')).toBeEnabled();
  await button('Compare').click();
  await expect(page.getByRole('slider', { name: 'Before and after split' })).toBeVisible();
  await button('Compare').click();
  await setImageOutput(page, 'PNG');
  const applied = await downloadResult(page, 'Export image');
  const rgb = [37, 99, 235];
  const sample = (37 * 600 + 80) * 3;
  const pixels = (bytes: Buffer) => sharp(bytes).removeAlpha().raw().toBuffer();
  expect(await sharp(applied.bytes).metadata()).toMatchObject({ width: 600, height: 600, format: 'png' });
  const appliedPixels = await pixels(applied.bytes);
  expect([...appliedPixels.subarray(sample, sample + 3)]).toEqual(rgb);

  await button('Undo').click();
  await expect(button('Redo')).toBeEnabled();
  const undone = await downloadResult(page, 'Export image');
  const undonePixels = await pixels(undone.bytes);
  expect([...undonePixels.subarray(sample, sample + 3)]).toEqual([248, 245, 236]);
  await button('Redo').click();
  await expect(button('Redo')).toBeDisabled();
  await toolTab(page, 'Beautify').click();
  await chooseOption(page.getByRole('combobox', { name: 'Export scale' }), '1');
  await button('Apply beautify').click();
  await expect(dimensions).toHaveText('696 × 696 px');
  const chained = await downloadResult(page, 'Export image');
  expect(await sharp(chained.bytes).metadata()).toMatchObject({ width: 696, height: 696, format: 'png' });
  const chainedPixels = await pixels(chained.bytes);
  const blue = ((48 + 37) * 696 + 48 + 80) * 3;
  expect([...chainedPixels.subarray(blue, blue + 3)]).toEqual(rgb);
});
