import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { fixturePath, isStaticWorkerAsset, sendFiles, waitForFonts } from './helpers';
import pdfSamples from '../fixtures/pdf/ocr-expected.json';

const toolPath = '/tools/image-to-text/';
const screenshot = 'image-ocr/screenshot.png';
const screenshotText = 'Draft preview\nOffice hours\nMonday through Friday\nBring your confirmation code.\nPlease arrive ten minutes early.';
const textBox = (page: Page) => page.getByRole('textbox', { name: 'Recognized text' });
const openTool = async (page: Page, path = toolPath) => {
  await page.goto(path);
  await expect(page.getByRole('tab', { name: 'Image to text', selected: true })).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Whole image' })).toBeChecked();
};

async function clipboard(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: async (text: string) => { document.documentElement.dataset.clipboardText = text; },
    } });
  });
}

function accuracy(actual: string, expected: string) {
  const normalize = (value: string) => [...value.normalize('NFC').trim().replace(/\s+/g, ' ')];
  const target = normalize(expected);
  let row = Array.from({ length: target.length + 1 }, (_, index) => index);
  for (const [index, char] of normalize(actual).entries()) {
    const next = [index + 1];
    for (const [column, expectedChar] of target.entries()) {
      next.push(Math.min(row[column + 1] + 1, next[column] + 1, row[column] + Number(char !== expectedChar)));
    }
    row = next;
  }
  return 1 - row[target.length] / target.length;
}

test.describe.configure({ timeout: 100_000 });

test('shows OCR settings and paste instructions before a file is added', async ({ page }) => {
  await openTool(page);
  await expect(page.getByRole('checkbox', { name: 'English', exact: true })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Spanish', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'About Language' })).toBeEnabled();
  await expect(page.getByText('Paste or add an image to extract editable text.')).toBeVisible();
  await expect(textBox(page)).toHaveCount(0);
});

test('finds image OCR in global search and opens both variant pages', async ({ page, isMobile }) => {
  await page.goto('/');
  if (isMobile) await page.getByRole('button', { name: 'Search FileKit' }).click();
  else await page.getByRole('button', { name: 'Search FileKit' }).press('Control+k');
  await page.getByRole('combobox', { name: 'Search categories, tools, and actions' }).fill('image to text');
  await page.getByRole('option', { name: 'Extract text from an image', exact: true }).click();
  await expect(page).toHaveURL(toolPath);
  for (const path of ['/tools/screenshot-to-text/', '/tools/jpg-to-text/']) await openTool(page, path);
});

test('pastes into Images, selects preview text, copies edits, and downloads TXT', async ({ page }, info) => {
  const capture = process.env.FILEKIT_OCR_SCREENSHOTS === '1' && info.project.name === 'desktop-chromium';
  if (capture) await page.setViewportSize({ width: 1440, height: 1120 });
  await clipboard(page);
  await page.goto('/images/');
  await expect(page.getByRole('tab', { name: 'Convert', selected: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Convert', selected: true }).focus();
  await sendFiles(page, 'paste', [screenshot], true);
  await expect(page.getByRole('tab', { name: 'Image to text', selected: true })).toBeVisible();
  await expect(textBox(page)).toHaveValue(/Office hours[\s\S]*Bring your confirmation code/, { timeout: 75_000 });
  const line = page.getByRole('button', { name: 'Monday through Friday', exact: true });
  await line.click();
  await expect(textBox(page)).toBeFocused();
  expect(await textBox(page).evaluate((input: HTMLTextAreaElement) => input.value.slice(input.selectionStart, input.selectionEnd)))
    .toBe('Monday through Friday');
  if (capture) {
    await waitForFonts(page);
    await page.locator('h1').click();
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({ path: 'docs/screenshots/task-34/image-to-text.png', animations: 'disabled' });
  }
  await textBox(page).fill('Edited office hours');
  await page.getByRole('button', { name: 'Copy text', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: /^Copied$/ })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-clipboard-text', 'Edited office hours');
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Download .txt' }).click();
  const saved = await download;
  expect(saved.suggestedFilename()).toBe('screenshot.txt');
  expect(await readFile((await saved.path())!, 'utf8')).toBe('Edited office hours');
});

test('restarts recognition after changing the selected area and joins lines', async ({ page }, info) => {
  const capture = process.env.FILEKIT_OCR_SCREENSHOTS === '1' && info.project.name === 'desktop-chromium';
  if (capture) await page.setViewportSize({ width: 1440, height: 1190 });
  await openTool(page);
  await page.getByLabel('Image files').setInputFiles(fixturePath(screenshot));
  await expect(textBox(page)).toHaveValue(/Draft preview[\s\S]*Office hours/, { timeout: 75_000 });
  await page.getByRole('radio', { name: 'Select area' }).click();
  const box = page.getByRole('group', { name: 'Text area crop box' });
  await expect(box).toBeVisible();
  await box.press('Shift+ArrowDown');
  await expect(textBox(page)).toHaveValue(/^Office hours[\s\S]*minutes early\.$/, { timeout: 75_000 });
  await page.getByRole('radio', { name: 'Join into paragraphs' }).click();
  await expect(textBox(page)).toHaveValue(/Monday through Friday Bring your confirmation code\./);
  if (capture) {
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
    await waitForFonts(page);
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({ path: 'docs/screenshots/task-34/select-area-dark.png', animations: 'disabled' });
  }
});

test('copies text for multiple images in the current Files order', async ({ page }) => {
  await clipboard(page);
  await openTool(page);
  await sendFiles(page, 'drop', [screenshot], true, '[aria-label="Images workspace"]');
  await expect(textBox(page)).toHaveValue(/Office hours/, { timeout: 75_000 });
  await textBox(page).fill('Edited office hours');
  await sendFiles(page, 'paste', ['image-ocr/printed-page.jpg'], true);
  const copyAll = page.getByRole('button', { name: 'Copy all', exact: true });
  await expect(copyAll).toBeEnabled({ timeout: 75_000 });
  await copyAll.click();
  await expect(page.locator('html')).toHaveAttribute('data-clipboard-text', /Edited office hours[\s\S]*Chapter/i);
  await page.getByRole('button', { name: 'Actions for printed-page.jpg', exact: true }).click();
  await page.getByRole('menuitem', { name: /Move (left|up)/ }).click();
  await copyAll.click();
  await expect(page.locator('html')).toHaveAttribute('data-clipboard-text', /Chapter[\s\S]*Edited office hours/i);
});

for (const method of ['paste', 'drop'] as const) {
  test(`offers Extract text after home ${method}`, async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('link', { name: 'Image to text', exact: true })).toBeVisible();
    const extract = page.getByRole('button', { name: 'Extract text', exact: true });
    await expect(async () => {
      await sendFiles(page, method, [screenshot], true);
      await expect(extract).toBeVisible({ timeout: 800 });
    }).toPass({ timeout: 12_000 });
    await extract.click();
    await expect(page).toHaveURL('/images/?tool=image-to-text');
    await expect(page.getByRole('tab', { name: 'Image to text', selected: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Actions for screenshot.png', exact: true })).toBeVisible();
  });
}

test('extracts known text from four fixed samples using the self-hosted workers', async ({ page, context, baseURL }, info) => {
  const rejected: string[] = [];
  const assets = new Set<string>();
  await context.route('**/*', route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.protocol === 'blob:') return route.continue();
    const valid = url.origin === new URL(baseURL!).origin && request.method() === 'GET' && request.postDataBuffer() === null &&
      (/^\/(?:_next|fonts|brand)\//.test(url.pathname) || isStaticWorkerAsset(url.pathname) ||
        [toolPath, '/manifest.webmanifest'].includes(url.pathname)) &&
      !/screenshot\.png|printed-page\.jpg|rotated\.jpg|multilingual\.jpg/i.test(url.href);
    if (!valid) {
      rejected.push(url.href);
      return route.abort();
    }
    assets.add(url.pathname);
    return route.continue();
  });
  const samples = [
    { name: 'screenshot.png', text: screenshotText, anchor: /Office hours/, min: .96 },
    { name: 'printed-page.jpg', text: 'Chapter 1', anchor: /Chapter/i, min: .88 },
    { name: 'rotated.jpg', text: pdfSamples.english, anchor: /Riverside Field Notes/, min: .94 },
    { name: 'multilingual.jpg', text: pdfSamples.multilingual, anchor: /José anotó la temperatura/, min: .93 },
  ];
  for (const sample of samples) {
    await openTool(page);
    if (sample.name === 'screenshot.png') {
      const added = page.getByRole('button', { name: 'Actions for screenshot.png', exact: true });
      await expect(async () => {
        if (!await added.isVisible()) await sendFiles(page, 'paste', [screenshot], true);
        await expect(added).toBeVisible({ timeout: 800 });
      }).toPass({ timeout: 12_000 });
    } else {
      await page.getByLabel('Image files').setInputFiles(fixturePath(`image-ocr/${sample.name}`));
    }
    if (sample.name === 'multilingual.jpg') {
      const spanish = page.getByRole('checkbox', { name: 'Spanish', exact: true });
      await expect(spanish).toBeEnabled();
      await spanish.check();
    }
    await expect(textBox(page)).toHaveValue(sample.anchor, { timeout: 60_000 });
    const score = accuracy(await textBox(page).inputValue(), sample.text);
    console.log(`OCR accuracy ${info.project.name} ${sample.name} ${(score * 100).toFixed(2)}%`);
    expect(score, sample.name).toBeGreaterThanOrEqual(sample.min);
  }
  await openTool(page);
  await expect(page.getByRole('checkbox', { name: 'English', exact: true })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Spanish', exact: true })).toBeChecked();
  expect([...assets].some(path => path.endsWith('/spa.traineddata'))).toBe(true);
  expect([...assets].some(path => path.endsWith('/osd.traineddata'))).toBe(true);
  expect(rejected).toEqual([]);
});

test.describe('offline OCR', () => {
  test.use({ serviceWorkers: 'allow' });
  test('recognizes a fresh image offline after loading the language once', async ({ page, context }, info) => {
    test.skip(info.project.name !== 'desktop-chromium', 'Chromium service worker cache check');
    await openTool(page);
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), undefined, { timeout: 45_000 });
    await page.getByLabel('Image files').setInputFiles(fixturePath(screenshot));
    await expect(textBox(page)).toHaveValue(/Office hours/, { timeout: 60_000 });
    expect(await page.evaluate(async () => (await (await caches.open('filekit-ocr-models-v1')).keys())
      .map(request => new URL(request.url).pathname.split('/').at(-1)).sort())).toEqual(['eng.traineddata', 'osd.traineddata']);
    await context.setOffline(true);
    try {
      const offline = await context.newPage();
      await offline.goto('/');
      const extract = offline.getByRole('button', { name: 'Extract text', exact: true });
      await expect(async () => {
        await sendFiles(offline, 'paste', [screenshot], true);
        await expect(extract).toBeVisible({ timeout: 800 });
      }).toPass({ timeout: 12_000 });
      await extract.click();
      await expect(offline).toHaveURL('/images/?tool=image-to-text');
      await expect(textBox(offline)).toHaveValue(/Office hours/, { timeout: 45_000 });
    } finally {
      await context.setOffline(false);
    }
  });
});
