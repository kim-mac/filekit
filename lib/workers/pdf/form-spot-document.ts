import { createPdfRuntime } from '@embedpdf/engine-runtime';
import type { FormSpot } from '../../tools/pdf/form-spots';
import type { Point } from '../../tools/pdf/overlay';
import { addPath, detectFormSpots, type SpotGeometry } from './form-spot-detection';

type Runtime = Awaited<ReturnType<typeof createPdfRuntime>>;
type Ptr = ReturnType<Runtime['mem']['alloc']>;
type Matrix = [number, number, number, number, number, number];
const identity: Matrix = [1, 0, 0, 1, 0, 0];
const PATH = 2, IMAGE = 3, FORM = 5;
const BEZIER = 1, MOVE = 2;

function transform([a, b, c, d, e, f]: Matrix, x: number, y: number) {
  return { x: a * x + c * y + e, y: b * x + d * y + f };
}

function compose(parent: Matrix, [a, b, c, d, e, f]: Matrix): Matrix {
  const [p, q, r, s] = parent;
  const shift = transform(parent, e, f);
  return [p * a + r * b, q * a + s * b, p * c + r * d, q * c + s * d, shift.x, shift.y];
}

export async function openFormSpotDocument(bytes: Uint8Array, options: Parameters<typeof createPdfRuntime>[0]) {
  const runtime = await createPdfRuntime({ ...options, prefer: 'wasm' });
  try {
    runtime.fn.FPDF_InitLibrary();
    const document = readFormSpotDocument(runtime, bytes);
    return { spots: document.spots, close() { document.close(); void runtime.destroy(); } };
  } catch (error) {
    void runtime.destroy();
    throw error;
  }
}

function readFormSpotDocument({ fn, mem }: Runtime, bytes: Uint8Array) {
  const data = mem.alloc(bytes.byteLength);
  mem.writeBytes(data, bytes);
  const document = fn.FPDF_LoadMemDocument64(data, bytes.byteLength, '');
  if (!document) {
    mem.free(data);
    throw new Error('Could not read form geometry.');
  }

  function spots(index: number): FormSpot[] {
    const page = fn.FPDF_LoadPage(document, index);
    if (!page) return [];
    const scratch = mem.alloc(64);
    const at = (offset: number) => (scratch + BigInt(offset)) as Ptr;
    const float = (offset: number) => Number(mem.peek(scratch, 'f32', offset));
    const double = (offset: number) => Number(mem.peek(scratch, 'f64', offset));
    try {
      // PDFium gives path and text positions in unrotated user space. Rasterize
      // the isolated analysis page in the same frame, regardless of /Rotate.
      fn.FPDFPage_SetRotation(page, 0);
      if (!fn.FPDF_GetPageBoundingBox(page, scratch)) return [];
      const left = float(0), top = float(4);
      const pageWidth = fn.FPDF_GetPageWidthF(page), pageHeight = fn.FPDF_GetPageHeightF(page);
      if (pageWidth < 30 || pageHeight < 30) return [];
      const geometry: SpotGeometry = { horizontal: [], vertical: [], toggles: [], underscores: [], text: [] };
      let hasImage = false;
      let objects = 0;
      const visit = (count: number, getObject: (index: number) => Ptr, parent: Matrix, depth = 0) => {
        if (depth > 12) return;
        for (let i = 0; i < count && objects < 16_000; i++, objects++) {
          const object = getObject(i);
          const kind = fn.FPDFPageObj_GetType(object);
          if (kind === IMAGE) hasImage = true;
          if (kind !== PATH && kind !== FORM || !fn.FPDFPageObj_GetMatrix(object, scratch)) continue;
          const matrix = compose(parent, [float(0), float(4), float(8), float(12), float(16), float(20)]);
          if (kind === FORM) {
            visit(fn.FPDFFormObj_CountObjects(object), index => fn.FPDFFormObj_GetObject(object, index), matrix, depth + 1);
            continue;
          }
          const segments = fn.FPDFPath_CountSegments(object);
          if (segments < 2 || segments > 256) continue;
          const lightFill = fn.FPDFPath_GetDrawMode(object, scratch, at(4)) &&
            mem.peek(scratch, 'i32', 0) !== 0 && mem.peek(scratch, 'i32', 4) === 0 &&
            fn.FPDFPageObj_GetFillColor(object, scratch, at(4), at(8), at(12)) &&
            [0, 4, 8].every(offset => mem.peek(scratch, 'i32', offset) > 230);
          let points: Point[] = [], curves = 0, closed = false;
          const flush = () => {
            if (points.length >= 2) addPath(geometry, points, curves, closed, lightFill);
            points = []; curves = 0; closed = false;
          };
          for (let j = 0; j < segments; j++) {
            const segment = fn.FPDFPath_GetPathSegment(object, j);
            const type = fn.FPDFPathSegment_GetType(segment);
            if (type === MOVE) flush();
            if (!fn.FPDFPathSegment_GetPoint(segment, scratch, at(4))) continue;
            const point = transform(matrix, float(0), float(4));
            points.push({ x: point.x - left, y: top - point.y });
            if (type === BEZIER) curves++;
            closed ||= fn.FPDFPathSegment_GetClose(segment);
          }
          flush();
        }
      };
      visit(fn.FPDFPage_CountObjects(page), index => fn.FPDFPage_GetObject(page, index), identity);
      if (objects >= 16_000 || geometry.horizontal.length > 1400 || geometry.vertical.length > 2000) return [];
      if (!hasImage && !geometry.horizontal.length && !geometry.toggles.length &&
        !fn.FPDFPage_CountObjects(page)) return [];

      const text = fn.FPDFText_LoadPage(page);
      if (text) {
        try {
          const count = Math.min(12_000, fn.FPDFText_CountChars(text));
          for (let i = 0; i < count; i++) {
            const char = fn.FPDFText_GetUnicode(text, i);
            if (char <= 32 || !fn.FPDFText_GetCharBox(text, i, scratch, at(8), at(16), at(24))) continue;
            const x = double(0) - left, right = double(8) - left, y = top - double(24), bottom = top - double(16);
            const bounds = { x, y, width: right - x, height: bottom - y };
            if (char === 95) geometry.underscores.push({ fixed: (y + bottom) / 2, start: x, end: right });
            else if (char === 0x2610 || char === 0x25a1 || char === 0x25fb) geometry.toggles.push({ kind: 'checkbox', box: bounds });
            else if (char === 0x25cb || char === 0x25ef) geometry.toggles.push({ kind: 'radio', box: bounds });
            else if (right > x && bottom > y) geometry.text.push(bounds);
          }
        } finally {
          fn.FPDFText_ClosePage(text);
        }
      }
      const scanned = hasImage && !geometry.horizontal.length && !geometry.toggles.length;
      if (!scanned && !geometry.horizontal.length && !geometry.toggles.length && !geometry.underscores.length) return [];
      const scale = Math.min(2, 1600 / Math.max(pageWidth, pageHeight));
      const width = Math.ceil(pageWidth * scale), height = Math.ceil(pageHeight * scale);
      const bitmap = fn.FPDFBitmap_Create(width, height, 0);
      if (!bitmap) return [];
      try {
        fn.FPDFBitmap_FillRect(bitmap, 0, 0, width, height, 0xffffffff);
        fn.FPDF_RenderPageBitmap(bitmap, page, 0, 0, width, height, 0, 0);
        const stride = fn.FPDFBitmap_GetStride(bitmap);
        const buffer = mem.readBytes(fn.FPDFBitmap_GetBuffer(bitmap), stride * height);
        const pixels = new Uint8Array(width * height);
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) {
            const i = y * stride + x * 4;
            pixels[y * width + x] = buffer[i] + buffer[i + 1] + buffer[i + 2] < 615 ? 1 : 0;
          }
        }
        return detectFormSpots(geometry, { width, height, pixels }, scale, scanned);
      } finally {
        fn.FPDFBitmap_Destroy(bitmap);
      }
    } finally {
      mem.free(scratch);
      fn.FPDF_ClosePage(page);
    }
  }

  return {
    spots,
    close() {
      fn.FPDF_CloseDocument(document);
      mem.free(data);
    },
  };
}
