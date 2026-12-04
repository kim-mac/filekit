import { readFile } from 'node:fs/promises';
import { BlobSource, EncodedPacketSink, Input, MP4, QTFF, WEBM } from 'mediabunny';
import { describe, expect, it } from 'vitest';
import { createVideoState, defaultVideoSettings, trimVideo } from '../../lib/video/model';
import { inspect, stepVideoFrame } from '../../lib/workers/video/input';
import { remuxVideo } from '../../lib/workers/video/remux';

async function fixture(name: string) {
  const bytes = await readFile(new URL(`../fixtures/video/${name}`, import.meta.url));
  return new File([new Uint8Array(bytes)], name);
}

function input(blob: Blob) {
  return new Input({ source: new BlobSource(blob), formats: [MP4, QTFF, WEBM] });
}

describe('video container goldens', () => {
  it('seeks to adjacent presentation timestamps without indexing the whole variable-rate clip', async () => {
    const file = await fixture('variable-rate.mp4');
    expect(await stepVideoFrame(file, 1.22, 1)).toBeCloseTo(1 + 2 / 6, 5);
    expect(await stepVideoFrame(file, 4.5, 1)).toBeCloseTo(4.5 + 1 / 12, 5);
    expect(await stepVideoFrame(file, 4.5 + 1 / 12, -1)).toBeCloseTo(4.5, 5);
    expect(await stepVideoFrame(file, 0, -1)).toBe(0);
    expect(await stepVideoFrame(file, 6, 1)).toBeCloseTo(6 - 1 / 12, 5);
  });
  it.each(['bars.mp4', 'bars.webm'])('snaps a trim and preserves compressed video packets in %s', async name => {
    const file = await fixture(name);
    const info = await inspect(file, () => {});
    const initial = createVideoState({ file, info, commands: [] });
    const state = trimVideo(initial, { action: 'keep', mode: 'fast', ranges: [[1.7, 4.1]] });
    const result = await remuxVideo(state, defaultVideoSettings, () => {});
    expect(result?.notice).toContain('without re-encoding');
    const original = input(file);
    const resultInput = input(result!.blob);
    try {
      const sourceTrack = (await original.getPrimaryVideoTrack())!;
      const track = (await resultInput.getPrimaryVideoTrack())!;
      const source = new EncodedPacketSink(sourceTrack);
      const copy = new EncodedPacketSink(track);
      const first = await copy.getFirstPacket();
      expect(first?.type).toBe('key');
      expect(first?.timestamp).toBeCloseTo(0, 2);
      const expected = await source.getKeyPacket(2.01);
      expect(first?.data).toEqual(expected?.data);
      expect(await track.getCodec()).toBe(await sourceTrack.getCodec());
      expect(await track.getDisplayWidth()).toBe(320);
      expect(await track.computeDuration()).toBeCloseTo(2, 2);
      expect((await track.computePacketStats()).averagePacketRate).toBeCloseTo(12, 1);
      expect(await (await resultInput.getPrimaryAudioTrack())?.getCodec()).toBe(info.audio?.codec);
    } finally {
      original.dispose();
      resultInput.dispose();
    }
  });

  it('demuxes MOV, detects rotated and variable-rate video, and keeps GPS out by default', async () => {
    const phone = await fixture('rotated-portrait.mov');
    const rotated = await inspect(phone, () => {});
    expect([rotated.width, rotated.height]).toEqual([180, 320]);
    expect(rotated.rotation).not.toBe(0);
    expect((await inspect(await fixture('variable-rate.mp4'), () => {})).variableFrameRate).toBe(true);

    const file = await fixture('location.mov');
    const info = await inspect(file, () => {});
    expect(info.gps).toBe(true);
    expect(Object.keys(info.metadata).join('.')).not.toMatch(/location|gps/i);
    const state = createVideoState({ file, info, commands: [] });
    const stripped = (await remuxVideo(state, defaultVideoSettings, () => {}))!;
    const kept = (await remuxVideo(state, { ...defaultVideoSettings, keepMetadata: true }, () => {}))!;
    expect((await inspect(new File([stripped.blob], 'stripped.mp4'), () => {})).gps).toBe(false);
    expect((await inspect(new File([kept.blob], 'kept.mp4'), () => {})).gps).toBe(true);
  });
});
