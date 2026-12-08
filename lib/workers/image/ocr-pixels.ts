import { editGeometry, fullBounds, fullGeometry, orientBounds, type Orientation } from '../../tools/image/geometry';
import { renderGeometry, resizeRaster } from './pixels';

export function prepareOcrPixels(source: ImageData, orientation: Orientation, area = fullBounds, mobile = false) {
  const normalized = fullGeometry(source, orientation);
  const geometry = editGeometry(normalized, area, 1);
  const input = renderGeometry(source, geometry, 'orient');
  const { width, height } = input;
  // Bound the inference buffer on long screenshots as well as large photos.
  const scale = Math.min(3, Math.max(1, 1000 / width), Math.sqrt((mobile ? 4e6 : 16e6) / (width * height)),
    (mobile ? 4096 : 8192) / Math.max(width, height));
  const size = { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
  const raster = scale < 1 ? resizeRaster(input, size) : input;
  const gray = new ImageData(raster.width, raster.height);
  for (let i = 0; i < raster.data.length; i += 4) {
    const opacity = raster.data[i + 3] / 255;
    const luminance = .2126 * raster.data[i] + .7152 * raster.data[i + 1] + .0722 * raster.data[i + 2];
    gray.data[i] = gray.data[i + 1] = gray.data[i + 2] = luminance * opacity + 255 * (1 - opacity);
    gray.data[i + 3] = 255;
  }
  const frame = resizeRaster(gray, size);
  // Use the actual rounded pixel bounds so line overlays match the preview.
  const { left, top, right, bottom } = geometry.bounds;
  const bounds = orientBounds({
    left: left / source.width, right: right / source.width,
    top: top / source.height, bottom: bottom / source.height,
  }, orientation);
  return { frame, bounds };
}
