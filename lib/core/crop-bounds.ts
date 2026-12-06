import type { Bounds, Size } from '../tools/image/geometry';

export const cropHandles = {
  'top-left': [-1, -1], top: [0, -1], 'top-right': [1, -1], right: [1, 0],
  'bottom-right': [1, 1], bottom: [0, 1], 'bottom-left': [-1, 1], left: [-1, 0],
} as const;
export type CropHandle = keyof typeof cropHandles | 'move';

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function centeredCrop({ width, height }: Size, aspect: number): Bounds {
  const cropWidth = clamp(Math.round(aspect * height), 1, width);
  const cropHeight = clamp(Math.round(width / aspect), 1, height);
  const left = Math.floor((width - cropWidth) / 2);
  const top = Math.floor((height - cropHeight) / 2);
  return {
    left: left / width, top: top / height, right: (left + cropWidth) / width, bottom: (top + cropHeight) / height,
  };
}

export function adjustCropBounds(bounds: Bounds, handle: CropHandle, dx: number, dy: number, size: Size, aspect: number): Bounds {
  const { left, top, right, bottom } = bounds;
  if (handle === 'move') {
    const x = clamp(dx, -left, 1 - right);
    const y = clamp(dy, -top, 1 - bottom);
    return { left: left + x, right: right + x, top: top + y, bottom: bottom + y };
  }

  const [horizontal, vertical] = cropHandles[handle];
  const middleX = (left + right) / 2;
  const middleY = (top + bottom) / 2;
  const maxWidth = horizontal < 0 ? right : horizontal > 0 ? 1 - left : 2 * Math.min(middleX, 1 - middleX);
  const maxHeight = vertical < 0 ? bottom : vertical > 0 ? 1 - top : 2 * Math.min(middleY, 1 - middleY);
  let width = right - left + horizontal * dx;
  let height = bottom - top + vertical * dy;

  if (aspect) {
    const ratio = aspect * size.height / size.width;
    const desiredWidth = horizontal && (!vertical || Math.abs(dx) >= Math.abs(dy * ratio)) ? width : height * ratio;
    width = clamp(desiredWidth, Math.max(1 / size.width, ratio / size.height), Math.min(maxWidth, maxHeight * ratio));
    height = width / ratio;
  } else {
    width = clamp(width, 1 / size.width, maxWidth);
    height = clamp(height, 1 / size.height, maxHeight);
  }

  const nextLeft = horizontal < 0 ? right - width : horizontal > 0 ? left : middleX - width / 2;
  const nextTop = vertical < 0 ? bottom - height : vertical > 0 ? top : middleY - height / 2;
  return { left: Math.max(0, nextLeft), top: Math.max(0, nextTop), right: Math.min(1, nextLeft + width), bottom: Math.min(1, nextTop + height) };
}
