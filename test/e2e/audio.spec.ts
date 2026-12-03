import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { unzipSync } from 'fflate';
import { parseTime } from '../../lib/audio/settings';
import { fileRow, fixtureBytes, fixturePath, savedLink, toolTab, waitForFonts } from './helpers';

async function pickAudio(page: Page, ...names: string[]) {
  await page.getByLabel('Audio and video files').setInputFiles(names.map(name => fixturePath(`audio/${name}`)));
  await waitForPlayback(page);
}

async function waitForPlayback(page: Page) {
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeEnabled({ timeout: 30_000 });
}

async function exportFile(page: Page, action: 'Export audio' | 'Export ZIP') {
  await page.getByRole('button', { name: action, exact: true }).click();
  await expect(savedLink(page)).toBeVisible({ timeout: 30_000 });
  const [download] = await Promise.all([page.waitForEvent('download'), savedLink(page).click()]);
  return { name: download.suggestedFilename(), bytes: await readFile((await download.path())!) };
}

test('starts and pauses audio with keyboard and pointer controls', async ({ page, browserName }) => {
  test.skip(process.platform === 'win32' && browserName === 'webkit',
    'Playwright WebKit on Windows cannot start audio output in the test environment.');
  await page.goto('/audio/');
  await pickAudio(page, 'tone.wav');
  await page.getByRole('slider', { name: 'Waveform playhead' }).press('Space');
  const pause = page.getByRole('button', { name: 'Pause', exact: true });
  await expect(pause).toBeVisible();
  await pause.click();
  await waitForPlayback(page);
});

test('edits, compares, merges and exports recordings', async ({ page, isMobile }) => {
  test.setTimeout(90_000);
  await page.goto('/audio/');
  await expect(page.getByRole('heading', { name: 'Audio', level: 1 })).toBeVisible();
  await expect(page.getByText('Drop audio or video here')).toBeVisible();
  await pickAudio(page, 'tone.wav', 'stereo.wav');
  await expect(page.getByRole('combobox', { name: 'Output format' }).locator('option:checked')).toHaveText('Keep original format (WAV)');

  await toolTab(page, 'Trim & cut').click();
  await page.getByLabel('Start time', { exact: true }).fill('0.000001');
  await page.getByLabel('End time', { exact: true }).fill('0.000002');
  await expect(page.getByRole('button', { name: 'Keep selection' })).toBeDisabled();
  await page.getByLabel('Start time', { exact: true }).fill('0.25');
  await page.getByLabel('End time', { exact: true }).fill('1.75');
  await page.getByLabel('Snap to zero crossings', { exact: true }).uncheck();
  await page.getByRole('button', { name: 'Keep selection' }).click();
  await waitForPlayback(page);
  await expect(page.getByText(/Playback position .* of 0:01.5/)).toBeAttached();
  await page.getByRole('button', { name: 'Play original' }).click();
  await expect(page.getByRole('button', { name: 'Play original' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText(/Playback position .* of 0:02.0/)).toBeAttached();
  await page.getByRole('button', { name: 'Play original' }).click();

  await page.getByLabel('Start time', { exact: true }).fill('0.1');
  await page.getByLabel('End time', { exact: true }).fill('0.4');
  await page.getByRole('button', { name: 'Remove selection' }).click();
  await waitForPlayback(page);
  await expect(page.getByText(/Playback position .* of 0:01.2/)).toBeAttached();
  await page.getByRole('button', { name: 'Undo audio edit' }).click();
  await waitForPlayback(page);
  await expect(page.getByText(/Playback position .* of 0:01.5/)).toBeAttached();
  await page.getByRole('button', { name: 'Redo audio edit' }).click();
  await waitForPlayback(page);
  await expect(page.getByText(/Playback position .* of 0:01.2/)).toBeAttached();

  await toolTab(page, 'Fade').click();
  await page.getByLabel('Fade in (seconds)', { exact: true }).fill('0.1');
  await page.getByLabel('Fade curve', { exact: true }).selectOption('smooth');
  await page.getByRole('button', { name: 'Apply fade' }).click();
  await waitForPlayback(page);
  await expect(page.getByLabel('Fade in (seconds)', { exact: true })).toHaveValue('0.25');
  await toolTab(page, 'Volume').click();
  await page.getByLabel('Gain (dB)', { exact: true }).fill('30');
  await page.getByRole('button', { name: 'Apply volume' }).click();
  await waitForPlayback(page);
  await expect(page.getByText(/This edit may clip/)).toBeVisible();
  await page.getByRole('button', { name: 'Undo audio edit' }).click();
  await waitForPlayback(page);
  await expect(page.getByText(/This edit may clip/)).toBeHidden();
  await page.getByLabel('Volume adjustment', { exact: true }).selectOption('loudness');
  await page.getByLabel('Loudness target', { exact: true }).selectOption('-16');
  await page.getByRole('button', { name: 'Apply volume' }).click();
  await waitForPlayback(page);
  await toolTab(page, 'Speed & pitch').click();
  await page.getByLabel('Speed (×)', { exact: true }).fill('1.25');
  await expect(page.getByLabel('Keep pitch', { exact: true })).toBeChecked();
  await page.getByRole('button', { name: 'Apply speed & pitch' }).click();
  await waitForPlayback(page);
  await expect(page.getByText(/Playback position .* of 0:01.0/)).toBeAttached();

  const tone = fileRow(page, 'tone.wav');
  if (!isMobile) await tone.hover();
  await tone.getByRole('button', { name: 'Actions for tone.wav' }).click();
  await page.getByRole('menuitem', { name: 'Move right' }).click();
  await expect(page.getByRole('list', { name: 'Added files' }).getByRole('listitem').first()).toContainText('stereo.wav');
  await toolTab(page, 'Merge').click();
  await page.getByLabel('Crossfade (seconds)', { exact: true }).fill('0.1');
  await page.getByRole('button', { name: 'Merge files' }).click();
  await waitForPlayback(page);
  await expect(page.getByText(/Playback position .* of 0:02.9/)).toBeAttached();

  if (!isMobile) await tone.hover();
  await tone.getByRole('button', { name: 'Rename tone.wav' }).click();
  await page.getByRole('textbox', { name: 'File name' }).fill('joined');
  await page.getByRole('button', { name: 'Save file name' }).click();
  await toolTab(page, 'Convert').click();
  await page.getByLabel('Output format', { exact: true }).selectOption('mp3');
  await page.getByLabel('Bitrate', { exact: true }).selectOption('128');
  await page.getByLabel('Variable bitrate', { exact: true }).check();
  await page.getByLabel('Sample rate', { exact: true }).selectOption('44100');
  await page.getByLabel('Channels', { exact: true }).selectOption('1');
  await expect(page.getByText('Estimated size', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Apply convert' }).click();
  await waitForPlayback(page);
  const exported = await exportFile(page, 'Export audio');
  expect(exported.name).toBe('joined.mp3');
  expect(exported.bytes.length).toBeGreaterThan(4000);
  const zip = await exportFile(page, 'Export ZIP');
  expect(zip.name).toBe('filekit-audio.zip');
  expect(Object.keys(unzipSync(zip.bytes))).toEqual(['stereo.wav', 'joined.mp3']);

  const stereo = fileRow(page, 'stereo.wav');
  if (!isMobile) await stereo.hover();
  await stereo.getByRole('button', { name: 'Download stereo.wav' }).click();
  await expect(savedLink(page)).toHaveAttribute('download', 'stereo.wav');
  await expect(fileRow(page, 'joined.wav').locator('[aria-current="true"]')).toBeVisible();
  if (!isMobile) await stereo.hover();
  await stereo.getByRole('button', { name: 'Remove stereo.wav' }).click();
  await expect(stereo).toHaveCount(0);
});

test('extracts the primary track with same-origin read-only network traffic', async ({ page, context, baseURL }) => {
  test.setTimeout(90_000);
  const disallowed: string[] = [];
  const origin = new URL(baseURL!).origin;
  const requests: string[] = [];
  let workerPolicy: string | null = null;
  context.on('response', async response => {
    if (response.url().endsWith('/audio.worker.js')) workerPolicy = await response.headerValue('content-security-policy');
  });
  await context.route('**/*', async route => {
    const request = route.request();
    const url = request.url();
    if (url.startsWith('blob:')) return route.continue();
    if (new URL(url).origin !== origin || request.method() !== 'GET' || request.postData() ||
      /video\.mp4|private-audio-fixture|data:/i.test(decodeURIComponent(url))) {
      disallowed.push(`${request.method()} ${url}`);
      return route.abort();
    }
    requests.push(url);
    await route.continue();
  });
  await page.goto('/audio/');
  await expect(page.getByRole('heading', { name: 'Audio', level: 1 })).toBeVisible();
  await expect.poll(() => requests.some(url => url.endsWith('/audio.worker.js'))).toBe(false);
  await page.evaluate(bytes => {
    const files = new DataTransfer();
    files.items.add(new File([Uint8Array.from(bytes)], 'private-audio-fixture.mp4', { type: 'video/mp4' }));
    document.querySelector('main')!.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: files }));
  }, [...await fixtureBytes('audio/video.mp4')]);
  await expect(page.getByText('The video’s primary audio track is ready to edit.')).toBeVisible({ timeout: 30_000 });
  await waitForPlayback(page);
  await expect(page.getByLabel('Output format', { exact: true }).locator('option:checked')).toHaveText('WAV');
  const file = await exportFile(page, 'Export audio');
  expect(file.name).toBe('private-audio-fixture.wav');
  expect(file.bytes.toString('ascii', 0, 4)).toBe('RIFF');
  expect(file.bytes.toString('ascii', 8, 12)).toBe('WAVE');
  expect(requests.some(url => url.endsWith('/audio.worker.js'))).toBe(true);
  expect(workerPolicy).toContain("connect-src 'self'");
  expect(disallowed).toEqual([]);
});

test('exports all audio containers and imports their decoded results', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('/audio/');
  await pickAudio(page, 'stereo.wav');
  const formats = [
    ['mp3', 'mp3', 'audio/mpeg'], ['wav', 'pcm-s16', 'audio/wav'], ['m4a', 'aac', 'audio/mp4'],
    ['ogg', 'opus', 'audio/ogg'], ['webm', 'opus', 'audio/webm'], ['flac', 'flac', 'audio/flac'],
  ];
  const outputs = [];
  for (const [format, , mimeType] of formats) {
    await page.getByLabel('Output format', { exact: true }).selectOption(format);
    await page.getByRole('button', { name: 'Apply convert' }).click();
    await waitForPlayback(page);
    const output = await exportFile(page, 'Export audio');
    expect(output.name).toBe(`stereo.${format}`);
    outputs.push({ name: `round-trip.${format}`, mimeType, buffer: output.bytes });
  }
  await page.getByLabel('Audio and video files').setInputFiles(outputs);
  await waitForPlayback(page);
  for (const [format, codec] of formats) {
    await fileRow(page, `round-trip.${format}`).getByRole('button', { name: /round-trip/ }).first().click();
    await waitForPlayback(page);
    await page.getByRole('button', { name: 'Details', exact: true }).click();
    const details = page.getByRole('dialog', { name: 'Original audio details' });
    await expect(details.getByText(codec, { exact: true }).last()).toBeVisible();
    await expect(details.getByText('48,000 Hz', { exact: true })).toBeVisible();
    await expect(details.getByText('Stereo', { exact: true })).toBeVisible();
    const duration = parseTime(await details.locator('dt', { hasText: 'Duration' }).locator('..').locator('dd').innerText());
    expect(Math.abs((duration ?? 0) - 2), format).toBeLessThanOrEqual(.025);
    await page.keyboard.press('Escape');
  }
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`captures the audio workspace and checks accessibility in ${colorScheme}`, async ({ page }, info) => {
    test.skip(!['desktop-chromium', 'android-chromium'].includes(info.project.name), 'Chromium screenshots and axe');
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await page.goto('/audio/');
    async function audit() {
      const { violations } = await new AxeBuilder({ page }).setLegacyMode()
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice']).analyze();
      expect(violations.filter(({ impact }) => impact === 'serious' || impact === 'critical')).toEqual([]);
    }
    await audit();
    await pickAudio(page, 'speech.mp3', 'stereo.wav');
    await waitForFonts(page);
    await expect(page).toHaveScreenshot(`audio-workspace-${colorScheme}.png`, {
      fullPage: true, animations: 'disabled', maxDiffPixelRatio: .018,
    });
    await page.getByRole('button', { name: 'Details' }).click();
    await audit();
    await page.keyboard.press('Escape');
    for (const width of [360, 768, 1024, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    }
  });
}

test('describes compact playback for long recordings on mobile', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Mobile long-file notice');
  await page.goto('/audio/');
  await page.getByLabel('Audio and video files').setInputFiles(fixturePath('audio/hour.flac'));
  await expect(page.getByText(/This recording is longer than 15 minutes/)).toBeVisible({ timeout: 30_000 });
});

test('measures streaming decode and encode for one hour of audio', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chromium', 'Desktop Chromium measurements');
  test.setTimeout(180_000);
  await page.addInitScript(() => {
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (message, options) {
      if (message?.type === 'APPLY' && message.path?.[0] === 'exportAudio') {
        const observe = (event: MessageEvent) => {
          if (event.data?.id !== message.id) return;
          this.removeEventListener('message', observe);
          const timings = event.data.value?.timings;
          if (timings) document.documentElement.dataset.audioTimings = JSON.stringify(timings);
        };
        this.addEventListener('message', observe);
      }
      return Reflect.apply(post, this, [message, options ?? {}]);
    };
  });
  await page.goto('/audio/');
  const started = Date.now();
  await page.getByLabel('Audio and video files').setInputFiles(fixturePath('audio/hour.flac'));
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeEnabled({ timeout: 85_000 });
  const previewMs = Date.now() - started;
  const format = page.getByLabel('Output format', { exact: true });
  await format.selectOption('wav');
  await page.getByRole('button', { name: 'Apply convert' }).click();
  await expect(page.getByRole('button', { name: 'Export audio', exact: true })).toBeEnabled({ timeout: 85_000 });
  const output = await exportFile(page, 'Export audio');
  expect(output.name).toBe('hour.wav');
  expect(output.bytes.length).toBeGreaterThanOrEqual(57_600_044);
  const raw = await page.locator('html').getAttribute('data-audio-timings');
  expect(raw).toBeTruthy();
  const timings = { previewMs, ...JSON.parse(raw!) };
  console.log('60-minute FLAC → WAV (desktop Chromium):', timings);
  await testInfo.attach('audio-hour-timings.json', { contentType: 'application/json', body: JSON.stringify(timings, null, 2) });
});
