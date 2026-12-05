import { createBlobZip } from '../blob-zip';
import { documentOptions, isDocumentOperation } from '../../tools/pdf/document-operations';
import { imagePage, pdfPages, replayPages, type PageRef } from '../../tools/pdf/pages';
import { mapImageMask, type PageSize } from '../../tools/pdf/layout';
import { hasRedactions, isAppliedRedaction, type Box, type Overlay } from '../../tools/pdf/overlay';
import type { PdfRenderer } from './render';
import type { ExportRequest, ExportResult, PdfSourceSizes, PdfZipResult, ProcessPdf, ReportPdfProgress } from './types';

export function estimatePdfBytes(pages: readonly PageRef[], sources: PdfSourceSizes) {
  let bytes = 700;
  const counted = new Set<string>();
  for (const page of pages) {
    bytes += 96 + (page.objects?.length ?? 0) * 256 + (page.stamps?.length ?? 0) * 256;
    if (page.kind === 'blank') continue;
    const key = page.kind === 'pdf' ? `${page.source}:${page.index}` : page.source;
    if (counted.has(key)) continue;
    counted.add(key);
    const source = sources[page.source];
    if (source) bytes += source.size / source.pages;
  }
  return Math.round(bytes);
}

export async function exportPdfZip(requests: readonly ExportRequest[], report: ReportPdfProgress,
  renderer: () => Promise<PdfRenderer>, processPdf?: ProcessPdf): Promise<PdfZipResult> {
  const zip = createBlobZip();
  const names = new Set<string>();
  const files: PdfZipResult['files'] = [];
  const failures: string[] = [];
  let limited = false;
  let size = 22;
  const totalSteps = requests.length + 1;
  for (const [index, request] of requests.entries()) {
    try {
      const result = await exportPdf(request, update => report({
        ...update, message: `File ${index + 1} of ${requests.length} · ${update.message}`,
        step: index + 1, totalSteps,
      }), renderer, processPdf);
      let name = result.name;
      for (let suffix = 2; names.has(name.toLowerCase()); suffix++) name = `${request.baseName} (${suffix}).pdf`;
      const overhead = 92 + new TextEncoder().encode(name).length * 2;
      if (size + result.blob.size + overhead > 0xffffffff || files.length >= 0xffff) {
        throw new Error('This file would exceed the ZIP size limit. Export it individually.');
      }
      await zip.add(name, result.blob);
      size += result.blob.size + overhead;
      names.add(name.toLowerCase());
      files.push({ index, bytes: result.blob.size });
      limited ||= Boolean(result.limited);
    } catch (error) {
      failures.push(`${request.baseName} · ${error instanceof Error ? error.message : 'Could not export this file.'}`);
    }
  }
  if (!files.length) throw new Error(failures[0] ?? 'There are no files to export.');
  report({ message: 'Writing ZIP', step: totalSteps, totalSteps });
  return { blob: zip.finish(), name: 'filekit-pdfs.zip', files, failures, limited };
}

export async function exportPdf(request: ExportRequest, report: ReportPdfProgress, renderer: () => Promise<PdfRenderer>,
  processPdf?: ProcessPdf): Promise<ExportResult> {
  const { raster, baseName, primary, sources, strip } = request;
  const saved = documentOptions(request.commands);
  const { compression = saved.compression, security } = request;
  const { metadata, protectedPdf } = saved;
  const replayed = replayPages(request.initial, request.commands);
  if (protectedPdf) {
    if (raster || request.archive || request.groups.length !== 1 || request.groups[0].length !== replayed.length ||
      request.groups[0].some((index, position) => index !== position)) {
      throw new Error('Unlock this PDF before exporting selected pages.');
    }
    if (security?.kind === 'unlock') {
      report({ message: 'Checking password and removing encryption', step: 1, totalSteps: 2 });
      const { decryptPdf } = await import('./unlock');
      const blob = await decryptPdf(protectedPdf, security.password);
      report({ message: 'Preparing unlocked download', step: 2, totalSteps: 2 });
      return { blob, name: `${baseName}.pdf` };
    }
    report({ message: 'Preparing protected download', step: 1, totalSteps: 1 });
    return { blob: protectedPdf, name: `${baseName}.pdf` };
  }
  if (security?.kind === 'unlock') throw new Error('This PDF already opens without a password.');
  const selected = new Set(request.groups.flat());
  const pages = await protectCopies(replayed, selected, async source =>
    (await renderer()).size(imagePage(source), sources[source], request.mobile ?? false));
  const groups = request.groups.map(indices => {
    const seen = new Set<number>();
    return indices.map((index, occurrence) => {
      const page = pages[index];
      const duplicate = seen.has(index);
      seen.add(index);
      return duplicate ? { ...page, id: `repeat:${occurrence}:${page.id}` } : page;
    });
  });
  const zip = groups.length > 1 || request.archive ? createBlobZip() : undefined;
  const original = request.originalPdf && request.commands.every(isDocumentOperation) && groups.length === 1 && !raster && !strip && !request.flattenFields &&
    !request.editableHighlights && metadata === undefined && request.groups[0].length === pages.length &&
    request.groups[0].every((index, position) => index === position) ? request.originalPdf : undefined;
  const extension = raster ? (raster.format === 'jpeg' ? 'jpg' : raster.format) : 'pdf';
  let limited = false;
  let offset = 0;
  if (groups.some(group => group.some(page => page.objects?.some(object => object.kind === 'redaction' && !object.applied)))) {
    throw new Error('Apply or remove the marked redactions before exporting.');
  }
  const needsProcessing = (group: readonly PageRef[]) =>
    Boolean(processPdf && group.some(page => page.kind === 'pdf' && page.lineage !== undefined));
  const compressionSteps = compression && !raster ? 3 : 0;
  const protectionSteps = security?.kind === 'protect' ? 2 : 0;
  const writeSteps = groups.map(group => raster || original ? 1
    : group.length + new Set(group.flatMap(page => page.kind === 'pdf' ? [page.source] : [])).size + 1 +
      Number(group.some(page => hasRedactions(page.objects))) + Number(needsProcessing(group)));
  const steps = writeSteps.map(count => count + compressionSteps + protectionSteps);
  const totalSteps = steps.reduce((sum, step) => sum + step, zip ? 1 : 0);
  const rasterizer = raster ? await renderer() : undefined;
  const writer = !raster && !original || groups.some(group => group.some(page => page.objects?.length || page.fields || page.stamps?.length))
    ? await import('./write') : undefined;
  const load = groups.length > 1 && !raster ? writer?.reusePdfSources(sources) : undefined;
  for (const [index, group] of groups.entries()) {
    let blob: Blob;
    let compressionResult: ExportResult['compression'];
    if (raster && rasterizer) {
      report({ message: `Rendering page ${raster.pageNumbers[index]}`, step: index + 1, totalSteps });
      let page = group[0];
      let source = page.kind === 'blank' ? undefined : sources[page.source];
      const masks = page.objects?.filter(isAppliedRedaction).map(object => object.box);
      let temporaryId: string | undefined;
      if (page.objects?.length || page.fields || page.stamps?.length) {
        const bytes = await writer!.writePdf(sources, [page], page.kind === 'pdf' ? page.source : undefined, true, undefined, undefined,
          { flattenFields: true, rasterSource: true });
        source = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
        temporaryId = crypto.randomUUID();
        page = pdfPages(temporaryId, 1)[0];
      }
      const result = await rasterizer.raster(page, source, raster, masks).finally(async () => {
        if (temporaryId) await rasterizer.discard(temporaryId);
      });
      blob = result.blob;
      limited ||= result.limited;
    } else if (original) {
      report({ message: 'Reading original PDF', step: offset + 1, totalSteps });
      blob = original;
    } else {
      const secure = group.some(page => hasRedactions(page.objects));
      const bytes = await writer!.writePdf(sources, group, primary, strip, update => {
        report({ ...update, step: offset + update.step, totalSteps });
      }, load, {
        editableHighlights: request.editableHighlights, flattenFields: request.flattenFields, metadata,
        redactedPage: secure ? async (source, masks) => {
          const render = await renderer();
          const ref = pdfPages(crypto.randomUUID(), 1)[0];
          const mobile = request.mobile ?? false;
          const size = await render.size(ref, source, mobile);
          const result = await render.raster(ref, source, { format: 'png', dpi: 150, mobile }, masks);
          limited ||= result.limited;
          await render.retain([]);
          return { blob: result.blob, size };
        } : undefined,
      });
      blob = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
      if (secure) {
        report({ message: 'Removing unused PDF resources', step: offset + writeSteps[index] - Number(needsProcessing(group)), totalSteps });
        const { removeUnusedResources } = await import('./unlock');
        blob = await removeUnusedResources(blob);
      }
      if (needsProcessing(group)) {
        report({ message: 'Flattening PDF annotations', step: offset + writeSteps[index], totalSteps });
        blob = await processPdf!(blob);
      }
    }
    if (compression && !raster) {
      const { compressPdf } = await import('./compress');
      const result = await compressPdf(blob, compression, update => {
        const stage = Math.max(1, Math.ceil(compressionSteps * update.step / update.totalSteps));
        report({ message: update.message, step: offset + writeSteps[index] + stage, totalSteps });
      });
      blob = result.blob;
      compressionResult = { before: result.before, after: result.after };
    }
    if (security?.kind === 'protect') {
      report({ message: 'Encrypting PDF with AES-256', step: offset + steps[index] - 1, totalSteps });
      const { protectPdf } = await import('./unlock');
      blob = await protectPdf(blob, security.password, security.permissions, undefined, compression?.linearize);
      report({ message: 'Preparing protected download', step: offset + steps[index], totalSteps });
    }
    offset += steps[index];
    const suffix = raster ? `-page-${raster.pageNumbers[index]}` : zip ? `-part-${index + 1}` : '';
    const name = `${baseName}${suffix}.${extension}`;
    if (!zip) return { blob, name, limited, compression: security ? undefined : compressionResult };
    await zip.add(name, blob);
  }
  if (!zip) throw new Error('Choose at least one page to export.');
  report({ message: 'Finishing ZIP', step: totalSteps, totalSteps });
  return { blob: zip.finish(), name: `${baseName}.zip`, limited };
}
async function protectCopies(pages: readonly PageRef[], selected: ReadonlySet<number>,
  imageSize: (source: string) => Promise<PageSize>): Promise<readonly PageRef[]> {
  const key = (page: PageRef) => page.kind === 'blank' ? undefined
    : JSON.stringify([page.kind, page.source, page.kind === 'pdf' ? page.index : null]);
  const marked = new Map<string, { page: PageRef; object: Extract<Overlay, { kind: 'redaction' }> }[]>();
  const sizes = new Map<string, Promise<PageSize>>();
  for (const page of pages) {
    const source = key(page);
    if (source === undefined || !hasRedactions(page.objects)) continue;
    const masks = marked.get(source) ?? [];
    for (const object of page.objects ?? []) {
      if (isAppliedRedaction(object)) masks.push({ page, object });
    }
    marked.set(source, masks);
  }
  if (!marked.size) return pages;
  return Promise.all(pages.map(async (page, index) => {
    const siblings = marked.get(key(page) ?? '');
    if (!siblings || !selected.has(index)) return page;
    const masks = new Map<string, Overlay>();
    for (const { page: original, object } of siblings) {
      let box: Box | undefined = object.box;
      if (page.kind === 'image' && original.kind === 'image' && JSON.stringify(page.layout) !== JSON.stringify(original.layout)) {
        let size = sizes.get(page.source);
        if (!size) {
          size = imageSize(page.source);
          sizes.set(page.source, size);
        }
        box = mapImageMask(box, await size, original.layout, page.layout);
      }
      if (box) masks.set(JSON.stringify(box), { ...object, box });
    }
    return { ...page, objects: [...page.objects?.filter(object => !isAppliedRedaction(object)) ?? [], ...masks.values()] };
  }));
}
