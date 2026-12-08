import { describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import { defaultConvertOptions } from '../../lib/tools/image/formats';
import { formatOcrText } from '../../lib/tools/image/ocr-options';
import { decodeImage, encodeImage } from '../../lib/workers/image/codecs';
import { initializeExtendedCodecs } from '../../lib/workers/image/extended-codecs';
import { prepareOcrPixels } from '../../lib/workers/image/ocr-pixels';
import { initializeWasm, readWasm } from '../golden/wasm';

describe('image OCR preparation', () => {
  it('normalizes EXIF rotation before selecting an area and upscaling it', async () => {
    await initializeWasm();
    const source = new ImageData(300, 200);
    for (let y = 0; y < 200; y++) {
      for (let x = 0; x < 300; x++) {
        source.data.set([0, y < 100 ? 255 : 0, 0, 255], (y * 300 + x) * 4);
      }
    }
    const { frame, bounds } = prepareOcrPixels(source, 6, { left: 0, top: 0, right: .5, bottom: 1 });
    expect([frame.width, frame.height]).toEqual([300, 900]);
    expect(bounds).toEqual({ left: 0, top: 0, right: .5, bottom: 1 });
    expect([...frame.data.slice(0, 4)]).toEqual([0, 0, 0, 255]);
  });

  it('flattens transparent pixels onto white and converts color to grayscale', async () => {
    await initializeWasm();
    const image = new ImageData(new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 0, 0]), 2, 1);
    const { frame } = prepareOcrPixels(image, 1);
    expect([...frame.data.slice(0, 4)]).toEqual([54, 54, 54, 255]);
    expect([...frame.data.slice((frame.width - 1) * 4, frame.width * 4)]).toEqual([255, 255, 255, 255]);
  });

  it('uses the same EXIF-normalized raster for JPEG preview and text recognition', async () => {
    await initializeWasm();
    const jpeg = new Blob([new Uint8Array(await readFile('test/fixtures/oriented.jpg'))], { type: 'image/jpeg' });
    const raw = await decodeImage(jpeg, false);
    const normalized = await decodeImage(jpeg);
    expect(normalized.orientation).not.toBe(1);
    expect(prepareOcrPixels(raw.frame, raw.orientation).frame.data)
      .toEqual(prepareOcrPixels(normalized.frame, 1).frame.data);
  });

  it('decodes BMP with the existing WASM image codec', async () => {
    await initializeWasm();
    await initializeExtendedCodecs(await readWasm('@imagemagick/magick-wasm/magick.wasm'));
    const source = new ImageData(new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255]), 2, 1);
    const bmp = await encodeImage(source, { ...defaultConvertOptions, format: 'bmp' });
    const decoded = await decodeImage(bmp);
    expect(decoded.format).toBe('bmp');
    expect(decoded.frame.data).toEqual(source.data);
  });
});

it('preserves lines or joins them within paragraphs, with ranges for either mode', () => {
  const paragraphs = [['First line', 'Second line'], ['Next paragraph']];
  expect(formatOcrText(paragraphs, true)).toEqual({
    text: 'First line\nSecond line\n\nNext paragraph', ranges: [{ start: 0, end: 10 }, { start: 11, end: 22 }, { start: 24, end: 38 }],
  });
  expect(formatOcrText(paragraphs, false)).toEqual({
    text: 'First line Second line\n\nNext paragraph', ranges: [{ start: 0, end: 10 }, { start: 11, end: 22 }, { start: 24, end: 38 }],
  });
});
