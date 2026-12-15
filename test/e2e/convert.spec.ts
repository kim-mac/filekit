import { expect, test, type Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import sharp from 'sharp';
import { taskPages, toolHref } from '../../lib/launch/catalog';
import examples from '../../lib/launch/format-examples.json';
import { chooseOption, downloadResult, fileRow, fixturePath, outputFormat, pick, toolTab, waitForFonts, waitForImage } from './helpers';

function chip(page: Page, name: string) {
  return page.getByRole('tabpanel', { name: 'Convert', exact: true }).getByRole('button', { name, exact: true });
}

test('conversion guides publish settings and examples in the static HTML at both widths', async ({ browser, baseURL, page: editor }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'One static export covers both viewport sizes');
  test.setTimeout(120_000);
  const page = await browser.newPage({ baseURL, javaScriptEnabled: false });
  try {
    const references = ['mov-to-mp4', 'mp4-to-mp3', 'heic-to-jpg'];
    for (const task of taskPages.filter(task => (task.guide && task.pair) || references.includes(task.slug))) {
      await page.goto(toolHref(task.slug));
      await expect(page.locator('h1 + p')).toHaveText(task.answer);
      if (task.guide) {
        await expect(page.locator('#how-it-works + ol li')).toHaveText(task.steps);
        await expect(page.locator('#settings + ul li')).toHaveText(task.guide.settings);
        await expect(page.locator('#troubleshooting + ul li')).toHaveCount(task.guide.troubleshooting.length);
        await expect(page.locator('#questions ~ div h3')).toHaveText(task.faq.map(item => item.question));
        const result = examples.results[task.slug as keyof typeof examples.results];
        const example = page.locator('section[aria-labelledby="example"]');
        await expect(example).toContainText('Measured on ' + examples.date);
        await expect(example.getByRole('table')).toContainText(result.settings);
        await expect(example).toContainText(result.outputBytes.toLocaleString('en-US') + ' bytes');
      } else {
        await expect(page.locator('#settings, #troubleshooting, #example')).toHaveCount(0);
      }
      await editor.goto(toolHref(task.slug));
      const target = task.slug.split('-to-')[1].toUpperCase();
      await expect(chip(editor, target)).toHaveAttribute('aria-pressed', 'true');
      await waitForFonts(editor);
      for (const width of [1440, 390]) {
        await editor.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
        await expect.poll(() => editor.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
        if (task.guide) {
          const scroller = editor.locator('#example + .reference-table');
          expect(await scroller.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
        }
        const filename = task.slug + (task.guide ? '-convert-' : '-reference-') + width + '.png';
        const path = info.outputPath(filename);
        await editor.screenshot({ path, fullPage: true, animations: 'disabled' });
        await info.attach(filename, { path, contentType: 'image/png' });
      }
    }
  } finally {
    await page.close();
  }
});

test('Convert and Export share image settings and save WebP pixels', async ({ page }) => {
  await page.goto('/images/');
  await expect(toolTab(page, 'Convert')).toHaveAttribute('aria-selected', 'true');
  await pick(page, 'transparent.png');
  await waitForImage(page, 'transparent.png');
  await chip(page, 'WebP').click();
  await expect(outputFormat(page)).toHaveAttribute('data-select-value', 'webp');
  await expect(page.getByText('PNG → WebP', { exact: true })).toBeVisible();
  await chooseOption(outputFormat(page), 'tiff');
  await expect(chip(page, 'TIFF')).toHaveAttribute('aria-pressed', 'true');
  await chip(page, 'WebP').click();
  const result = await downloadResult(page, 'Export image');
  expect(result.name).toBe('transparent.webp');
  expect(await sharp(result.bytes).metadata()).toMatchObject({ format: 'webp', width: 96, height: 64 });
});

test('batch conversion excludes hidden files and keeps their original settings', async ({ page }) => {
  await page.goto('/images/');
  await pick(page, 'transparent.png', 'oriented.jpg', 'reference.webp');
  await waitForImage(page, 'transparent.png');
  const hidden = fileRow(page, 'reference.webp');
  await hidden.getByRole('button', { name: 'Hide file' }).click();
  await chip(page, 'JPG').click();
  await expect(page.getByText('2 formats → JPG', { exact: true })).toBeVisible();
  const zip = unzipSync((await downloadResult(page, 'Export ZIP')).bytes);
  expect(Object.keys(zip)).toEqual(['transparent.jpg', 'oriented.jpg']);
  await hidden.getByRole('button', { name: 'Show file' }).click();
  await hidden.locator('.select-file').click();
  await waitForImage(page, 'reference.webp');
  await expect(outputFormat(page)).toHaveAttribute('data-select-value', 'original');
});

test('HEIC guide preselects JPG both embedded and in the workspace', async ({ page }) => {
  await page.goto('/tools/heic-to-jpg/');
  await expect(chip(page, 'JPG')).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('link', { name: 'Open Convert in Images' }).click();
  await expect(page).toHaveURL('/images/?tool=convert&to=jpg');
  await expect(chip(page, 'JPG')).toHaveAttribute('aria-pressed', 'true');
  await expect(outputFormat(page)).toHaveAttribute('data-select-value', 'jpeg');
});

test('MP3 to WAV uses the shared audio export', async ({ page }) => {
  await page.goto('/audio/');
  await page.getByLabel('Audio and video files').setInputFiles(fixturePath('audio/speech.mp3'));
  await chip(page, 'WAV').click();
  await expect(outputFormat(page)).toHaveAttribute('data-select-value', 'wav');
  const { name, bytes } = await downloadResult(page, 'Export audio');
  expect(name).toBe('speech.wav');
  expect(bytes.toString('ascii', 0, 12)).toMatch(/^RIFF[\s\S]{4}WAVE$/);
});

test('Video opens on MP4 and can export just the audio', async ({ page }) => {
  await page.goto('/video/?tool=convert&to=mp4');
  await expect(chip(page, 'MP4')).toHaveAttribute('aria-pressed', 'true');
  await page.getByLabel('Video files').setInputFiles(fixturePath('video/bars.mp4'));
  const dropdown = page.getByRole('combobox', { name: 'Format', exact: true });
  await chooseOption(dropdown, 'av1');
  await expect(chip(page, 'WebM')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('combobox', { name: 'WebM codec' })).toHaveAttribute('data-select-value', 'av1');
  await chip(page, 'WAV').click();
  await expect(dropdown).toHaveAttribute('data-select-value', 'wav');
  const { name, bytes } = await downloadResult(page, 'Export audio');
  expect(name).toBe('bars.wav');
  expect(bytes.toString('ascii', 8, 12)).toBe('WAVE');
});

test('retired OPUS pair redirects permanently to Convert audio', async ({ request }) => {
  const response = await request.get('/tools/opus-to-opus/', { maxRedirects: 0 });
  expect(response.status()).toBe(301);
  expect(response.headers().location).toBe('/tools/convert-audio/');
});

for (const [category, picker, file, to, reference] of [
  ['images', 'Image files', 'reference.heic', 'JPG', 'Resize'],
  ['video', 'Video files', 'video/bars.webm', 'MP4', 'Trim & cut'],
  ['audio', 'Audio and video files', 'audio/speech.mp3', 'WAV', 'Trim & cut'],
]) {
  test(category + ' Convert fits the workspace at desktop and phone widths', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop-chromium', 'Desktop Chromium checks both viewport sizes');
    test.setTimeout(90_000);
    await page.goto('/' + category + '/');
    await expect(toolTab(page, 'Convert')).toHaveAttribute('aria-selected', 'true');
    await page.getByLabel(picker).setInputFiles(fixturePath(file));
    await chip(page, to).click();
    await expect(chip(page, to)).toHaveAttribute('aria-pressed', 'true');
    await waitForFonts(page);
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      for (const width of [1440, 1280, 1024, 768, 390, 360]) {
        await page.setViewportSize({ width, height: width >= 1024 ? 900 : 844 });
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
        if (width !== 1440 && width !== 390) continue;
        for (const name of ['Convert', reference]) {
          await toolTab(page, name).click();
          const panel = page.getByRole('tabpanel', { name, exact: true });
          await expect(panel).toBeVisible();
          await expect(panel.getByRole('button', { name: /^About / }).first()).toBeVisible();
          await page.mouse.move(0, 0);
          await panel.evaluate(node => {
            if (innerWidth > 1000) window.scrollTo(0, 0);
            else node.scrollIntoView({ block: 'center' });
          });
          const filename = [category, name === 'Convert' ? 'convert' : 'reference', width, colorScheme].join('-') + '.png';
          const path = info.outputPath(filename);
          await page.screenshot({ path, animations: 'disabled' });
          await info.attach(filename, { path, contentType: 'image/png' });
        }
        await toolTab(page, 'Convert').click();
      }
    }
  });
}

test('capture the preset guides and their parent workspaces at both widths', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'Desktop Chromium checks both viewport sizes');
  test.setTimeout(180_000);
  const slugs = new Set(taskPages.flatMap(task => task.parent ? [task.slug, task.parent] : []));
  for (const slug of slugs) {
    const task = taskPages.find(entry => entry.slug === slug)!;
    await page.goto(toolHref(slug));
    await expect(page.getByRole('tab', { selected: true }).first()).toBeVisible();
    await waitForFonts(page);
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      const filename = slug + (task.parent ? '-convert-' : '-reference-') + width + '.png';
      const path = info.outputPath(filename);
      await page.screenshot({ path, animations: 'disabled' });
      await info.attach(filename, { path, contentType: 'image/png' });
    }
  }
});

test('home and category headings fit at desktop and phone widths', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'Desktop Chromium checks both viewport sizes');
  test.setTimeout(90_000);
  for (const [path, heading] of [
    ['/', 'File tools that run on your device.'], ['/images/', 'Private image tools'], ['/pdf/', 'Private PDF tools'],
    ['/audio/', 'Private audio tools'], ['/video/', 'Private video tools'], ['/social/', 'Social image tools'],
    ['/tools/heic-to-jpg/', 'Convert HEIC to JPG — free, no signup'], ['/tools/webm-to-mp4/', 'WebM to MP4 Converter — free, no signup'],
  ]) {
    await page.goto(path);
    await expect(page.locator('h1')).toHaveText(heading);
    if (path === '/') {
      await expect(page.getByRole('img', { name: 'FileKit', exact: true })).toBeVisible();
      await expect(page.getByText(/FileKit is a free, open-source collection/)).toBeVisible();
    }
    await waitForFonts(page);
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      const filename = (path.split('/').filter(Boolean).join('-') || 'home') + '-heading-' + width + '.png';
      const screenshot = info.outputPath(filename);
      await page.screenshot({ path: screenshot, animations: 'disabled' });
      await info.attach(filename, { path: screenshot, contentType: 'image/png' });
    }
  }
});
