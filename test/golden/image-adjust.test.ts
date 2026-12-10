import { beforeAll, expect, it } from 'vitest';
import { presetAdjust } from '../../lib/tools/image/adjust-options';
import { defaultConvertOptions } from '../../lib/tools/image/formats';
import { adjustRaster } from '../../lib/workers/image/adjust';
import { decodeImage, encodeImage } from '../../lib/workers/image/codecs';
import { exportImage, renderDraft, renderPreview } from '../../lib/workers/image/pipeline';
import { initializeWasm } from './wasm';

beforeAll(initializeWasm, 30_000);

it('matches live adjustment pixels and full-size PNG replay with grain and alpha', async () => {
  const frame = new ImageData(243, 123);
  for (let y = 0; y < frame.height; y++) {
    for (let x = 0; x < frame.width; x++) {
      frame.data.set([x < 100 ? 80 + x % 60 : 140, y < 50 ? 140 + y % 30 : 150, 100, x < 120 ? 160 : 255],
        (y * frame.width + x) * 4);
    }
  }
  const original = new File([await encodeImage(frame, defaultConvertOptions)], 'adjust.png');
  const input = { id: 'adjust-golden', original, commands: [] };
  const report = () => {};
  await renderPreview(input, report);
  const source = (await renderDraft(input))!;
  const options = { ...presetAdjust('Vintage'), sharpen: 25, strength: 65 };
  const live = adjustRaster(source, options, new ImageData(source.width, source.height));
  const edited = { ...input, commands: [{ toolId: 'adjust', options }] };

  const preview = await renderPreview(edited, report);
  const exported = await exportImage(edited, report);
  expect(preview.info).toMatchObject({ width: 243, height: 123, hasAlpha: true });
  expect((await decodeImage(preview.blob)).frame.data).toEqual(live.data);
  expect((await decodeImage(exported.blob)).frame.data).toEqual(live.data);
  expect(live.data[3]).toBe(160);
  expect(live.data[0]).not.toBe(frame.data[0]);

  const bounded = await renderPreview({ ...edited, maxEdge: 81 }, report);
  const small = (await decodeImage(bounded.blob)).frame;
  expect(small.width).toBe(81);
  const center = (image: ImageData) => (Math.floor(image.height / 2) * image.width + Math.floor(image.width / 2)) * 4;
  expect([...small.data.subarray(center(small), center(small) + 4)]).toEqual([...live.data.subarray(center(live), center(live) + 4)]);
});

it('replays adjustments at the original size when it exceeds the preview limit', async () => {
  const frame = new ImageData(2400, 360);
  for (let i = 0; i < frame.data.length; i += 4) frame.data.set([80, 120, 160, 180], i);
  const original = new File([await encodeImage(frame, defaultConvertOptions)], 'wide.png');
  const request = { id: 'wide-adjust-golden', original, commands: [{ toolId: 'adjust', options: presetAdjust('B&W') }] };
  const report = () => {};
  const preview = await renderPreview({ ...request, maxEdge: 800 }, report);
  const { frame: bounded } = await decodeImage(preview.blob);
  const { frame: exported } = await decodeImage((await exportImage(request, report)).blob);
  expect(bounded).toMatchObject({ width: 800, height: 120 });
  expect(exported).toMatchObject({ width: 2400, height: 360 });
  expect([...bounded.data.subarray(-4)]).toEqual([114, 114, 114, 180]);
  expect([...exported.data.subarray(-4)]).toEqual([114, 114, 114, 180]);
});
