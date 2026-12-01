import {
  concatTransformationMatrix, drawObject, popGraphicsState, pushGraphicsState,
  PDFArray, PDFCheckBox, PDFDict, PDFDocument, PDFDropdown, PDFHexString, PDFName, PDFNumber, PDFOptionList, PDFRadioGroup,
  PDFRef, PDFStream, PDFString, PDFTextField, PDFWidgetAnnotation, StandardFonts,
  type PDFFont, type PDFObject, type PDFObjectCopier, type PDFPage,
} from 'pdf-lib';
import type { FormValue } from '../../tools/pdf/overlay';
import { name } from './navigation';

export function fillFields(document: PDFDocument, values: Readonly<Record<string, FormValue>>) {
  const form = document.getForm();
  for (const [key, value] of Object.entries(values)) {
    const field = form.getFieldMaybe(key);
    if (field instanceof PDFTextField && typeof value === 'string') field.setText(value);
    if (field instanceof PDFCheckBox) value === true ? field.check() : field.uncheck();
    if (field instanceof PDFRadioGroup) typeof value === 'string' ? field.select(value) : field.clear();
    if (field instanceof PDFDropdown || field instanceof PDFOptionList) {
      if (typeof value === 'string' || Array.isArray(value) && value.length) field.select(value);
      else field.clear();
    }
  }
}

const appearanceFont = name('FileKitFormFont');
const fontOperator = /\/[^\s/]+\s+([+-]?(?:\d+\.?\d*|\.\d+))\s+Tf\b/g;

function inheritedName(dict: PDFDict, key: string) {
  const chain = new Set<PDFDict>();
  let current: PDFObject | undefined = dict;
  while (current instanceof PDFDict && !chain.has(current)) {
    chain.add(current);
    const value = current.lookup(name(key));
    if (value instanceof PDFName) return value;
    current = current.lookup(name('Parent'));
  }
}

export function updateFields(document: PDFDocument, font: PDFFont, flatten: boolean, values: Readonly<Record<string, FormValue>>) {
  const form = document.getForm();
  form.updateFieldAppearances(font);
  if (flatten) {
    flattenWidgets(document);
    return;
  }
  const updated = form.getFields().filter(field => Object.hasOwn(values, field.getName()) &&
    (field instanceof PDFTextField || field instanceof PDFDropdown || field instanceof PDFOptionList));
  if (!updated.length) return;
  const { context } = document;
  const resources = ensureDict(form.acroForm.dict, 'DR');
  const fonts = ensureDict(resources, 'Font');
  if (!fonts.has(appearanceFont)) {
    fonts.set(appearanceFont, document.embedStandardFont(StandardFonts.Helvetica).ref);
  }
  for (const field of updated) {
    // The appearance streams keep their subset font. A viewer editing the live field
    // needs a resizable default face even when the new glyphs are outside that subset.
    for (const part of [field.acroField, ...field.acroField.getWidgets()]) {
      const appearance = part.getDefaultAppearance() ?? '';
      const next = appearance.replace(fontOperator, `${appearanceFont} $1 Tf`);
      part.setDefaultAppearance(next === appearance && !appearance.includes(`${appearanceFont} `)
        ? `${appearance}\n${appearanceFont} 0 Tf` : next);
    }
  }

  function ensureDict(parent: PDFDict, key: string) {
    const current = parent.lookup(name(key));
    if (current instanceof PDFDict) return current;
    const dictionary = context.obj({});
    parent.set(name(key), dictionary);
    return dictionary;
  }
}

// The normal appearance's own matrix is part of its coordinate frame. Align
// the transformed appearance BBox with the widget rectangle before painting.
function flattenWidgets(document: PDFDocument) {
  const { context } = document;
  for (const page of document.getPages()) {
    const annots = page.node.Annots();
    if (!annots) continue;
    const retained: PDFObject[] = [];
    for (const ref of annots.asArray()) {
      const dict = context.lookup(ref);
      if (!(dict instanceof PDFDict) || dict.lookup(name('Subtype')) !== name('Widget')) {
        retained.push(ref);
        continue;
      }
      const widget = PDFWidgetAnnotation.fromDict(dict);
      if (widget.getFlags() & (1 | 2 | 32)) continue;
      let appearance = dict.lookup(name('AP'));
      if (!(appearance instanceof PDFDict)) continue;
      let reference = appearance.get(name('N'));
      appearance = context.lookup(reference);
      if (appearance instanceof PDFDict) {
        const state = widget.getAppearanceState();
        const selected = inheritedName(dict, 'V');
        reference = (state && appearance.get(state)) ?? (selected && appearance.get(selected)) ?? appearance.get(name('Off'));
      }
      const stream = context.lookup(reference);
      if (!(stream instanceof PDFStream)) continue;
      const bbox = stream.dict.lookupMaybe(name('BBox'), PDFArray)?.asRectangle();
      if (!bbox) continue;
      const matrix = stream.dict.lookupMaybe(name('Matrix'), PDFArray)?.asArray()
        .map(value => context.lookupMaybe(value, PDFNumber)?.asNumber() ?? NaN);
      const [a, b, c, d, e, f] = matrix?.length === 6 ? matrix : [1, 0, 0, 1, 0, 0];
      const corners = [bbox.x, bbox.x + bbox.width].flatMap(x =>
        [bbox.y, bbox.y + bbox.height].map(y => ({ x: a * x + c * y + e, y: b * x + d * y + f })));
      const x0 = Math.min(...corners.map(point => point.x)), x1 = Math.max(...corners.map(point => point.x));
      const y0 = Math.min(...corners.map(point => point.y)), y1 = Math.max(...corners.map(point => point.y));
      if (!(x1 > x0 && y1 > y0)) continue;
      const rect = widget.getRectangle();
      const sx = rect.width / (x1 - x0), sy = rect.height / (y1 - y0);
      const key = page.node.newXObject('FlatWidget', reference instanceof PDFRef ? reference : context.register(stream));
      page.pushOperators(pushGraphicsState(),
        concatTransformationMatrix(sx, 0, 0, sy, rect.x - x0 * sx, rect.y - y0 * sy),
        drawObject(key), popGraphicsState());
    }
    if (retained.length) page.node.set(name('Annots'), context.obj(retained));
    else page.node.delete(name('Annots'));
  }
  document.catalog.delete(name('AcroForm'));
}

// Copied widgets may still point to a field tree containing widgets on excluded pages.
// Register the retained branch and reconnect its widgets to their new page references.
export function importFormFields(output: PDFDocument, pages: readonly PDFPage[], source: PDFDocument, copier: PDFObjectCopier) {
  if (!pages.length) return;
  const roots = new Map<PDFDict, PDFObject>();
  const branches = new Map<PDFDict, Set<PDFObject>>();
  const { context } = output;
  for (const page of pages) {
    const annotations = page.node.Annots();
    for (const [index, original] of (annotations?.asArray() ?? []).entries()) {
      const widget = context.lookup(original);
      if (!(widget instanceof PDFDict) || widget.get(name('Subtype')) !== name('Widget')) continue;
      const ref = original instanceof PDFRef ? original : context.register(widget);
      if (ref !== original) annotations!.set(index, ref);
      widget.set(name('P'), page.ref);
      let current = widget;
      let key: PDFObject = ref;
      const seen = new Set<PDFDict>();
      while (!seen.has(current)) {
        seen.add(current);
        const parentKey = current.get(name('Parent'));
        const parent = context.lookup(parentKey);
        if (!(parent instanceof PDFDict) || !parentKey) {
          roots.set(current, key);
          break;
        }
        const kids = branches.get(parent) ?? new Set<PDFObject>();
        kids.add(key);
        branches.set(parent, kids);
        current = parent;
        key = parentKey;
      }
    }
  }
  if (!roots.size) return;
  for (const [parent, kids] of branches) {
    const originals = parent.lookup(name('Kids'));
    const order = originals instanceof PDFArray ? originals.asArray() : [];
    const retainedByObject = new Map([...kids].map(ref => [context.lookup(ref), ref]));
    if (source === output) {
      for (const ref of order) retainedByObject.delete(context.lookup(ref));
      if (retainedByObject.size) parent.set(name('Kids'), context.obj([...order, ...retainedByObject.values()]));
      continue;
    }
    const indices: number[] = [];
    const retained = order.flatMap((ref, index) => {
      const object = context.lookup(ref);
      const replacement = retainedByObject.get(object);
      if (replacement === undefined) return [];
      indices.push(index);
      retainedByObject.delete(object);
      return [replacement];
    });
    parent.set(name('Kids'), context.obj([...retained, ...retainedByObject.values()]));

    if (parent.get(name('FT')) !== name('Btn') || !order.length) continue;
    const opts = parent.lookup(name('Opt'));
    if (opts instanceof PDFArray && opts.size() === order.length && !retainedByObject.size) {
      parent.set(name('Opt'), context.obj(indices.map(index => opts.get(index))));
    }
    const selected = parent.lookup(name('V'));
    if (selected instanceof PDFName && selected !== name('Off') && ![...kids].some(ref => {
      const widget = context.lookup(ref);
      return widget instanceof PDFDict && PDFWidgetAnnotation.fromDict(widget).getOnValue() === selected;
    })) parent.set(name('V'), name('Off'));
  }

  const destination = output.getForm().acroForm.dict;
  const fields = destination.lookup(name('Fields'), PDFArray);
  const existingRoots = new Set(fields.asArray().map(ref => context.lookup(ref)));
  const existing = new Set(fields.asArray().map(field => fieldTitle(context.lookup(field))));
  for (const [root, ref] of roots) {
    if (existingRoots.has(root)) continue;
    const title = fieldTitle(root);
    if (title) {
      let candidate = title;
      for (let suffix = 2; existing.has(candidate); suffix++) candidate = `${title} (${suffix})`;
      if (candidate !== title) root.set(name('T'), PDFHexString.fromText(candidate));
      existing.add(candidate);
    }
    fields.push(ref instanceof PDFRef ? ref : context.register(root));
  }
  if (source === output) return;
  const sourceForm = source.catalog.lookupMaybe(name('AcroForm'), PDFDict);
  const defaults = sourceForm?.lookup(name('DR'));
  if (!(defaults instanceof PDFDict)) return;
  const current = destination.lookup(name('DR'));
  if (!(current instanceof PDFDict)) {
    destination.set(name('DR'), copier.copy(defaults));
    return;
  }
  for (const [category, contents] of defaults.entries()) {
    const sourceResources = defaults.lookup(category);
    const destinationResources = current.lookup(category);
    if (sourceResources instanceof PDFDict && destinationResources instanceof PDFDict) {
      for (const [key, value] of sourceResources.entries()) {
        if (!destinationResources.has(key)) destinationResources.set(key, copier.copy(value));
      }
    } else if (!current.has(category)) current.set(category, copier.copy(contents));
  }
}

function fieldTitle(object: PDFObject | undefined) {
  const value = object instanceof PDFDict ? object.lookup(name('T')) : undefined;
  return value instanceof PDFString || value instanceof PDFHexString ? value.decodeText() : undefined;
}
