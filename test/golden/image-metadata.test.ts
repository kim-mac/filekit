import { readFile } from 'node:fs/promises';
import { crc32, deflateSync } from 'node:zlib';
import { load } from 'exifreader';
import sharp from 'sharp';
import { beforeAll, expect, it } from 'vitest';
import { keepOriginalOptions } from '../../lib/tools/image/formats';
import { decodeImage } from '../../lib/workers/image/codecs';
import { exportImage, renderPreview } from '../../lib/workers/image/pipeline';
import { initializeWasm } from './wasm';

const silent = () => {};
const fixture = (name: string) => readFile(new URL(`../fixtures/${name}`, import.meta.url));
const xmp = '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">' +
  '<rdf:Description xmlns:dc="http://purl.org/dc/elements/1.1/" dc:description="Private XMP"/></rdf:RDF></x:xmpmeta>';

function pngChunk(type: string, data: Buffer) {
  const chunk = Buffer.alloc(data.length + 12);
  chunk.writeUInt32BE(data.length);
  chunk.write(type, 4);
  data.copy(chunk, 8);
  chunk.writeUInt32BE(crc32(chunk.subarray(4, -4)), chunk.length - 4);
  return chunk;
}

async function privatePng() {
  const png = await sharp(await fixture('transparent.png')).withIccProfile('srgb').png().toBuffer();
  const { exif } = await sharp(await fixture('location-metadata.jpg')).metadata();
  return Buffer.concat([png.subarray(0, 33), pngChunk('eXIf', exif!.subarray(6)), png.subarray(33, -12),
    pngChunk('tEXt', Buffer.from('Comment\0Private text')),
    pngChunk('iTXt', Buffer.from('Description\0\0\0\0\0Private international text')),
    pngChunk('zTXt', Buffer.concat([Buffer.from('Title\0\0'), deflateSync('Private compressed text')])),
    pngChunk('tIME', Buffer.from([0x07, 0xe8, 6, 15, 12, 30, 0])), png.subarray(-12)]);
}

function jpegSegment(marker: number, content: string) {
  const data = Buffer.from(content);
  const header = Buffer.from([0xff, marker, 0, 0]);
  header.writeUInt16BE(data.length + 2, 2);
  return Buffer.concat([header, data]);
}

beforeAll(initializeWasm, 30_000);

it.each(['jpeg', 'png', 'webp'] as const)('strips private %s metadata losslessly and keeps the ICC profile', async format => {
  const source = sharp(await fixture('location-metadata.jpg')).keepExif().withXmp(xmp).withIccProfile('srgb');
  let input = format === 'png' ? await privatePng() : await source[format]({ progressive: true }).toBuffer();
  if (format === 'jpeg') {
    // Include metadata before and after the progressive JPEG's scans.
    input = Buffer.concat([input.subarray(0, 2), jpegSegment(0xed, 'Photoshop 3.0\0Private IPTC'),
      input.subarray(2, -2), jpegSegment(0xfe, 'Private comment'), input.subarray(-2)]);
  }
  const original = new File([new Uint8Array(input)], `private.${format}`);
  const before = await sharp(input).metadata();
  expect(before.icc).toBeDefined();
  if (format !== 'png') expect(before.xmp).toBeDefined();
  expect(load(await original.arrayBuffer(), { expanded: true }).gps?.Latitude).toBeTypeOf('number');

  const request = { id: format, original, commands: [] };
  const result = await exportImage(request, silent);
  const bytes = Buffer.from(await result.blob.arrayBuffer());
  const after = await sharp(bytes).metadata();
  expect(after.icc).toEqual(before.icc);
  expect(after.exif).toBeUndefined();
  expect(after.xmp).toBeUndefined();
  expect(load(await result.blob.arrayBuffer(), { expanded: true }).gps).toBeUndefined();
  if (format === 'png') {
    for (const chunk of ['eXIf', 'tEXt', 'iTXt', 'zTXt', 'tIME']) {
      expect(input.includes(chunk)).toBe(true);
      expect(bytes.includes(chunk)).toBe(false);
    }
  }
  if (format === 'jpeg') {
    expect(bytes.includes('Private IPTC')).toBe(false);
    expect(bytes.includes('Private comment')).toBe(false);
  }
  if (format === 'webp') {
    expect(bytes.toString('ascii', 12, 16)).toBe('VP8X');
    expect(bytes[20] & 0x0c).toBe(0);
    expect(bytes.readUInt32LE(4)).toBe(bytes.length - 8);
  }
  const preview = await renderPreview(request, silent);
  expect(preview.info.strippedBytes).toBe(bytes.length);
  expect(bytes.length).toBeLessThan(input.length);
  const { frame: beforeFrame } = await decodeImage(original);
  const { frame: afterFrame } = await decodeImage(result.blob);
  expect([afterFrame.width, afterFrame.height]).toEqual([beforeFrame.width, beforeFrame.height]);
  expect(Buffer.from(afterFrame.data)).toEqual(Buffer.from(beforeFrame.data));

  const kept = await exportImage({ ...request, output: { ...keepOriginalOptions, keepMetadata: true } }, silent);
  expect(Buffer.from(await kept.blob.arrayBuffer())).toEqual(input);
});

it('uses the same metadata policy when preparing a PNG for the clipboard', async () => {
  const input = await privatePng();
  const original = new File([new Uint8Array(input)], 'clipboard.png');
  const request = { id: 'clipboard', original, commands: [], format: 'png' as const };
  const stripped = await exportImage(request, silent);
  expect(Buffer.from(await stripped.blob.arrayBuffer()).includes('Private text')).toBe(false);
  const kept = await exportImage({ ...request, output: { ...keepOriginalOptions, keepMetadata: true } }, silent);
  expect(Buffer.from(await kept.blob.arrayBuffer())).toEqual(input);
});

it.each(['oriented.jpg', 'oriented.png', 'oriented.webp'])('normalizes %s before removing its orientation tag', async name => {
  const original = new File([new Uint8Array(await fixture(name))], name);
  const request = { id: name, original, commands: [] };
  const { info } = await renderPreview(request, silent);
  const result = await exportImage(request, silent);
  const { frame } = await decodeImage(result.blob, false);
  expect([frame.width, frame.height]).toEqual([info.width, info.height]);
  expect(load(await result.blob.arrayBuffer(), { expanded: true }).exif).toBeUndefined();
});
