import { expect, test, type Page } from '@playwright/test';
import { fixturePath, waitForFonts } from './helpers';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const preview = (page: Page) => page.getByRole('region', { name: 'Preview', exact: true });

for (const { category, picker, file, tool } of [
  { category: 'PDF', picker: 'PDF and image files', file: 'pdf/mixed.pdf', tool: 'Organize' },
  { category: 'Video', picker: 'Video files', file: 'video/bars.webm', tool: 'Convert' },
]) {
  for (const width of [1440, 1280]) {
    test(`${category} columns share a bounded row at ${width}px`, async ({ page }, info) => {
      test.skip(info.project.name !== 'desktop-chromium', 'Desktop column geometry');
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/${category.toLowerCase()}/`);
      const left = page.getByRole('region', { name: `${category} tools`, exact: true });
      const right = page.getByRole('complementary', { name: 'Tool options' });
      const row = () => Promise.all([left.boundingBox(), preview(page).boundingBox(), right.boundingBox()]);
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
    });
  }

  test(`${category} keeps Export aligned with Files at desktop widths and stacks both below 1024px`, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop-chromium', 'Desktop layout sweep');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto(`/${category.toLowerCase()}/`);
    await page.getByLabel(picker, { exact: true }).setInputFiles(fixturePath(file));
    const files = page.getByRole('region', { name: 'Files', exact: true });
    const exportCard = page.getByRole('region', { name: 'Export', exact: true });
    const options = page.getByRole('complementary', { name: 'Tool options' });
    const action = exportCard.getByRole('button', { name: category === 'PDF' ? 'Export PDF' : 'Export video', exact: true });
    await expect(action).toBeEnabled();
    await expect(options.getByRole('region', { name: 'Export', exact: true })).toHaveCount(0);
    for (const width of [1024, 1280, 1366, 1440, 1023, 768]) {
      await page.setViewportSize({ width, height: 768 });
      const [list, output, right, top, submit] = (await Promise.all([
        files.boundingBox(), exportCard.boundingBox(), options.boundingBox(), preview(page).boundingBox(), action.boundingBox(),
      ])).map(box => box!);
      expect(list.y, `${width}px`).toBeGreaterThanOrEqual(Math.max(top.y + top.height, right.y + right.height));
      expect(submit.x).toBeGreaterThan(output.x);
      expect(submit.x + submit.width).toBeLessThan(output.x + output.width);
      expect(submit.y + submit.height).toBeLessThan(output.y + output.height);
      if (width >= 1024) {
        expect(list.y).toBeCloseTo(output.y, 0);
        expect(list.x + list.width).toBeCloseTo(output.x - 16, 0);
        expect(output.x).toBeCloseTo(right.x, 0);
        expect(output.width).toBeCloseTo(right.width, 0);
      } else {
        expect(output.y).toBeGreaterThanOrEqual(list.y + list.height);
        expect(output.x).toBeCloseTo(list.x, 0);
        expect(output.width).toBeCloseTo(list.width, 0);
      }
    }
  });

  test(`${category} sidebars collapse, reopen, and persist independently`, async ({ page, isMobile }) => {
    test.skip(isMobile, 'Desktop sidebar layout');
    await page.setViewportSize({ width: 1024, height: 960 });
    await page.goto(`/${category.toLowerCase()}/`);
    const input = page.getByLabel(picker, { exact: true });
    await expect(input).toBeEnabled();
    const tab = page.getByRole('tab', { name: tool, exact: true });
    await expect(tab).toBeEnabled();
    const tools = page.getByRole('region', { name: `${category} tools`, exact: true });
    const options = page.getByRole('complementary', { name: 'Tool options' });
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
    await expect(button(page, category === 'PDF' ? 'Export PDF' : 'Export video')).toBeEnabled();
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
    const filesCard = page.getByRole('region', { name: 'Files', exact: true });
    await expect.poll(async () => {
      const [files, right] = await Promise.all([filesCard.boundingBox(), options.boundingBox()]);
      return Math.abs(files!.x + files!.width + 16 - right!.x);
    }).toBeLessThan(0.5);
    const [left, middle, right, files] = await Promise.all([
      preview(page).boundingBox(), tools.boundingBox(), options.boundingBox(), filesCard.boundingBox(),
    ]);
    expect(left!.x).toBeLessThan(middle!.x);
    expect(right!.x).toBeGreaterThan(middle!.x);
    expect(files!.x).toBeCloseTo(left!.x, 0);
    expect(files!.y).toBeGreaterThan(middle!.y + middle!.height);

    const other = category === 'PDF' ? 'Video' : 'PDF';
    await page.goto(`/${other.toLowerCase()}/`);
    await expect(button(page, `Collapse ${other} tools`)).toBeVisible();
  });
}

test('empty Video preview matches the Images canvas and comes before tools', async ({ page, isMobile }) => {
  await page.setViewportSize(isMobile ? { width: 390, height: 844 } : { width: 1440, height: 900 });
  const stage = page.locator('.preview-stage');
  await page.goto('/images/');
  await expect(page.locator('.empty-picker')).toBeEnabled();
  await waitForFonts(page);
  const canvas = await stage.boundingBox();
  await page.goto('/video/');
  await expect(page.locator('.empty-picker')).toBeEnabled();
  await waitForFonts(page);
  await expect.poll(async () => {
    const box = await stage.boundingBox();
    return Math.max(...(['x', 'y', 'width', 'height'] as const).map(key => Math.abs(box![key] - canvas![key])));
  }).toBeLessThanOrEqual(1);
  const tools = await page.getByRole('region', { name: 'Video tools', exact: true }).boundingBox();
  if (isMobile) expect(tools!.y).toBeGreaterThan(canvas!.y + canvas!.height);
  else expect(tools!.x).toBeGreaterThan(canvas!.x + canvas!.width);
});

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
  expect(toolNames).toEqual(['Convert', 'Trim & cut', 'Crop & rotate', 'Speed', 'Merge', 'Combine', 'Audio', 'Resize & compress', 'Video to GIF/WebP', 'Extract frames']);
  await expect.poll(async () => (await player.boundingBox())!.height).toBeGreaterThanOrEqual(528);
  const width = (await player.boundingBox())!.width;
  const theater = button(page, 'Theater');
  await theater.click();
  await expect(theater).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('region', { name: 'Video tools', exact: true })).toBeHidden();
  await expect(page.getByRole('complementary', { name: 'Tool options' })).toBeHidden();
  await expect(button(page, 'Export video')).toBeEnabled();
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
