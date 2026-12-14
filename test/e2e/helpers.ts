import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';

export const fixturePath = (name: string) => resolve(__dirname, '../fixtures', name);
export const fixtureBytes = (name: string) => readFile(fixturePath(name));
export const fileRow = (page: Page, name: string) => page.getByRole('listitem').filter({ hasText: name });
export const outputFormat = (page: Page) => page.getByRole('combobox', { name: 'Output format' });
export const toolTab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true });
export const status = (page: Page) => page.locator('.job-status');
export const needsManualSave = () => test.info().project.name === 'iphone-webkit';
export const savedLink = (page: Page) => page.getByRole('link', { name: needsManualSave() ? 'Save to device' : 'Save again', exact: true });
export const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
export const isStaticWorkerAsset = (pathname: string) => /^\/_filekit\/[a-f0-9]{20}\/workers\//.test(pathname) ||
  /^\/workers\/pdf\/ocr\/[a-f0-9]{40}\/[\w-]+\.traineddata$/.test(pathname);

function luminance(color: string) {
  const value = color.trim();
  const hex = value.slice(1);
  const channels = value.startsWith('#')
    ? (hex.length === 3 ? [...hex].map(channel => channel.repeat(2)) : hex.match(/../g)!).map(channel => Number.parseInt(channel, 16))
    : value.match(/[\d.]+/g)!.slice(0, 3).map(Number);
  const [red, green, blue] = channels.map(value => {
    const srgb = value / 255;
    return srgb <= .04045 ? srgb / 12.92 : ((srgb + .055) / 1.055) ** 2.4;
  });
  return red * .2126 + green * .7152 + blue * .0722;
}

export function expectContrast(colors: Record<string, [string, string, number]>) {
  for (const [name, [foreground, background, minimum]] of Object.entries(colors)) {
    const [low, high] = [luminance(foreground), luminance(background)].sort((a, b) => a - b);
    expect((high + .05) / (low + .05), name).toBeGreaterThanOrEqual(minimum);
  }
}

export async function imageFileAction(page: Page, name: string, action: string) {
  await page.getByRole('button', { name: `Actions for ${name}`, exact: true }).click();
  await page.getByRole('menuitem', { name: action, exact: true }).click();
}

export async function openImageWorkspace(page: Page) {
  await page.goto('/images/');
  await expect(page.getByRole('heading', { name: 'Private image tools', level: 1 })).toBeVisible();
}

export async function pick(page: Page, ...names: string[]) {
  await page.getByLabel('Image files').setInputFiles(names.map(fixturePath));
}

export async function sendFiles(page: Page, method: 'drop' | 'paste', names: string[], basename = false, dropTarget = 'main') {
  const payload = await Promise.all(names.map(async (name) => ({ name: basename ? name.split('/').at(-1)! : name, bytes: [...await fixtureBytes(name)] })));
  await page.evaluate(({ method, payload, dropTarget }) => {
    const data = new DataTransfer();
    for (const { name, bytes } of payload) data.items.add(new File([new Uint8Array(bytes)], name));
    if (method === 'paste') {
      const event = new ClipboardEvent('paste', { bubbles: true, cancelable: true });
      // Firefox gives script-created ClipboardEvents an empty native clipboard.
      Object.defineProperty(event, 'clipboardData', { value: data });
      window.dispatchEvent(event);
    } else {
      document.querySelector(dropTarget)!.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }));
    }
  }, { method, payload, dropTarget });
}

export async function waitForImage(page: Page, name: string, timeout = 15_000) {
  await expect(page.getByRole('img', { name: `Preview of ${name}` })).toBeVisible({ timeout });
  await expect(page.getByRole('button', { name: 'Export image' })).toBeEnabled({ timeout });
}

export async function selectFormat(page: Page, label: string) {
  await chooseOption(outputFormat(page), { label: label === 'JPG' ? 'JPG (JPEG)' : label });
}

export async function chooseOption(trigger: Locator, option: string | { label: string }) {
  await trigger.click();
  const list = trigger.page().locator('.select-menu[role="listbox"]');
  const item = typeof option === 'string'
    ? list.getByRole('option').and(list.locator(`[data-select-value=${JSON.stringify(option)}]`))
    : list.getByRole('option', { name: option.label, exact: true });
  await item.click();
}

export async function setSlider(slider: Locator, value: number) {
  await expect(slider).toBeVisible();
  const [current, min, max] = await slider.evaluate(element =>
    ['aria-valuenow', 'aria-valuemin', 'aria-valuemax'].map(attribute => Number(element.getAttribute(attribute))));
  await slider.focus();
  const keyboard = slider.page().keyboard;
  if (value === min || value === max) {
    await keyboard.press(value === min ? 'Home' : 'End');
    return;
  }
  const delta = value - current;
  const direction = delta > 0 ? 'Up' : 'Down';
  for (let i = 0; i < Math.floor(Math.abs(delta) / 10); i++) await keyboard.press(`Page${direction}`);
  for (let i = 0; i < Math.abs(delta) % 10; i++) await keyboard.press(`Arrow${direction}`);
  await expect(slider).toHaveAttribute('aria-valuenow', String(value));
}

export async function setImageOutput(page: Page, format: string, quality?: number, fill?: string) {
  await selectFormat(page, format);
  if (quality !== undefined) await setSlider(page.getByRole('region', { name: 'Export', exact: true }).getByRole('slider', { name: 'Quality' }), quality);
  if (fill) await page.getByRole('region', { name: 'Export' }).getByLabel('Fill transparent areas with', { exact: true }).fill(fill);
  await expect(page.getByRole('button', { name: 'Export image' })).toBeEnabled();
}

export async function downloadResult(page: Page, action: 'Export image' | 'Export audio' | 'Export ZIP') {
  const download = await downloadAfter(page, () => page.getByRole('button', { name: action }).click(),
    action === 'Export ZIP' ? 45_000 : 25_000);
  const path = await download.path();
  return { name: download.suggestedFilename(), bytes: await readFile(path!) };
}

export async function downloadAfter(page: Page, action: () => Promise<unknown>, timeout = 30_000) {
  const download = page.waitForEvent('download', { timeout });
  void download.catch(() => {});
  await action();
  if (needsManualSave()) await savedLink(page).click({ timeout });
  return download;
}

export async function expectDownloadName(page: Page, actual: string, expected: string) {
  await expect(savedLink(page)).toHaveAttribute('download', expected);
  // Some WebKit builds replace spaces in suggested download names with underscores.
  expect([expected, expected.replaceAll(' ', '_')]).toContain(actual);
}

export async function expectZipEstimate(page: Page, count: number) {
  const row = page.getByText(new RegExp(`^ZIP: ${count} files · ≈`));
  const sizes = page.getByRole('region', { name: 'Files' }).locator('.file-size[data-estimated-bytes]');
  await expect(sizes).toHaveCount(count);
  await expect.poll(async () => {
    const cardBytes = await Promise.all((await sizes.all()).map(card => card.getAttribute('data-estimated-bytes')));
    const sum = cardBytes.reduce((total, bytes) => total + Number(bytes), 0);
    return Number(await row.getAttribute('data-estimated-bytes')) - sum;
  }).toBe(0);
}

export async function waitForFonts(page: Page) {
  await page.evaluate(async () => { await document.fonts.ready; });
}

export async function observeModelCalls(page: Page, method: 'findFaces' | 'makeMask') {
  await page.addInitScript(name => {
    const state = window as Window & { filekitTestModelCalls?: number };
    state.filekitTestModelCalls = 0;
    const send = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (message, options) {
      if (message?.type === 'APPLY' && message.path?.[0] === name) state.filekitTestModelCalls = (state.filekitTestModelCalls ?? 0) + 1;
      return Reflect.apply(send, this, [message, options ?? {}]);
    };
  }, method);
  return () => page.evaluate(() => (window as Window & { filekitTestModelCalls?: number }).filekitTestModelCalls);
}

export async function waitForEstimates(page: Page) {
  for (const output of await page.locator('.output-estimate strong').all()) {
    await expect(output).toHaveText(/^(?:≈ )?[\d,.]+ (?:B|kB|MB|GB)$/, { timeout: 20_000 });
  }
}

export async function holdRequest(context: BrowserContext, match: RegExp) {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await context.route(match, async route => {
    await gate;
    await route.continue().catch(() => undefined);
  }, { times: 1 });
  return async () => { release(); };
}

export async function countDownloadNotices(page: Page) {
  await page.addInitScript(() => {
    let count = 0;
    new MutationObserver(records => {
      count += records.flatMap(record => [...record.addedNodes]).filter((node): node is Element =>
        node instanceof Element && /One-time model download/.test(node.textContent ?? ''),
      ).filter(node => node.matches('.notice') || Boolean(node.querySelector('.notice'))).length;
      document.documentElement.dataset.downloadNotices = String(count);
    }).observe(document, { childList: true, subtree: true });
  });
  return () => page.evaluate(() => Number(document.documentElement.dataset.downloadNotices ?? 0));
}
