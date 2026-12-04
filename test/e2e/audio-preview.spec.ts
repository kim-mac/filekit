import { expect, test, type Locator } from '@playwright/test';
import { fixturePath, toolTab } from './helpers';

async function waveformGesture(target: Locator, steps: number[][], mobile: boolean, browser: string) {
  await target.scrollIntoViewIfNeeded();
  const page = target.page();
  const bounds = (await target.boundingBox())!;
  const at = (x: number) => ({ x: bounds.x + x * bounds.width, y: bounds.y + bounds.height / 2 });
  if (mobile && browser === 'chromium') {
    const session = await page.context().newCDPSession(page);
    try {
      for (const [index, points] of steps.entries()) {
        await session.send('Input.dispatchTouchEvent', {
          type: index === 0 || points.length > steps[index - 1].length ? 'touchStart' : 'touchMove',
          touchPoints: points.map((x, id) => ({ ...at(x), id })),
        });
      }
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } finally {
      await session.detach();
    }
    return;
  }
  if (mobile) {
    // Playwright's WebKit device driver can tap but does not expose a multi-touch drag.
    const send = (name: string, x: number, id: number) => target.dispatchEvent(name, {
      pointerType: 'touch', pointerId: id + 7, isPrimary: id === 0, button: 0, buttons: name === 'pointerup' ? 0 : 1,
      clientX: at(x).x, clientY: at(x).y, bubbles: true,
    });
    for (const [index, points] of steps.entries()) {
      for (const [id, x] of points.entries()) await send(id >= (steps[index - 1]?.length ?? 0) ? 'pointerdown' : 'pointermove', x, id);
    }
    for (const [id, x] of steps.at(-1)!.entries()) await send('pointerup', x, id);
    return;
  }
  const start = at(steps[0][0]);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  for (const [x] of steps.slice(1)) {
    const next = at(x);
    await page.mouse.move(next.x, next.y, { steps: 4 });
  }
  await page.mouse.up();
}

const time = async (slider: Locator) => Number(await slider.getAttribute('aria-valuenow'));

test('skips five seconds with transport buttons and J and L, clamping to the timeline', async ({ page }) => {
  await page.goto('/audio/');
  // Twelve seconds of 8 kHz mono PCM gives both an interior seek and an end boundary.
  const pcmBytes = 12 * 8_000 * 2;
  const wav = Buffer.alloc(44 + pcmBytes);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8_000, 24);
  wav.writeUInt32LE(16_000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(pcmBytes, 40);
  await page.getByLabel('Audio and video files').setInputFiles({ name: 'silence.wav', mimeType: 'audio/wav', buffer: wav });
  const waveform = page.getByRole('slider', { name: 'Waveform playhead' });
  await expect(waveform).toBeEnabled({ timeout: 30_000 });
  const duration = Number(await waveform.getAttribute('aria-valuemax'));
  const forward = page.getByRole('button', { name: 'Skip forward 5 seconds' });
  const back = page.getByRole('button', { name: 'Skip back 5 seconds' });
  await forward.click();
  await expect.poll(() => time(waveform)).toBeCloseTo(5, 2);
  await back.click();
  await expect.poll(() => time(waveform)).toBe(0);
  await page.getByRole('tab', { name: 'Trim & cut' }).press('l');
  expect(await time(waveform)).toBe(0);
  await waveform.press('l');
  await waveform.press('l');
  await expect.poll(() => time(waveform)).toBeCloseTo(10, 2);
  await waveform.press('j');
  await expect.poll(() => time(waveform)).toBeCloseTo(5, 2);
  await forward.click();
  await forward.click();
  await expect.poll(() => time(waveform)).toBeCloseTo(duration, 2);
});

test('seeks, zooms, and selects a waveform region with pointer and keyboard controls', async ({ page, isMobile, browserName }) => {
  await page.goto('/audio/');
  await page.getByLabel('Audio and video files').setInputFiles(fixturePath('audio/tone.wav'));
  const waveform = page.getByRole('slider', { name: 'Waveform playhead' });
  await expect(waveform).toBeVisible({ timeout: 30_000 });
  await expect(waveform).toBeEnabled();
  await toolTab(page, 'Trim & cut').click();

  await waveformGesture(waveform, [[.35]], isMobile, browserName);
  await expect.poll(() => time(waveform)).toBeGreaterThan(.6);
  await waveformGesture(waveform, [[.25], [.5], [.75]], isMobile, browserName);
  const start = page.getByRole('slider', { name: 'Start of selection' });
  const end = page.getByRole('slider', { name: 'End of selection' });
  expect(await time(start)).toBeCloseTo(.5, 1);
  expect(await time(end)).toBeCloseTo(1.5, 1);
  const before = await time(start);
  await start.press('ArrowRight');
  await expect.poll(() => time(start)).toBeGreaterThan(before);

  await waveform.press('Home');
  await waveform.press('Shift+ArrowRight');
  expect(await time(start)).toBe(0);
  await expect.poll(() => time(end)).toBeGreaterThan(0);

  const fit = page.getByRole('button', { name: 'Fit', exact: true });
  if (isMobile) {
    await waveformGesture(waveform, [[.4], [.4, .6], [.24, .76]], true, browserName);
  } else {
    await waveform.hover();
    await page.mouse.wheel(0, -200);
  }
  await expect(fit).toHaveAttribute('aria-pressed', 'false');
  await fit.click();
  await expect(fit).toHaveAttribute('aria-pressed', 'true');

  const volume = page.getByRole('slider', { name: 'Volume', exact: true });
  await volume.press('ArrowLeft');
  await expect(volume).toHaveAttribute('aria-valuenow', '99');
});

test('shows local source metadata and cover art and restores the Details trigger focus', async ({ page }) => {
  await page.goto('/audio/');
  await page.getByLabel('Audio and video files').setInputFiles(fixturePath('audio/speech.mp3'));
  const showDetails = page.getByRole('button', { name: 'Details', exact: true });
  await showDetails.click({ timeout: 30_000 });
  const details = page.getByRole('dialog', { name: 'Original audio details' });
  await expect(details.getByText('Sample rate', { exact: true })).toBeVisible();
  await expect(details.getByText('Local recording')).toBeVisible();
  await expect(details.getByText('FileKit', { exact: true })).toBeVisible();
  await expect(details.getByText('Test fixtures')).toBeVisible();
  const cover = details.getByRole('img', { name: 'Cover art' });
  await expect(cover).toBeVisible();
  await expect.poll(() => cover.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  await page.keyboard.press('Escape');
  await expect(details).toBeHidden();
  await expect(showDetails).toBeFocused();
});
