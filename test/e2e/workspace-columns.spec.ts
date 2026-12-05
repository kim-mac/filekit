import { expect, test, type Page } from '@playwright/test';
import { fixturePath } from './helpers';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const preview = (page: Page) => page.getByRole('region', { name: 'Preview', exact: true });

for (const { category, picker, file, tool } of [
  { category: 'PDF', picker: 'PDF and image files', file: 'pdf/mixed.pdf', tool: 'Organize' },
  { category: 'Video', picker: 'Video files', file: 'video/bars.webm', tool: 'Trim & cut' },
]) {
  for (const width of [1440, 1280]) {
    test(`${category} columns share a bounded row at ${width}px`, async ({ page }, info) => {
      test.skip(info.project.name !== 'desktop-chromium', 'Desktop column geometry');
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/${category.toLowerCase()}/`);
      const left = page.getByRole('region', { name: `${category} tools`, exact: true });
      const right = page.getByRole('complementary', { name: category === 'PDF' ? 'Tool options' : 'Editing and export' });
      const rail = category === 'PDF' ? page.locator('.workspace-right-column') : right;
      const row = () => Promise.all([left.boundingBox(), preview(page).boundingBox(), rail.boundingBox()]);
      for (const loaded of [false, true]) {
        if (loaded) {
          await page.getByLabel(picker, { exact: true }).setInputFiles(fixturePath(file));
          await expect(page.locator(category === 'Video' ? '[data-video-player]' : '.pdf-grid')).toBeVisible();
        }
        const baseHeight = (await preview(page).boundingBox())!.height;
        for (const [collapseLeft, collapseRight] of [[false, false], [true, false], [true, true], [false, true], [false, false]]) {
          const leftToggle = left.getByRole('button', { name: /^(Expand|Collapse)/ });
          const rightToggle = right.getByRole('button', { name: /^(Expand|Collapse) tool options/ });
          if (await leftToggle.getAttribute('aria-expanded') === String(collapseLeft)) await leftToggle.click();
          if (await rightToggle.getAttribute('aria-expanded') === String(collapseRight)) await rightToggle.click();
          const columns = (await row()).map(box => box!);
          expect(Math.max(...columns.map(box => box.y)) - Math.min(...columns.map(box => box.y))).toBeLessThanOrEqual(1);
          for (const box of columns) expect(Math.abs(box.height - baseHeight)).toBeLessThanOrEqual(1);
        }
      }
      await page.setViewportSize({ width, height: 680 });
      await page.getByRole('tab', { name: category === 'PDF' ? 'Metadata' : 'Crop & rotate', exact: true }).click();
      const options = right.locator('.workspace-context-content [data-slot="scroll-area-viewport"]');
      await expect.poll(() => options.evaluate(card => card.scrollHeight - card.clientHeight)).toBeGreaterThan(0);
      const before = (await preview(page).boundingBox())!.height;
      const action = rail.getByRole('button', { name: category === 'PDF' ? 'Export PDF' : 'Export video', exact: true });
      await action.scrollIntoViewIfNeeded();
      await expect(action).toBeInViewport();
      if (category === 'Video') expect(await options.evaluate(card => card.scrollTop)).toBeGreaterThan(0);
      expect((await preview(page).boundingBox())!.height).toBe(before);
    });
  }

  test(`${category} sidebars collapse, reopen, and persist independently`, async ({ page, isMobile }) => {
    test.skip(isMobile, 'Desktop sidebar layout');
    await page.setViewportSize({ width: 1024, height: 960 });
    await page.goto(`/${category.toLowerCase()}/`);
    const input = page.getByLabel(picker, { exact: true });
    await expect(input).toBeEnabled();
    const tab = page.getByRole('tab', { name: tool, exact: true });
    await expect(tab).toBeEnabled();
    const tools = page.getByRole('region', { name: `${category} tools`, exact: true });
    const options = page.getByRole('complementary', { name: category === 'PDF' ? 'Tool options' : 'Editing and export' });
    const panel = page.getByRole('tabpanel', { name: tool, exact: true });
    const expandTools = button(page, `Expand ${category} tools`);
    await expect(expandTools).toBeVisible();
    await tab.hover();
    await expect(page.getByRole('tooltip', { name: tool })).toBeVisible();
    await expandTools.click();
    await expect(button(page, `Collapse ${category} tools`)).toBeVisible();
    await input.setInputFiles(fixturePath(file));
    await expect(button(page, category === 'PDF' ? 'Export PDF' : 'Export video')).toBeEnabled();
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
  await expect(preview(page).getByRole('button', { name: /^About (Theater|Fullscreen|Loop|Playback volume)$/ })).toHaveCount(0);
  const transport = preview(page).getByRole('group', { name: 'Video playback' });
  await expect(transport.getByRole('combobox', { name: 'Playback speed' })).toBeVisible();
  await expect(transport.getByRole('slider', { name: 'Volume' })).toBeVisible();
  const expectTransportContained = async () => {
    const card = (await preview(page).boundingBox())!;
    const controls = (await transport.boundingBox())!;
    expect(controls.y + controls.height).toBeLessThanOrEqual(card.y + card.height - 1);
  };
  await expectTransportContained();
  const groups = page.getByRole('tablist', { name: 'Video tools' }).locator('.tool-group');
  expect(await groups.locator(':scope > span').allTextContents()).toEqual(['Edit', 'Audio', 'Optimize', 'Export as']);
  const toolNames = await groups.getByRole('tab').evaluateAll(tabs => tabs.map(tab => tab.getAttribute('aria-label')));
  expect(toolNames).toEqual(['Trim & cut', 'Crop & rotate', 'Speed', 'Merge', 'Audio', 'Resize & compress', 'Video to GIF/WebP', 'Extract frames']);
  await expect.poll(async () => (await player.boundingBox())!.height).toBeGreaterThanOrEqual(528);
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
  await expect.poll(async () => (await player.boundingBox())!.height).toBeGreaterThanOrEqual(495);
  await expectTransportContained();
  await button(page, 'Fullscreen').click();
  await expect.poll(() => player.evaluate(video => document.fullscreenElement?.contains(video) ?? false)).toBe(true);
  await button(page, 'Exit fullscreen').click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement)).toBeNull();
});
