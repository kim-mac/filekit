import { expect, test } from '@playwright/test';
import sharp from 'sharp';
import { formatBytes } from '../../lib/tools/image/size-estimate';
import {
  downloadResult, fixtureBytes, fixturePath, openImageWorkspace, pick, selectFormat, setSlider, sha256, toolTab,
  waitForEstimates, waitForFonts, waitForImage,
} from './helpers';

test('updates estimates as lossy quality and output format change', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chromium', 'Covers the full format list on desktop Chromium');
  test.setTimeout(90_000);
  await openImageWorkspace(page);
  await pick(page, 'oriented.jpg');
  await waitForImage(page, 'oriented.jpg');
  const output = page.getByRole('region', { name: 'Export' });
  const estimate = output.locator('.output-estimate strong');
  const slider = output.getByRole('slider', { name: 'Quality' });
  await expect(slider).toHaveAccessibleDescription(/Higher keeps more detail/);
  await expect(estimate).toHaveText(/^≈ \d[\d,.]* (?:B|kB)$/, { timeout: 15_000 });
  const at85 = await estimate.textContent();
  await setSlider(slider, 15);
  await expect(estimate).toHaveText(/^≈ /, { timeout: 15_000 });
  await expect(estimate).not.toHaveText(at85!);

  for (const label of ['JPG (JPEG)', 'WebP', 'AVIF']) {
    await selectFormat(page, label);
    await expect(slider).toBeVisible();
    await expect(estimate).toHaveText(/^(?:≈ )?[\d,.]+ (?:B|kB|MB)$/, { timeout: 15_000 });
  }
  for (const label of ['PNG', 'GIF', 'BMP', 'TIFF', 'ICO']) {
    await selectFormat(page, label);
    await expect(slider).toHaveCount(0);
    await expect(estimate).toHaveText(/^(?:≈ )?[\d,.]+ (?:B|kB|MB)$/, { timeout: 15_000 });
  }
  await expect(output.getByText(/256 × 256 px/)).toBeVisible();
});

test('reads original metadata locally, strips GPS on export and captures dark mode', async ({ page }, testInfo) => {
  test.skip(!['desktop-chromium', 'android-chromium'].includes(testInfo.project.name), 'Dark snapshots for desktop and mobile Chromium');
  await page.emulateMedia({ colorScheme: 'dark' });
  await openImageWorkspace(page);
  await pick(page, 'location-metadata.jpg', 'transparent.png');
  await waitForImage(page, 'location-metadata.jpg');
  const facts = page.locator('.preview-facts');
  await expect(facts).toContainText('96 × 64 px · 1.2 kB');
  await facts.getByRole('button', { name: 'Original image information' }).click();
  const details = page.getByRole('dialog', { name: 'Original image details' });
  for (const text of ['JPG (JPEG)', 'RGB', '8 bit', 'No', 'FileKit Test Camera', 'Sample One', '2024-06-15 12:30:00 +00:00',
    'sRGB', 'Contains location data. Exports remove it by default.']) {
    await expect(details.getByText(text, { exact: true })).toBeInViewport({ ratio: 1 });
  }
  await waitForFonts(page);
  await waitForEstimates(page);
  await expect(page).toHaveScreenshot('workspace-details-dark.png', { fullPage: true, animations: 'disabled', maxDiffPixelRatio: 0.04 });
  await page.keyboard.press('Escape');
  await expect(details).toHaveCount(0);
  const keep = page.getByRole('checkbox', { name: 'Keep metadata' });
  await expect(keep).not.toBeChecked();
  const estimate = page.getByRole('region', { name: 'Export' }).locator('.output-estimate strong');
  const { bytes } = await downloadResult(page, 'Export image');
  expect((await sharp(bytes).metadata()).exif).toBeUndefined();
  await expect(estimate).toHaveText(formatBytes(bytes.length));
  const original = await fixtureBytes('location-metadata.jpg');
  await keep.check();
  await expect(estimate).toHaveText(formatBytes(original.length));
  const kept = await downloadResult(page, 'Export image');
  expect(sha256(kept.bytes)).toBe(sha256(original));
});

test('zooms, pans, compares and maps drawing coordinates in the shared desktop viewport', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chromium', 'Covers desktop pointer gestures and shortcuts');
  test.setTimeout(60_000);
  await openImageWorkspace(page);
  await pick(page, 'oriented.png');
  await waitForImage(page, 'oriented.png');
  const stage = page.locator('.preview-stage');
  const image = page.getByRole('img', { name: 'Preview of oriented.png' });
  const percent = page.getByLabel('Zoom percentage');
  const mouseDrag = async (from: { x: number; y: number }, to: { x: number; y: number }, button: 'left' | 'middle' = 'left') => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down({ button });
    await page.mouse.move(to.x, to.y, { steps: 4 });
    await page.mouse.up({ button });
  };
  await stage.dblclick();
  await expect(percent).toHaveText('100%');
  await stage.dblclick();
  await expect(stage).toHaveAttribute('data-zoom', '1');
  const bounds = (await stage.boundingBox())!;
  const anchor = { x: bounds.x + bounds.width * .55, y: bounds.y + bounds.height * .44 };
  const fit = (await image.boundingBox())!;
  const at = (box: typeof fit) => (anchor.x - box.x) / box.width;
  await page.mouse.move(anchor.x, anchor.y);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -90);
  await page.keyboard.up('Control');
  await expect.poll(async () => Number(await stage.getAttribute('data-zoom'))).toBeGreaterThan(1);
  expect(at((await image.boundingBox())!)).toBeCloseTo(at(fit), 2);
  const zoom = (await stage.getAttribute('data-zoom'))!;
  const before = (await image.boundingBox())!;
  await page.mouse.wheel(16, -9);
  await expect.poll(async () => (await image.boundingBox())!.x).toBeCloseTo(before.x - 16, 0);
  expect((await image.boundingBox())!.y).toBeCloseTo(before.y + 9, 0);
  await expect(stage).toHaveAttribute('data-zoom', zoom);

  await toolTab(page, 'Blur').click();
  const pan = page.getByRole('button', { name: 'Pan', exact: true });
  await pan.click();
  await expect(pan).toHaveAttribute('aria-pressed', 'true');
  const frame = page.locator('.blur-frame');
  const panFrame = (await frame.boundingBox())!;
  const center = { x: panFrame.x + panFrame.width / 2, y: panFrame.y + panFrame.height / 2 };
  await mouseDrag(center, { x: center.x + 28, y: center.y + 17 });
  await expect.poll(async () => (await frame.boundingBox())!.x).toBeCloseTo(panFrame.x + 28, 0);
  await page.getByRole('button', { name: 'Rectangle', exact: true }).click();
  await expect(pan).toHaveAttribute('aria-pressed', 'false');
  const imageFrame = (await frame.boundingBox())!;
  const point = (x: number, y: number, box = imageFrame) => ({ x: box.x + box.width * x, y: box.y + box.height * y });
  const start = point(0.45, 0.45);
  await page.keyboard.down('Space');
  await mouseDrag(start, { x: start.x - 21, y: start.y - 9 });
  await page.keyboard.up('Space');
  await expect.poll(async () => (await frame.boundingBox())!.x).toBeCloseTo(imageFrame.x - 21, 0);
  await expect(page.getByRole('group', { name: 'Blur rectangle 1' })).toHaveCount(0);
  const moved = (await frame.boundingBox())!;
  await mouseDrag(point(0.35, 0.35, moved), point(0.60, 0.62, moved));
  const rectangle = page.getByRole('group', { name: 'Blur rectangle 1' });
  await expect(rectangle).toBeVisible();
  const drawn = (await rectangle.boundingBox())!;
  expect((drawn.x - moved.x) / moved.width).toBeCloseTo(0.35, 1);
  expect(drawn.width / moved.width).toBeCloseTo(0.25, 1);
  await page.getByRole('button', { name: 'Apply blur' }).click();

  await page.getByRole('button', { name: 'Compare' }).click();
  const original = page.getByRole('img', { name: 'Original framing of oriented.png' });
  await expect(original).toBeVisible();
  expect(await original.boundingBox()).toEqual(await image.boundingBox());
  await page.getByRole('button', { name: 'Compare' }).click();

  await toolTab(page, 'Crop').click();
  await page.getByRole('radio', { name: '1:1', exact: true }).check();
  const box = page.getByRole('group', { name: 'Crop box' });
  const oldCrop = (await box.boundingBox())!;
  const cropCenter = point(0.5, 0.5, oldCrop);
  await mouseDrag(cropCenter, { x: cropCenter.x + 15, y: cropCenter.y + 6 }, 'middle');
  await expect.poll(async () => (await box.boundingBox())!.x).toBeCloseTo(oldCrop.x + 15, 0);
  const handle = page.getByRole('button', { name: 'Resize crop from bottom right' });
  const corner = point(0.5, 0.5, (await handle.boundingBox())!);
  await mouseDrag(corner, { x: corner.x - 28, y: corner.y - 28 });
  await expect.poll(async () => (await box.boundingBox())!.width).toBeLessThan(oldCrop.width - 15);
  await page.getByRole('button', { name: 'Fit', exact: true }).click();
  await expect(stage).toHaveAttribute('data-zoom', '1');
});

test('shows the drawing pan hint for only the first three zoom sessions', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop-chromium' && info.project.name !== 'android-chromium', 'Checks pointer and touch hint wording');
  const hint = page.getByText(info.project.name === 'android-chromium'
    ? 'Use two fingers to move around' : 'Hold Space and drag to move around', { exact: true });
  await openImageWorkspace(page);
  for (let session = 0; session < 4; session++) {
    if (session === 3) await page.reload();
    if (session === 0 || session === 3) {
      await pick(page, 'oriented.png');
      await waitForImage(page, 'oriented.png');
      await toolTab(page, 'Blur').click();
    }
    await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
    if (session < 3) await expect(hint).toBeVisible();
    else await expect(hint).toHaveCount(0);
    await page.getByRole('button', { name: 'Fit', exact: true }).click();
    await expect(hint).toHaveCount(0);
  }
});

test('uses two fingers for pan and pinch while one finger still draws', async ({ page, context }, info) => {
  test.skip(info.project.name !== 'android-chromium', 'Uses Chromium native multi-touch events');
  await openImageWorkspace(page);
  await pick(page, 'oriented.png');
  await waitForImage(page, 'oriented.png');
  await toolTab(page, 'Blur').tap();
  await page.getByRole('button', { name: 'Rectangle', exact: true }).tap();
  const stage = page.locator('.preview-stage');
  await stage.scrollIntoViewIfNeeded();
  const frame = page.locator('.blur-frame');
  const initial = (await frame.boundingBox())!;
  const center = { x: Math.round(initial.x + initial.width / 2), y: Math.round(initial.y + initial.height / 2) };
  const session = await context.newCDPSession(page);
  const touches = (offset: number, dx = 0, dy = 0) => [-offset, offset].map((x, id) => ({
    id, x: center.x + x + dx, y: center.y + dy,
  }));
  const rectangle = page.getByRole('group', { name: 'Blur rectangle 1' });
  try {
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: touches(30) });
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: touches(30, 15, -10) });
    await expect.poll(async () => (await frame.boundingBox())!.x).toBeCloseTo(initial.x + 15, 0);
    await expect(stage).toHaveAttribute('data-zoom', '1');
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: touches(42, 15, -10) });
    await expect.poll(async () => Number(await stage.getAttribute('data-zoom'))).toBeCloseTo(1.4, 1);
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(rectangle).toHaveCount(0);

    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ id: 0, ...center }] });
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ id: 0, x: center.x + 44, y: center.y + 36 }] });
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(rectangle).toBeVisible();
  } finally {
    await session.detach();
  }
});

test('pans the PDF single-page preview with the shared Pan tool', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'Covers the second workspace using the shared canvas');
  await page.goto('/pdf/');
  await page.getByLabel('PDF and image files', { exact: true }).setInputFiles(fixturePath('pdf/mixed.pdf'));
  await page.getByRole('button', { name: 'Single page', exact: true }).click();
  const preview = page.getByRole('img', { name: 'Preview of page 1', exact: true });
  await expect(preview).toBeVisible();
  const pan = page.getByRole('button', { name: 'Pan', exact: true });
  await pan.click();
  await expect(pan).toHaveAttribute('aria-pressed', 'true');
  const { x, y, width, height } = (await preview.boundingBox())!;
  await page.mouse.move(x + width / 2, y + height / 2);
  await page.mouse.down();
  await page.mouse.move(x + width / 2 + 24, y + height / 2 + 12, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => (await preview.boundingBox())!.x).toBeCloseTo(x + 24, 0);
});
