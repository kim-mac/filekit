import { createPdfRuntime } from '@embedpdf/engine-runtime';

export interface PdfRasterRegion {
  width: number;
  height: number;
  x: number;
  y: number;
  pageWidth: number;
  pageHeight: number;
}

const renderAnnotations = 0x01;
const reverseByteOrder = 0x10;

export async function openPdfiumRaster(bytes: Uint8Array, options: Parameters<typeof createPdfRuntime>[0]) {
  const runtime = await createPdfRuntime({ ...options, prefer: 'wasm' });
  const { fn, mem } = runtime;
  try {
    fn.FPDF_InitLibrary();
    const data = mem.alloc(bytes.byteLength);
    mem.writeBytes(data, bytes);
    const document = fn.FPDF_LoadMemDocument64(data, bytes.byteLength, '');
    if (!document) throw new Error('Could not open the PDF for rendering.');
    return {
      render(index: number, region: PdfRasterRegion, quarterTurns = 0) {
        const { width, height, x, y, pageWidth, pageHeight } = region;
        const page = fn.FPDF_LoadPage(document, index);
        if (!page) throw new Error('Could not open this PDF page for rendering.');
        const bitmap = fn.FPDFBitmap_Create(width, height, 1);
        try {
          if (!bitmap) throw new Error('Could not allocate the PDF page bitmap.');
          fn.FPDFBitmap_FillRect(bitmap, 0, 0, width, height, 0xffffffff);
          fn.FPDF_RenderPageBitmap(bitmap, page, -x, -y, pageWidth, pageHeight, quarterTurns,
            renderAnnotations | reverseByteOrder);
          const stride = fn.FPDFBitmap_GetStride(bitmap);
          const buffer = mem.readBytes(fn.FPDFBitmap_GetBuffer(bitmap), stride * height);
          const pixels = new Uint8ClampedArray(width * height * 4);
          for (let y = 0; y < height; y++) {
            pixels.set(buffer.subarray(y * stride, y * stride + width * 4), y * width * 4);
          }
          return pixels;
        } finally {
          if (bitmap) fn.FPDFBitmap_Destroy(bitmap);
          fn.FPDF_ClosePage(page);
        }
      },
      async close() {
        fn.FPDF_CloseDocument(document);
        mem.free(data);
        await runtime.destroy();
      },
    };
  } catch (error) {
    await runtime.destroy();
    throw error;
  }
}
