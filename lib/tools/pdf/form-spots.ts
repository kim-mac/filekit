import type { Box, textFonts } from './overlay';

// These rectangles use EmbedPDF's unrotated, crop-relative, top-left origin.
export interface FormSpot {
  kind: 'box' | 'line' | 'checkbox' | 'radio';
  box: Box;
}

export const flatFormSubject = 'FileKit flat form: ';

// hhea ascent / unitsPerEm from the bundled faces, as used by PDFium's
// zero-border text appearance. The visible top of a glyph varies by letter.
const ascent = { lato: 1974 / 2000, crimson: 972 / 1024, plex: 1025 / 1000 };
export function formTextBaselineOffset(font: typeof textFonts[number], size: number) {
  return ascent[font] * size;
}

export function formTextPlacement({ box, kind }: FormSpot) {
  const fontSize = kind === 'line' ? 11 : Math.max(5, Math.min(11, Math.floor(box.height - 4)));
  return {
    x: box.x + 3,
    baseline: kind === 'line' ? box.y : box.y + box.height / 2 + fontSize * .27,
    width: Math.max(8, box.width - 6),
    fontSize,
  };
}
