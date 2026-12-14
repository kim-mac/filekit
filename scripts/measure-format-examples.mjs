// Run after npm run build. Only the checked-in synthetic fixtures enter the browser.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { cpus, platform, release } from 'node:os';
import { build } from 'esbuild';
import { chromium, expect } from '@playwright/test';
import serve from 'serve-handler';

const cases = [
  ['webm-to-mp4', 'video/bars.webm', 'Moving bars and tone, 320 × 180'],
  ['webm-to-mp3', 'video/bars.webm', 'Moving bars with Opus tone', 128],
  ['opus-to-mp3', 'audio/speech.ogg', 'Ogg Opus voice clip', 96],
  ['mov-to-mp3', 'video/bars.mov', 'QuickTime test with AAC tone', 128],
  ['mp3-to-ogg', 'audio/speech.mp3', 'Spoken phrase with cover art', 64],
  ['mp3-to-m4a', 'audio/speech.mp3', 'Tagged mono speech', 128],
  ['wav-to-ogg', 'audio/stereo.wav', 'Left and right tones, 330 and 660 Hz'],
  ['aac-to-wav', 'audio/speech.m4a', 'Standalone ADTS speech'],
  ['mkv-to-mp3', 'audio/video.mkv', 'Matroska video with Opus tone'],
  ['heic-to-avif', 'reference.heic', 'Four-color chart, 96 × 64'],
];

const config = JSON.parse(await readFile('.next/serve.json', 'utf8'));
const server = createServer((req, res) => serve(req, res, { ...config, public: 'out' }));
const channel = process.env.FILEKIT_BROWSER ?? (platform() === 'win32' ? 'msedge' : undefined);
const browser = await chromium.launch({ channel });
const results = {};
try {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const baseURL = 'http://127.0.0.1:' + server.address().port;
  // Prepare fixtures on a separate browser page, outside the timed export.
  const prep = await browser.newPage();
  const bundle = await build({ entryPoints: ['mediabunny'], bundle: true, write: false, globalName: 'media' });
  await prep.addScriptTag({ content: bundle.outputFiles[0].text });
  for (const [slug, fixture, sample, bitrate] of cases) {
    const [from, to] = slug.split('-to-');
    const kind = to === 'avif' ? 'image' : to === 'mp4' ? 'video' : 'audio';
    let buffer = await readFile('test/fixtures/' + fixture);
    if (from === 'aac') {
      // Rewrap the fixture's AAC packets without recompression.
      buffer = Buffer.from(await prep.evaluate(async bytes => {
        const { Input, BufferSource, MP4, Output, AdtsOutputFormat, BufferTarget } = media;
        const input = new Input({ source: new BufferSource(new Uint8Array(bytes)), formats: [MP4] });
        const output = new Output({ format: new AdtsOutputFormat(), target: new BufferTarget() });
        const track = await input.getPrimaryAudioTrack();
        const decoderConfig = await track.getDecoderConfig();
        const source = new media.EncodedAudioPacketSource('aac');
        output.addAudioTrack(source);
        await output.start();
        for await (const packet of new media.EncodedPacketSink(track).packets()) {
          await source.add(packet, { decoderConfig });
        }
        await output.finalize();
        input.dispose();
        return [...new Uint8Array(output.target.buffer)];
      }, [...buffer]));
    }
    const durationSeconds = kind === 'image' ? null : await prep.evaluate(async bytes => {
      const input = new media.Input({ source: new media.BufferSource(new Uint8Array(bytes)), formats: media.ALL_FORMATS });
      const duration = await input.computeDuration();
      input.dispose();
      return Number(duration.toFixed(3));
    }, [...buffer]);
    const page = await browser.newPage({ baseURL });
    // Keep the offline cache download out of the timing.
    await page.route('**/sw.js', route => route.abort());
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('/tools/' + slug + '/');
    const file = from === 'aac' || from === 'opus'
      ? { name: 'speech.' + from, mimeType: from === 'aac' ? 'audio/aac' : 'audio/ogg', buffer }
      : 'test/fixtures/' + fixture;
    const chooser = page.waitForEvent('filechooser');
    await page.locator('.empty-picker').click();
    await (await chooser).setFiles(file);
    const panel = page.getByRole('region', { name: 'Export', exact: true });
    const button = panel.getByRole('button', { name: 'Export ' + kind, exact: true });
    await expect(button).toBeEnabled({ timeout: 15000 });
    if (bitrate) {
      await panel.getByRole('combobox', { name: 'Bitrate' }).click();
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
    const downloadEvent = page.waitForEvent('download', { timeout: 30000 });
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
    } else {
      const codecs = await prep.evaluate(async bytes => {
        const input = new media.Input({ source: new media.BufferSource(new Uint8Array(bytes)), formats: media.ALL_FORMATS });
        const audio = await input.getPrimaryAudioTrack();
        const video = await input.getPrimaryVideoTrack();
        const result = [await audio.getCodec(), video && await video.getCodec()];
        input.dispose();
        return result;
      }, [...output]);
      assert.deepEqual(codecs, [{ mp3: 'mp3', mp4: 'aac', ogg: 'opus', m4a: 'aac', wav: 'pcm-s16' }[to],
        to === 'mp4' ? 'avc' : null]);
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
  await browser.close();
  server.close();
}
