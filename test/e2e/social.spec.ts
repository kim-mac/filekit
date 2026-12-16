import { expect, test, type Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import sharp from 'sharp';
import { platforms, socialPresets, type Platform } from '../../lib/social/presets';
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
  const categories = ['Images', 'PDF', 'Audio', 'Video', 'Social', 'Data'];
  await expect(cards.getByRole('heading')).toHaveText(categories);
  const images = (await cards.nth(0).boundingBox())!;
  const social = (await cards.nth(4).boundingBox())!;
  expect(social.x).toBeCloseTo(images.x, 1);
  expect(social.y).toBeGreaterThan(images.y + images.height);
  await cards.nth(3).getByRole('link', { name: 'Video', exact: true }).click();
  const nav = page.getByRole('navigation', { name: 'Tool categories' });
  await expect(nav.locator('.category-segments a')).toHaveText(categories);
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
  await expect(platforms).toHaveCSS('overflow-y', 'hidden');
  await expect(platforms).toHaveCSS('overflow-x', 'auto');
  await expect(platforms).toHaveCSS('scrollbar-width', 'none');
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
    await expect(page.locator('.tool-panel')).toHaveAttribute('data-orientation',
      await page.evaluate(() => matchMedia('(width >= 1366px) and (not (any-pointer: coarse))').matches) ? 'vertical' : 'horizontal');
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
      // Firefox can report a 16px gap as 15.99994px after subtracting fractional card bounds.
      const gap = (top: number, bottom: number) => Number((top - bottom).toFixed(3));
      return {
        canvas, toolsX: tools.x, toolsWidth: tools.width, toolsTop: gap(tools.y, desktop ? canvas.y : canvas.bottom),
        filesX: files.x, filesWidth: files.width, filesGap: gap(files.y, desktop ? canvas.bottom : tools.bottom),
        exportX: output.x, exportWidth: output.width, exportGap: gap(output.y, desktop ? tools.bottom : files.bottom),
        listX: list.x, listWidth: list.width, controlsX: controls.x, controlsWidth: controls.width,
      };
    });
  }

  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    const images = await layout('/images/?tool=watermark');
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
  await input(page).setInputFiles(await Promise.all(['one.png', 'two.png', 'hidden.png'].map(name => image(name, 160, 80, () => [240, 50, 70]))));
  await expect(page.locator('.social-zone-circle')).toBeVisible();
  await page.getByRole('button', { name: 'Hide file' }).nth(2).click();
  await page.getByRole('radio', { name: 'Fit', exact: true }).check();
  await chooseOption(page.getByLabel('Background', { exact: true }), 'solid');
  await page.getByRole('button', { name: 'Apply to all', exact: true }).click();
  const entries = unzipSync((await downloadResult(page, 'Export ZIP')).bytes);
  expect(Object.keys(entries)).toEqual(['one.png', 'two.png']);
  await page.locator('.select-file').filter({ hasText: 'hidden.png' }).click();
  await expect(page.getByRole('radio', { name: 'Fill', exact: true })).toBeChecked();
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
    const event = new ClipboardEvent('paste', { bubbles: true, cancelable: true });
    // Firefox ignores clipboardData passed to the ClipboardEvent constructor.
    Object.defineProperty(event, 'clipboardData', { value: transfer });
    document.body.dispatchEvent(event);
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

test('all Social panels follow Watermark field spacing and fit the desktop column', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/images/?tool=watermark');
  const fields = page.locator('.tool-controls .option-fields');
  await expect(fields.locator('.choice-group').first()).toBeVisible();
  const gap = await fields.evaluate(node => getComputedStyle(node).rowGap);
  const left = (await fields.boundingBox())!.x;
  await page.goto('/social/');
  await waitForFonts(page);
  for (const width of [1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await platformTabs(page).evaluate(el => [el.scrollWidth - el.clientWidth, el.scrollHeight - el.clientHeight])).toEqual([0, 0]);
  }
  for (const platform of Object.keys(platforms) as Platform[]) {
    await platformTabs(page).getByRole('tab', { name: platforms[platform], exact: true }).click();
    for (const tool of socialPresets[platform]) {
      await toolTab(page, tool.name).click();
      await expect(fields.locator('.field .section-note')).toBeVisible();
      await expect(fields).toHaveCSS('row-gap', gap);
      expect((await fields.boundingBox())!.x, tool.name).toBeCloseTo(left, 0);
      expect(await fields.evaluate(el => el.scrollWidth - el.clientWidth), tool.name).toBe(0);
      if (tool.kind === 'size') {
        const check = (await fields.locator('.option-checkbox').boundingBox())!;
        const apply = (await fields.getByRole('button', { name: 'Apply to all', exact: true }).boundingBox())!;
        expect(apply.x).toBeCloseTo(left, 0);
        expect(apply.y - check.y - check.height).toBeCloseTo(parseFloat(gap), 0);
      }
    }
  }
});

test('Fill pans a cached 4000 × 3000 photo preview and commits the crop on release', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'Large photo drag metrics use desktop Chromium');
  await page.goto('/social/?platform=youtube&tool=thumbnail');
  const buffer = await sharp({ create: { width: 4000, height: 3000, channels: 3, background: 'blue' } })
    .composite([{ input: { create: { width: 4000, height: 1270, channels: 3, background: 'red' } }, top: 0, left: 0 }])
    .png().toBuffer();
  await input(page).setInputFiles({ name: 'large.png', mimeType: 'image/png', buffer });
  const photo = page.locator('.social-frame img');
  await expect(photo).toBeVisible();
  const rect = (await page.locator('.social-frame').boundingBox())!;
  const original = await photo.getAttribute('src');
  const transform = await photo.evaluate(el => (el as HTMLElement).style.transform);
  const x = rect.x + rect.width / 2;
  const y = rect.y + rect.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await photo.evaluate(el => {
    const times: number[] = [];
    const observer = new MutationObserver(() => {
      times.push(performance.now());
      (el as HTMLElement).dataset.samples = JSON.stringify(times);
    });
    observer.observe(el, { attributes: true, attributeFilter: ['style'] });
  });
  await page.mouse.move(x, y + rect.height / 6, { steps: 40 });
  await expect.poll(() => photo.evaluate(el => (el as HTMLElement).style.transform)).not.toBe(transform);
  const times: number[] = JSON.parse((await photo.getAttribute('data-samples'))!);
  console.log('Fill drag frames', times.length, 'max interval (ms)', Math.max(...times.slice(1).map((t, i) => t - times[i])));
  await expect(photo).toHaveAttribute('src', original!);
  await page.mouse.up();
  const { bytes } = await downloadResult(page, 'Export image');
  expect(await pixel(bytes, 640, 360)).toEqual([255, 0, 0]);
});

test('Fit reuses its blurred preview across tool changes and overlay toggles', async ({ page }) => {
  await page.addInitScript(() => {
    const create = URL.createObjectURL;
    const ids = new WeakMap<Blob | MediaSource, string>();
    URL.createObjectURL = blob => {
      const url = create(blob);
      if (!ids.has(blob)) ids.set(blob, url);
      sessionStorage.setItem(url, ids.get(blob)!);
      return url;
    };
  });
  await page.goto('/social/?platform=youtube&tool=thumbnail');
  await input(page).setInputFiles(await image('frame.png', 180, 240, x => [x, 80, 200]));
  const photo = page.locator('.social-frame img');
  await expect(photo).toBeVisible();
  const blob = () => photo.evaluate(el => sessionStorage.getItem((el as HTMLImageElement).src));
  const source = await blob();
  await page.getByRole('radio', { name: 'Fit', exact: true }).click();
  await expect.poll(blob).not.toBe(source);
  const blurred = await blob();
  await page.getByRole('checkbox', { name: 'Safe-zone overlay' }).click();
  await toolTab(page, 'Channel banner').click();
  await expect(photo).toHaveAttribute('alt', 'Channel banner preview');
  await toolTab(page, 'Thumbnail').click();
  await expect(photo).toHaveAttribute('alt', 'Thumbnail preview');
  expect(await blob()).toBe(blurred);
});
