import { expect, test } from '@playwright/test';
import { openImageWorkspace, pick, waitForImage, toolTab } from './helpers';

test.use({ colorScheme: 'light' });

test('home and workspace adapt their layout with the same controls', async ({ page, isMobile }) => {
  await page.goto('/');
  await expect(page.locator('.category-link')).toHaveCount(4);

  await openImageWorkspace(page);
  await pick(page, 'transparent.png');
  await waitForImage(page, 'transparent.png');
  const tabs = page.getByRole('tablist', { name: 'Available tools' });
  const stacked = isMobile || page.viewportSize()!.width < 1366;
  await expect(tabs).toHaveAttribute('aria-orientation', stacked ? 'horizontal' : 'vertical');
  const positions = await tabs.getByRole('tab').evaluateAll(items => items.map(item => Math.round(item.getBoundingClientRect().top)));
  if (stacked) {
    expect(new Set(positions).size).toBeGreaterThan(1);
    expect(await tabs.evaluate(list => list.scrollWidth <= list.clientWidth)).toBe(true);
  } else {
    expect(new Set(positions).size).toBe(positions.length);
    await toolTab(page, 'Resize').press('ArrowDown');
    await expect(toolTab(page, 'Crop')).toBeFocused();
    await toolTab(page, 'Resize').focus();
    await page.locator('h1').click();
  }
  await page.getByRole('img', { name: 'Preview of transparent.png' }).evaluate((image: HTMLImageElement) => image.decode());
  const add = await page.getByRole('button', { name: 'Add file' }).boundingBox();
  const preview = (await page.getByRole('region', { name: 'Canvas' }).boundingBox())!;
  const tools = (await page.getByRole('region', { name: 'Tools' }).boundingBox())!;
  const files = (await page.getByRole('region', { name: 'Files' }).boundingBox())!;
  const output = (await page.getByRole('region', { name: 'Export' }).boundingBox())!;
  expect(add!.height).toBeGreaterThanOrEqual(44);
  expect(files.width).toBeCloseTo(preview.width);
  if (isMobile) {
    expect(tools.y).toBeGreaterThan(preview.y + preview.height);
    expect(files.y).toBeGreaterThan(tools.y + tools.height);
    expect(output.y).toBeGreaterThan(files.y + files.height);
    expect(tools.x).toBeCloseTo(preview.x);
  } else {
    expect(tools.x).toBeGreaterThan(preview.x + preview.width);
    expect(tools.y).toBeCloseTo(preview.y);
    expect(files.x).toBeCloseTo(preview.x);
    expect(files.y - preview.y - preview.height).toBeLessThan(24);
    expect(output.x).toBeCloseTo(tools.x);
    expect(output.y).toBeGreaterThan(tools.y + tools.height);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(await page.evaluate(() => document.documentElement.clientWidth));

  await toolTab(page, 'Crop').click();
  await page.getByRole('radio', { name: '4:5', exact: true }).check();
  const cropBox = page.getByRole('group', { name: 'Crop box' });
  await expect(cropBox).toBeVisible();
  await expect(page.getByRole('button', { name: 'Resize crop from bottom right' })).toBeVisible();
  await toolTab(page, 'Remove background').click();
  await expect(page.getByRole('radio', { name: 'Transparent', exact: true })).toBeChecked();

  const lightBackground = await page.locator('body').evaluate(body => getComputedStyle(body).backgroundColor);
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('body')).not.toHaveCSS('background-color', lightBackground);
});
