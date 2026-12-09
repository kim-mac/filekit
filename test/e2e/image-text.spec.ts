import { expect, test } from '@playwright/test';
import sharp from 'sharp';
import { chooseOption, downloadResult, fixtureBytes, pick, setImageOutput, toolTab, waitForImage } from './helpers';

test('opens the empty Text tool and its settings from the caption page', async ({ page }) => {
  await page.goto('/tools/caption-image/');
  await expect(toolTab(page, 'Text')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Add an image to use Text.', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add text layer' })).toBeDisabled();
  await expect(page.getByRole('combobox', { name: 'Font' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'About Font', exact: true })).toBeEnabled();
  await expect(page.getByRole('spinbutton', { name: 'Outline width' })).toHaveCount(0);
});

test('finds the Text tool from global search', async ({ page, isMobile }) => {
  await page.goto('/');
  const search = page.getByRole('button', { name: 'Search FileKit' });
  if (isMobile) await search.click();
  else await search.press('Control+k');
  await page.getByRole('combobox', { name: 'Search categories, tools, and actions' }).fill('add text to an image');
  await page.getByRole('option', { name: 'Add text to an image', exact: true }).click();
  await expect(page).toHaveURL('/tools/add-text-to-image/');
});

for (const { width, height } of [{ width: 1440, height: 900 }, { width: 1280, height: 720 }]) {
  test(`keeps the canvas and Apply visible with all Text options at ${width}×${height}`, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop-chromium', 'Desktop panel geometry');
    await page.setViewportSize({ width, height });
    await page.goto('/tools/add-text-to-image/');
    await expect(page.getByRole('region', { name: 'Images workspace' })).toHaveJSProperty('inert', false);
    await pick(page, 'oriented.png');
    await waitForImage(page, 'oriented.png');

    const canvas = page.getByRole('region', { name: 'Canvas', exact: true });
    const panel = page.getByRole('tabpanel', { name: 'Text', exact: true });
    const heading = panel.getByRole('heading', { name: 'Text', exact: true });
    const apply = panel.getByRole('button', { name: 'Apply text', exact: true });
    const options = panel.locator('[data-slot="scroll-area-viewport"]');
    if (height === 720) {
      await canvas.evaluate(element => element.scrollIntoView({ block: 'start' }));
    }
    const workspaceScroll = await page.evaluate(() => scrollY);
    await panel.getByRole('button', { name: 'Add text layer' }).click();
    for (const name of ['Outline', 'Shadow', 'Background box']) {
      await panel.getByRole('checkbox', { name, exact: true }).check();
    }
    await expect(panel.getByRole('spinbutton', { name: 'Box corner radius' })).toBeVisible();
    expect(await page.evaluate(() => scrollY)).toBe(workspaceScroll);
    await expect(canvas).toBeInViewport({ ratio: 1 });
    await expect(heading).toBeInViewport({ ratio: 1 });
    await expect(apply).toBeInViewport({ ratio: 1 });

    await options.evaluate(element => { element.scrollTop = 0; });
    const [headingBefore, applyBefore] = await Promise.all([heading.boundingBox(), apply.boundingBox()]);
    await options.hover();
    await page.mouse.wheel(0, 2000);
    await expect.poll(() => options.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
    expect(await page.evaluate(() => scrollY)).toBe(workspaceScroll);
    expect(await heading.boundingBox()).toEqual(headingBefore);
    expect(await apply.boundingBox()).toEqual(applyBefore);
    await expect(canvas).toBeInViewport({ ratio: 1 });
    await apply.click();
    await expect(panel.getByRole('button', { name: 'Delete layer', exact: true })).toHaveCount(0);
  });
}

test('edits layers, uses local fonts, and exports text through Beautify', async ({ page }, info) => {
  test.setTimeout(120_000);
  await page.goto('/tools/add-text-to-image/');
  await expect(page.locator('section[aria-label="Images workspace"]')).toHaveJSProperty('inert', false);
  const readinessTip = page.getByRole('button', { name: 'About Layer text', exact: true });
  await expect(async () => {
    await readinessTip.click();
    await expect(page.getByRole('tooltip')).toContainText('Changes the words', { timeout: 600 });
  }).toPass({ timeout: 10_000 });
  await page.keyboard.press('Escape');
  await pick(page, 'oriented.png');
  await waitForImage(page, 'oriented.png');
  await page.getByRole('button', { name: 'Add text layer' }).click();
  await expect(page.getByRole('textbox', { name: 'Layer text', exact: true })).toHaveCount(1);
  const editor = page.getByRole('textbox', { name: 'Edit text on canvas' });
  await editor.fill('Offline');
  await editor.press('Control+Enter');
  const layer = page.getByRole('button', { name: 'Text layer Offline', exact: true });
  const horizontal = page.getByRole('spinbutton', { name: 'Horizontal position', exact: true });
  const rotation = page.getByRole('spinbutton', { name: 'Rotation', exact: true });
  const artwork = page.locator('.text-overlay path').last();
  await expect(layer).toBeVisible();
  await expect(artwork).toBeVisible();
  if (info.project.use.isMobile) {
    await horizontal.fill('36');
    await horizontal.press('Tab');
    await rotation.fill('20');
    await rotation.press('Tab');
  } else {
    const draw = (name: string) => page.getByRole('button', { name, exact: true });
    const drag = async (button: ReturnType<typeof draw>, dx: number, dy: number) => {
      await button.evaluate(node => node.scrollIntoView({ block: 'center' }));
      await expect(button).toBeInViewport({ ratio: .9 });
      const box = await button.boundingBox();
      if (!box) throw new Error('Text handle is unavailable');
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy, { steps: 5 });
      await page.mouse.up();
    };
    await drag(layer, 18, -27);
    await expect(horizontal).not.toHaveValue('32');
    await drag(draw('Rotate text layer'), 34, 8);
    await expect(rotation).not.toHaveValue('0');
    const size = page.getByRole('spinbutton', { name: 'Font size' });
    const previousSize = await size.inputValue();
    await draw('Resize text layer').press('ArrowRight');
    await expect(size).toHaveValue(String(Number(previousSize) + 1));
    const layerBox = (await layer.boundingBox())!;
    const textBox = (await layer.locator('.text-layer-border').boundingBox())!;
    await layer.dblclick({ position: {
      x: textBox.x + textBox.width / 2 - layerBox.x,
      y: textBox.y + textBox.height / 2 - layerBox.y,
    } });
    await editor.fill('Offline');
    await editor.press('Control+Enter');
  }
  await chooseOption(page.getByRole('combobox', { name: 'Style preset' }), { label: 'Meme' });
  await expect(page.getByLabel('Uppercase', { exact: true })).toBeChecked();
  await expect(page.getByRole('spinbutton', { name: 'Outline width' })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Font' })).toHaveAttribute('data-select-value', 'anton');
  const priorPath = await artwork.getAttribute('d');
  await chooseOption(page.getByRole('combobox', { name: 'Font' }), { label: 'Oswald' });
  await expect(page.getByRole('combobox', { name: 'Font' })).toHaveAttribute('data-select-value', 'oswald');
  await expect(artwork).not.toHaveAttribute('d', priorPath!);
  await expect(page.getByText('The selected font is unavailable.')).toHaveCount(0);
  await page.getByLabel('Upload font', { exact: true }).setInputFiles('public/fonts/InterVariable.woff2');
  await expect(page.getByRole('combobox', { name: 'Font' })).toContainText('InterVariable');
  await page.getByRole('button', { name: 'Duplicate layer' }).click();
  await expect(page.getByRole('button', { name: 'Delete layer', exact: true })).toHaveCount(2);
  await page.getByRole('button', { name: 'Move layer backward' }).first().click();
  await page.getByRole('button', { name: 'Hide layer' }).first().click();
  await page.getByRole('button', { name: 'Undo text edit' }).click();
  await expect(page.getByRole('button', { name: 'Show layer' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Redo text edit' }).click();
  await expect(page.getByRole('button', { name: 'Show layer' })).toHaveCount(1);
  await page.getByRole('button', { name: 'Delete layer', exact: true }).first().click();
  await expect(page.getByRole('tabpanel', { name: 'Text', exact: true }).locator('input:invalid')).toHaveCount(0);
  await page.getByRole('button', { name: 'Apply text', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Delete layer', exact: true })).toHaveCount(0);
  await setImageOutput(page, 'PNG');
  const applied = await downloadResult(page, 'Export image');
  const rendered = await sharp(applied.bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  expect(rendered.info).toMatchObject({ width: 64, height: 96 });
  const originalPixels = await sharp(await fixtureBytes('oriented.png')).autoOrient().ensureAlpha().raw().toBuffer();
  expect(rendered.data.equals(originalPixels)).toBe(false);
  await toolTab(page, 'Beautify').click();
  await chooseOption(page.getByRole('combobox', { name: 'Export scale' }), '1');
  const preview = page.getByRole('img', { name: 'Preview of oriented.png' });
  await expect(preview).toHaveAttribute('data-live-preview', 'true');
  await page.getByRole('button', { name: 'Apply beautify' }).click();
  await expect(page.locator('.preview-dimensions')).toHaveText('160 × 192 px', { timeout: 45_000 });
  await expect(preview).not.toHaveAttribute('data-live-preview', 'true');
  const chained = await downloadResult(page, 'Export image');
  expect(await sharp(chained.bytes).metadata()).toMatchObject({ width: 160, height: 192 });
});
