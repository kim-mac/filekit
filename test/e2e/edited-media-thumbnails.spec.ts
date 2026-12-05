import { expect, test, type Locator } from '@playwright/test';
import { chooseOption, fileRow, fixturePath, toolTab } from './helpers';

async function imageFingerprint(thumbnail: Locator) {
  return thumbnail.evaluate(async element => {
    const image = element as HTMLImageElement;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 32;
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0, 32, 32);
    return { width: image.naturalWidth, height: image.naturalHeight, pixels: canvas.toDataURL() };
  });
}

test('updates the Files waveform after audio edits, undo, and redo', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'Verify the compact waveform against its canvas pixels');
  await page.goto('/audio/');
  await page.getByLabel('Audio and video files').setInputFiles(fixturePath('audio/tone.wav'));
  const waveform = fileRow(page, 'tone.wav').locator('.audio-file-waveform');
  const pixels = () => waveform.evaluate(element => (element as HTMLCanvasElement).toDataURL());
  await expect.poll(() => waveform.evaluate(element => {
    const canvas = element as HTMLCanvasElement;
    return canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data.some(channel => channel !== 0);
  })).toBe(true);
  const original = await pixels();
  await toolTab(page, 'Volume').click();
  await page.getByLabel('Gain (dB)', { exact: true }).fill('-12');
  await page.getByRole('button', { name: 'Apply volume', exact: true }).click();
  await expect.poll(pixels).not.toBe(original);
  const edited = await pixels();
  await page.getByRole('button', { name: 'Undo audio edit', exact: true }).click();
  await expect.poll(pixels).toBe(original);
  await page.getByRole('button', { name: 'Redo audio edit', exact: true }).click();
  await expect.poll(pixels).toBe(edited);
});

test('reflects the current video crop and trim in the Files thumbnail through history', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'Uses one VP9 fixture and the worker frame decoder');
  await page.goto('/video/');
  await page.getByLabel('Video files').setInputFiles(fixturePath('video/bars.webm'));
  await expect(page.getByRole('button', { name: 'Export video', exact: true })).toBeEnabled();
  const thumbnail = fileRow(page, 'bars.webm').locator('.file-thumbnail img');
  const original = await imageFingerprint(thumbnail);
  await toolTab(page, 'Crop & rotate').click();
  await chooseOption(page.getByRole('combobox', { name: 'Crop shape', exact: true }), '1:1');
  await page.getByRole('button', { name: 'Apply crop & rotate', exact: true }).click();
  await expect.poll(async () => {
    const { width, height } = await imageFingerprint(thumbnail);
    return width / height;
  }).toBe(1);
  const cropped = await imageFingerprint(thumbnail);
  await page.getByRole('button', { name: 'Undo video edit', exact: true }).click();
  await expect.poll(() => imageFingerprint(thumbnail)).toEqual(original);
  await page.getByRole('button', { name: 'Redo video edit', exact: true }).click();
  await expect.poll(() => imageFingerprint(thumbnail)).toEqual(cropped);
  await toolTab(page, 'Trim & cut').click();
  await chooseOption(page.getByRole('combobox', { name: 'Trim method', exact: true }), 'exact');
  const start = page.getByRole('slider', { name: 'Start of selection', exact: true });
  await start.press('Home');
  await start.press('Shift+ArrowRight');
  await start.press('Shift+ArrowRight');
  await expect(start).toHaveAttribute('aria-valuenow', '2');
  await page.getByRole('button', { name: 'Apply trim', exact: true }).click();
  await expect.poll(() => imageFingerprint(thumbnail)).not.toEqual(cropped);
  await page.getByRole('button', { name: 'Undo video edit', exact: true }).click();
  await expect.poll(() => imageFingerprint(thumbnail)).toEqual(cropped);
});

test('updates the PDF cover after organizing and watermarking the first page', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'Verify PDF cover pixels through workspace history');
  await page.goto('/pdf/');
  await page.getByLabel('PDF and image files').setInputFiles(fixturePath('pdf/mixed.pdf'));
  const cover = fileRow(page, 'mixed.pdf').locator('.pdf-file-thumbnail');
  const fingerprint = async () => {
    await cover.scrollIntoViewIfNeeded();
    return imageFingerprint(cover.locator('img'));
  };
  const original = await fingerprint();
  const undo = page.getByRole('button', { name: 'Undo', exact: true });
  const redo = page.getByRole('button', { name: 'Redo', exact: true });
  await page.getByRole('button', { name: 'Rotate right', exact: true }).click();
  await expect.poll(fingerprint).not.toEqual(original);
  await undo.click();
  await expect.poll(fingerprint).toEqual(original);
  await toolTab(page, 'Watermark').click();
  await page.getByLabel('Watermark text', { exact: true }).fill('Files cover');
  await page.getByRole('button', { name: 'Apply watermark', exact: true }).click();
  await expect.poll(fingerprint).not.toEqual(original);
  const marked = await fingerprint();
  await undo.click();
  await expect.poll(fingerprint).toEqual(original);
  await redo.click();
  await expect.poll(fingerprint).toEqual(marked);
});
