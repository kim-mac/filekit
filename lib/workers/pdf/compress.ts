import { unzlibSync } from 'fflate';
import {
  arrayAsString, decodePDFRawStream, JpegEmbedder, PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream, PDFRef,
  type PDFContext, type PDFObject,
} from 'pdf-lib';
import type { CompressionOptions } from '../../tools/pdf/compression';
import { resizePreview } from '../image/pixels';
import type { ReportPdfProgress } from './types';

const name = PDFName.of;
const number = (value: PDFObject | undefined) => value instanceof PDFNumber ? value.asNumber() : undefined;
const dict = (value: PDFObject | undefined) => value instanceof PDFDict ? value : undefined;
const imageName = name('Image');
const formName = name('Form');
const isStream = (value: PDFObject | undefined, subtype: PDFName): value is PDFRawStream =>
  value instanceof PDFRawStream && value.dict.lookup(name('Subtype')) === subtype;

type Matrix = readonly [number, number, number, number];
type Draw = { operator: 'q' | 'Q' } | { operator: 'cm'; matrix: Matrix } | { operator: 'Do'; resource: PDFName };
const identity: Matrix = [1, 0, 0, 1];

function multiply([a, b, c, d]: Matrix, [e, f, g, h]: Matrix): Matrix {
  return [a * e + c * f, b * e + d * f, a * g + c * h, b * g + d * h];
}

function unknownDrawing(): never {
  throw new Error('Image placements could not be determined.');
}

function skipString(source: string, start: number) {
  let depth = 1;
  for (let i = start + 1; i < source.length; i++) {
    if (source[i] === '\\') i++;
    else if (source[i] === '(') depth++;
    else if (source[i] === ')' && --depth === 0) return i + 1;
  }
  return unknownDrawing();
}

function drawings(streams: readonly PDFRawStream[]): Draw[] {
  // Keep strings, comments, arrays, and marked-content dictionaries opaque.
  const source = streams.map(stream => arrayAsString(decodePDFRawStream(stream).decode())).join('\n');
  const tokens = /[\0\t\n\f\r ]+|%[^\r\n]*|\(|<<|>>|<[^>]*>|\[|\]|\/[^\0\t\n\f\r ()<>\[\]{}/%]*|[^\0\t\n\f\r ()<>\[\]{}/%]+/gy;
  const operations: Draw[] = [];
  const collections: string[] = [];
  const operands: (number | PDFName | null)[] = [];
  while (tokens.lastIndex < source.length) {
    const match = tokens.exec(source);
    if (!match) return unknownDrawing();
    const [token] = match;
    const lead = token[0];
    if (lead === '%' || /[\0\t\n\f\r ]/.test(lead)) continue;
    if (token === '(') tokens.lastIndex = skipString(source, match.index);
    if (token === '<<' || token === '[') {
      if (!collections.length) operands.push(null);
      collections.push(token === '<<' ? '>>' : ']');
      continue;
    }
    if (token === '>>' || token === ']') {
      if (collections.pop() !== token) return unknownDrawing();
      continue;
    }
    if (collections.length) continue;
    if (lead === '/') operands.push(name(token.slice(1).replace(/#[0-9a-f]{2}/gi, hex => hex.toUpperCase())));
    else if (/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(token)) operands.push(Number(token));
    else if (lead === '<' || token === '(' || token === 'true' || token === 'false' || token === 'null') operands.push(null);
    else {
      switch (token) {
        case 'BI': return unknownDrawing();
        case 'q': case 'Q': operations.push({ operator: token }); break;
        case 'cm': {
          if (operands.length !== 6 || !operands.every((operand): operand is number => typeof operand === 'number' && Number.isFinite(operand))) {
            return unknownDrawing();
          }
          const [a, b, c, d] = operands;
          operations.push({ operator: token, matrix: [a, b, c, d] });
          break;
        }
        case 'Do': {
          if (operands.length !== 1 || !(operands[0] instanceof PDFName)) return unknownDrawing();
          operations.push({ operator: token, resource: operands[0] });
        }
      }
      operands.length = 0;
    }
  }
  if (collections.length) return unknownDrawing();
  return operations;
}

function forEachLink(context: PDFContext, onLink: (owner: PDFDict | PDFArray, key: PDFName | number, value: PDFObject) => void) {
  const visited = new Set<PDFObject>();
  const pending = Object.values(context.trailerInfo);
  while (pending.length) {
    const value = context.lookup(pending.pop());
    if (!value || visited.has(value)) continue;
    visited.add(value);
    if (value instanceof PDFRawStream) pending.push(value.dict);
    if (value instanceof PDFDict) {
      for (const [key, child] of value.entries()) {
        onLink(value, key, child);
        pending.push(child);
      }
    }
    if (value instanceof PDFArray) {
      value.asArray().forEach((child, index) => {
        onLink(value, index, child);
        pending.push(child);
      });
    }
  }
}

interface Placement { widthPt: number; heightPt: number }

function imagePlacements(pdf: PDFDocument) {
  const { context } = pdf;
  const placements = new Map<PDFRawStream, Placement>();
  const drawingOwners = new Set<PDFDict>();
  const resourceDictionaries = new Set<PDFDict>();
  const xobjects = new Set<PDFDict>();
  const formOperations = new Map<PDFRawStream, Draw[]>();
  const activeForms = new Set<PDFRawStream>();
  let drawingCount = 0;

  function operationsFor(form: PDFRawStream) {
    let operations = formOperations.get(form);
    if (!operations) {
      operations = drawings([form]);
      formOperations.set(form, operations);
    }
    return operations;
  }

  function scan(operations: readonly Draw[], resources: PDFDict | undefined, matrix: Matrix) {
    const stack: Matrix[] = [];
    const map = dict(resources?.lookup(name('XObject')));
    if (resources) resourceDictionaries.add(resources);
    if (map) xobjects.add(map);
    for (const op of operations) {
      switch (op.operator) {
        case 'q': stack.push(matrix); break;
        case 'Q': matrix = stack.pop() ?? unknownDrawing(); break;
        case 'cm': matrix = multiply(matrix, op.matrix); break;
        case 'Do': {
          if (++drawingCount > 1_000_000) return unknownDrawing();
          const object = map?.lookup(op.resource);
          if (isStream(object, imageName)) {
            const previous = placements.get(object);
            placements.set(object, {
              widthPt: Math.max(previous?.widthPt ?? 0, Math.hypot(matrix[0], matrix[1])),
              heightPt: Math.max(previous?.heightPt ?? 0, Math.hypot(matrix[2], matrix[3])),
            });
          } else if (isStream(object, formName)) {
            if (activeForms.size >= 32 || activeForms.has(object)) return unknownDrawing();
            drawingOwners.add(object.dict);
            const transform = object.dict.lookup(name('Matrix'));
            let formMatrix = identity;
            if (transform) {
              if (!(transform instanceof PDFArray) || transform.size() !== 6) return unknownDrawing();
              const entries = transform.asArray().map(entry => number(context.lookup(entry)));
              if (!entries.every(entry => entry !== undefined && Number.isFinite(entry))) return unknownDrawing();
              const [a, b, c, d] = entries;
              formMatrix = [a!, b!, c!, d!];
            }
            const formResources = dict(object.dict.lookup(name('Resources')));
            activeForms.add(object);
            scan(operationsFor(object), formResources ?? resources, multiply(matrix, formMatrix));
            activeForms.delete(object);
          }
        }
      }
    }
  }

  try {
    for (const page of pdf.getPages()) {
      const owners = new Set<PDFDict>();
      let owner: PDFDict | undefined = page.node;
      while (owner && !owners.has(owner)) {
        drawingOwners.add(owner);
        owners.add(owner);
        if (owner.has(name('Resources'))) break;
        owner = dict(owner.lookup(name('Parent')));
      }
      const resources = dict(owner?.lookup(name('Resources')));
      const contents = page.node.Contents();
      const streams = contents instanceof PDFArray ? contents.asArray().map(entry => context.lookup(entry)) : contents ? [contents] : [];
      if (!streams.every(stream => stream instanceof PDFRawStream)) return new Map<PDFRawStream, Placement>();
      const unit = number(page.node.lookup(name('UserUnit'))) ?? 1;
      scan(drawings(streams), resources, [unit, 0, 0, unit]);
    }
    if (!placements.size) return placements;

    // A resource might also be used by an annotation, mask, pattern, or Type 3 font.
    // Keep those references at their original resolution when their draw size is unknown.
    const blocked = new Set<PDFObject>();
    function block(object: PDFObject | undefined) {
      if (!object || blocked.has(object)) return;
      blocked.add(object);
      if (isStream(object, imageName)) placements.delete(object);
      else if (isStream(object, formName)) {
        const resources = dict(object.dict.lookup(name('Resources')));
        if (resources) block(resources);
        else if (operationsFor(object).some(op => op.operator === 'Do')) unknownDrawing();
      } else if (object instanceof PDFDict) {
        if (resourceDictionaries.has(object)) block(object.lookup(name('XObject')));
        else for (const [, child] of object.entries()) block(context.lookup(child));
      }
    }

    forEachLink(context, (owner, key, value) => {
      const target = context.lookup(value);
      if (target instanceof PDFDict) {
        if (resourceDictionaries.has(target) && !(key === name('Resources') && drawingOwners.has(owner as PDFDict))) block(target);
        if (xobjects.has(target) && !(key === name('XObject') && resourceDictionaries.has(owner as PDFDict))) block(target);
      } else if (!xobjects.has(owner as PDFDict)) {
        if (isStream(target, imageName) || isStream(target, formName)) block(target);
      }
    });
    return placements;
  } catch {
    return new Map<PDFRawStream, Placement>();
  }
}

const imageKeys = new Set(['Type', 'Subtype', 'Width', 'Height', 'BitsPerComponent', 'ColorSpace', 'Filter', 'Length', 'Interpolate', 'Intent', 'Metadata', 'DecodeParms']);

function maxPixels() {
  const device = globalThis.navigator as (Navigator & { deviceMemory?: number }) | undefined;
  return /Android|iPhone|iPad|Mobile/i.test(device?.userAgent ?? '') || (device?.deviceMemory ?? Infinity) <= 4
    ? 16_000_000 : 64_000_000;
}

function imagePredictor(image: PDFRawStream, flate: boolean, width: number, channels: number) {
  const params = image.dict.lookup(name('DecodeParms'));
  if (!params) return 1;
  if (!flate || !(params instanceof PDFDict)) return undefined;
  const predictor = number(params.lookup(name('Predictor'))) ?? 1;
  if (predictor === 1) return predictor;
  const png = Number.isInteger(predictor) && predictor >= 10 && predictor <= 15;
  if (!png && predictor !== 2) return undefined;
  if ((number(params.lookup(name('Columns'))) ?? 1) !== width ||
    (number(params.lookup(name('Colors'))) ?? 1) !== channels ||
    (number(params.lookup(name('BitsPerComponent'))) ?? 8) !== 8) return undefined;
  return predictor;
}

function candidates(pdf: PDFDocument, { dpi }: CompressionOptions) {
  const images = pdf.context.enumerateIndirectObjects().filter((entry): entry is [PDFRef, PDFRawStream] =>
    isStream(entry[1], imageName));
  if (!images.length) return [];
  const placements = imagePlacements(pdf);
  const limit = maxPixels();
  return images.flatMap(([ref, image]) => {
    if (!image.dict.keys().every(key => imageKeys.has(key.decodeText()))) return [];
    const placement = placements.get(image);
    if (!placement) return [];
    const width = number(image.dict.lookup(name('Width'))) ?? 0;
    const height = number(image.dict.lookup(name('Height'))) ?? 0;
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width * height > limit) return [];
    if (number(image.dict.lookup(name('BitsPerComponent'))) !== 8) return [];
    const color = image.dict.lookup(name('ColorSpace'));
    const gray = color === name('DeviceGray');
    if (!gray && color !== name('DeviceRGB')) return [];
    const filter = image.dict.lookup(name('Filter'));
    const jpeg = filter === name('DCTDecode');
    const flate = filter === name('FlateDecode');
    if (filter && !jpeg && !flate) return [];
    const predictor = imagePredictor(image, flate, width, gray ? 1 : 3);
    if (predictor === undefined) return [];
    const scale = Math.min(1, Math.max(placement.widthPt * dpi / (72 * width), placement.heightPt * dpi / (72 * height)));
    if (!(scale > 0)) return [];
    const edge = Math.min(Math.max(width, height), Math.ceil(Math.max(width, height) * scale - 1e-8));
    return [{ ref, image, jpeg, flate, predictor, gray, width, height, edge }];
  });
}

type Candidate = ReturnType<typeof candidates>[number];

function prediction(filter: number, left: number, up: number, upperLeft: number) {
  if (filter === 1) return left;
  if (filter === 2) return up;
  if (filter === 3) return (left + up) >>> 1;
  if (filter === 4) {
    const leftDistance = Math.abs(up - upperLeft);
    const upDistance = Math.abs(left - upperLeft);
    const cornerDistance = Math.abs(left + up - 2 * upperLeft);
    if (leftDistance <= upDistance && leftDistance <= cornerDistance) return left;
    return upDistance <= cornerDistance ? up : upperLeft;
  }
  return 0;
}

function decodeSamples({ image, flate, predictor, width, height }: Candidate, channels: number) {
  const filtered = predictor >= 10;
  const rowSize = width * channels + Number(filtered);
  const byteLength = height * rowSize;
  const bytes = flate ? unzlibSync(image.contents, { out: new Uint8Array(byteLength + 1) }) : image.contents;
  if (bytes.length !== byteLength) return undefined;
  if (predictor === 1) return bytes;
  for (let row = 0; row < bytes.length; row += rowSize) {
    const filter = filtered ? bytes[row] : 1;
    if (filter > 4) return undefined;
    const start = row + Number(filtered);
    for (let i = start; i < row + rowSize; i++) {
      const hasLeft = i - start >= channels;
      const left = hasLeft ? bytes[i - channels] : 0;
      const up = row > 0 ? bytes[i - rowSize] : 0;
      const upperLeft = row > 0 && hasLeft ? bytes[i - rowSize - channels] : 0;
      bytes[i] += prediction(filter, left, up, upperLeft);
    }
  }
  return bytes;
}

async function pixels(candidate: Candidate) {
  const { image, jpeg, gray, predictor, width, height } = candidate;
  if (jpeg) {
    const header = await JpegEmbedder.for(image.contents);
    if (header.width !== width || header.height !== height || header.bitsPerComponent !== 8 ||
      header.colorSpace !== (gray ? 'DeviceGray' : 'DeviceRGB')) return undefined;
    const { default: decode } = await import('@jsquash/jpeg/decode.js');
    return decode(new Uint8Array(image.contents).buffer);
  }
  const channels = gray ? 1 : 3;
  const data = decodeSamples(candidate, channels);
  if (!data) return undefined;
  const frame = new ImageData(width, height);
  const rowSize = width * channels + Number(predictor >= 10);
  for (let y = 0; y < height; y++) {
    const start = y * rowSize + Number(predictor >= 10);
    for (let from = start, to = y * width * 4; from < (y + 1) * rowSize; from += channels, to += 4) {
      frame.data[to] = data[from];
      frame.data[to + 1] = data[from + (gray ? 0 : 1)];
      frame.data[to + 2] = data[from + (gray ? 0 : 2)];
      frame.data[to + 3] = 255;
    }
  }
  return frame;
}

async function encodeCandidate(candidate: Candidate, options: CompressionOptions, edge = candidate.edge) {
  try {
    const decoded = await pixels(candidate);
    if (!decoded || decoded.width !== candidate.width || decoded.height !== candidate.height) return undefined;
    const frame = resizePreview(decoded, edge);
    const { default: encode } = await import('@jsquash/jpeg/encode.js');
    const grayscale = candidate.gray || options.grayscale;
    const bytes = new Uint8Array(await encode(frame, { quality: options.quality, color_space: grayscale ? 1 : 3 }));
    return { bytes, width: frame.width, height: frame.height, grayscale };
  } catch {
    // Keep the source stream if an embedded image cannot be decoded or encoded.
    return undefined;
  }
}

async function optimizeImage(pdf: PDFDocument, candidate: Candidate, options: CompressionOptions) {
  const { ref, image, gray } = candidate;
  const output = await encodeCandidate(candidate, options);
  if (!output || (output.bytes.length >= image.contents.length && !(options.grayscale && !gray))) return;
  const attributes = image.dict.clone();
  attributes.delete(name('DecodeParms'));
  attributes.set(name('Width'), PDFNumber.of(output.width));
  attributes.set(name('Height'), PDFNumber.of(output.height));
  attributes.set(name('Filter'), name('DCTDecode'));
  attributes.set(name('ColorSpace'), name(output.grayscale ? 'DeviceGray' : 'DeviceRGB'));
  pdf.context.assign(ref, PDFRawStream.of(attributes, output.bytes));
}

function removeThumbnails(pdf: PDFDocument) {
  for (const page of pdf.getPages()) page.node.delete(name('Thumb'));
}

function deduplicateImages(pdf: PDFDocument) {
  const groups = new Map<string, { ref: PDFRef; bytes: Uint8Array }[]>();
  const aliases = new Map<PDFRef, PDFRef>();
  let saved = 0;
  for (const [ref, object] of pdf.context.enumerateIndirectObjects()) {
    if (!isStream(object, imageName) || !object.dict.keys().every(key => imageKeys.has(key.decodeText()))) continue;
    object.dict.delete(name('Metadata'));
    const { contents: bytes } = object;
    const attributes = object.dict.entries().filter(([key]) => key !== name('Length')).map(([key, value]) => `${key} ${value}`).sort();
    const signature = JSON.stringify([bytes.length, bytes[0], bytes[bytes.length >>> 1], bytes[bytes.length - 1], attributes]);
    const group = groups.get(signature) ?? [];
    const duplicate = group.find(entry => bytes.every((byte, index) => byte === entry.bytes[index]));
    if (duplicate) {
      aliases.set(ref, duplicate.ref);
      saved += bytes.length;
    } else groups.set(signature, [...group, { ref, bytes }]);
  }
  if (!aliases.size) return saved;
  forEachLink(pdf.context, (owner, key, value) => {
    const alias = value instanceof PDFRef ? aliases.get(value) : undefined;
    if (!alias) return;
    if (owner instanceof PDFDict && key instanceof PDFName) owner.set(key, alias);
    else if (owner instanceof PDFArray && typeof key === 'number') owner.set(key, alias);
  });
  for (const ref of aliases.keys()) pdf.context.delete(ref);
  return saved;
}

async function read(blob: Blob) {
  return PDFDocument.load(await blob.arrayBuffer(), { updateMetadata: false, throwOnInvalidObject: true });
}

async function rewrite(pdf: PDFDocument, linearize: boolean, wasmBinary?: Uint8Array) {
  const prepared = new Blob([new Uint8Array(await pdf.save({ updateFieldAppearances: false, addDefaultPage: false }))], { type: 'application/pdf' });
  const { rewritePdf } = await import('./unlock');
  return rewritePdf(prepared, [
    '--warning-exit-0', '--object-streams=generate', '--recompress-flate', '--compression-level=9',
    ...(linearize ? ['--linearize'] : []),
  ], wasmBinary);
}

export async function compressPdf(blob: Blob, options: CompressionOptions, report: ReportPdfProgress, wasmBinary?: Uint8Array) {
  report({ message: 'Reading PDF', step: 0, totalSteps: 3 });
  const pdf = await read(blob);
  removeThumbnails(pdf);
  deduplicateImages(pdf);
  const images = candidates(pdf, options);
  const totalSteps = images.length + 3;
  let step = 0;
  report({ message: 'Analyzing images', step: ++step, totalSteps });
  for (const image of images) {
    await optimizeImage(pdf, image, options);
    report({ message: 'Compressing images', step: ++step, totalSteps });
  }
  deduplicateImages(pdf);
  report({ message: 'Saving PDF', step: ++step, totalSteps });
  const rewritten = await rewrite(pdf, options.linearize, wasmBinary);
  const output = rewritten.size < blob.size ? rewritten : blob;
  report({ message: 'PDF ready', step: ++step, totalSteps });
  return { blob: output, before: blob.size, after: output.size };
}

export async function prepareCompressionTrials(blob: Blob, wasmBinary?: Uint8Array) {
  if (blob.size <= 16 * 1024 * 1024) {
    return async (options: CompressionOptions) => (await compressPdf(blob, options, () => {}, wasmBinary)).after;
  }
  const pdf = await read(blob);
  removeThumbnails(pdf);
  deduplicateImages(pdf);
  const structuralSizes = new Map<boolean, number>();
  return async (options: CompressionOptions) => {
    const { linearize } = options;
    let structuralSize = structuralSizes.get(linearize);
    if (structuralSize === undefined) {
      structuralSize = (await rewrite(pdf, linearize, wasmBinary)).size;
      structuralSizes.set(linearize, structuralSize);
    }
    const savings = await sampleImageSavings(pdf, options);
    return Math.max(1, Math.min(blob.size, Math.round(structuralSize - savings)));
  };
}

async function sampleImageSavings(pdf: PDFDocument, options: CompressionOptions) {
  const images = candidates(pdf, options).sort((a, b) => b.image.contents.length - a.image.contents.length);
  let saved = 0;
  // Measure the largest streams individually. Group the remaining ones by encoded size
  // and test the middle stream of each group at the real output DPI and quality.
  const groups = [...images.slice(0, 4).map(image => [image])];
  const tail = images.slice(4);
  const groupSize = Math.max(1, Math.ceil(tail.length / 4));
  for (let index = 0; index < tail.length; index += groupSize) groups.push(tail.slice(index, index + groupSize));
  for (const group of groups) {
    const sample = group[Math.floor(group.length / 2)];
    const encoded = await encodeCandidate(sample, options);
    if (!encoded) continue;
    const ratio = 1 - encoded.bytes.length / sample.image.contents.length;
    if (ratio <= 0 && !(options.grayscale && !sample.gray)) continue;
    saved += ratio * group.reduce((sum, candidate) => sum + candidate.image.contents.length, 0);
  }
  return saved;
}
