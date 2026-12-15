export function isSvg(file: File) {
  return file.type === 'image/svg+xml' || /\.svg$/i.test(file.name);
}

export async function rasterizeSvg(file: File): Promise<ImageData> {
  const failure = new Error("This SVG couldn't be read.");
  // Inspect dimensions in an isolated XML document. Only an image decoder renders the file.
  const root = new DOMParser().parseFromString(await file.text(), 'image/svg+xml').documentElement;
  if (!(root instanceof SVGSVGElement) || root.querySelector('parsererror')) throw failure;
  const length = (size: SVGLength) => size.unitType === SVGLength.SVG_LENGTHTYPE_PERCENTAGE ? 0 : Math.max(0, size.value);
  const w = length(root.width.baseVal), h = length(root.height.baseVal);
  const box = root.viewBox.baseVal;
  const ratio = box.width > 0 && box.height > 0 ? box.width / box.height : 0;
  const width = Math.max(1, Math.round(w || (ratio ? (h ? h * ratio : box.width) : h || 1024)));
  const height = Math.max(1, Math.round(h || (ratio ? (w ? w / ratio : box.height) : w || 1024)));
  if (width * height > 64_000_000) throw new Error('This SVG exceeds 64 MP. Reduce its dimensions and try again.');
  root.setAttribute('width', String(width));
  root.setAttribute('height', String(height));
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(root)], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = width;
    // Read in strips on large drawings to stay below Safari's canvas area limit.
    canvas.height = Math.min(height, Math.floor(16_000_000 / width));
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context || !canvas.height) throw failure;
    if (canvas.height === height) {
      context.drawImage(image, 0, 0);
      return context.getImageData(0, 0, width, height);
    }
    const frame = new ImageData(width, height);
    for (let y = 0; y < height; y += canvas.height) {
      context.clearRect(0, 0, width, canvas.height);
      context.drawImage(image, 0, -y);
      const strip = context.getImageData(0, 0, width, Math.min(canvas.height, height - y));
      frame.data.set(strip.data, y * width * 4);
    }
    return frame;
  } catch {
    throw failure;
  } finally {
    URL.revokeObjectURL(url);
  }
}
