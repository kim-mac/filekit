import { expect, test, type Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import sharp from 'sharp';
import { chooseOption, downloadResult, toolTab, waitForFonts } from './helpers';

function input(page: Page) { return page.getByLabel('Social image files'); }
function platformTabs(page: Page) { return page.getByRole('tablist', { name: 'Platforms' }); }

async function image(name: string, width: number, height: number, pixel: (x: number, y: number) => number[]) {
  const data = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set(pixel(x, y), (y * width + x) * 3);
  return { name, mimeType: 'image/png', buffer: await sharp(data, { raw: { width, height, channels: 3 } }).png().toBuffer() };
}

async function pixel(bytes: Uint8Array, x: number, y: number) {
  return [...await sharp(bytes).removeAlpha().extract({ left: x, top: y, width: 1, height: 1 }).raw().toBuffer()];
}

test('home adds Social below Images and navigation filters tools by platform', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await waitForFonts(page);
  const cards = page.locator('.category-card');
  await expect(cards.getByRole('heading')).toHaveText(['Images', 'PDF', 'Audio', 'Video', 'Social']);
  const images = (await cards.nth(0).boundingBox())!;
  const social = (await cards.nth(4).boundingBox())!;
  expect(social.x).toBeCloseTo(images.x, 1);
  expect(social.y).toBeGreaterThan(images.y + images.height);
  await cards.nth(3).getByRole('link', { name: 'Video', exact: true }).click();
  const nav = page.getByRole('navigation', { name: 'Tool categories' });
  await expect(nav.locator('.category-segments a')).toHaveText(['Images', 'PDF', 'Audio', 'Video', 'Social']);
  await nav.getByRole('link', { name: 'Social', exact: true }).click();
  await expect(page).toHaveURL('/social/');
  const platforms = platformTabs(page);
  const tools = page.getByRole('tablist', { name: 'Available tools' });
  await expect(page.getByRole('region', { name: 'Tools' }).getByRole('tablist', { name: 'Platforms' })).toBeVisible();
  await expect(platforms.getByRole('tab')).toHaveText(['X', 'Instagram', 'LinkedIn', 'YouTube', 'TikTok', 'Facebook']);
  await expect(platforms.getByRole('tab', { name: 'X', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(toolTab(page, 'Post image')).toHaveAttribute('aria-selected', 'true');
  await platforms.getByRole('tab', { name: 'Instagram' }).click();
  await expect(tools.getByRole('tab')).toHaveText(['Square post', 'Portrait post', 'Story/Reel', 'Profile photo', 'Split grid', 'Carousel split']);
  await platforms.getByRole('tab', { name: 'YouTube' }).click();
  await expect(tools.getByRole('tab')).toHaveText(['Thumbnail', 'Channel banner', 'Profile photo']);
  await page.reload();
  await expect(platforms.getByRole('tab', { name: 'YouTube' })).toHaveAttribute('aria-selected', 'true');
  await expect(toolTab(page, 'Thumbnail')).toHaveAttribute('aria-selected', 'true');
  await page.goto('/social/?platform=instagram&tool=split-grid');
  await expect(platforms.getByRole('tab', { name: 'Instagram' })).toHaveAttribute('aria-selected', 'true');
  await expect(toolTab(page, 'Split grid')).toHaveAttribute('aria-selected', 'true');
});

test('platform tabs scroll in one row on mobile and work when storage is blocked', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get: () => { throw new Error('Storage unavailable'); } });
  });
  await page.goto('/social/');
  const platforms = platformTabs(page);
  const first = platforms.getByRole('tab', { name: 'X', exact: true });
  const last = platforms.getByRole('tab', { name: 'Facebook' });
  await expect(first).toHaveAttribute('aria-selected', 'true');
  const before = (await first.boundingBox())!;
  expect((await last.boundingBox())!.y).toBeCloseTo(before.y, 0);
  expect(await platforms.evaluate(node => node.scrollWidth)).toBeGreaterThan((await platforms.boundingBox())!.width);
  await first.focus();
  await first.press('End');
  await expect(last).toBeFocused();
  await expect(last).toHaveAttribute('aria-selected', 'true');
  await expect(toolTab(page, 'Post')).toHaveAttribute('aria-selected', 'true');
  await expect(last).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('Social uses the Images card and tool column alignment', async ({ page }) => {
  async function layout(path: string) {
    await page.goto(path);
    await waitForFonts(page);
    await expect(page.getByRole('tablist', { name: 'Available tools' }).getByRole('tab', { selected: true })).toBeVisible();
    return page.locator('.workspace-grid').evaluate(grid => {
      const bounds = (selector: string) => {
        const { x, y, width, height } = grid.querySelector(selector)!.getBoundingClientRect();
        return { x, y, width, bottom: y + height };
      };
      const canvas = bounds('.preview-panel');
      const tools = bounds('.settings-panel');
      const files = bounds('.file-panel');
      const output = bounds('.export-panel');
      const list = bounds('[aria-label="Available tools"]');
      const controls = bounds('.tool-panel > [data-slot="tabs-content"]');
      const desktop = canvas.x < tools.x;
      return {
        canvas, toolsX: tools.x, toolsWidth: tools.width, toolsTop: tools.y - (desktop ? canvas.y : canvas.bottom),
        filesX: files.x, filesWidth: files.width, filesGap: files.y - (desktop ? canvas.bottom : tools.bottom),
        exportX: output.x, exportWidth: output.width, exportGap: output.y - (desktop ? tools.bottom : files.bottom),
        listX: list.x, listWidth: list.width, controlsX: controls.x, controlsWidth: controls.width,
      };
    });
  }

  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    const images = await layout('/images/?tool=resize');
    const social = await layout('/social/?platform=instagram&tool=split-grid');
    expect(social).toEqual(images);
  }
});

test('Instagram split grid exports nine portrait tiles in posting order', async ({ page }) => {
  await page.goto('/social/?platform=instagram&tool=split-grid');
  await expect(toolTab(page, 'Split grid')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('radio', { name: 'Portrait', exact: true })).toBeChecked();
  await expect(page.getByRole('tabpanel', { name: 'Split grid' }).getByText('1080 × 1350 px', { exact: true })).toBeVisible();
  const file = await image('grid.png', 240, 300, (x, y) => [30 + 30 * Math.floor(x / 80), 40 + 40 * Math.floor(y / 100), 20]);
  await input(page).setInputFiles(file);
  await chooseOption(page.getByLabel('Grid layout', { exact: true }), '3');
  await expect(page.getByRole('img', { name: 'Split grid preview' })).toBeVisible();
  await expect(page.locator('.social-piece')).toHaveCount(9);
  const { bytes } = await downloadResult(page, 'Export ZIP');
  const entries = unzipSync(bytes);
  expect(Object.keys(entries)).toEqual([...Array.from({ length: 9 }, (_, index) => `${index + 1}.png`), 'README.txt']);
  expect(Buffer.from(entries['README.txt']).toString()).toContain('bottom right');
  for (let i = 0; i < 9; i++) {
    const tile = entries[`${i + 1}.png`];
    expect(await sharp(tile).metadata()).toMatchObject({ width: 1080, height: 1350 });
    expect(await pixel(tile, 540, 675)).toEqual([90 - 30 * (i % 3), 120 - 40 * Math.floor(i / 3), 20]);
  }
});

test('carousel exports contiguous slides from left to right', async ({ page }) => {
  await page.goto('/social/?platform=instagram&tool=carousel-split');
  await expect(toolTab(page, 'Carousel split')).toHaveAttribute('aria-selected', 'true');
  await input(page).setInputFiles(await image('panorama.png', 400, 125, x => [Math.floor(x / 100) * 40, 80, 160]));
  await expect(page.locator('.social-piece')).toHaveCount(4);
  await expect(page.getByRole('radio', { name: 'Fill', exact: true })).toBeChecked();
  const entries = unzipSync((await downloadResult(page, 'Export ZIP')).bytes);
  expect(Object.keys(entries)).toEqual(['1.png', '2.png', '3.png', '4.png']);
  for (let i = 0; i < 4; i++) {
    expect(await sharp(entries[`${i + 1}.png`]).metadata()).toMatchObject({ width: 1080, height: 1350 });
    expect(await pixel(entries[`${i + 1}.png`], 540, 675)).toEqual([i * 40, 80, 160]);
  }
});

test('YouTube Fill supports moving the crop and exports at 1280 × 720', async ({ page }) => {
  await page.goto('/social/?platform=youtube&tool=thumbnail');
  await input(page).setInputFiles(await image('video-still.png', 160, 240, (_, y) => y < 80 ? [220, 40, 40] : [40, 80, 200]));
  await expect(page.getByText('Timestamp', { exact: true })).toBeVisible();
  const crop = page.getByRole('group', { name: /Reposition crop/ });
  await crop.focus();
  for (let i = 0; i < 10; i++) await crop.press('ArrowDown');
  const { bytes } = await downloadResult(page, 'Export image');
  expect(await sharp(bytes).metadata()).toMatchObject({ width: 1280, height: 720 });
  expect(await pixel(bytes, 640, 360)).toEqual([220, 40, 40]);
  expect(await pixel(bytes, 1210, 660)).toEqual([40, 80, 200]);
});

test('size presets can apply framing to all files and keep a profile export square', async ({ page }) => {
  await page.goto('/social/?platform=x&tool=profile-photo');
  await input(page).setInputFiles(await Promise.all(['one.png', 'two.png'].map(name => image(name, 160, 80, () => [240, 50, 70]))));
  await expect(page.locator('.social-zone-circle')).toBeVisible();
  await page.getByRole('radio', { name: 'Fit', exact: true }).check();
  await chooseOption(page.getByLabel('Background', { exact: true }), 'solid');
  await page.getByRole('button', { name: 'Apply to all', exact: true }).click();
  const entries = unzipSync((await downloadResult(page, 'Export ZIP')).bytes);
  expect(Object.keys(entries)).toEqual(['one.png', 'two.png']);
  for (const bytes of Object.values(entries)) {
    expect(await sharp(bytes).metadata()).toMatchObject({ width: 400, height: 400 });
    expect(await pixel(bytes, 0, 0)).toEqual([255, 255, 255]);
    expect(await pixel(bytes, 200, 200)).toEqual([240, 50, 70]);
  }
});

test('X styles a pasted screenshot with only same-origin static requests', async ({ page, context, baseURL }) => {
  const violations: string[] = [];
  context.on('request', request => {
    const url = new URL(request.url());
    if (url.protocol === 'blob:') return;
    if (url.origin !== baseURL || request.method() !== 'GET' || request.postData() || url.href.includes('private-post.png')) violations.push(url.href);
  });
  await page.goto('/social/?platform=x&tool=post-card');
  await expect(toolTab(page, 'Post card')).toHaveAttribute('aria-selected', 'true');
  const file = await image('private-post.png', 240, 140, (x, y) => x < 20 || x >= 220 || y < 20 || y >= 120
    ? [255, 255, 255] : x < 120 ? [40, 80, 160] : [160, 80, 40]);
  await page.evaluate(({ data, name }) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([Uint8Array.from(atob(data), char => char.charCodeAt(0))], name, { type: 'image/png' }));
    document.body.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: transfer }));
  }, { data: file.buffer.toString('base64'), name: file.name });
  await expect(page.getByRole('img', { name: 'Post card preview' })).toBeVisible();
  await chooseOption(page.getByLabel('Output size', { exact: true }), 'square');
  await chooseOption(page.getByLabel('Background', { exact: true }), 'solid');
  const { bytes } = await downloadResult(page, 'Export image');
  expect(await sharp(bytes).metadata()).toMatchObject({ width: 1080, height: 1080 });
  expect(await pixel(bytes, 0, 0)).toEqual([37, 55, 92]);
  expect(await pixel(bytes, 85, 540)).toEqual([40, 80, 160]);
  expect(violations).toEqual([]);
});

test('the five guides launch Social and search finds the tweet screenshot guide', async ({ page }) => {
  for (const [slug, tool] of [['social-media-image-resizer', undefined], ['instagram-grid-maker', 'Split grid'],
    ['instagram-carousel-splitter', 'Carousel split'], ['youtube-thumbnail-resizer', 'Thumbnail'], ['post-screenshot-card', 'Post card']] as const) {
    await page.goto(`/tools/${slug}/`);
    await expect(page.getByRole('link', { name: 'Open in Social' })).toHaveAttribute('href', /^\/social\//);
    if (tool) await expect(toolTab(page, tool)).toHaveAttribute('aria-selected', 'true');
    else await expect(platformTabs(page)).toBeVisible();
  }
  await page.getByRole('button', { name: 'Search FileKit' }).click();
  await page.getByRole('combobox', { name: 'Search categories, tools, and actions' }).fill('beautify tweet screenshot');
  await expect(page.getByRole('option', { name: /Post Screenshot Card/ })).toBeVisible();
});
