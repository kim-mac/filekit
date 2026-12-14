// Run after npm run build. For the local generator, install in your Python environment:
// pip install numpy==2.4.6 Pillow==13.0.0 pillow-heif==1.2.0 imageio-ffmpeg==0.6.0
// FILEKIT_PYTHON and FILEKIT_FFMPEG can override the interpreter and bundled FFmpeg.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { cpus, platform, release } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { ALL_FORMATS, BufferSource, Input } from 'mediabunny';
import serve from 'serve-handler';
import sharp from 'sharp';

const screen = 'Scrolling reports and moving pointer, 1920 × 1080 at 30 fps, stereo music';
const music = 'Stereo music with plucked notes, bass and percussion, 48 kHz';
const cases = [
  ['webm-to-mp4', 'screen.webm', screen],
  ['webm-to-mp3', 'screen.webm', screen, 192],
  ['opus-to-mp3', 'music.opus', music, 192],
  ['mov-to-mp3', 'screen.mov', screen, 192],
  ['mp3-to-ogg', 'music.mp3', music, 128],
  ['mp3-to-m4a', 'music.mp3', music, 192],
  ['wav-to-ogg', 'music.wav', music, 192],
  ['aac-to-wav', 'music.aac', music],
  ['mkv-to-mp3', 'screen.mkv', screen, 192],
  ['heic-to-avif', 'landscape.heic', 'Mountain lake with clouds and reflections, 4032 × 3024'],
];

async function inspect(bytes, hasVideo, expectedSeconds, audioCodec, videoCodec) {
  const input = new Input({ source: new BufferSource(bytes), formats: ALL_FORMATS });
  try {
    const audio = await input.getPrimaryAudioTrack();
    const video = await input.getPrimaryVideoTrack();
    assert.equal(await audio.getCodec(), audioCodec);
    assert.equal(await audio.getNumberOfChannels(), 2);
    assert.equal(await audio.getSampleRate(), 48000);
    assert.equal(Boolean(video), hasVideo);
    if (video) {
      assert.equal(await video.getCodec(), videoCodec);
      assert.equal(await video.getDisplayWidth(), 1920);
      assert.equal(await video.getDisplayHeight(), 1080);
      const stats = await video.computePacketStats();
      assert.equal(Math.round(stats.averagePacketRate), 30);
      assert.ok(Math.abs(stats.packetCount - 900) <= 1);
    }
    const duration = await input.computeDuration();
    assert.ok(Math.abs(duration - expectedSeconds) < 0.1, 'Unexpected duration ' + duration);
    return Number(duration.toFixed(3));
  } finally {
    input.dispose();
  }
}

const config = JSON.parse(await readFile('.next/serve.json', 'utf8'));
const server = createServer((req, res) => serve(req, res, { ...config, public: 'out' }));
const channel = process.env.FILEKIT_BROWSER ?? (platform() === 'win32' ? 'msedge' : undefined);
const directory = await mkdtemp(resolve('.next/format-samples-'));
let browser;
const results = {};
try {
  const python = process.env.FILEKIT_PYTHON || (platform() === 'win32' ? 'python.exe' : 'python3');
  execFileSync(python, ['scripts/generate-format-samples.py', directory], {
    stdio: 'inherit', timeout: 540000,
  });
  browser = await chromium.launch({ channel });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const baseURL = 'http://127.0.0.1:' + server.address().port;
  for (const [slug, fixture, sample, bitrate] of cases) {
    const [from, to] = slug.split('-to-');
    const kind = to === 'avif' ? 'image' : to === 'mp4' ? 'video' : 'audio';
    const file = join(directory, fixture);
    const buffer = await readFile(file);
    const videoSource = ['webm', 'mov', 'mkv'].includes(from);
    const durationSeconds = kind === 'image' ? null : await inspect(buffer, videoSource, videoSource ? 30 : 60,
      { webm: 'opus', mov: 'aac', mkv: 'opus', opus: 'opus', aac: 'aac', wav: 'pcm-s16', mp3: 'mp3' }[from],
      from === 'mov' ? 'avc' : 'vp9');
    const page = await browser.newPage({ baseURL });
    // Keep the offline cache download out of the timing.
    await page.route('**/sw.js', route => route.abort());
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('/tools/' + slug + '/');
    const convert = page.getByRole('tabpanel', { name: 'Convert', exact: true });
    const target = convert.getByRole('button', { name: to.toUpperCase(), exact: true });
    await expect(target).toHaveAttribute('aria-pressed', 'true');
    const chooser = page.waitForEvent('filechooser');
    await page.locator('.empty-picker').click();
    await (await chooser).setFiles(file);
    const panel = page.getByRole('region', { name: 'Export', exact: true });
    const button = panel.getByRole('button', { name: 'Export ' + kind, exact: true });
    await expect(button).toBeEnabled({ timeout: 120000 });
    await expect(target).toHaveAttribute('aria-pressed', 'true');
    if (bitrate) {
      await convert.getByRole('combobox', { name: 'Bitrate' }).click();
      await page.getByRole('option', { name: bitrate + ' kbps', exact: true }).click();
    }
    const choices = await panel.getByRole('combobox').evaluateAll(elements => elements.map(el => el.title));
    await expect(panel.getByRole('checkbox', { checked: true })).toHaveCount(0);
    if (kind === 'image') choices.push('Quality ' + await panel.getByRole('slider', { name: 'Quality' }).getAttribute('aria-valuenow') + '%');
    if (await panel.getByRole('checkbox', { name: 'Variable bitrate' }).count()) choices.push('Variable bitrate off');
    choices.push('metadata off');
    const settings = choices.join(', ').replace('Source (1)', 'mono').replace('Source (2)', 'stereo');
    // Time the Playwright Export click through the browser's download event.
    await button.click({ trial: true });
    const downloadEvent = page.waitForEvent('download', { timeout: 300000 });
    const start = performance.now();
    await button.click();
    const download = await downloadEvent;
    const elapsedMs = Math.round(performance.now() - start);
    assert.ok(download.suggestedFilename().endsWith('.' + to));
    const output = await readFile(await download.path());
    assert.ok(output.length > 0);
    assert.deepEqual(errors, []);
    if (kind === 'image') {
      assert.equal(output.toString('ascii', 4, 12), 'ftypavif');
      const { width, height } = await sharp(output).metadata();
      assert.deepEqual([width, height], [4032, 3024]);
    } else {
      await inspect(output, to === 'mp4', durationSeconds,
        { mp3: 'mp3', mp4: 'aac', ogg: 'opus', m4a: 'aac', wav: 'pcm-s16' }[to], 'avc');
    }
    results[slug] = { sample, inputBytes: buffer.length, outputBytes: output.length, durationSeconds, settings, elapsedMs };
    console.log(slug, results[slug]);
    await page.close();
  }
  const data = {
    date: new Date().toISOString().slice(0, 10),
    browser: (channel === 'msedge' ? 'Microsoft Edge' : channel || 'Chromium') + ' ' + browser.version(),
    machine: (platform() === 'win32' ? 'Windows' : platform()) + ' ' + release() + ', ' + cpus()[0].model.trim(),
    results,
  };
  await writeFile('lib/launch/format-examples.json', JSON.stringify(data, null, 2) + '\n');
} finally {
  await browser?.close();
  server.close();
  await rm(directory, { recursive: true, force: true });
}
