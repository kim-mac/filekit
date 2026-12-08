import type { OptionTipText } from '../../../components/ui/option-tip';

const transparencyFill = ['Fill transparent areas with', 'Replaces see-through parts with a solid color in JPG or BMP. Use white for a plain background, or match the color where you’ll place the image.'] as const;

export const imageOptionTips = {
  'image-to-text': {
    language: ['Language', 'Select each language used in the image. Choose only the languages you expect to see for the best results.'],
    area: ['Area', 'Use Whole image to read all visible text. Choose Select area to focus on one part of the image.'],
    layout: ['Text layout', 'Keep line breaks to match the image, or join lines into paragraphs for easier editing.'],
  },
  compress: {
    mode: ['Compression mode', 'Use a quality preset for a quick result or Target size when you have a file-size limit.'],
    preset: ['Quality preset', 'Balanced keeps the most detail. Choose Smaller or Smallest if you can trade some detail for a smaller file.'],
    target: ['Target size', 'Sets the maximum size for each image. If encoding alone cannot reach it, FileKit gradually reduces the dimensions.'],
    unit: ['Size unit', 'Use KB for small images or MB for larger photos. One MB equals 1,000 KB.'],
    format: ['Output format', 'Keep the original format for compatibility. WebP and AVIF are usually much smaller and support transparent areas.'],
    dimensions: ['Max dimensions', 'Fit each image inside a maximum width or height before compression. The image keeps its proportions and never enlarges.'],
    width: ['Maximum width', 'Limits the width in pixels. Leave it blank to constrain the height only.'],
    height: ['Maximum height', 'Limits the height in pixels. Leave it blank to constrain the width only.'],
    metadata: ['Keep metadata', 'Keeps details such as the camera, date, and location when the image stays in a compatible format without edits or resizing. Leave this off when sharing images privately.'],
    zoom: ['Comparison zoom', 'Fit shows the whole image. Use 100% to inspect individual pixels and scroll to see more of the image.'],
  },
  export: {
    format: ['Output format', 'Chooses the type of image file you save. Keep the original for everyday edits, use JPG for photos you want to share widely, or PNG when you need a transparent background.'],
    quality: ['Quality', 'Higher keeps more detail but makes the file bigger. Start at 85 for photos and lower it if you need a smaller file.'],
    metadata: ['Keep metadata', 'Keeps embedded metadata when the image and encoding settings are unchanged. Leave this off when sharing photos because metadata can include the location where you took them.'],
    fill: transparencyFill,
    sizes: ['Icon sizes', 'Saves several square sizes in one Windows icon file so the system can pick a good fit. Keep all sizes for general use, or select just the sizes your app asks for.'],
  },
  resize: {
    preset: ['Preset', 'Choose a size for a social post, profile picture, or HD image, or use Half size to keep the same proportions. Choose Custom for a specific size or upload limit.'],
    units: ['Units', 'Choose pixels to set an exact size, or percent to scale from the current image.'],
    width: ['Width', 'Sets how wide the image will be. With aspect ratio locked, the height changes with it.'],
    height: ['Height', 'Sets how tall the image will be. With aspect ratio locked, the width changes with it.'],
    lock: ['Lock aspect ratio', 'Keeps the image’s current proportions when you change either dimension. Turn it off to set width and height independently.'],
  },
  crop: {
    ratio: ['Crop ratio', 'Locks the shape of the crop box without setting its final size. Use Free for any shape, 1:1 for a square, 4:5 for a portrait post, 16:9 for a wide screen, or 9:16 for a phone story.'],
  },
  blur: {
    region: ['Region tool', 'Chooses how you mark the area to hide. Paint with the brush, fix the selection with the eraser, or use a rectangle or ellipse for a clean outline.'],
    brushSize: ['Brush size', 'Sets the width of the brush and eraser as a percentage of the image’s shorter side. Use a small brush near edges and a large one to cover broad areas faster.'],
    effect: ['Effect', 'Gaussian blur softens detail and Pixelate replaces it with square blocks. Use blur for a soft look or pixelation when you want the covered area to stand out.'],
    strength: ['Strength', 'Controls how much fine detail the blur softens. Increase it until the detail you want to hide is unreadable in the preview.'],
    blockSize: ['Block size', 'Controls the size of the squares in the pixelated area. Increase it until you can no longer read or recognize the detail you want to hide.'],
    invert: ['Invert selected regions', 'Applies the effect outside the regions you drew and keeps the inside clear. Turn it on to blur the surroundings while keeping a subject sharp.'],
  },
  'remove-background': {
    model: ['Model', 'Controls how the app finds the edges of the subject. Start with Auto, try Best quality for hair or fine edges, or choose Fast when speed matters.'],
    mode: ['Background after removal', 'Chooses what appears behind the subject. Use Transparent for layering elsewhere, Color for a clean backdrop, or Blur background to soften the surroundings.'],
    color: ['Background color', 'Fills the area behind the subject with a solid color. Start with white for product photos or match the color of your design.'],
    blurStrength: ['Background blur strength', 'Controls how soft the area behind the subject looks. Start at 50% and raise it to make busy backgrounds less distracting.'],
  },
  upscale: {
    scale: ['Scale', 'Doubles or quadruples both the width and the height. Start at 2×, or use 4× when you need a much larger result and can wait longer.'],
    mode: ['Image mode', 'Uses a different method to add detail when enlarging the image. Pick Photo for camera images or Graphics for logos, illustrations, screenshots, and text.'],
  },
} as const satisfies Record<string, Record<string, OptionTipText>>;
