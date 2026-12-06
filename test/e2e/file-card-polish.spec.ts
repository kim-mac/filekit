import { expect, test } from '@playwright/test';
import { fixturePath, selectFormat, waitForFonts, waitForImage } from './helpers';

for (const path of ['images', 'video']) {
  test(`${path} Export gives the last setting the same padding as the previous row`, async ({ page }) => {
    await page.goto(`/${path}/`);
    const group = page.getByRole('region', { name: 'Export', exact: true }).locator('.export-settings');
    await expect(group.getByRole('checkbox', { name: 'Keep metadata' })).toBeVisible();
    const spacing = await group.evaluate(element => {
      const last = element.lastElementChild!;
      const preceding = last.previousElementSibling!;
      const groupStyle = getComputedStyle(element);
      const lastStyle = getComputedStyle(last);
      const precedingStyle = getComputedStyle(preceding);
      return {
        precedingBottom: parseFloat(precedingStyle.paddingBlockEnd),
        lastTop: parseFloat(lastStyle.paddingBlockStart),
        lastBottom: parseFloat(lastStyle.paddingBlockEnd) + parseFloat(groupStyle.paddingBlockEnd),
      };
    });
    expect(spacing.precedingBottom).toBeGreaterThan(0);
    expect(spacing.lastTop).toBe(spacing.precedingBottom);
    expect(spacing.lastBottom).toBe(spacing.precedingBottom);
  });
}

for (const [path, input, fixture, detail] of [
  ['images', 'Image files', 'transparent.png', /96 × 64 px/],
  ['pdf', 'PDF and image files', 'pdf/mixed.pdf', /4 pages/],
  ['audio', 'Audio and video files', 'audio/tone.wav', /0:02\.0/],
  ['video', 'Video files', 'video/bars.webm', /320 × 180/],
] as const) {
  test(`${path} file details keep each separator with the following value in grid and list view`, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop-chromium', 'Check card widths across desktop breakpoints');
    await page.goto(`/${path}/`);
    await page.getByLabel(input, { exact: true }).setInputFiles(fixturePath(fixture));
    await waitForFonts(page);
    const files = page.getByRole('region', { name: 'Files', exact: true });
    const details = files.locator('.select-file small');
    await expect(details).toContainText(detail, { timeout: 30_000 });
    await expect(details.locator('.file-size')).toBeVisible();

    for (const view of ['grid', 'list']) {
      const toggle = files.getByRole('button', { name: `Show ${view} view`, exact: true });
      if (await toggle.count()) await toggle.click();
      await expect(files.getByRole('list', { name: 'Added files' })).toHaveAttribute('data-view', view);
      for (const width of [360, 768, 1024, 1280, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        const splitDetails = await details.evaluate(element => {
          const lines = new Map<number, string>();
          const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
          const range = document.createRange();
          for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            for (let index = 0; index < node.textContent!.length; index++) {
              const character = node.textContent![index];
              if (/\s/.test(character)) continue;
              range.setStart(node, index);
              range.setEnd(node, index + 1);
              const top = Math.round(range.getBoundingClientRect().top);
              lines.set(top, (lines.get(top) ?? '') + character);
            }
          }
          return [...lines.values()].filter(line => line.endsWith('·'));
        });
        expect.soft(splitDetails, `${view} view at ${width}px`).toEqual([]);
      }
    }
  });
}

test('long file details truncate and expose the complete value', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'Check truncation at the narrow grid card width');
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto('/images/');
  await page.getByLabel('Image files').setInputFiles(fixturePath('transparent.png'));
  await waitForImage(page, 'transparent.png');
  await selectFormat(page, 'ICO');
  await waitForFonts(page);
  const details = page.locator('.select-file small');
  const fullValue = '16, 32, 48, 64, 128, 256 px';
  await expect(details).toContainText(fullValue);
  const value = details.locator(`[title="${fullValue}"]`);
  await expect(value).toBeVisible();
  await expect(value).toHaveCSS('text-overflow', 'ellipsis');
  expect(await value.evaluate(element => element.scrollWidth > element.clientWidth)).toBe(true);
});
