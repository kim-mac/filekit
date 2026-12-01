import { DOMParser, onErrorStopParsing, XMLSerializer, type Element } from '@xmldom/xmldom';
import {
  decodePDFRawStream, PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNull, PDFRawStream, PDFRef,
  PDFStream, PDFString, type PDFObject,
} from 'pdf-lib';
import { emptyPdfMetadata, parsePdfMetadataDate, validatePdfMetadata, type PdfMetadata } from '../../tools/pdf/metadata';

const name = PDFName.of;
const metadataName = name('Metadata');
const typeName = name('Type');
const subtypeName = name('Subtype');
const xmlName = name('XML');
const resourcesName = name('Resources');
const resourceKeys = ['XObject', 'Font', 'ExtGState', 'ColorSpace', 'Pattern', 'Shading', 'Properties'].map(name);
const rdf = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';
const xml = 'http://www.w3.org/XML/1998/namespace';
const xmlns = 'http://www.w3.org/2000/xmlns/';
const namespaces = {
  dc: 'http://purl.org/dc/elements/1.1/',
  pdf: 'http://ns.adobe.com/pdf/1.3/',
  xmp: 'http://ns.adobe.com/xap/1.0/',
};
type XmpProperty = readonly [prefix: keyof typeof namespaces, localName: string, collection?: 'Alt' | 'Seq' | 'Bag'];
type Key = keyof PdfMetadata;

const fields = {
  title: { info: 'Title', properties: [['dc', 'title', 'Alt']] },
  author: { info: 'Author', properties: [['dc', 'creator', 'Seq']] },
  subject: { info: 'Subject', properties: [['dc', 'description', 'Alt']] },
  keywords: { info: 'Keywords', properties: [['pdf', 'Keywords'], ['dc', 'subject', 'Bag']] },
  creator: { info: 'Creator', properties: [['xmp', 'CreatorTool']] },
  producer: { info: 'Producer', properties: [['pdf', 'Producer']] },
  creationDate: { info: 'CreationDate', properties: [['xmp', 'CreateDate']] },
  modificationDate: { info: 'ModDate', properties: [['xmp', 'ModifyDate']] },
} satisfies Record<Key, { info: string; properties: readonly XmpProperty[] }>;
const keys = Object.keys(fields) as Key[];
const isDate = (key: Key) => key === 'creationDate' || key === 'modificationDate';

function pdfDate(text: string) {
  const match = /^(?:D:)?(\d{4})(\d\d)?(\d\d)?(\d\d)?(\d\d)?(\d\d)?(?:Z|([+-])(\d\d)'?(\d\d)?'?)?$/.exec(text.trim());
  if (!match) return parsePdfMetadataDate(text);
  const [, year, month = '01', day = '01', hours = '00', minutes = '00', seconds = '00', offset, hh, mm = '00'] = match;
  const zone = offset ? `${offset}${hh}:${mm}` : 'Z';
  return parsePdfMetadataDate(`${year}-${month}-${day}T${hours}:${minutes}:${seconds}${zone}`);
}

function infoText(object: PDFObject | undefined) {
  if (!(object instanceof PDFString || object instanceof PDFHexString)) return '';
  const bytes = object.asBytes();
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return new TextDecoder().decode(bytes);
  return object.decodeText();
}

const children = (node: Element) => Array.from(node.childNodes).filter((child): child is Element => child.nodeType === 1);

function documentXmp(pdf: PDFDocument) {
  const raw = pdf.catalog.get(metadataName);
  const stream = pdf.context.lookup(raw);
  if (!(stream instanceof PDFRawStream)) return;
  const maxBytes = 1024 * 1024;
  if (stream.getContentsSize() > maxBytes) return;
  try {
    const bytes = decodePDFRawStream(stream).getBytes(maxBytes + 1);
    if (bytes.length > maxBytes) return;
    const encoding = bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be'
      : bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : 'utf-8';
    const text = new TextDecoder(encoding, { fatal: true }).decode(bytes);
    // XMP has no DTD. Bound markup complexity as well as decoded bytes.
    if (text.includes('<!DOCTYPE') || (text.match(/</g)?.length ?? 0) > 4096) return;
    const document = new DOMParser({ onError: onErrorStopParsing }).parseFromString(text, 'application/xml');
    const root = document.getElementsByTagNameNS(rdf, 'RDF').item(0);
    if (!root) return;
    const descriptions = children(root).filter(node => node.namespaceURI === rdf && node.localName === 'Description');
    return { raw, document, root, descriptions };
  } catch {
    // Broken third-party XMP must not prevent access to the PDF Info dictionary.
  }
}

function xmpText(descriptions: readonly Element[], key: Key): string {
  for (const [prefix, local, collection] of fields[key].properties as readonly XmpProperty[]) {
    const namespace = namespaces[prefix];
    for (const description of descriptions) {
      const attribute = description.getAttributeNS(namespace, local)?.trim();
      if (attribute) return attribute;
      for (const property of children(description)) {
        if (property.namespaceURI !== namespace || property.localName !== local) continue;
        const container = collection && children(property).find(node => node.namespaceURI === rdf && node.localName === collection);
        const items = container ? children(container).filter(node => node.namespaceURI === rdf && node.localName === 'li') : [];
        const value = collection === 'Alt' && items.length
          ? (items.find(node => node.getAttributeNS(xml, 'lang') === 'x-default') ?? items[0]).textContent?.trim()
          : items.length ? items.map(item => item.textContent?.trim()).filter(Boolean).join(', ') : property.textContent?.trim();
        if (value) return value;
      }
    }
  }
  return '';
}

export async function readPdfMetadata(blob: Blob): Promise<PdfMetadata> {
  const pdf = await PDFDocument.load(await blob.arrayBuffer(), { updateMetadata: false });
  const info = pdf.context.lookup(pdf.context.trailerInfo.Info);
  const value = emptyPdfMetadata();
  for (const key of keys) {
    const text = info instanceof PDFDict ? infoText(info.lookup(name(fields[key].info))) : '';
    value[key] = isDate(key) ? pdfDate(text)?.toISOString() ?? '' : text;
  }
  if (keys.every(key => value[key].trim())) return value;
  const xmp = documentXmp(pdf);
  if (xmp) {
    for (const key of keys) {
      if (value[key].trim()) continue;
      const text = xmpText(xmp.descriptions, key);
      value[key] = isDate(key) ? parsePdfMetadataDate(text)?.toISOString() ?? '' : text;
    }
  }
  return value;
}

function updateXmp(pdf: PDFDocument, value: PdfMetadata) {
  if (!pdf.catalog.has(metadataName)) return;
  const packet = documentXmp(pdf);
  if (!packet) {
    pdf.catalog.delete(metadataName);
    return;
  }
  const { raw, document, root, descriptions } = packet;
  const update = document.createElementNS(rdf, 'rdf:Description');
  update.setAttributeNS(rdf, 'rdf:about', '');
  for (const key of keys) {
    const text = value[key];
    const properties: readonly XmpProperty[] = fields[key].properties;
    const previous = xmpText(descriptions, key);
    const previousText = isDate(key) ? parsePdfMetadataDate(previous)?.toISOString() : previous;
    if (text && previousText === text) continue;
    for (const [prefix, local] of properties) {
      const namespace = namespaces[prefix];
      for (const description of descriptions) {
        description.removeAttributeNS(namespace, local);
        for (const node of children(description)) {
          if (node.namespaceURI === namespace && node.localName === local) description.removeChild(node);
        }
      }
    }
    if (!text) continue;
    const [prefix, local, collection] = properties[0];
    update.setAttributeNS(xmlns, `xmlns:${prefix}`, namespaces[prefix]);
    const property = document.createElementNS(namespaces[prefix], `${prefix}:${local}`);
    update.appendChild(property);
    if (collection) {
      const container = document.createElementNS(rdf, `rdf:${collection}`);
      const item = document.createElementNS(rdf, 'rdf:li');
      if (collection === 'Alt') item.setAttributeNS(xml, 'xml:lang', 'x-default');
      item.appendChild(document.createTextNode(text));
      container.appendChild(item);
      property.appendChild(container);
    } else {
      property.appendChild(document.createTextNode(text));
    }
  }
  if (update.childNodes.length) root.appendChild(update);
  const bytes = new TextEncoder().encode(new XMLSerializer().serializeToString(document));
  const stream = pdf.context.stream(bytes, { Type: 'Metadata', Subtype: 'XML' });
  if (raw instanceof PDFRef) pdf.context.assign(raw, stream);
  else pdf.catalog.set(metadataName, pdf.context.register(stream));
}

function isXmp(object: PDFObject | undefined) {
  return object instanceof PDFStream && object.dict.lookup(typeName) === metadataName;
}

function stripMetadata(pdf: PDFDocument) {
  const removed = new Set<PDFRef>();
  const objects = pdf.context.enumerateIndirectObjects();
  const info = pdf.context.trailerInfo.Info;
  if (info instanceof PDFRef) removed.add(info);
  pdf.context.trailerInfo.Info = undefined;
  for (const [ref, object] of objects) {
    if (isXmp(object)) removed.add(ref);
  }
  const pending = objects.map(([, object]) => object);
  const containers = new Set<PDFDict | PDFArray>();
  const resourceMaps = new Set<PDFDict>();
  while (pending.length) {
    const object = pending.pop();
    if (object instanceof PDFStream) {
      pending.push(object.dict);
    } else if ((object instanceof PDFDict || object instanceof PDFArray) && !containers.has(object)) {
      containers.add(object);
      if (object instanceof PDFDict) {
        const resources = object.lookup(resourcesName);
        if (resources instanceof PDFDict) {
          for (const key of resourceKeys) {
            const map = resources.lookup(key);
            if (map instanceof PDFDict) resourceMaps.add(map);
          }
        }
        for (const [, value] of object.entries()) pending.push(value);
      } else {
        for (const value of object.asArray()) pending.push(value);
      }
    }
  }
  for (const container of containers) {
    // User-defined resource names can legally be Metadata.
    if (!(container instanceof PDFDict) || resourceMaps.has(container)) continue;
    const entry = container.get(metadataName);
    const target = pdf.context.lookup(entry);
    const packet = target instanceof PDFStream && (isXmp(target) || target.dict.lookup(subtypeName) === xmlName
      || (!target.dict.get(typeName) && !target.dict.get(subtypeName)));
    if (packet && entry instanceof PDFRef) removed.add(entry);
    if (packet || container === pdf.catalog) container.delete(metadataName);
  }
  const shouldRemove = (value: PDFObject) => value instanceof PDFRef ? removed.has(value) : isXmp(value);
  for (const container of containers) {
    if (container instanceof PDFDict) {
      for (const [key, value] of container.entries()) {
        if (shouldRemove(value)) container.delete(key);
      }
    } else {
      container.asArray().forEach((value, index) => {
        if (shouldRemove(value)) container.set(index, PDFNull);
      });
    }
  }
  for (const ref of removed) pdf.context.delete(ref);
}

export function writePdfMetadata(pdf: PDFDocument, value: PdfMetadata | null) {
  if (value === null) {
    stripMetadata(pdf);
    return;
  }
  const error = validatePdfMetadata(value);
  if (error) throw new Error(error);
  const existing = pdf.context.lookup(pdf.context.trailerInfo.Info);
  const info = existing instanceof PDFDict ? existing : pdf.context.obj({});
  const normalized = emptyPdfMetadata();
  for (const key of keys) {
    const field = name(fields[key].info);
    const text = value[key];
    if (!text.trim()) {
      info.delete(field);
      continue;
    }
    if (isDate(key)) {
      const date = parsePdfMetadataDate(text)!;
      date.setUTCMilliseconds(0);
      normalized[key] = date.toISOString();
      info.set(field, PDFString.fromDate(date));
    } else {
      normalized[key] = text;
      info.set(field, PDFHexString.fromText(text));
    }
  }
  if (info.entries().length && info !== existing) pdf.context.trailerInfo.Info = pdf.context.register(info);
  updateXmp(pdf, normalized);
}
