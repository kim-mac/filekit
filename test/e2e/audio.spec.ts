import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { unzipSync } from 'fflate';
import { parseTime } from '../../lib/audio/settings';
import { chooseOption, downloadAfter, expectContrast, expectZipEstimate, fileRow, fixtureBytes, fixturePath, needsManualSave, savedLink, toolTab, waitForFonts } from './helpers';

test('audio ZIP skips hidden files', async ({ page }) => {
  await page.goto('/audio/');
  await pickAudio(page, 'tone.wav', 'speech.mp3', 'stereo.wav');
  await fileRow(page, 'speech.mp3').getByRole('button', { name: 'Hide file' }).click();
  expect(Object.keys(unzipSync((await exportFile(page, 'Export ZIP')).bytes))).toEqual(['tone.wav', 'stereo.wav']);
});

async function pickAudio(page: Page, ...names: string[]) {
  await page.getByLabel('Audio and video files').setInputFiles(names.map(name => fixturePath(`audio/${name}`)));
  await waitForPlayback(page);
}

async function waitForPlayback(page: Page, timeout = 30_000) {
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeEnabled({ timeout });
}

async function fileAction(page: Page, file: string, action: string) {
  await fileRow(page, file).getByRole('button', { name: `Actions for ${file}` }).click();
  await page.getByRole('menuitem', { name: action, exact: true }).click();
}

async function checkAccentContrast(page: Page) {
  await page.getByRole('button', { name: 'Loop selection' }).press('Tab');
  await expect(page.getByRole('slider', { name: 'Volume', exact: true })).toBeFocused();
  await expect(page.getByRole('slider', { name: 'Volume', exact: true })).toHaveCSS('outline-style', 'solid');
  const colors = await page.evaluate(() => {
    const style = (selector: string, pseudo?: string) => getComputedStyle(document.querySelector(selector)!, pseudo);
    const primary = style('.preview-panel [data-variant="default"]');
    const region = style('[data-selection-region]');
    const marker = style('[data-playhead-marker]');
    const activeTool = style('.tool-bar [aria-selected="true"]');
    const activeCategory = style('.site-header nav [aria-current="page"], .category-dropdown > button');
    const selected = style('.file-row[data-selected]');
    const check = style('.audio-export-settings .audio-check input:checked');
    const checkmark = style('.audio-export-settings .audio-check input:checked', '::after');
    const volume = style('[data-slot="slider-thumb"]');
    const accent = primary.getPropertyValue('--accent');
    const surface = primary.getPropertyValue('--surface');
    const stage = primary.getPropertyValue('--stage');
    return {
      'Primary button': [primary.color, accent, 4.5],
      'Primary button hover': [primary.color, primary.getPropertyValue('--accent-hover'), 4.5],
      'Primary button boundary': [accent, surface, 3],
      'Active tool': [activeTool.color, activeTool.backgroundColor, 4.5],
      'Active category': [activeCategory.color, activeCategory.backgroundColor, 4.5],
      'Selected file border': [selected.borderColor, selected.backgroundColor, 3],
      'Selected file waveform': [style('.file-row[data-selected] canvas').color, selected.backgroundColor, 3],
      'Playhead on selection': [marker.backgroundColor, region.backgroundColor, 3],
      'Playhead on unselected timeline': [marker.backgroundColor, stage, 3],
      'Selected waveform': [region.getPropertyValue('--audio-waveform-selected'), region.backgroundColor, 3],
      'Selection handle': [style('[data-selection-edge]', '::before').backgroundColor, region.backgroundColor, 3],
      'Loop toggle': [style('button[aria-label="Loop selection"]').color, style('button[aria-label="Loop selection"]').backgroundColor, 4.5],
      'Slider range': [style('[data-slot="slider-range"]').backgroundColor, style('[data-slot="slider-track"]').backgroundColor, 3],
      'Slider thumb': [volume.backgroundColor, volume.borderColor, 3],
      'Focus on the slider': [volume.outlineColor, surface, 3],
      'Focus on tinted surfaces': [volume.outlineColor, region.backgroundColor, 3],
      'Checkbox checkmark': [checkmark.borderBottomColor, check.backgroundColor, 3],
      'Checked checkbox boundary': [check.backgroundColor, surface, 3],
    } satisfies Record<string, [string, string, number]>;
  });
  expectContrast(colors);
}

async function exportFile(page: Page, action: 'Export audio' | 'Export ZIP', timeout = 30_000) {
  const download = await downloadAfter(page, () => page.getByRole('button', { name: action, exact: true }).click(), timeout);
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

test('edits, compares, merges and exports recordings', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('/audio/');
  await expect(page.getByRole('heading', { name: 'Private audio tools', level: 1 })).toBeVisible();
  await expect(page.getByText('Drop audio or video here')).toBeVisible();
  await pickAudio(page, 'tone.wav', 'stereo.wav');
  const toneCard = fileRow(page, 'tone.wav');
  await expect(toneCard).toContainText('0:02.0');
  const cardSize = toneCard.locator('.file-size');
  const originalSize = Number(await cardSize.getAttribute('data-estimated-bytes'));
  const waveform = () => toneCard.locator('canvas').evaluate(canvas => (canvas as HTMLCanvasElement).toDataURL());
  await expect(page.getByRole('combobox', { name: 'Output format' })).toHaveText('Keep original format (WAV)');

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
  await expect(toneCard).toContainText('0:01.5');
  await expect(toneCard).toContainText('Edited');
  await expect.poll(async () => Number(await cardSize.getAttribute('data-estimated-bytes'))).toBeLessThan(originalSize);
  await page.getByRole('button', { name: 'Play original' }).click();
  await expect(page.getByRole('button', { name: 'Play original' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText(/Playback position .* of 0:02.0/)).toBeAttached();
  await page.getByRole('button', { name: 'Play original' }).click();

  await page.getByLabel('Start time', { exact: true }).fill('0.1');
  await page.getByLabel('End time', { exact: true }).fill('0.4');
  await page.getByRole('button', { name: 'Remove selection' }).click();
  await waitForPlayback(page);
  await expect(page.getByText(/Playback position .* of 0:01.2/)).toBeAttached();
  await expect(toneCard).toContainText('0:01.2');
  await page.getByRole('button', { name: 'Undo audio edit' }).click();
  await waitForPlayback(page);
  await expect(page.getByText(/Playback position .* of 0:01.5/)).toBeAttached();
  await expect(toneCard).toContainText('0:01.5');
  await page.getByRole('button', { name: 'Redo audio edit' }).click();
  await waitForPlayback(page);
  await expect(page.getByText(/Playback position .* of 0:01.2/)).toBeAttached();

  await toolTab(page, 'Fade').click();
  const beforeFade = await waveform();
  await page.getByLabel('Fade in (seconds)', { exact: true }).fill('0.1');
  await chooseOption(page.getByLabel('Fade curve', { exact: true }), 'smooth');
  await page.getByRole('button', { name: 'Apply fade' }).click();
  await waitForPlayback(page);
  await expect(page.getByLabel('Fade in (seconds)', { exact: true })).toHaveValue('0.25');
  await expect.poll(waveform).not.toBe(beforeFade);
  const faded = await waveform();
  await page.getByRole('button', { name: 'Undo audio edit' }).click();
  await waitForPlayback(page);
  await expect.poll(waveform).toBe(beforeFade);
  await page.getByRole('button', { name: 'Redo audio edit' }).click();
  await waitForPlayback(page);
  await expect.poll(waveform).toBe(faded);
  await toolTab(page, 'Volume').click();
  await page.getByLabel('Gain (dB)', { exact: true }).fill('30');
  await page.getByRole('button', { name: 'Apply volume' }).click();
  await waitForPlayback(page);
  await expect(page.getByText(/This edit may clip/)).toBeVisible();
  await page.getByRole('button', { name: 'Undo audio edit' }).click();
  await waitForPlayback(page);
  await expect(page.getByText(/This edit may clip/)).toBeHidden();
  await chooseOption(page.getByLabel('Volume adjustment', { exact: true }), 'loudness');
  await chooseOption(page.getByLabel('Loudness target', { exact: true }), '-16');
  await page.getByRole('button', { name: 'Apply volume' }).click();
  await waitForPlayback(page);
  await toolTab(page, 'Speed & pitch').click();
  await page.getByLabel('Speed (×)', { exact: true }).fill('1.25');
  await expect(page.getByLabel('Keep pitch', { exact: true })).toBeChecked();
  await page.getByRole('button', { name: 'Apply speed & pitch' }).click();
  await waitForPlayback(page);
  await expect(page.getByText(/Playback position .* of 0:01.0/)).toBeAttached();
  await expect(toneCard).toContainText('0:01.0');

  await fileAction(page, 'tone.wav', 'Move right');
  await expect(page.getByRole('list', { name: 'Added files' }).getByRole('listitem').first()).toContainText('stereo.wav');
  await toolTab(page, 'Merge').click();
  await page.getByLabel('Crossfade (seconds)', { exact: true }).fill('0.1');
  await page.getByRole('button', { name: 'Merge files' }).click();
  await waitForPlayback(page);
  const merged = fileRow(page, 'Merged audio (2 files).mp3');
  await expect(merged.locator('.select-file')).toHaveAttribute('aria-current', 'true');
  await expect(page.getByRole('list', { name: 'Added files' }).locator('[data-file-id]').nth(2)).toContainText('Merged audio (2 files).mp3');
  await expect(toneCard).toContainText('0:01.0');
  await page.getByRole('button', { name: 'Undo audio edit' }).click();
  await expect(merged).toHaveCount(0);
  await page.getByRole('button', { name: 'Redo merge', exact: true }).click();
  await waitForPlayback(page);
  await expect(page.getByText(/Playback position .* of 0:02.9/)).toBeAttached();

  await fileAction(page, 'Merged audio (2 files).mp3', 'Rename');
  await page.getByRole('textbox', { name: 'File name' }).fill('joined');
  await page.getByRole('button', { name: 'Save file name' }).click();
  const settings = page.getByRole('region', { name: 'Export', exact: true });
  await chooseOption(settings.getByLabel('Output format', { exact: true }), 'mp3');
  await chooseOption(settings.getByLabel('Bitrate', { exact: true }), '128');
  await settings.getByLabel('Variable bitrate', { exact: true }).check();
  await chooseOption(settings.getByLabel('Sample rate', { exact: true }), '44100');
  await waitForPlayback(page);
  await chooseOption(settings.getByLabel('Channels', { exact: true }), '1');
  await expect(settings.getByText(/^This file: MP3 · 44,100 Hz · ≈/)).toBeVisible();
  await expectZipEstimate(page, 3);
  await waitForPlayback(page);
  const exported = await exportFile(page, 'Export audio');
  expect(exported.name).toBe('joined.mp3');
  expect(exported.bytes.length).toBeGreaterThan(4000);
  if (!needsManualSave()) {
    await expect(settings.getByText('Downloaded joined.mp3', { exact: true })).toBeVisible();
    await expect(settings.getByRole('link', { name: 'Save to device' })).toHaveCount(0);
    const [repeat] = await Promise.all([page.waitForEvent('download'), savedLink(page).click()]);
    expect(repeat.suggestedFilename()).toBe('joined.mp3');
  }
  const zip = await exportFile(page, 'Export ZIP');
  expect(zip.name).toBe('filekit-audio.zip');
  expect(Object.keys(unzipSync(zip.bytes))).toEqual(['stereo.wav', 'tone.wav', 'joined.mp3']);

  const stereo = fileRow(page, 'stereo.wav');
  await downloadAfter(page, () => fileAction(page, 'stereo.wav', 'Download'));
  await expect(savedLink(page)).toHaveAttribute('download', 'stereo.wav');
  await expect(fileRow(page, 'joined.mp3').locator('[aria-current="true"]')).toBeVisible();
  await fileAction(page, 'stereo.wav', 'Remove');
  await expect(stereo).toHaveCount(0);
  await expect(toneCard.locator('.select-file')).toBeFocused();
});

test('renders file waveforms before selection and copies files for independent edits', async ({ page }) => {
  await page.goto('/audio/');
  await pickAudio(page, 'speech.mp3', 'stereo.wav');
  for (const file of ['speech.mp3', 'stereo.wav']) {
    await expect(fileRow(page, file).locator('canvas')).toBeVisible();
    await expect.poll(() => fileRow(page, file).locator('canvas').evaluate(canvas => {
      const waveform = canvas as HTMLCanvasElement;
      const pixels = waveform.getContext('2d')!.getImageData(0, 0, waveform.width, waveform.height).data;
      return pixels.some((alpha, index) => index % 4 === 3 && alpha > 0);
    })).toBe(true);
  }
  await toolTab(page, 'Trim & cut').click();
  // The lazy Trim panel shifts Export when it finishes loading.
  await expect(page.getByLabel('Start time', { exact: true })).toBeVisible();
  const sampleRate = page.getByRole('region', { name: 'Export', exact: true }).getByRole('combobox', { name: 'Sample rate' });
  await chooseOption(sampleRate, '44100');
  await expect(sampleRate).toHaveAttribute('data-select-value', '44100');
  await waitForPlayback(page);
  await expect(page.getByRole('button', { name: 'Undo audio edit' })).toBeDisabled();
  await fileAction(page, 'speech.mp3', 'Copy file');
  await expect(fileRow(page, 'speech copy.mp3').locator('canvas')).toBeVisible();
  await fileRow(page, 'speech copy.mp3').locator('.select-file').click();
  await waitForPlayback(page);
  await expect(sampleRate).toHaveAttribute('data-select-value', '44100');
  await chooseOption(sampleRate, '0');
  await waitForPlayback(page);
  await fileRow(page, 'speech.mp3').locator('.select-file').click();
  await waitForPlayback(page);
  await expect(sampleRate).toHaveAttribute('data-select-value', '44100');
  await fileRow(page, 'speech copy.mp3').locator('.select-file').click();
  await waitForPlayback(page);
  await expect(sampleRate).toHaveAttribute('data-select-value', '0');
  await fileAction(page, 'speech copy.mp3', 'Move left');
  await expect(page.getByRole('list', { name: 'Added files' }).getByRole('listitem').first()).toContainText('speech copy.mp3');
  await fileAction(page, 'speech copy.mp3', 'Rename');
  await page.getByRole('textbox', { name: 'File name' }).fill('voice');
  await page.getByRole('button', { name: 'Save file name' }).click();
  await expect(page.getByRole('button', { name: 'Actions for voice.mp3' })).toBeFocused();
  await expect(fileRow(page, 'speech.mp3')).toBeVisible();
});

test('empty Audio preview and Files match the Images workspace', async ({ page, isMobile }) => {
  await page.setViewportSize(isMobile ? { width: 390, height: 844 } : { width: 1440, height: 900 });
  async function layout(route: string) {
    await page.goto(route);
    await expect(page.locator('.empty-picker')).toBeEnabled();
    await waitForFonts(page);
    const stage = await page.locator('.preview-stage').boundingBox();
    const files = await page.locator('.file-panel').boundingBox();
    return { ...stage, filesWidth: files!.width, filesTop: isMobile ? undefined : files!.y };
  }
  const images = await layout('/images/');
  expect(await layout('/audio/')).toEqual(images);
  await expect(page.locator('.workspace-icon')).toHaveCSS('background-color', 'rgb(207, 195, 250)');
});

test('places Audio tools beside the panel at 1440 and above it at smaller widths', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Desktop layout');
  await page.goto('/audio/');
  await pickAudio(page, 'speech.mp3');
  for (const width of [1440, 1366, 1280, 1024]) {
    await page.setViewportSize({ width, height: 1080 });
    const tools = page.getByRole('tablist', { name: 'Available tools' });
    const panel = page.getByRole('tabpanel', { name: 'Convert' });
    await expect(tools).toHaveAttribute('aria-orientation', width >= 1366 ? 'vertical' : 'horizontal');
    const list = (await tools.boundingBox())!;
    const content = (await panel.boundingBox())!;
    if (width >= 1366) expect(content.x).toBeGreaterThanOrEqual(list.x + list.width);
    else expect(content.y).toBeGreaterThanOrEqual(list.y + list.height);
  }
});

const networkTest = test.extend({ serviceWorkers: 'block' });

networkTest('extracts the primary track with same-origin read-only network traffic', async ({ page, context, baseURL }) => {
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
  await expect(page.getByRole('heading', { name: 'Private audio tools', level: 1 })).toBeVisible();
  await page.evaluate(bytes => {
    const files = new DataTransfer();
    files.items.add(new File([Uint8Array.from(bytes)], 'private-audio-fixture.mp4', { type: 'video/mp4' }));
    document.querySelector('main')!.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: files }));
  }, [...await fixtureBytes('audio/video.mp4')]);
  await expect(page.getByText('The video’s primary audio track is ready to edit.')).toBeVisible({ timeout: 30_000 });
  await waitForPlayback(page);
  await expect(page.getByLabel('Output format', { exact: true })).toHaveText('WAV');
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
    await chooseOption(page.getByRole('region', { name: 'Export', exact: true }).getByLabel('Output format', { exact: true }), format);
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

test('plays an exported .opus file and copies it byte for byte to .ogg', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'Native Ogg Opus playback check');
  await page.addInitScript(() => {
    const createObjectUrl = URL.createObjectURL.bind(URL);
    URL.createObjectURL = object => {
      if (object instanceof Blob && object.type.startsWith('audio/ogg')) {
        document.documentElement.dataset.audioExportMime = object.type;
      }
      return createObjectUrl(object);
    };
  });
  async function openWithPicker(file: string | { name: string; mimeType: string; buffer: Buffer }) {
    const chooser = page.waitForEvent('filechooser', { timeout: 20_000 });
    await page.getByRole('button', { name: /Drop audio or video here/ }).click();
    await (await chooser).setFiles(file);
    await waitForPlayback(page);
  }
  await page.goto('/tools/mp3-to-opus/');
  await openWithPicker(fixturePath('audio/speech.mp3'));
  await expect(page.getByRole('combobox', { name: 'Output format' })).toHaveText('Opus (.opus)');
  const opus = await exportFile(page, 'Export audio');
  expect(opus.name).toBe('speech.opus');
  const mime = 'audio/ogg; codecs=opus';
  await expect(page.locator('html')).toHaveAttribute('data-audio-export-mime', mime);
  const native = await page.evaluate(async bytes => {
    const audio = new AudioContext();
    try {
      const decoded = await audio.decodeAudioData(Uint8Array.from(bytes).buffer);
      return { duration: decoded.duration,
        audible: decoded.getChannelData(0).some(sample => Math.abs(sample) > 0.01) };
    } finally {
      await audio.close();
    }
  }, [...opus.bytes]);
  expect(native.audible).toBe(true);
  expect(native.duration).toBeGreaterThan(0);

  await page.goto('/tools/opus-to-ogg/');
  await openWithPicker({ name: opus.name, mimeType: mime, buffer: opus.bytes });
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Output format' })).toHaveText('Opus (OGG)');
  await expect(page.getByRole('region', { name: 'Export', exact: true }).getByRole('combobox', { name: 'Bitrate', exact: true })).toHaveText('Keep source bitrate');
  await expect(page.getByText('This export copies the original Opus audio without re-encoding.')).toBeVisible();
  await expect(page.locator('.output-estimate')).toHaveAttribute('data-estimated-bytes', String(opus.bytes.length));
  const ogg = await exportFile(page, 'Export audio');
  expect(ogg.name).toBe('speech.ogg');
  expect(ogg.bytes.equals(opus.bytes)).toBe(true);
  await expect(page.locator('html')).toHaveAttribute('data-audio-export-mime', 'audio/ogg');

  await chooseOption(page.getByRole('region', { name: 'Export', exact: true }).getByRole('combobox', { name: 'Bitrate', exact: true }), '192');
  await expect(page.getByText('This export copies the original Opus audio without re-encoding.')).toHaveCount(0);
  expect((await exportFile(page, 'Export audio')).bytes.equals(opus.bytes)).toBe(false);
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`checks Audio workspace accessibility in ${colorScheme}`, async ({ page }, info) => {
    test.skip(!['desktop-chromium', 'android-chromium'].includes(info.project.name), 'Chromium accessibility sweep');
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await page.goto('/audio/');
    async function audit() {
      const { violations } = await new AxeBuilder({ page }).setLegacyMode()
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice']).analyze();
      expect(violations.filter(({ impact }) => impact === 'serious' || impact === 'critical')).toEqual([]);
    }
    await audit();
    await pickAudio(page, 'speech.mp3', 'stereo.wav');
    await expect(fileRow(page, 'stereo.wav').locator('canvas')).toBeVisible();
    await waitForFonts(page);
    const waveform = page.getByRole('slider', { name: 'Waveform playhead' });
    await waveform.press('Home');
    for (let i = 0; i < 4; i++) await waveform.press('ArrowRight');
    for (let i = 0; i < 9; i++) await waveform.press('Shift+ArrowRight');
    await expect(page.getByRole('slider', { name: 'End of selection' })).toBeVisible();
    for (let i = 0; i < 4; i++) await waveform.press('ArrowLeft');
    await page.getByRole('region', { name: 'Export', exact: true }).getByRole('checkbox', { name: 'Keep metadata' }).check();
    await page.getByRole('button', { name: 'Loop selection' }).click();
    if (info.project.name === 'android-chromium') {
      const regions = ['Preview', 'Tools', 'Files', 'Export'].map(name => page.getByRole('region', { name, exact: true }));
      const positions = await Promise.all(regions.map(async region => (await region.boundingBox())!.y));
      expect(positions).toEqual([...positions].sort((a, b) => a - b));
    }
    await audit();
    await checkAccentContrast(page);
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
  test.setTimeout(360_000);
  const processingTimeout = 150_000;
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
  await waitForPlayback(page, processingTimeout);
  const previewMs = Date.now() - started;
  const format = page.getByRole('region', { name: 'Export', exact: true }).getByLabel('Output format', { exact: true });
  await chooseOption(format, 'wav');
  await waitForPlayback(page, processingTimeout);
  const output = await exportFile(page, 'Export audio', processingTimeout);
  expect(output.name).toBe('hour.wav');
  expect(output.bytes.length).toBeGreaterThanOrEqual(57_600_044);
  const raw = await page.locator('html').getAttribute('data-audio-timings');
  expect(raw).toBeTruthy();
  const timings = { previewMs, ...JSON.parse(raw!) };
  console.log('60-minute FLAC → WAV (desktop Chromium):', timings);
  await testInfo.attach('audio-hour-timings.json', { contentType: 'application/json', body: JSON.stringify(timings, null, 2) });
});
