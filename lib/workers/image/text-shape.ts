import fontkit, { type Font, type Glyph, type Path } from '@pdf-lib/fontkit';
import { loadStaticAsset } from '../../core/engine-loader.mjs';
import {
  clamp, maxTextLength, textLines, type TextShape, type TextShapeStyle,
} from '../../tools/image/text-options';
import { createTextFontLoader } from './text-fonts';

type VariableFont = Font & {
  variationAxes?: Record<string, { min: number; max: number }>;
  getVariation?: (axes: Record<string, number>) => Font;
};

export const loadTextFont = createTextFontLoader(async source => {
  if (source instanceof Blob) return source.arrayBuffer();
  return loadStaticAsset('text font', new URL(source, location.origin), undefined, {
    read: response => response.arrayBuffer(),
  });
}, bytes => {
  const font: VariableFont = fontkit.create(bytes);
  if (!font.unitsPerEm || !font.glyphForCodePoint) throw new Error('Unsupported font');
  font.glyphForCodePoint(65);
  return font;
});

type Outline = Path & {
  commands: readonly { command: string; args: number[] }[];
};

function outlineCommands(glyph: Glyph) {
  const path = glyph.path as Outline;
  if (path.commands.length) return path.commands;
  const layers = (glyph as Glyph & { layers?: readonly { glyph: Glyph }[] }).layers;
  return layers?.flatMap(({ glyph }) => (glyph.path as Outline).commands) ?? [];
}

const commands: Record<string, string> = { moveTo: 'M', lineTo: 'L', quadraticCurveTo: 'Q', bezierCurveTo: 'C', closePath: 'Z' };

export async function shapeText(style: TextShapeStyle): Promise<TextShape> {
  const loaded = await loadTextFont(style.font);
  const axis = loaded.font.variationAxes?.wght;
  let font = loaded.font;
  if (axis && loaded.font.getVariation) {
    try {
      const variation = loaded.font.getVariation({ wght: clamp(style.weight, axis.min, axis.max) });
      variation.glyphForCodePoint(65);
      font = variation;
    } catch {
      // Some wrapped fonts expose axes but can only be shaped at their default weight.
    }
  }
  const syntheticBold = style.weight === 700 && font === loaded.font;
  const em = font.unitsPerEm;
  const skew = style.italic ? .22 : 0;
  const raw = style.text.slice(0, maxTextLength);
  const text = style.uppercase ? raw.toUpperCase() : raw;
  const rows = text.replace(/\r\n?/g, '\n').replaceAll('\t', '    ').split('\n').map(line => {
    if (!line) return { width: 0, glyphs: [] };
    const shaped = font.layout(line, style.spacing ? { liga: false, clig: false } : undefined);
    let width = 0;
    const glyphs = shaped.glyphs.map((glyph, index) => {
      const position = shaped.positions[index];
      const result = { glyph, x: width + position.xOffset / em, y: position.yOffset / em };
      width += position.xAdvance / em + (index === shaped.glyphs.length - 1 ? 0 : style.spacing);
      return result;
    });
    return { width, glyphs };
  });
  const origins = textLines(rows.map(row => row.width), style.lineHeight, style.alignment);
  const ascent = font.ascent / em;
  const descent = font.descent / em;
  const baseline = (ascent + descent) / 2;
  const halfHeight = (rows.length - 1) * style.lineHeight / 2 + (ascent - descent) / 2;
  let top = -halfHeight;
  let bottom = halfHeight;
  let left = -Math.max(.65, ...rows.map(row => row.width)) / 2;
  let right = -left;
  const segments: string[] = [];
  for (const [index, row] of rows.entries()) {
    const origin = origins[index];
    for (const { glyph, x, y } of row.glyphs) {
      for (const { command, args } of outlineCommands(glyph)) {
        const points = [];
        for (let i = 0; i < args.length; i += 2) {
          const px = origin.x + x + (args[i] + args[i + 1] * skew) / em;
          const py = origin.y + baseline - y - args[i + 1] / em;
          left = Math.min(left, px);
          right = Math.max(right, px);
          top = Math.min(top, py);
          bottom = Math.max(bottom, py);
          points.push(Math.round(px * 10000) / 10000, Math.round(py * 10000) / 10000);
        }
        segments.push(commands[command] + points.join(' '));
      }
    }
  }
  if (!segments.length && text.trim()) throw new Error('This font cannot draw the layer text. Try another font.');
  return {
    path: segments.join(''), bounds: { x: left, y: top, width: right - left, height: bottom - top },
    syntheticBold, fallback: loaded.fallback,
  };
}
