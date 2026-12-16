import { readFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Browser, type Locator, type Page, type Request, type TestInfo } from '@playwright/test';
import { unzipSync } from 'fflate';
import { ALL_FORMATS, BufferSource, EncodedPacketSink, Input } from 'mediabunny';
import sharp from 'sharp';
import { chooseOption, expectDownloadName, expectZipEstimate, fixtureBytes, fixturePath, isStaticWorkerAsset, needsManualSave, savedLink, toolTab, waitForFonts } from './helpers';

const processTimeout = 45_000;
test.beforeEach(async ({ page, browserName }, testInfo) => {
  if (browserName !== 'webkit' || !testInfo.title.startsWith('animated GIF to ')) return;
  page.on('console', message => {
    if (message.text().startsWith('gif-media')) console.log(message.text());
  });
  await page.addInitScript(() => {
    const setter = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src')!;
    let index = 0;
    Object.defineProperty(HTMLMediaElement.prototype, 'src', {
      ...setter,
      set(this: HTMLVideoElement, url: string) {
        const id = ++index;
        const log = (event: string) => console.log('gif-media', id, event, this.isConnected, this.preload,
          this.readyState, this.networkState, this.currentTime, this.duration, this.paused, this.ended);
        for (const name of ['loadedmetadata', 'loadeddata', 'seeking', 'seeked', 'playing', 'pause', 'ended', 'error', 'waiting', 'suspend']) {
          this.addEventListener(name, () => log(name));
        }
        setter.set!.call(this, url);
        log('src');
        setTimeout(() => {
          if (!this.src || this.ended || this.isConnected) return;
          log('after 5s');
        }, 5000);
      },
    });
  });
});
const videoPath = (name: string) => fixturePath(`video/${name}`);
const videoBytes = (name: string) => fixtureBytes(`video/${name}`);
const picker = (page: Page) => page.getByLabel('Video files', { exact: true });
const player = (page: Page) => page.locator('[data-video-player]');
const exportPanel = (page: Page) => page.getByRole('region', { name: 'Export', exact: true });
const exportAction = (page: Page, name: string) => exportPanel(page).getByRole('button', { name, exact: true });
const exportVideo = (page: Page) => exportAction(page, 'Export video');
const toolsPanel = (page: Page) => page.getByRole('complementary', { name: 'Tool options', exact: true }).getByRole('tabpanel');
const videoOption = (page: Page, name: string) => toolsPanel(page).getByLabel(name, { exact: true });
const videoAction = (page: Page, name: string) => toolsPanel(page).getByRole('button', { name, exact: true });
const undo = (page: Page) => page.getByRole('button', { name: 'Undo video edit', exact: true });
const redo = (page: Page) => page.getByRole('button', { name: 'Redo video edit', exact: true });
const playhead = (page: Page) => page.getByRole('slider', { name: 'Video playhead', exact: true });
const rangeStart = (page: Page) => page.getByRole('slider', { name: 'Start of selection', exact: true });
const rangeEnd = (page: Page) => page.getByRole('slider', { name: 'End of selection', exact: true });

async function openVideo(page: Page, ...files: string[]) {
  await page.goto('/video/');
  await expect(page.getByRole('heading', { name: 'Private video tools', level: 1, exact: true })).toBeVisible();
  await expect(picker(page)).toBeEnabled();
  if (files.length) {
    await picker(page).setInputFiles(files.map(videoPath));
    await expect(exportVideo(page)).toBeEnabled({ timeout: processTimeout });
  }
}

async function inspect(bytes: Uint8Array<ArrayBuffer>) {
  const input = new Input({ formats: ALL_FORMATS, source: new BufferSource(bytes) });
  try {
    const [video, audio, duration] = await Promise.all([
      input.getPrimaryVideoTrack(), input.getPrimaryAudioTrack(), input.computeDuration(),
    ]);
    const metadata = video && {
      codec: await video.getCodec(),
      mimeCodec: await video.getCodecParameterString(),
      rotation: await video.getRotation(),
      width: await video.getDisplayWidth(),
      height: await video.getDisplayHeight(),
      fps: (await video.computePacketStats()).averagePacketRate,
    };
    return { ...metadata, duration, audio: await audio?.getCodec() ?? null, channels: await audio?.getNumberOfChannels() ?? 0 };
  } finally {
    input.dispose();
  }
}

async function decodeFirstFrame(page: Page, bytes: Uint8Array<ArrayBuffer>, fullSize = false) {
  const input = new Input({ formats: ALL_FORMATS, source: new BufferSource(bytes) });
  try {
    const track = (await input.getPrimaryVideoTrack())!;
    const config = (await track.getDecoderConfig())!;
    const packet = (await new EncodedPacketSink(track).getFirstKeyPacket())!;
    return await page.evaluate(async ({ config, description, packet, fullSize }) => {
      const canvas = document.createElement('canvas');
      canvas.width = 32;
      canvas.height = 18;
      const context = canvas.getContext('2d')!;
      let size: [number, number] | undefined;
      let failure: DOMException | undefined;
      const decoder = new VideoDecoder({
        output(frame) {
          size = [frame.displayWidth, frame.displayHeight];
          if (fullSize) [canvas.width, canvas.height] = size;
          context.drawImage(frame, 0, 0, canvas.width, canvas.height);
          frame.close();
        },
        error(error) { failure = error; },
      });
      try {
        decoder.configure({ ...config, description: description && new Uint8Array(description) });
        decoder.decode(new EncodedVideoChunk({ ...packet, type: 'key', data: new Uint8Array(packet.data) }));
        await decoder.flush();
        if (failure) throw failure;
        if (!size) throw new Error('The export did not decode a first frame.');
        return { size, pixels: [...context.getImageData(0, 0, canvas.width, canvas.height).data] };
      } finally {
        if (decoder.state !== 'closed') decoder.close();
      }
    }, {
      fullSize, config: { codec: config.codec, codedWidth: config.codedWidth, codedHeight: config.codedHeight },
      description: config.description && [...new Uint8Array(config.description as ArrayBuffer)],
      packet: { timestamp: packet.microsecondTimestamp, duration: packet.microsecondDuration, data: [...packet.data] },
    });
  } finally {
    input.dispose();
  }
}

async function download(page: Page, action: Locator = exportVideo(page), timeout = processTimeout) {
  const save = savedLink(page);
  const error = exportPanel(page).getByRole('alert').or(toolsPanel(page).getByRole('alert'));
  const previous = await save.count() ? await save.getAttribute('href') : null;
  const started = page.waitForEvent('download', { timeout });
  void started.catch(() => {});
  await action.click();
  await expect(save.or(error).first()).toBeVisible({ timeout });
  if (!await save.count()) throw new Error(await error.innerText());
  if (needsManualSave()) await save.click();
  const result = await started;
  const bytes = await readFile((await result.path())!);
  if (previous) await expect(save).not.toHaveAttribute('href', previous, { timeout });
  return { name: result.suggestedFilename(), bytes };
}

async function canPlayWebM(page: Page) {
  return page.evaluate(() => Boolean(document.createElement('video').canPlayType('video/webm; codecs="vp9, opus"')));
}

async function canDecodeOpus(page: Page) {
  return page.evaluate(async () => {
    if (typeof AudioDecoder === 'undefined') return false;
    return AudioDecoder.isConfigSupported({ codec: 'opus', sampleRate: 48_000, numberOfChannels: 1 })
      .then(result => result.supported === true).catch(() => false);
  });
}

async function canDecodeVideo(page: Page, codec = 'vp09.00.10.08', width = 320, height = 180) {
  return page.evaluate(async ({ codec, width, height }) => {
    if (typeof VideoDecoder === 'undefined') return false;
    return VideoDecoder.isConfigSupported({ codec, codedWidth: width, codedHeight: height })
      .then(result => result.supported === true).catch(() => false);
  }, { codec, width, height });
}

async function canRenderVideo(page: Page, codec = 'vp09.00.10.08', width = 320, height = 180) {
  return page.evaluate(async ({ codec, width, height }) => {
    if (typeof VideoDecoder === 'undefined' || typeof VideoEncoder === 'undefined') return false;
    const results = await Promise.all([
      VideoDecoder.isConfigSupported({ codec, codedWidth: width, codedHeight: height }),
      VideoEncoder.isConfigSupported({ codec, width, height, bitrate: 1_000_000, framerate: 12 }),
    ]).catch(() => []);
    return results.length === 2 && results.every(result => result.supported);
  }, { codec, width, height });
}

async function dragTimeline(page: Page, browserName: string, hasTouch: boolean) {
  const timeline = playhead(page);
  await timeline.scrollIntoViewIfNeeded();
  const { x, y, width, height } = (await timeline.boundingBox())!;
  const start = { x: x + width * .17, y: y + height / 2 };
  const end = { x: x + width * .66, y: start.y };
  if (!hasTouch) {
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(end.x, end.y, { steps: 8 });
    await page.mouse.up();
    return;
  }
  if (browserName === 'chromium') {
    const session = await page.context().newCDPSession(page);
    try {
      await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] });
      for (let step = 1; step <= 8; step++) {
        await session.send('Input.dispatchTouchEvent', {
          type: 'touchMove', touchPoints: [{ x: start.x + (end.x - start.x) * step / 8, y: end.y }],
        });
      }
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } finally {
      await session.detach();
    }
  } else {
    await timeline.tap({ position: { x: width * .66, y: height / 2 } });
  }
}

async function sliderValue(slider: Locator) {
  return Number(await slider.getAttribute('aria-valuenow'));
}

async function selectSeconds(page: Page, start: number, end: number) {
  await rangeEnd(page).press('End');
  await rangeStart(page).press('Home');
  await rangeEnd(page).press('Home');
  for (let step = 0; step < end; step++) await rangeEnd(page).press('Shift+ArrowRight');
  await rangeEnd(page).press('ArrowLeft');
  for (let step = 0; step < start; step++) await rangeStart(page).press('Shift+ArrowRight');
  await expect.poll(() => sliderValue(rangeStart(page))).toBeCloseTo(start, 1);
  await expect.poll(() => sliderValue(rangeEnd(page))).toBeCloseTo(end, 1);
}

async function rendererPeakKiB(browser: Browser) {
  if (process.platform !== 'linux') return undefined;
  const session = await browser.newBrowserCDPSession();
  try {
    const { processInfo } = await session.send('SystemInfo.getProcessInfo');
    const peaks = await Promise.all(processInfo.filter(({ type }) => type === 'renderer').map(async ({ id }) => {
      const status = await readFile(`/proc/${id}/status`, 'utf8').catch(() => '');
      return Number(/^VmHWM:\s+(\d+)/m.exec(status)?.[1] ?? 0);
    }));
    return Math.max(0, ...peaks) || undefined;
  } finally {
    await session.detach();
  }
}

async function exportMetrics(page: Page, info: TestInfo, fixture: string, metrics: Record<string, string | number | boolean | null | undefined>) {
  const result = page.locator('[data-video-export-elapsed-ms]');
  await expect(result).toHaveAttribute('data-video-export-peak-raw-bytes', /^\d+$/);
  const elapsedMs = Number(await result.getAttribute('data-video-export-elapsed-ms'));
  const peakRawBytes = Number(await result.getAttribute('data-video-export-peak-raw-bytes'));
  const mode = await result.getAttribute('data-video-export-mode');
  const report = { fixture, elapsedMs, peakRawBytes, mode, ...metrics };
  expect(elapsedMs).toBeGreaterThan(0);
  console.log(`FileKit video ${JSON.stringify(report)}`);
  await info.attach(`${fixture}-metrics.json`, { contentType: 'application/json', body: JSON.stringify(report, null, 2) });
  return report;
}

test('opens the Video workspace from the home page', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('main').getByRole('link', { name: 'Video', exact: true }).click();
  await expect(page).toHaveURL(/\/video\/$/);
  await expect(page.getByRole('heading', { name: 'Private video tools', level: 1, exact: true })).toBeVisible();
  await expect(page.getByLabel('Video files')).toBeEnabled();
});

test('reports the WebCodecs capabilities of this browser profile', async ({ page, browser }, info) => {
  await openVideo(page);
  const support = await page.evaluate(async () => {
    const video = [
      ['H.264', 'avc1.42001f'], ['HEVC', 'hvc1.1.6.L93.B0'], ['VP9', 'vp09.00.10.08'], ['AV1', 'av01.0.00M.08'],
    ];
    return Object.fromEntries(await Promise.all(video.map(async ([name, codec]) => {
      const decode = typeof VideoDecoder !== 'undefined' && await VideoDecoder.isConfigSupported({
        codec, codedWidth: 320, codedHeight: 180,
      }).then(result => result.supported === true).catch(() => false);
      const encode = typeof VideoEncoder !== 'undefined' && await VideoEncoder.isConfigSupported({
        codec, width: 320, height: 180, bitrate: 250_000, framerate: 12,
      }).then(result => result.supported === true).catch(() => false);
      return [name, { decode, encode }];
    })));
  });
  const report = { profile: info.project.name, browser: browser.version(), platform: process.platform, support };
  console.log(`FileKit video codecs ${JSON.stringify(report)}`);
  await info.attach('video-codecs.json', { contentType: 'application/json', body: JSON.stringify(report, null, 2) });
});

test('loads MP4, WebM, MOV, MKV and camera variants with original details', async ({ page }) => {
  test.setTimeout(90_000);
  await openVideo(page, 'bars.mp4', 'bars.webm', 'bars.mov', 'rotated-portrait.mov', 'variable-rate.mp4', 'location.mov');
  const files = page.getByRole('region', { name: 'Files', exact: true });
  const details = page.getByRole('dialog', { name: 'Original video details' });
  for (const [name, text] of [
    ['bars.mp4', /H\.?264|AVC/i],
    ['bars.webm', /VP9/i],
    ['bars.mov', /MOV|QuickTime/i],
    ['rotated-portrait.mov', /180\s*[×x]\s*320/],
    ['variable-rate.mp4', /9(?:\.\d+)? fps/i],
    ['location.mov', /location|GPS/i],
  ] as const) {
    await files.getByRole('button', { name: new RegExp(`^${name.replace('.', '\\.')}`) }).click();
    await page.getByRole('button', { name: 'Details', exact: true }).click({ timeout: processTimeout });
    await expect(details).toContainText(text);
    await page.keyboard.press('Escape');
    await expect(details).toBeHidden();
  }
  await picker(page).setInputFiles(fixturePath('audio/video.mkv'));
  await files.getByRole('button', { name: /^video\.mkv/ }).click({ timeout: processTimeout });
  await page.getByRole('button', { name: 'Details', exact: true }).click({ timeout: processTimeout });
  await expect(details).toContainText('Matroska');
  await page.keyboard.press('Escape');

  const input = new Input({ formats: ALL_FORMATS, source: new BufferSource(await videoBytes('variable-rate.mp4')) });
  try {
    const track = (await input.getPrimaryVideoTrack())!;
    const early = await new EncodedPacketSink(track).getPacket(.4);
    const late = await new EncodedPacketSink(track).getPacket(4.4);
    expect(early?.duration).toBeCloseTo(1 / 6, 3);
    expect(late?.duration).toBeCloseTo(1 / 12, 3);
  } finally {
    input.dispose();
  }
});

test('plays, pauses, seeks and draws timeline previews', async ({ page, hasTouch, browserName }) => {
  test.skip(process.platform === 'win32' && browserName === 'webkit', 'Playwright WebKit on Windows cannot start audible playback.');
  await page.goto('/video/');
  test.skip(!await canPlayWebM(page), 'This browser cannot play VP9/Opus WebM. Container details are covered separately.');
  await picker(page).setInputFiles(videoPath('bars.webm'));
  await expect(player(page)).toHaveAttribute('src', /^blob:/, { timeout: processTimeout });
  await expect.poll(() => player(page).evaluate((video: HTMLVideoElement) => video.readyState), { timeout: processTimeout }).toBeGreaterThan(1);
  const play = page.getByRole('button', { name: 'Play', exact: true });
  if (hasTouch) await play.tap();
  else await play.press('Enter');
  await expect.poll(() => player(page).evaluate((video: HTMLVideoElement) => video.currentTime)).toBeGreaterThan(.15);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect.poll(() => player(page).evaluate((video: HTMLVideoElement) => video.paused)).toBe(true);
  await page.getByRole('button', { name: 'Skip forward 5 seconds' }).click();
  await expect.poll(() => player(page).evaluate((video: HTMLVideoElement) => video.currentTime)).toBeGreaterThan(4.9);
  await playhead(page).press('Home');
  await expect.poll(() => player(page).evaluate((video: HTMLVideoElement) => video.currentTime)).toBeLessThan(.1);
  if (await canDecodeVideo(page)) {
    await expect.poll(() => page.locator('[data-video-filmstrip] img').evaluateAll(images =>
      images.filter(image => image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0).length,
    ), { timeout: processTimeout }).toBeGreaterThan(0);
  }
  if (await canDecodeOpus(page)) {
    await expect(page.locator('[data-video-waveform] svg path')).toHaveAttribute('d', /^M.+/, { timeout: processTimeout });
  }
});

test('uses native MP4 decoding for the filmstrip when WebCodecs is unavailable', async ({ page, browserName }) => {
  test.skip(browserName !== 'webkit', 'Native preview fallback is exercised in WebKit.');
  await openVideo(page);
  const file = await videoBytes('bars.mp4');
  const source = await inspect(file);
  test.skip(await canDecodeVideo(page, source.mimeCodec!), 'This WebKit host decodes the fixture through WebCodecs.');
  const native = await page.evaluate(async base64 => {
    const bytes = Uint8Array.from(atob(base64), char => char.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: 'video/mp4' }));
    const media = document.createElement('video');
    media.muted = true;
    media.playsInline = true;
    media.preload = 'auto';
    document.body.append(media);
    try {
      return await new Promise<boolean>(resolve => {
        const settled = (ready: boolean) => { window.clearTimeout(timer); resolve(ready); };
        const timer = window.setTimeout(() => settled(false), 8000);
        media.addEventListener('loadeddata', () => settled(true), { once: true });
        media.addEventListener('error', () => settled(false), { once: true });
        media.src = url;
      });
    } finally {
      media.removeAttribute('src');
      media.remove();
      URL.revokeObjectURL(url);
    }
  }, file.toString('base64'));
  test.skip(!native, 'This WebKit host cannot decode the MP4 fixture in the native player.');
  await picker(page).setInputFiles(videoPath('bars.mp4'));
  await expect.poll(() => page.locator('[data-video-filmstrip] img').evaluateAll(images =>
    images.filter(image => image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0).length,
  ), { timeout: processTimeout }).toBeGreaterThan(0);
});

test('adjusts the timeline with keyboard, pointer or touch', async ({ page, browserName, hasTouch }) => {
  await openVideo(page, 'bars.webm');
  await toolTab(page, 'Trim & cut').click();
  await playhead(page).press('Home');
  await playhead(page).press('ArrowRight');
  await expect.poll(() => sliderValue(playhead(page))).toBeGreaterThan(0);
  await playhead(page).press('Shift+ArrowRight');
  await expect.poll(() => sliderValue(rangeStart(page))).toBeGreaterThan(0);
  await expect.poll(() => sliderValue(rangeEnd(page))).toBeLessThan(1);
  await rangeStart(page).press('Home');
  await rangeEnd(page).press('End');
  await dragTimeline(page, browserName, hasTouch);
  if (hasTouch && browserName !== 'chromium') {
    await expect.poll(() => sliderValue(playhead(page))).toBeGreaterThan(3);
    return;
  }
  await expect(page.locator('[data-selection-region]')).toBeVisible();
  const start = await sliderValue(rangeStart(page));
  const end = await sliderValue(rangeEnd(page));
  expect(start).toBeGreaterThan(.5);
  expect(end - start).toBeGreaterThan(2);
  await rangeEnd(page).press('ArrowLeft');
  await expect.poll(() => sliderValue(rangeEnd(page))).toBeLessThan(end);
});

test('steps forward and back through variable frame timestamps', async ({ page }) => {
  await openVideo(page, 'variable-rate.mp4');
  const position = playhead(page);
  await position.press('Home');
  for (let step = 0; step < 4; step++) await position.press('ArrowRight');
  await expect.poll(() => sliderValue(position)).toBeCloseTo(1.2, 2);
  await position.press('.');
  await expect.poll(() => sliderValue(position)).toBeCloseTo(1 + 2 / 6, 2);
  await position.press('End');
  for (let step = 0; step < 5; step++) await position.press('ArrowLeft');
  await expect.poll(() => sliderValue(position)).toBeCloseTo(4.5, 2);
  await position.press('.');
  await expect.poll(() => sliderValue(position)).toBeCloseTo(4.5 + 1 / 12, 2);
  await position.press(',');
  await expect.poll(() => sliderValue(position)).toBeCloseTo(4.5, 2);
});

test('fast trims at a keyframe and preserves compressed video', async ({ page }) => {
  await openVideo(page, 'bars.mp4');
  await toolTab(page, 'Trim & cut').click();
  await chooseOption(videoOption(page, 'Trim method'), 'fast');
  await selectSeconds(page, 0, 2);
  await videoAction(page, 'Apply trim').click();
  await expect(undo(page)).toBeEnabled();
  const output = await download(page);
  const result = await inspect(output.bytes);
  expect(result).toMatchObject({ width: 320, height: 180, codec: 'avc', audio: 'aac' });
  expect(result.duration).toBeCloseTo(2, 0);
  await expect(page.locator('[data-video-export-mode]')).toHaveAttribute('data-video-export-mode', 'remux');
});

test('keeps a range, compares and replays history, then removes multiple cuts', async ({ page }) => {
  test.setTimeout(150_000);
  await openVideo(page, 'bars.webm');
  test.skip(!await canRenderVideo(page), 'This browser cannot decode and encode VP9 through WebCodecs. Fast trim is tested separately.');
  await toolTab(page, 'Trim & cut').click();
  await selectSeconds(page, 1, 3);
  await videoAction(page, 'Apply trim').click();
  const compare = page.getByRole('button', { name: 'Show original video' });
  await expect(compare).toHaveAttribute('aria-pressed', 'false');
  await compare.click();
  await expect(compare).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => Number(await playhead(page).getAttribute('aria-valuemax'))).toBeCloseTo(6, 1);
  await compare.click();
  await expect.poll(async () => Number(await playhead(page).getAttribute('aria-valuemax'))).toBeCloseTo(2, 1);
  const kept = await download(page);
  const keptInfo = await inspect(kept.bytes);
  expect(Math.abs(keptInfo.duration - 2)).toBeLessThan(1 / 12);
  expect(keptInfo.codec).toBe('vp9');
  expect(keptInfo.fps).toBeCloseTo(12, 0);
  expect((await decodeFirstFrame(page, kept.bytes)).size).toEqual([320, 180]);
  await undo(page).click();
  await expect(compare).toHaveCount(0);
  await redo(page).click();
  await expect(compare).toBeVisible();
  await undo(page).click();
  await expect(compare).toHaveCount(0);

  await chooseOption(videoOption(page, 'Trim action'), 'remove');
  await selectSeconds(page, 1, 2);
  await videoAction(page, 'Add selection').click();
  await selectSeconds(page, 4, 5);
  await videoAction(page, 'Add selection').click();
  await expect(videoAction(page, 'Remove cut segment 2')).toBeVisible();
  await videoAction(page, 'Apply trim').click();
  const removed = await download(page);
  expect(Math.abs((await inspect(removed.bytes)).duration - 4)).toBeLessThan(1 / 12);
});

test('moves and resizes a crop on the playing video and exports the selected quadrant', async ({ page, isMobile }, { project }) => {
  test.setTimeout(120_000);
  await openVideo(page, 'quadrants.webm');
  await toolTab(page, 'Crop & rotate').click();
  const crop = page.getByRole('group', { name: 'Crop box', exact: true });
  const frame = page.locator('[data-video-crop-frame="true"]');
  const output = toolsPanel(page).getByLabel('Crop output size');
  const shape = videoOption(page, 'Crop shape');
  await expect(crop).toBeVisible();
  await expect(output).toHaveText('320 × 180');
  await videoOption(page, 'Width (%)').fill('75');
  await expect(output).toHaveText('240 × 180');
  await videoOption(page, 'Width (%)').fill('100');
  for (const [preset, dimensions] of [['16:9', '320 × 180'], ['9:16', '101 × 180'], ['4:5', '144 × 180'], ['1:1', '180 × 180']]) {
    await chooseOption(shape, preset);
    await expect(output).toHaveText(dimensions);
  }

  const before = (await crop.boundingBox())!;
  await crop.press('Shift+ArrowRight');
  expect((await crop.boundingBox())!.x - before.x).toBeGreaterThan(4);
  const beforeZoom = (await crop.boundingBox())!.width / (await frame.boundingBox())!.width;
  await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
  expect((await crop.boundingBox())!.width / (await frame.boundingBox())!.width).toBeCloseTo(beforeZoom, 2);
  await chooseOption(videoOption(page, 'Rotate'), '90');
  await expect.poll(async () => {
    const { width, height } = (await frame.boundingBox())!;
    return width / height;
  }).toBeCloseTo(180 / 320, 2);
  await chooseOption(videoOption(page, 'Rotate'), '0');
  await expect(output).toHaveText('180 × 180');
  const playback = page.getByRole('group', { name: 'Video playback' });
  // Windows iPhone WebKit advertises VP9 WebM playback but cannot play this fixture.
  const playable = !(project.name === 'iphone-webkit' && process.platform === 'win32') && await canPlayWebM(page);
  if (playable) {
    await playback.getByRole('button', { name: 'Loop selection' }).click();
    await playback.getByRole('button', { name: 'Play', exact: true }).click();
    await expect(playback.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  }

  if (isMobile) {
    await crop.scrollIntoViewIfNeeded();
    for (let i = 0; i < 14; i++) await crop.press('Shift+ArrowLeft');
    const corner = crop.getByRole('button', { name: 'Resize crop from bottom right' });
    for (let i = 0; i < 13; i++) await corner.press('Shift+ArrowLeft');
  } else {
    await crop.scrollIntoViewIfNeeded();
    const box = (await crop.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await expect(crop.locator('.video-crop-guides')).toBeVisible();
    await page.mouse.move(box.x - box.width / 2, box.y + box.height / 2, { steps: 5 });
    await page.mouse.up();
    await expect(crop.locator('.video-crop-guides')).toBeHidden();
    const moved = (await crop.boundingBox())!;
    await page.mouse.move(moved.x + moved.width - 4, moved.y + moved.height - 4);
    await page.mouse.down();
    await page.mouse.move(moved.x + moved.width * .36, moved.y + moved.height * .36, { steps: 5 });
    await page.mouse.up();
  }

  const [width, height] = (await output.innerText()).split(' × ').map(Number);
  expect(width).toBe(height);
  expect(width).toBeLessThan(90);
  expect(width).toBeGreaterThan(1);
  if (playable) await expect(playback.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  test.skip(!await canRenderVideo(page), 'This browser cannot decode and encode VP9 through WebCodecs.');
  await videoAction(page, 'Apply crop & rotate').click();
  const result = await download(page);
  expect(await inspect(result.bytes)).toMatchObject({ width, height });
  const { pixels } = await decodeFirstFrame(page, result.bytes);
  for (let i = 0; i < pixels.length; i += 4) {
    expect(pixels[i]).toBeGreaterThan(190);
    expect(pixels[i + 1] + pixels[i + 2]).toBeLessThan(80);
  }
});

test('exports crop, rotation, compression, speed and muted audio from the original', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await openVideo(page, 'bars.webm');
  test.skip(!await canRenderVideo(page), 'This browser cannot decode and encode VP9 through WebCodecs.');
  await toolTab(page, 'Crop & rotate').click();
  await chooseOption(videoOption(page, 'Crop shape'), '1:1');
  await chooseOption(videoOption(page, 'Rotate'), '90');
  await videoOption(page, 'Flip horizontally').check();
  await videoAction(page, 'Apply crop & rotate').click();
  await toolTab(page, 'Resize & compress').click();
  await chooseOption(videoOption(page, 'Quality'), 'small');
  await videoOption(page, 'Target file size (MB)').fill('0.1');
  await expect(toolsPanel(page).getByText(/^Estimated size/)).toBeVisible();
  await videoAction(page, 'Apply resize & compress').click();
  await toolTab(page, 'Speed').click();
  await toolsPanel(page).getByRole('radio', { name: '1.5×', exact: true }).click();
  await expect(videoOption(page, 'Video speed')).toHaveValue('1.5');
  const speedSlider = toolsPanel(page).getByRole('slider', { name: 'Video speed slider' });
  await expect(speedSlider).toHaveAttribute('aria-valuenow', '1.5');
  await speedSlider.press('ArrowRight');
  await expect(videoOption(page, 'Video speed')).toHaveValue('1.51');
  await videoOption(page, 'Video speed').fill('2');
  await expect(speedSlider).toHaveAttribute('aria-valuenow', '2');
  await expect(toolsPanel(page).getByLabel('Resulting duration')).toHaveText('0:06 → 0:03');
  await expect(videoOption(page, 'Keep audio pitch')).toBeChecked();
  await videoAction(page, 'Apply speed').click();
  await toolTab(page, 'Audio').click();
  await videoOption(page, 'Mute audio').check();
  await expect(videoOption(page, 'Volume (%)')).toBeHidden();
  await videoAction(page, 'Apply audio').click();
  const output = await download(page);
  const metadata = await inspect(output.bytes);
  expect(metadata).toMatchObject({ width: 180, height: 180, rotation: 0, audio: null });
  expect(metadata.duration).toBeCloseTo(3, 0);
  const sizeError = Math.abs(output.bytes.length / 100_000 - 1);
  if (browserName === 'webkit' && sizeError > .10) {
    // WebKit's VP9 encoder may stop below the requested bitrate for a short clip.
    expect(output.bytes.length).toBeLessThan(100_000);
    await expect(exportPanel(page)).toContainText('The encoder produced a smaller file than requested.');
  } else {
    expect(sizeError).toBeLessThanOrEqual(.10);
  }
});

test('replaces and loops sound, applies volume, and extracts MP3, M4A and WAV from the audio panel', async ({ page }) => {
  test.setTimeout(145_000);
  await openVideo(page, 'bars.webm');
  await toolTab(page, 'Audio').click();
  const chooser = page.waitForEvent('filechooser');
  await videoAction(page, 'Choose audio file').click();
  await (await chooser).setFiles(videoPath('quiet-stereo.wav'));
  const replacement = toolsPanel(page).getByText('quiet-stereo.wav', { exact: true });
  await expect(replacement).toBeVisible();
  await expect(toolsPanel(page).getByText('0:02.0', { exact: true })).toBeVisible();
  await videoAction(page, 'Remove replacement audio').click();
  await expect(replacement).toBeHidden();
  await videoOption(page, 'Replace audio').setInputFiles(videoPath('quiet-stereo.wav'));
  await videoOption(page, 'Loop / trim to video length').check();
  const volume = videoOption(page, 'Volume (%)');
  const volumeSlider = toolsPanel(page).getByRole('slider', { name: 'Volume (%) slider', exact: true });
  await volumeSlider.press('ArrowRight');
  await expect(volume).toHaveValue('101');
  await volume.fill('200');
  await expect(volumeSlider).toHaveAttribute('aria-valuenow', '200');
  await videoAction(page, 'Apply audio').click();
  const audioOutput = toolsPanel(page).getByRole('region', { name: 'Extract audio', exact: true });
  const extract = audioOutput.getByRole('button', { name: 'Extract audio', exact: true });
  await chooseOption(videoOption(page, 'Audio format'), 'wav');
  await expect(videoOption(page, 'Audio quality')).toBeHidden();
  const result = await download(page, extract);
  await expect(audioOutput.getByRole('link', { name: needsManualSave() ? 'Save to device' : 'Save again' })).toBeVisible();
  await expect(exportPanel(page).getByRole('button', { name: 'Export audio', exact: true })).toHaveCount(0);
  expect(result.name).toMatch(/\.wav$/);
  expect(result.bytes.subarray(0, 4).toString('ascii')).toBe('RIFF');
  const metadata = await inspect(result.bytes);
  expect(metadata.width).toBeUndefined();
  expect(metadata).toMatchObject({ audio: 'pcm-s16', channels: 2 });
  expect(metadata.duration).toBeCloseTo(6, 0);
  let offset = 12;
  while (offset + 8 < result.bytes.length && result.bytes.toString('ascii', offset, offset + 4) !== 'data') {
    const size = result.bytes.readUInt32LE(offset + 4);
    offset += 8 + size + size % 2;
  }
  expect(result.bytes.toString('ascii', offset, offset + 4)).toBe('data');
  const samples = result.bytes.subarray(offset + 8, offset + 8 + result.bytes.readUInt32LE(offset + 4));
  const headPeak = Math.max(...Array.from({ length: 4096 }, (_, i) => Math.abs(samples.readInt16LE(i * 2))));
  expect(headPeak).toBeGreaterThan(1400);
  expect(headPeak).toBeLessThan(1900);
  expect(samples.subarray(-4096).some(byte => byte !== 0)).toBe(true);
  for (const [format, codec] of [['mp3', 'mp3'], ['m4a', 'aac']]) {
    await chooseOption(videoOption(page, 'Audio format'), format);
    await chooseOption(videoOption(page, 'Audio quality'), '128');
    const output = await download(page, extract);
    expect(output.name).toBe(`bars.${format}`);
    const track = await inspect(output.bytes);
    expect(track.width).toBeUndefined();
    expect(track).toMatchObject({ audio: codec, channels: 2 });
  }
});

test('makes animated GIF and WebP, a PNG frame and a ZIP of JPG frames', async ({ page }) => {
  test.setTimeout(180_000);
  await openVideo(page, 'bars.webm');
  test.skip(!await canDecodeVideo(page), 'This browser cannot decode VP9 with WebCodecs. Static intake and remux run separately.');
  await toolTab(page, 'Video to GIF/WebP').click();
  await selectSeconds(page, 1, 2);
  await videoOption(page, 'Frames per second').fill('4');
  await videoOption(page, 'Animation width (px)').fill('160');
  for (const format of ['gif', 'webp']) {
    await chooseOption(videoOption(page, 'Animation format'), format);
    const animated = await download(page, videoAction(page, format === 'gif' ? 'Export GIF' : 'Export WebP'));
    expect(animated.name).toBe(`bars.${format}`);
    expect(await sharp(animated.bytes, { animated: true }).metadata()).toMatchObject({ format, pages: 4, width: 160, pageHeight: 90 });
  }

  await playhead(page).press('Home');
  await toolTab(page, 'Extract frames').click();
  await expect(videoAction(page, 'Export frames')).toBeHidden();
  await videoAction(page, 'Use frame settings').click();
  const single = await download(page, videoAction(page, 'Export frames'));
  expect(single.name).toBe('bars-frame.png');
  expect(await sharp(single.bytes).metadata()).toMatchObject({ format: 'png', width: 320, height: 180 });
  const reference = await decodeFirstFrame(page, await videoBytes('bars.webm'));
  const pixels = await sharp(single.bytes).resize(32, 18).ensureAlpha().raw().toBuffer();
  const meanError = reference.pixels.reduce((sum, value, index) => sum + Math.abs(value - pixels[index]), 0) / pixels.length;
  expect(meanError).toBeLessThan(12);
  const save = savedLink(page);
  const pngSaveUrl = (await save.getAttribute('href'))!;
  await chooseOption(videoOption(page, 'Image format'), 'jpg');
  await chooseOption(videoOption(page, 'Frames to save'), 'interval');
  await videoOption(page, 'Interval (seconds)').fill('2.1');
  await expect(videoAction(page, 'Export frames')).toBeHidden();
  await expect(save).toHaveAttribute('href', pngSaveUrl);
  await videoAction(page, 'Use frame settings').click();
  await expect(save).toHaveAttribute('href', pngSaveUrl);
  const archive = await download(page, videoAction(page, 'Export frames'));
  expect(archive.name).toBe('bars-frames.zip');
  const entries = unzipSync(archive.bytes);
  expect(Object.keys(entries)).toEqual(['bars-frame-0001.jpg', 'bars-frame-0002.jpg', 'bars-frame-0003.jpg']);
  for (const bytes of Object.values(entries)) {
    expect(await sharp(bytes).metadata()).toMatchObject({ format: 'jpeg', width: 320, height: 180 });
  }
  expect(Buffer.from(entries['bars-frame-0001.jpg']).equals(entries['bars-frame-0003.jpg'])).toBe(false);
});

test('hiding the active clip removes it from Merge and ZIP until selected', async ({ page }) => {
  await openVideo(page, 'bars.webm', 'portrait.webm');
  await toolTab(page, 'Merge').click();
  const files = page.getByRole('list', { name: 'Added files' });
  await files.getByRole('button', { name: 'Hide file' }).first().click();
  await expect(files.getByRole('button', { name: /^portrait\.webm/ })).toHaveAttribute('aria-current', 'true');
  await expect(videoAction(page, 'Merge videos')).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Export ZIP' })).toBeDisabled();
  await files.getByRole('button', { name: /^bars\.webm/ }).click();
  await expect(videoAction(page, 'Merge videos')).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Export ZIP' })).toBeEnabled();
});

test('merges different clip dimensions in file order with a crossfade', async ({ page }) => {
  test.setTimeout(120_000);
  await openVideo(page, 'bars.webm', 'portrait.webm');
  test.skip(!await canRenderVideo(page, 'vp09.00.10.08', 120, 200), 'This browser cannot decode and encode VP9 through WebCodecs.');
  const files = page.getByRole('list', { name: 'Added files' });
  const portrait = files.getByRole('button', { name: /^portrait\.webm/ });
  await portrait.press('Alt+ArrowLeft');
  await expect(files.getByRole('listitem').first()).toContainText('portrait.webm');
  await toolTab(page, 'Merge').click();
  await videoOption(page, 'Crossfade (seconds)').fill('0.3');
  await videoAction(page, 'Merge videos').click();
  const merged = files.getByRole('button', { name: /^Merged video \(2 clips\)/ });
  await expect(merged).toHaveAttribute('aria-current', 'true');
  await expect(files.locator('[data-file-id]').nth(2)).toContainText('Merged video (2 clips)');
  await expect(merged).toContainText('120 × 200');
  const beforeTrim = Number(await merged.locator('.file-size').getAttribute('data-estimated-bytes'));
  await expectZipEstimate(page, 3);
  await page.getByRole('button', { name: 'Undo video edit' }).click();
  await expect(merged).toHaveCount(0);
  await page.getByRole('button', { name: 'Redo merge', exact: true }).click();
  const output = await download(page);
  const metadata = await inspect(output.bytes);
  expect(metadata).toMatchObject({ width: 120, height: 200, audio: 'opus' });
  expect(metadata.duration).toBeGreaterThan(7.4);
  expect(metadata.duration).toBeLessThan(8);

  await toolTab(page, 'Trim & cut').click();
  await selectSeconds(page, 3, 5);
  await videoAction(page, 'Apply trim').click();
  await expect(merged).toContainText('0:02.0', { timeout: processTimeout });
  await toolTab(page, 'Crop & rotate').click();
  await chooseOption(videoOption(page, 'Crop shape'), '1:1');
  await videoAction(page, 'Apply crop & rotate').click();
  await expect(merged).toContainText('0:02.0');
  await expect(merged).toContainText('120 × 120');
  await expect.poll(async () => Number(await merged.locator('.file-size').getAttribute('data-estimated-bytes'))).toBeLessThan(beforeTrim);
  await files.getByRole('button', { name: /^Actions for Merged video \(2 clips\)/ }).click();
  await page.getByRole('menuitem', { name: 'Rename', exact: true }).click();
  await page.getByRole('textbox', { name: 'File name' }).fill('Joined clips');
  await page.getByRole('button', { name: 'Save file name' }).click();
  const cropped = await download(page);
  await expectDownloadName(page, cropped.name, 'Joined clips.webm');
  const trimmedInfo = await inspect(cropped.bytes);
  expect(trimmedInfo).toMatchObject({ width: 120, height: 120 });
  expect(trimmedInfo.fps).toBeCloseTo(8, 0);
  const decoded = await decodeFirstFrame(page, cropped.bytes);
  const maxTopRed = Math.max(...decoded.pixels.slice(0, 32 * 4).filter((_, index) => index % 4 === 0));
  expect(maxTopRed).toBeLessThan(12);
});

test('keeps intake, details and export on-device and strips camera location by default', async ({ page, context, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const urls = new Set<string>();
  const violations = new Set<string>();
  const privateName = 'private-filekit-video-4321.mov';
  const location = '+10.1250-020.2500';
  const privateValues = [privateName, location, 'FileKit synthetic camera location'];
  function forbidden(request: Request) {
    if (request.url().startsWith('blob:')) return false;
    const url = new URL(request.url());
    urls.add(url.href);
    const staticAsset = ['/video/', '/manifest.webmanifest'].includes(url.pathname) ||
      /^\/(?:_next|fonts|brand)\//.test(url.pathname) || isStaticWorkerAsset(url.pathname);
    const invalid = url.origin !== origin || request.method() !== 'GET' || request.postDataBuffer() !== null ||
      !staticAsset || privateValues.some(value => decodeURIComponent(url.href).includes(value));
    if (invalid) violations.add(url.href);
    return invalid;
  }
  context.on('request', forbidden);
  await context.route('**/*', route => forbidden(route.request()) ? route.abort() : route.continue());
  await openVideo(page);
  const original = await videoBytes('location.mov');
  expect(original.includes(location)).toBe(true);
  await picker(page).setInputFiles({ name: privateName, mimeType: 'video/quicktime', buffer: original });
  await expect(exportVideo(page)).toBeEnabled({ timeout: processTimeout });
  await page.getByRole('button', { name: 'Details', exact: true }).click();
  const details = page.getByRole('dialog', { name: 'Original video details' });
  await expect(details).toContainText(/location|GPS/i);
  await page.keyboard.press('Escape');
  const keep = exportPanel(page).getByRole('checkbox', { name: 'Keep metadata', exact: true });
  await expect(keep).not.toBeChecked();
  const sanitized = await download(page);
  expect(sanitized.bytes.includes(location)).toBe(false);
  expect((await inspect(sanitized.bytes)).duration).toBeCloseTo(6, 1);
  await keep.check();
  const retained = await download(page);
  expect(retained.bytes.includes(location)).toBe(true);
  expect([...urls].some(url => /\/workers\/video\.worker\.js$/.test(url))).toBe(true);
  expect([...violations]).toEqual([]);
});

test('recovers from a corrupt file and exports a ZIP in file order', async ({ page }) => {
  test.setTimeout(90_000);
  await openVideo(page);
  const files = page.getByRole('region', { name: 'Files', exact: true });
  await picker(page).setInputFiles({ name: 'broken.mp4', mimeType: 'video/mp4', buffer: Buffer.from('broken fixture') });
  await expect(files.getByRole('alert')).toBeVisible({ timeout: processTimeout });
  await picker(page).setInputFiles([videoPath('bars.mp4'), videoPath('portrait.webm')]);
  const zip = await download(page, exportAction(page, 'Export ZIP'));
  expect(zip.name).toMatch(/\.zip$/);
  const entries = unzipSync(zip.bytes);
  expect(Object.keys(entries)).toEqual(['bars.mp4', 'portrait.webm']);
  expect((await inspect(Buffer.from(entries['bars.mp4']))).codec).toBe('avc');
  expect((await inspect(Buffer.from(entries['portrait.webm']))).codec).toBe('vp9');
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`keeps Video controls accessible and unclipped in ${colorScheme}`, async ({ page, isMobile }, info) => {
    test.setTimeout(90_000);
    const chromium = ['desktop-chromium', 'android-chromium'].includes(info.project.name);
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await openVideo(page);
    const audit = async () => {
      if (!chromium) return;
      const { violations } = await new AxeBuilder({ page }).setLegacyMode()
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice']).analyze();
      expect(violations.filter(({ impact }) => impact === 'serious' || impact === 'critical')).toEqual([]);
    };
    await audit();
    const original = page.viewportSize()!;
    const longName = 'a very long camera recording filename for the responsive video workspace check.webm';
    await picker(page).setInputFiles({ name: longName, mimeType: 'video/webm', buffer: await videoBytes('bars.webm') });
    await expect(exportVideo(page)).toBeEnabled({ timeout: processTimeout });
    await expect(toolTab(page, 'Convert')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('button:not(.option-tip-button) .lucide-info')).toHaveCount(0);
    await waitForFonts(page);
    for (const width of isMobile ? [360, original.width] : [360, 768, 1024, 1280, 1366, 1440]) {
      await page.setViewportSize({ width, height: original.height });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
      await expect(page.locator('[data-video-timeline]')).toBeVisible();
      const timeline = (await page.locator('[data-video-timeline]').boundingBox())!;
      expect(timeline.x).toBeGreaterThanOrEqual(0);
      expect(timeline.x + timeline.width).toBeLessThanOrEqual(width + 1);
      if (width >= 1024) {
        const clipped = await page.locator('.workspace-tool-list [role="tab"], .workspace-context').evaluateAll(items =>
          items.filter(item => item.scrollWidth > item.clientWidth + 1 || item.scrollHeight > item.clientHeight + 1)
            .map(item => item.getAttribute('aria-label')));
        expect(clipped).toEqual([]);
      }
      if (isMobile) {
        const volume = page.getByRole('slider', { name: 'Volume', exact: true });
        const sliderWidth = await volume.evaluate(thumb => thumb.closest('[data-slot="slider"]')!.getBoundingClientRect().width);
        expect(sliderWidth).toBeGreaterThanOrEqual(56);
      }
    }
    await page.setViewportSize(original);
    if (isMobile) {
      const regions = ['Preview', 'Video tools', 'Files', 'Export'].map(name => page.getByRole('region', { name, exact: true }));
      const positions = await Promise.all(regions.map(async region => (await region.boundingBox())!.y));
      expect(positions).toEqual([...positions].sort((a, b) => a - b));
    }
    await audit();
    if (chromium) {
      for (const tool of ['Crop & rotate', 'Audio', 'Speed']) {
        await toolTab(page, tool).click();
        if (tool === 'Crop & rotate') await chooseOption(videoOption(page, 'Crop shape'), '1:1');
        await audit();
      }
    }
  });
}

test('reports bounded working memory on a thirty-minute video', async ({ page, browser }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'Long-video timing and renderer memory are tracked on desktop Chromium.');
  test.setTimeout(150_000);
  await openVideo(page);
  const idleRendererPeakKiB = await rendererPeakKiB(browser);
  const started = performance.now();
  const name = 'long-30-min.webm';
  await picker(page).setInputFiles(videoPath(name));
  await expect(exportVideo(page)).toBeEnabled({ timeout: processTimeout });
  const loadMs = performance.now() - started;
  await playhead(page).press('End');
  await expect.poll(() => sliderValue(playhead(page))).toBeGreaterThan(1798);
  const output = await download(page, exportVideo(page), 90_000);
  const metadata = await inspect(output.bytes);
  expect(metadata).toMatchObject({ width: 160, height: 90, codec: 'vp9' });
  expect(metadata.duration).toBeCloseTo(1800, 0);
  const metrics = await exportMetrics(page, info, name, { loadMs, idleRendererPeakKiB, rendererPeakKiB: await rendererPeakKiB(browser) });
  expect(metrics.mode).toBe('remux');
  expect(metrics.peakRawBytes).toBeLessThan(160 * 90 * 4 * 60);

  test.skip(!await canRenderVideo(page, 'vp09.00.10.08', 160, 90), 'This Chromium host cannot transcode VP9 through WebCodecs.');
  await chooseOption(exportPanel(page).getByLabel('Resolution', { exact: true }), '480');
  const transcoded = await download(page, exportVideo(page), 90_000);
  const transcodedInfo = await inspect(transcoded.bytes);
  expect(transcodedInfo.duration).toBeCloseTo(1800, 0);
  expect(transcodedInfo.fps).toBeCloseTo(1, 1);
  const transcodeMetrics = await exportMetrics(page, info, 'long-30-min-transcode', {
    idleRendererPeakKiB, rendererPeakKiB: await rendererPeakKiB(browser), outputBytes: transcoded.bytes.length,
  });
  expect(transcodeMetrics.mode).toBe('encode');
  expect(transcodeMetrics.peakRawBytes).toBeGreaterThan(0);
  expect(transcodeMetrics.peakRawBytes).toBeLessThan(160 * 90 * 4 * 10);
});

test('benchmarks a sixty-second full-resolution 1080p transcode in Chromium', async ({ page, browser }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'The 1080p export benchmark runs on desktop Chromium.');
  test.setTimeout(360_000);
  const name = 'benchmark-1080p.mp4';
  const source = await inspect(await videoBytes(name));
  expect(source).toMatchObject({ width: 1920, height: 1080 });
  expect(source.duration).toBeCloseTo(60, 1);
  await openVideo(page);
  test.skip(!await canDecodeVideo(page, source.mimeCodec!, 1920, 1080), 'The Chromium host cannot decode the AVC benchmark source.');
  const encoders = await page.evaluate(async () => {
    if (typeof VideoEncoder === 'undefined') return [];
    const candidates = ['avc1.420028', 'vp09.00.40.08', 'av01.0.08M.08', 'vp8'];
    return (await Promise.all(candidates.map(async codec => {
      const support = await VideoEncoder.isConfigSupported({ codec, width: 1920, height: 1080, bitrate: 4_727_808, framerate: 24 })
        .catch(() => ({ supported: false }));
      return support.supported ? codec : undefined;
    }))).filter(Boolean);
  });
  test.skip(!encoders.length, 'The Chromium host has no AVC or fallback 1080p video encoder.');
  const idleRendererPeakKiB = await rendererPeakKiB(browser);
  const started = performance.now();
  await picker(page).setInputFiles(videoPath(name));
  await expect(exportVideo(page)).toBeEnabled({ timeout: processTimeout });
  const loadMs = performance.now() - started;
  await toolTab(page, 'Resize & compress').click();
  await chooseOption(videoOption(page, 'Quality'), 'balanced');
  await videoAction(page, 'Apply resize & compress').click();
  await chooseOption(exportPanel(page).getByLabel('Format', { exact: true }), 'mp4');
  await exportVideo(page).click();
  await expect(exportPanel(page).getByRole('progressbar', { name: 'Export progress' })).toBeVisible();
  await exportAction(page, 'Cancel export').click();
  await expect(exportPanel(page).getByRole('status')).toHaveText('Export canceled.');
  const output = await download(page, exportVideo(page), 270_000);
  const metadata = await inspect(output.bytes);
  expect(metadata).toMatchObject({ width: 1920, height: 1080 });
  expect(metadata.duration).toBeCloseTo(60, 0);
  if (metadata.codec === 'avc') {
    expect(output.name).toBe('benchmark-1080p.mp4');
  } else {
    expect(metadata.codec).toMatch(/vp[89]|av1|hevc/);
    await expect(exportPanel(page)).toContainText(/H\.264 encoding is unavailable.*Used/);
  }
  const metrics = await exportMetrics(page, info, name, {
    loadMs, idleRendererPeakKiB, rendererPeakKiB: await rendererPeakKiB(browser), outputBytes: output.bytes.length,
    requestedCodec: 'avc', exportedCodec: metadata.codec, avcEncoderAvailable: encoders.includes('avc1.420028'),
  });
  expect(metrics.mode).toBe('encode');
  expect(metrics.peakRawBytes).toBeGreaterThan(0);
  expect(metrics.peakRawBytes).toBeLessThan(1920 * 1080 * 4 * 10);
});

test('Combine deep link synchronizes labeled clips and exports shortest and longest MP4s', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium');
  await page.goto('/tools/combine-videos/');
  await expect(page).toHaveTitle('Combine Videos Side by Side – Free, No Signup | FileKit');
  await page.getByRole('link', { name: 'Open Combine in Video' }).click();
  await expect(toolTab(page, 'Combine')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Show at least 2 videos to combine')).toBeVisible();
  await picker(page).setInputFiles(['bars.mp4', 'portrait.webm'].map(videoPath));
  await expect(exportVideo(page)).toBeEnabled();
  await page.getByRole('radio', { name: 'Same size' }).check();
  await page.getByRole('checkbox', { name: 'Labels', exact: true }).check();
  await page.getByPlaceholder('Label 1').fill('Before');
  await page.getByPlaceholder('Label 2').fill('After');
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeEnabled();
  await playhead(page).press('ArrowRight');
  await playhead(page).press('ArrowRight');
  await expect.poll(() => player(page).evaluateAll(nodes => nodes.map(node => (node as HTMLVideoElement).currentTime)
    .filter(time => Math.abs(time - 2 / 12) < .075).length)).toBe(2);
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect.poll(() => player(page).evaluateAll(nodes => nodes.every(node =>
    !(node as HTMLVideoElement).paused && (node as HTMLVideoElement).currentTime > .25))).toBe(true);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect.poll(() => player(page).evaluateAll(nodes => nodes.every(node => (node as HTMLVideoElement).paused))).toBe(true);
  const short = await inspect((await download(page)).bytes);
  expect(short).toMatchObject({ codec: 'avc', audio: null, width: 248, height: 180 });
  expect(short.duration).toBeCloseTo(2, 1);
  await page.getByRole('radio', { name: 'Longest' }).check();
  await videoOption(page, 'Clip 1 start offset').fill('0.5');
  await chooseOption(videoOption(page, 'Audio'), 'mix');
  const long = await inspect((await download(page)).bytes);
  expect(long).toMatchObject({ codec: 'avc', audio: 'aac', width: 248, height: 180 });
  expect(long.duration).toBeCloseTo(5.5, 1);
});

test('Combine fills the outer row and column after rounding a 713px stack to even height', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium');
  await page.goto('/video/?tool=combine');
  await picker(page).setInputFiles(['portrait.webm', 'quadrants.webm'].map(videoPath));
  await expect(exportVideo(page)).toBeEnabled();
  await page.getByRole('radio', { name: 'Stacked' }).check();
  await page.getByRole('slider', { name: 'Gap' }).press('Home');
  const { size, pixels } = await decodeFirstFrame(page, (await download(page)).bytes, true);
  expect(size).toEqual([320, 714]);
  const [width, height] = size;
  // Allow chroma subsampling and compression noise, but reject a black padding line.
  const visible = (index: number) => pixels[index * 4] + pixels[index * 4 + 1] + pixels[index * 4 + 2] > 80;
  const bottom = Array.from({ length: width }, (_, x) => visible((height - 1) * width + x));
  const right = Array.from({ length: height }, (_, y) => visible((y + 1) * width - 1));
  expect(bottom.filter(Boolean).length).toBeGreaterThan(width * .95);
  expect(right.filter(Boolean).length).toBeGreaterThan(height * .95);
});

test('Combine grid uses visible videos and falls back to two tiles after hiding', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium');
  await page.goto('/video/?tool=combine');
  await picker(page).setInputFiles(['bars.mp4', 'portrait.webm', 'bars.webm'].map(videoPath));
  await expect(exportVideo(page)).toBeEnabled();
  const grid = page.getByRole('radio', { name: 'Grid 2×2' });
  await grid.check();
  expect(await inspect((await download(page)).bytes)).toMatchObject({ width: 648, height: 408 });
  const hide = page.getByRole('button', { name: 'Hide file' });
  await hide.nth(1).click();
  await expect(grid).toBeDisabled();
  expect(await inspect((await download(page)).bytes)).toMatchObject({ width: 648, height: 180 });
  await hide.first().click();
  await expect(page.getByText('Show at least 2 videos to combine')).toBeVisible();
  await expect(exportVideo(page)).toBeDisabled();
});

for (const fixture of ['screen', 'motion', 'target']) {
  test('Balanced MP4 rate control · ' + fixture, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop-chromium', '1080p Chromium encoder regression');
    test.setTimeout(180_000);
    await openVideo(page, fixture === 'screen' ? 'screen.webm' : 'motion.webm');
    await chooseOption(exportPanel(page).getByLabel('Format', { exact: true }), 'mp4');
    if (fixture === 'target') {
      await toolTab(page, 'Resize & compress').click();
      await videoOption(page, 'Target file size (MB)').fill('3');
      await videoAction(page, 'Apply resize & compress').click();
      await expect(undo(page)).toBeEnabled();
    }
    const { name, bytes } = await download(page, exportVideo(page), 150_000);
    const metadata = await inspect(bytes);
    console.log(fixture, name, bytes.length, metadata);
    expect(name).toMatch(/\.mp4$/);
    expect(metadata).toMatchObject({ codec: 'avc', width: 1920, height: 1080 });
    expect(metadata.duration).toBeCloseTo(fixture === 'screen' ? 30 : 6, 0);
    if (fixture === 'screen') expect(bytes.length).toBeLessThan(10_000_000);
    if (fixture === 'motion') expect(bytes.length * 8 / metadata.duration).toBeGreaterThan(4_000_000);
    if (fixture === 'target') expect(Math.abs(bytes.length - 3_000_000)).toBeLessThanOrEqual(300_000);
  });
}

test('converts animated GIFs through the WASM decoder without ImageDecoder', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop-chromium');
  await page.route('**/workers/video.worker.js', async route => {
    const response = await route.fetch();
    await route.fulfill({ response, body: 'delete globalThis.ImageDecoder;\n' + await response.text() });
  });
  await page.goto('/tools/gif-to-mp4/');
  await page.evaluate(() => {
    const create = URL.createObjectURL;
    const gifs = new Set<string>();
    URL.createObjectURL = blob => {
      const url = create(blob);
      if (blob instanceof Blob && blob.type === 'image/gif') gifs.add(url);
      return url;
    };
    document.addEventListener('loadstart', event => {
      if (event.target instanceof HTMLVideoElement && gifs.has(event.target.src)) {
        document.body.dataset.loadedGifAsVideo = 'true';
      }
    }, true);
  });
  await expect(picker(page)).toBeEnabled();
  const width = 161, height = 91;
  const pixels = Buffer.alloc(width * height * 4 * 2, 255);
  pixels.fill(0, 0, width * height * 4);
  const buffer = await sharp(pixels, { raw: { width, height: height * 2, channels: 4, pageHeight: height } })
    .gif({ delay: [200, 300], loop: 0 }).toBuffer();
  const chooser = page.waitForEvent('filechooser');
  await page.getByText('Drop videos here').click();
  const input = await chooser;
  const wasm = page.waitForResponse(/\/squoosh_gif_bg.*\.wasm$/);
  await input.setFiles({ name: 'fallback.gif', mimeType: 'image/gif', buffer });
  expect((await wasm).ok()).toBe(true);
  await expect(page.locator('[data-video-filmstrip] img').first()).toBeVisible({ timeout: 10000 });
  expect(await page.locator('body').getAttribute('data-loaded-gif-as-video')).toBeNull();
  for (const format of ['MP4', 'WebM']) {
    await videoAction(page, format).click();
    const { bytes, name } = await download(page);
    expect(name).toBe('fallback.' + format.toLowerCase());
    expect((await inspect(bytes)).duration).toBeCloseTo(.5, 2);
  }
});

for (const format of ['MP4', 'WebM']) {
  test(`animated GIF to ${format} keeps frame delays, white background and silent playback`, async ({ page }) => {
    await page.goto('/tools/gif-to-mp4/');
    const mp4 = videoAction(page, 'MP4');
    await expect(mp4).toHaveAttribute('aria-pressed', 'true');
    await expect(picker(page)).toHaveAttribute('accept', /image\/gif/);
    const avc = format === 'MP4';
    test.skip(!await canRenderVideo(page, avc ? 'avc1.42001f' : 'vp09.00.10.08', 162, 92), 'Codec unavailable');
    const width = 161, height = 91;
    const pixels = Buffer.alloc(width * height * 4 * 4);
    for (let i = 0; i < 4; i++) {
      for (let y = 20; y < 70; y++) {
        const start = ((i * height + y) * width + 10 + i * 30) * 4;
        pixels.fill(Buffer.from([255, 0, 0, 255]), start, start + 30 * 4);
      }
    }
    const buffer = await sharp(pixels, { raw: { width, height: height * 4, channels: 4, pageHeight: height } })
      .gif({ delay: [0, 10, 200, 300], loop: 0 }).toBuffer();
    if (avc) await picker(page).setInputFiles({ name: 'dots.gif', mimeType: 'image/gif', buffer });
    else {
      const dataTransfer = await page.evaluateHandle(bytes => {
        const data = new DataTransfer();
        data.items.add(new File([new Uint8Array(bytes)], 'dots.gif', { type: 'image/gif' }));
        return data;
      }, [...buffer]);
      await page.getByText('Drop videos here').dispatchEvent('drop', { dataTransfer });
      await videoAction(page, 'WebM').click();
    }
    await expect(exportVideo(page)).toBeEnabled({ timeout: processTimeout });
    const { bytes, name } = await download(page);
    expect(name).toBe('dots.' + format.toLowerCase());
    const result = await inspect(bytes);
    expect(result).toMatchObject({ audio: null, width: avc ? 162 : 161, height: avc ? 92 : 91 });
    expect(result.duration).toBeCloseTo(.7, 2);
    if (avc) expect(result.codec).toBe('avc');
    const playback = await page.evaluate(async ({ bytes, type }) => {
      const video = document.createElement('video');
      video.muted = true;
      video.src = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type }));
      try {
        await new Promise<void>((resolve, reject) => {
          video.onloadeddata = () => { video.currentTime = 0.05; };
          video.onseeked = () => resolve();
          video.onerror = () => reject(video.error);
        });
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d')!;
        context.drawImage(video, 0, 0);
        const background = [...context.getImageData(3, 3, 1, 1).data];
        const square = [...context.getImageData(25, 45, 1, 1).data];
        await video.play();
        await new Promise<void>((resolve, reject) => {
          video.onended = () => resolve();
          video.onerror = () => reject(video.error);
        });
        return { duration: video.duration, background, square };
      } finally { URL.revokeObjectURL(video.src); }
    }, { bytes: [...bytes], type: avc ? 'video/mp4' : 'video/webm' });
    expect(playback.duration).toBeCloseTo(.7, 2);
    expect(Math.min(...playback.background)).toBeGreaterThan(235);
    expect(playback.square[1]).toBeLessThan(50);
    if (avc) {
      await toolTab(page, 'Speed').click();
      await videoOption(page, 'Video speed').fill('2');
      await videoAction(page, 'Apply speed').click();
      await expect(undo(page)).toBeEnabled();
      expect((await inspect((await download(page)).bytes)).duration).toBeCloseTo(.35, 2);
    }
  });
}
