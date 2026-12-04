type ReadableFrame = Pick<VideoFrame, 'format' | 'allocationSize' | 'copyTo'> & {
  readonly colorSpace: { readonly matrix: string | null; readonly fullRange: boolean | null };
};

type PixelRect = { x: number; y: number; width: number; height: number };

function convertPacked(
  bytes: Uint8Array, plane: PlaneLayout, rgba: Uint8ClampedArray, { width, height }: PixelRect, format: string,
) {
  const blueFirst = format.startsWith('B');
  for (let y = 0; y < height; y++) {
    const row = plane.offset + y * plane.stride;
    for (let x = 0; x < width; x++) {
      const src = row + x * 4;
      const dst = (y * width + x) * 4;
      const first = bytes[src];
      const third = bytes[src + 2];
      rgba[dst] = blueFirst ? third : first;
      rgba[dst + 1] = bytes[src + 1];
      rgba[dst + 2] = blueFirst ? first : third;
      rgba[dst + 3] = format.endsWith('A') ? bytes[src + 3] : 255;
    }
  }
}

function convertYuv(
  bytes: Uint8Array, layout: PlaneLayout[], rgba: Uint8ClampedArray, rect: PixelRect, frame: ReadableFrame, format: string,
) {
  const planar = /^I(420|422|444)(A)?(?:P(10|12))?$/.exec(format);
  const interleaved = format === 'NV12';
  if (!planar && !interleaved) throw new Error(`Unsupported decoded pixel format: ${format}`);
  const [luma, cb, cr, alpha] = layout;
  const { width, height } = rect;
  const bits = Number(planar?.[3] ?? 8);
  const componentBytes = bits > 8 ? 2 : 1;
  const subsampleX = planar?.[1] === '444' ? 1 : 2;
  const subsampleY = interleaved || planar?.[1] === '420' ? 2 : 1;
  const packed = (offset: number) => bits === 8 ? bytes[offset] : bytes[offset] | bytes[offset + 1] << 8;
  const base = 2 ** (bits - 8);
  const maximum = 2 ** bits - 1;
  const { fullRange, matrix } = frame.colorSpace;
  const yOffset = fullRange ? 0 : 16 * base;
  const yScale = 255 / (fullRange ? maximum : 219 * base);
  const uvScale = 255 / (fullRange ? maximum : 224 * base);
  const center = 128 * base;
  const [kr, kb] = matrix === 'bt2020-ncl' ? [0.2627, 0.0593] :
    matrix === 'bt709' || !matrix && height >= 720 ? [0.2126, 0.0722] : [0.299, 0.114];
  const kg = 1 - kr - kb;
  const red = 2 * (1 - kr);
  const blue = 2 * (1 - kb);

  for (let y = 0; y < height; y++) {
    const uvRow = Math.floor(y / subsampleY);
    const yOffsetInBuffer = luma.offset + y * luma.stride;
    const cbOffset = cb.offset + uvRow * cb.stride;
    const crOffset = interleaved ? cbOffset + 1 : cr.offset + uvRow * cr.stride;
    for (let x = 0; x < width; x++) {
      const uvX = Math.floor(x / subsampleX) * (interleaved ? 2 : componentBytes);
      const light = (packed(yOffsetInBuffer + x * componentBytes) - yOffset) * yScale;
      const u = (packed(cbOffset + uvX) - center) * uvScale;
      const v = (packed(crOffset + uvX) - center) * uvScale;
      const target = 4 * (y * width + x);
      rgba[target] = light + red * v;
      rgba[target + 1] = light - (kb * blue * u + kr * red * v) / kg;
      rgba[target + 2] = light + blue * u;
      rgba[target + 3] = alpha ? packed(alpha.offset + y * alpha.stride + x * componentBytes) * 255 / maximum : 255;
    }
  }
}

async function copyBitmap(frame: VideoFrame, rgba: Uint8ClampedArray<ArrayBuffer>, rect: PixelRect, memory: (bytes: number) => void) {
  const bitmap = await createImageBitmap(frame, {
    imageOrientation: 'none', resizeWidth: rect.width, resizeHeight: rect.height, premultiplyAlpha: 'none',
  });
  try {
    const packed = new VideoFrame(bitmap, { timestamp: 0 });
    try {
      const format = packed.format;
      if (!format || !/^(?:RGB|BGR)[AX]$/.test(format)) throw new Error('The bitmap did not provide packed pixels.');
      memory(rgba.byteLength * 2);
      const layout = await packed.copyTo(rgba, { layout: [{ offset: 0, stride: rect.width * 4 }] });
      convertPacked(new Uint8Array(rgba.buffer), layout[0], rgba, rect, format);
    } finally {
      packed.close();
    }
  } finally {
    bitmap.close();
  }
}

export async function readFramePixels(frame: ReadableFrame, rect: PixelRect, memory: (bytes: number) => void) {
  const rgba = new Uint8ClampedArray(rect.width * rect.height * 4);
  try {
    const layout = await frame.copyTo(rgba, { rect, format: 'RGBA', layout: [{ offset: 0, stride: rect.width * 4 }] });
    if (layout.length === 1) return rgba;
  } catch {
    // This browser cannot convert the decoded frame directly.
  }

  if (typeof createImageBitmap === 'function' && typeof VideoFrame !== 'undefined' && frame instanceof VideoFrame) {
    try {
      // Use native bitmap conversion before a plane read. Some WebKit decoders
      // misread padded source strides when copying their decoded planes directly.
      await copyBitmap(frame, rgba, rect, memory);
      return rgba;
    } catch {
      // Engines without bitmap conversion can still expose their native planes.
    }
  }

  try {
    const format = frame.format;
    if (!format) throw new Error('The decoder returned an opaque frame.');
    const native = new Uint8Array(frame.allocationSize({ rect }));
    memory(native.byteLength + rgba.byteLength);
    const layout = await frame.copyTo(native, { rect });
    if (/^(?:RGB|BGR)[AX]$/.test(format)) convertPacked(native, layout[0], rgba, rect, format);
    else convertYuv(native, layout, rgba, rect, frame, format);
    return rgba;
  } catch (error) {
    throw new Error('This device cannot read the decoded frame pixels. Try another browser or export without a crop or resize.', { cause: error });
  }
}
