import { expect, test, type Page } from '@playwright/test';
import { fixturePath } from './helpers';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const preview = (page: Page) => page.getByRole('region', { name: 'Preview', exact: true });

for (const { path, picker, file, view, handleName } of [
  { path: '/images/', picker: 'Image files', file: 'oriented.png', view: 'Canvas', handleName: 'Resize canvas' },
  { path: '/audio/', picker: 'Audio and video files', file: 'audio/tone.wav', view: 'Preview', handleName: 'Resize audio preview' },
  { path: '/pdf/', picker: 'PDF and image files', file: 'pdf/mixed.pdf', view: 'Preview', handleName: 'Resize PDF preview' },
  { path: '/video/', picker: 'Video files', file: 'video/bars.webm', view: 'Preview', handleName: 'Resize video preview' },
]) {
  for (const { width, height } of [{ width: 1440, height: 900 }, { width: 1920, height: 1080 }]) {
    test(`${path} aligns Tools with the canvas during resize at ${width}×${height}`, async ({ page }, info) => {
      test.skip(info.project.name !== 'desktop-chromium', 'Desktop column geometry and pointer resize');
      await page.setViewportSize({ width, height });
      await page.goto(path);
      await page.getByLabel(picker, { exact: true }).setInputFiles(fixturePath(file));
      const exportCard = page.getByRole('region', { name: 'Export', exact: true });
      const files = page.getByRole('region', { name: 'Files', exact: true });
      await expect(exportCard.getByRole('button', { name: /^Export (image|audio|PDF|video)$/ })).toBeEnabled();
      const canvas = page.getByRole('region', { name: view, exact: true });
      const tools = view === 'Canvas' || path === '/audio/'
        ? page.getByRole('region', { name: 'Tools', exact: true })
        : page.getByRole('complementary', { name: 'Tool options' });
      if (view === 'Canvas') {
        await tools.getByRole('tab', { name: 'Text', exact: true }).click();
        await tools.getByRole('button', { name: 'Add text layer', exact: true }).click();
      }
      const handle = canvas.getByRole('separator', { name: handleName });
      const measure = async () => {
        const [previewBox, toolsBox, filesBox, exportBox] = (await Promise.all([
          canvas.boundingBox(), tools.boundingBox(), files.boundingBox(), exportCard.boundingBox(),
        ])).map(box => box!);
        expect(toolsBox.x).toBeGreaterThanOrEqual(previewBox.x + previewBox.width);
        expect(Math.abs(toolsBox.y - previewBox.y)).toBeLessThanOrEqual(1);
        expect(Math.abs(toolsBox.height - previewBox.height)).toBeLessThanOrEqual(1);
        expect(exportBox.x).toBeGreaterThanOrEqual(filesBox.x + filesBox.width);
        expect(Math.abs(exportBox.y - filesBox.y)).toBeLessThanOrEqual(1);
        expect(filesBox.y).toBeGreaterThan(previewBox.y + previewBox.height);
        return {
          previewHeight: previewBox.height,
          bottom: Math.max(filesBox.y + filesBox.height, exportBox.y + exportBox.height),
        };
      };
      await expect(async () => {
        const { bottom } = await measure();
        expect(bottom).toBeGreaterThanOrEqual(height - 17);
        expect(bottom).toBeLessThanOrEqual(height - 15);
        expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(height);
      }).toPass({ timeout: 5000 });
      const before = await measure();
      const minimum = Number(await handle.getAttribute('aria-valuemin'));
      const shortened = Math.max(minimum, Math.round(before.previewHeight) - 64);
      expect(shortened).toBeLessThan(before.previewHeight);
      const target = (await handle.boundingBox())!;
      const x = target.x + target.width / 2;
      const y = target.y + target.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      try {
        await page.mouse.move(x, y - 64, { steps: 4 });
        await expect(async () => {
          expect((await measure()).previewHeight).toBeCloseTo(shortened, 0);
        }).toPass({ timeout: 5000 });
      } finally {
        await page.mouse.up();
      }
      await page.reload();
      await expect.poll(async () => (await canvas.boundingBox())!.height).toBeCloseTo(shortened, 0);
    });
  }
}

for (const { path, picker, file, view, tool, action } of [
  { path: '/images/', picker: 'Image files', file: 'oriented.png', view: 'Canvas', tool: 'Compress image', action: 'Compress image' },
  { path: '/audio/', picker: 'Audio and video files', file: 'audio/tone.wav', view: 'Preview', tool: 'Trim & cut', action: 'Keep selection' },
  { path: '/pdf/', picker: 'PDF and image files', file: 'pdf/mixed.pdf', view: 'Preview', tool: 'Metadata', action: 'Apply metadata' },
  { path: '/video/', picker: 'Video files', file: 'video/bars.webm', view: 'Preview', tool: 'Trim & cut', action: 'Apply trim' },
]) {
  test(`${path} keeps ${tool} actions outside the desktop options scroll area`, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop-chromium', 'Desktop panel geometry');
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto(path);
    await page.getByLabel(picker, { exact: true }).setInputFiles(fixturePath(file));
    await expect(page.getByRole('region', { name: 'Export', exact: true }).getByRole('button', { name: /^Export (image|audio|PDF|video)$/ })).toBeEnabled();
    const tab = page.getByRole('tab', { name: tool, exact: true });
    await tab.click();
    await expect(tab).toHaveAttribute('aria-selected', 'true');

    const panel = page.getByRole('tabpanel', { name: tool, exact: true });
    const heading = panel.getByRole('heading', { name: tool, exact: true });
    const submit = panel.getByRole('button', { name: action, exact: true });
    const options = panel.locator('[data-slot="scroll-area-viewport"]');
    const previewCard = page.getByRole('region', { name: view, exact: true });
    if (tool === 'Metadata') await expect(submit).toBeEnabled();
    await expect(heading).toBeInViewport({ ratio: 1 });
    await expect(submit).toBeInViewport({ ratio: 1 });
    await expect(previewCard).toBeInViewport({ ratio: .7 });
    await expect(async () => {
      const [title, body, footer] = await Promise.all([heading.boundingBox(), options.boundingBox(), submit.boundingBox()]);
      if (!title || !body || !footer) throw new Error('The heading, options, and action must have layout boxes.');
      expect(title.y + title.height).toBeLessThanOrEqual(body.y);
      expect(body.height).toBeGreaterThan(0);
      expect(body.y + body.height).toBeLessThanOrEqual(footer.y);
    }).toPass({ timeout: 5000 });
  });
}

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
      const right = page.getByRole('complementary', { name: 'Tool options' });
      const output = page.getByRole('region', { name: 'Export', exact: true });
      const row = () => Promise.all([left.boundingBox(), preview(page).boundingBox(), right.boundingBox(), output.boundingBox()]);
      await expect(preview(page)).toBeInViewport({ ratio: 1 });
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
          const [rail, canvas, tools, exportCard] = (await row()).map(box => box!);
          const columns = [rail, canvas, tools];
          expect(Math.max(...columns.map(box => box.y)) - Math.min(...columns.map(box => box.y))).toBeLessThanOrEqual(1);
          expect(Math.abs(rail.height - canvas.height)).toBeLessThanOrEqual(1);
          expect(Math.abs(tools.height - canvas.height)).toBeLessThanOrEqual(1);
          expect(exportCard.y).toBeGreaterThan(canvas.y + canvas.height);
          expect(Math.abs(canvas.height - baseHeight)).toBeLessThanOrEqual(1);
        }
      }
    });
  }

  test(`${category} moves Export below Files in the stacked layout`, async ({ page }, info) => {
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
    for (const width of [1440, 1024, 840, 839, 768]) {
      await page.setViewportSize({ width, height: 768 });
      await action.scrollIntoViewIfNeeded();
      const [list, output, right, top, submit] = (await Promise.all([
        files.boundingBox(), exportCard.boundingBox(), options.boundingBox(), preview(page).boundingBox(), action.boundingBox(),
      ])).map(box => box!);
      expect(list.y, `${width}px`).toBeGreaterThanOrEqual(Math.max(top.y + top.height, right.y + right.height));
      expect(submit.x).toBeGreaterThan(output.x);
      expect(submit.x + submit.width).toBeLessThan(output.x + output.width);
      expect(submit.y + submit.height).toBeLessThan(output.y + output.height);
      if (width >= 840) {
        expect(Math.abs(list.y - output.y)).toBeLessThanOrEqual(1);
        expect(Math.abs(right.y + right.height - top.y - top.height)).toBeLessThanOrEqual(1);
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
    await expect.poll(async () => (await preview(page).boundingBox())!.width).toBeCloseTo(expandedWidth, 0);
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
    const exportCard = page.getByRole('region', { name: 'Export', exact: true });
    await expect.poll(async () => {
      const [files, output] = await Promise.all([filesCard.boundingBox(), exportCard.boundingBox()]);
      return output!.x - files!.x - files!.width;
    }).toBeGreaterThan(0);
    const [left, middle, right, files] = await Promise.all([
      tools.boundingBox(), preview(page).boundingBox(), options.boundingBox(), filesCard.boundingBox(),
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

test('Video fits its desktop player and supports theater and fullscreen', async ({ page }, info) => {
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
  await expect(preview(page)).toBeInViewport({ ratio: 1 });
  await expect.poll(async () => (await player.boundingBox())!.height).toBeGreaterThanOrEqual(72);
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
  await expect(preview(page)).toBeInViewport({ ratio: 1 });
  await expect.poll(async () => (await player.boundingBox())!.height).toBeGreaterThanOrEqual(72);
  await expectTransportContained();
  await button(page, 'Fullscreen').click();
  await expect.poll(() => player.evaluate(video => document.fullscreenElement?.contains(video) ?? false)).toBe(true);
  await button(page, 'Exit fullscreen').click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement)).toBeNull();
});
