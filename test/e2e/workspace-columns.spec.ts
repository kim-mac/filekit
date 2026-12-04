import { expect, test, type Page } from '@playwright/test';
import { fixturePath } from './helpers';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const preview = (page: Page) => page.getByRole('region', { name: 'Preview', exact: true });

for (const { category, picker, file, tool } of [
  { category: 'PDF', picker: 'PDF and image files', file: 'pdf/mixed.pdf', tool: 'Organize' },
  { category: 'Video', picker: 'Video files', file: 'video/bars.webm', tool: 'Trim & cut' },
]) {
  test(`${category} sidebars collapse, reopen, and persist independently`, async ({ page, isMobile }) => {
    test.skip(isMobile, 'Desktop sidebar layout');
    await page.setViewportSize({ width: 1024, height: 960 });
    await page.goto(`/${category.toLowerCase()}/`);
    await expect(page.getByLabel(picker, { exact: true })).toBeEnabled();
    await page.getByLabel(picker, { exact: true }).setInputFiles(fixturePath(file));
    const tab = page.getByRole('tab', { name: tool, exact: true });
    await expect(tab).toBeEnabled();
    const tools = page.getByRole('region', { name: `${category} tools`, exact: true });
    const options = page.getByRole('complementary', { name: 'Editing and export' });
    const panel = page.getByRole('tabpanel', { name: tool, exact: true });
    const expandTools = button(page, `Expand ${category} tools`);
    await expect(expandTools).toBeVisible();
    await tab.focus();
    await expect(page.getByRole('tooltip', { name: tool })).toBeVisible();
    await expandTools.click();
    await expect(button(page, `Collapse ${category} tools`)).toBeVisible();
    await page.setViewportSize({ width: 1440, height: 960 });
    const expandedWidth = (await preview(page).boundingBox())!.width;
    await button(page, 'Collapse tool options').press('Enter');
    await expect(panel).toBeHidden();
    await expect.poll(async () => (await preview(page).boundingBox())!.width).toBeGreaterThan(expandedWidth + 100);
    await expect(button(page, 'Expand tool options')).toBeFocused();
    await button(page, 'Expand tool options').click();
    await expect(panel).toBeVisible();
    await button(page, 'Collapse tool options').click();
    await expect(panel).toBeHidden();
    await tab.click();
    await expect(panel).toBeVisible();
    await page.keyboard.press('BracketLeft');
    await panel.focus();
    await page.keyboard.press('BracketRight');
    await expect(panel).toBeHidden();
    await expect(button(page, 'Expand tool options')).toBeFocused();
    await expect(expandTools).toBeVisible();
    await page.reload();
    await expect(expandTools).toBeVisible();
    await expect(button(page, 'Expand tool options')).toBeVisible();
    await page.keyboard.press('BracketRight');
    await expect(button(page, 'Collapse tool options')).toBeVisible();
    const [left, middle, right, files] = await Promise.all([
      tools.boundingBox(), preview(page).boundingBox(), options.boundingBox(),
      page.getByRole('region', { name: 'Files', exact: true }).boundingBox(),
    ]);
    expect(left!.x).toBeLessThan(middle!.x);
    expect(right!.x).toBeGreaterThan(middle!.x);
    expect(files!.x).toBeCloseTo(left!.x, 0);
    expect(files!.x + files!.width).toBeCloseTo(right!.x + right!.width, 0);
    expect(files!.y).toBeGreaterThan(middle!.y + middle!.height);

    const other = category === 'PDF' ? 'Video' : 'PDF';
    await page.goto(`/${other.toLowerCase()}/`);
    await expect(button(page, `Collapse ${other} tools`)).toBeVisible();
  });
}

test('Video uses a tall desktop player, theater mode and player fullscreen', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'Desktop player dimensions and desktop fullscreen API');
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto('/video/');
  await page.getByLabel('Video files').setInputFiles(fixturePath('video/bars.mp4'));
  const player = page.locator('[data-video-player]');
  await expect(player).toBeVisible();
  const groups = page.getByRole('tablist', { name: 'Video tools' }).locator('.tool-group');
  expect(await groups.locator(':scope > span').allTextContents()).toEqual(['Edit', 'Audio', 'Optimize', 'Export as']);
  const toolNames = await groups.getByRole('tab').evaluateAll(tabs => tabs.map(tab => tab.getAttribute('aria-label')));
  expect(toolNames).toEqual(['Trim & cut', 'Crop & rotate', 'Speed', 'Merge', 'Audio', 'Resize & compress', 'Video to GIF/WebP', 'Extract frames']);
  expect((await player.boundingBox())!.height).toBeGreaterThanOrEqual(960 * .55);
  const width = (await player.boundingBox())!.width;
  const theater = button(page, 'Theater');
  await theater.click();
  await expect(theater).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('region', { name: 'Video tools', exact: true })).toBeHidden();
  await expect(page.getByRole('complementary', { name: 'Editing and export' })).toBeHidden();
  await expect.poll(async () => (await player.boundingBox())!.width).toBeGreaterThan(width + 300);
  await theater.click();
  await expect(page.getByRole('region', { name: 'Video tools', exact: true })).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 900 });
  expect((await player.boundingBox())!.height).toBeGreaterThanOrEqual(900 * .55);
  await button(page, 'Fullscreen').click();
  await expect.poll(() => player.evaluate(video => document.fullscreenElement?.contains(video) ?? false)).toBe(true);
  await button(page, 'Exit fullscreen').click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement)).toBeNull();
});
