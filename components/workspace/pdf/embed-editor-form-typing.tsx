import { useAnnotation, useAnnotationList, useAnnotationState, type Annotation, type AnnotationRef } from '@embedpdf/react/annotation';
import { usePage, type PageRef } from '@embedpdf/react/runtime';
import { Check, Circle, TextCursorInput } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flatFormSubject, formTextBaselineOffset, formTextPlacement, type FormSpot } from '../../../lib/tools/pdf/form-spots';
import { fontFaces, textFonts, type Box, type Point } from '../../../lib/tools/pdf/overlay';
import type { PdfWorkerClient } from '../../../lib/workers/pdf/client';
import styles from './embed-editor.module.css';

export type FormMark = 'text' | 'check' | 'dot' | 'cross' | 'date';
export const formTextOverflow = 'This entry is too long for this space. Use a smaller font, shorten it, or put the rest in another box.';
type TextFont = typeof textFonts[number];
type TextEntry = Extract<Annotation, { subtype: 'free-text' }>;
const minimumSize = 7;
const maximumSize = 72;

export function isFormText(item?: Annotation): item is TextEntry {
  return item?.subtype === 'free-text' && Boolean(item.subject?.startsWith(flatFormSubject));
}

function entrySettings(item: TextEntry) {
  const [marker, settings = ''] = (item.subject ?? `${flatFormSubject}text`).split('|');
  const [size, override] = settings.split(',').map(Number);
  const validSize = (value: number) => Number.isFinite(value) && value >= minimumSize && value <= maximumSize;
  return { marker, size: validSize(size) ? size : validSize(item.fontSize) ? item.fontSize : 11,
    override: validSize(override) ? override : undefined };
}

export function formTextSize(item: TextEntry) {
  return entrySettings(item).override;
}

interface Draft {
  id: number;
  page: PageRef;
  anchor: Point;
  turn: number;
  maxWidth: number;
  maxHeight: number;
  pageWidth: number;
  pageHeight: number;
  size: number;
  font: TextFont;
  color: string;
  align: 'left' | 'center' | 'right';
  bold: boolean;
  flat: boolean;
  text: string;
  spot?: FormSpot;
  fixed?: boolean;
  override?: number;
  entry?: TextEntry;
}

export interface Placement {
  page: PageRef;
  point: Point;
  turn: number;
  width: number;
  height: number;
  spot?: FormSpot;
}

function turnPoint({ x, y }: Point, turn: number): Point {
  switch ((turn + 360) % 360) {
    case 90: return { x: -y, y: x };
    case 180: return { x: -x, y: -y };
    case 270: return { x: y, y: -x };
    default: return { x, y };
  }
}

let measuringContext: CanvasRenderingContext2D | null | undefined;

function textLayout(draft: Draft) {
  const { font, maxWidth, maxHeight, text, bold } = draft;
  measuringContext ??= document.createElement('canvas').getContext('2d');
  const measure = measuringContext;
  const lines = text.replaceAll('\r', '').split('\n');
  function measureAt(size: number) {
    const cssFont = `${bold ? 700 : 400} ${size}px "${fontFaces[font].label}"`;
    if (measure) measure.font = cssFont;
    const widthOf = (value: string) => measure?.measureText(value).width ?? Array.from(value).length * size * .6;
    const inset = 4;
    const longest = lines.reduce((maximum, line) => Math.max(maximum, widthOf(line)), 0);
    const width = draft.fixed ? maxWidth : Math.min(maxWidth, Math.max(20, Math.ceil(longest) + inset + 2));
    const limit = Math.max(2, width - inset);
    let lineCount = lines.length;
    for (const line of lines) {
      if (widthOf(line) <= limit) continue;
      let current = '';
      for (const word of line.split(/(?<=\s)|(?=\s)/u)) {
        if (current && widthOf(current + word) > limit) { lineCount++; current = ''; }
        if (widthOf(word) <= limit) current += word;
        else {
          for (const char of word) {
            if (current && widthOf(current + char) > limit) { lineCount++; current = ''; }
            current += char;
          }
        }
      }
    }
    const needed = Math.ceil(size * 1.2 * lineCount + 2);
    return { width, height: draft.fixed ? maxHeight : Math.min(maxHeight, needed), cssFont, size,
      overflow: needed > maxHeight, wraps: longest > limit };
  }
  let result = measureAt(draft.override ?? draft.size);
  while (draft.flat && !draft.override && result.wraps && result.size > minimumSize) {
    result = measureAt(Math.max(minimumSize, result.size - .5));
  }
  return result;
}

function rotatedBox(draft: Draft, width: number, height: number): Box {
  const far = turnPoint({ x: width, y: height }, draft.turn);
  return {
    x: draft.anchor.x + Math.min(far.x, 0), y: draft.anchor.y + Math.min(far.y, 0),
    width: Math.abs(far.x), height: Math.abs(far.y),
  };
}

function markSubject(kind: string, x: number, y: number) {
  return `${flatFormSubject}${kind}:${Math.round(x)}:${Math.round(y)}`;
}

function markerSubject({ kind, box }: FormSpot) {
  return markSubject(kind, box.x + box.width / 2, box.y + box.height / 2);
}

function resizeDraft(draft: Draft, rect: Box): Draft {
  const far = turnPoint({ x: rect.width, y: rect.height }, -draft.turn);
  const width = Math.abs(far.x);
  const height = Math.abs(far.y);
  const offset = turnPoint({ x: width, y: height }, draft.turn);
  return { ...draft, fixed: true, maxWidth: width, maxHeight: height,
    anchor: { x: rect.x - Math.min(offset.x, 0), y: rect.y - Math.min(offset.y, 0) } };
}

function placedDraft(item: TextEntry): Draft {
  const { size, override } = entrySettings(item);
  return resizeDraft({
    id: 0, page: item.ref.page, turn: item.rotation ?? 0,
    anchor: item.rect, maxWidth: 0, maxHeight: 0, pageWidth: 0, pageHeight: 0,
    size, override, font: textFonts.find(face => face === item.fontFamily?.replace(/-bold$/, '')) ?? 'lato',
    bold: Boolean(item.fontFamily?.endsWith('-bold')), color: item.fontColor || '#252525',
    align: item.textAlign === 'center' || item.textAlign === 'right' ? item.textAlign : 'left',
    flat: true, text: item.contents ?? '', entry: item,
  }, item.rect);
}

const entryKey = (ref: AnnotationRef) => ref.kind === 'baseIndex' ? `index:${ref.baseIndex}` : `object:${ref.objectNumber}`;

export function useEditorFormTyping(source: Blob, worker: PdfWorkerClient, enabled: boolean, current: number,
  run: (action: () => Promise<unknown>, message: string) => void) {
  const annotation = useAnnotation();
  const [draft, setDraft] = useState<Draft>();
  const live = useRef<Draft>(undefined);
  const revision = useRef(0);
  const writes = useRef<Promise<unknown>>(Promise.resolve());
  const [font, setFont] = useState<TextFont>('lato');
  const [mark, setMark] = useState<FormMark>('text');
  const [pageSpots, setPageSpots] = useState<Record<number, readonly FormSpot[]>>({});
  const analysis = useRef({ source, ready: undefined as Promise<void> | undefined, pages: new Set<number>() });
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (analysis.current.source !== source) {
      analysis.current = { source, ready: undefined, pages: new Set() };
      setPageSpots({});
      setFailed(false);
    }
    const active = analysis.current;
    if (!enabled || active.pages.has(current)) return;
    active.ready ??= worker.setFormSpotSource(source);
    const pending = active.ready.then(() => worker.formSpots(current));
    active.pages.add(current);
    void pending.then(spots => {
      if (analysis.current !== active) return;
      // Bound the session's geometry cache. Only the current page is analyzed.
      while (active.pages.size > 32) active.pages.delete(active.pages.values().next().value!);
      setPageSpots(previous => {
        const next = Object.fromEntries(Object.entries(previous).filter(([index]) => active.pages.has(Number(index))));
        return active.pages.has(current) ? { ...next, [current]: spots } : next;
      });
    }, () => { if (analysis.current === active) setFailed(true); });
  }, [current, enabled, source, worker]);

  function set(value: Draft | undefined) {
    live.current = value;
    setDraft(value);
  }

  function enqueue(action: () => Promise<unknown>) {
    const result = writes.current.catch(() => {}).then(action);
    writes.current = result;
    void result.catch(() => { if (writes.current === result) writes.current = Promise.resolve(); });
    return result;
  }

  async function writeText(value: Draft) {
    const { cssFont } = textLayout(value);
    if (!document.fonts.check(cssFont, value.text)) await document.fonts.load(cssFont, value.text);
    const { width, height, size, overflow } = textLayout(value);
    if (overflow) throw new Error(formTextOverflow);
    const rect = rotatedBox(value, width, height);
    const marker = value.entry ? entrySettings(value.entry).marker : value.spot ? markerSubject(value.spot) : `${flatFormSubject}text`;
    const patch = {
      rect, contents: value.text, strokeWidth: 0,
      fontFamily: value.bold ? `${value.font}-bold` : value.font,
      fontSize: size, fontColor: value.color, textAlign: value.align,
      subject: value.flat ? `${marker}|${value.size},${value.override ?? 0}` : undefined,
    };
    if (value.entry) await annotation.update(value.entry.ref, patch);
    else await annotation.create(value.page, { subtype: 'free-text', ...patch, rotation: (value.turn + 360) % 360 },
      undefined, { tool: 'free-text', select: true });
  }

  function finish(next = false, expected?: number) {
    const value = live.current;
    if (!value || expected !== undefined && expected !== value.id) return writes.current;
    const { height, overflow } = textLayout(value);
    if (value.text.trim() && overflow) return Promise.reject(new Error(formTextOverflow));
    const offset = Math.max(height + 4, value.spot?.kind === 'box'
      ? value.spot.box.y + value.spot.box.height - value.anchor.y + 3 : 0);
    const delta = turnPoint({ x: 0, y: offset }, value.turn);
    set(next && !value.entry && value.pageHeight > offset + value.size * 1.3 ? {
      ...value, id: ++revision.current, text: '', spot: undefined,
      anchor: { x: value.anchor.x + delta.x, y: value.anchor.y + delta.y },
      maxWidth: value.pageWidth,
      maxHeight: value.pageHeight - offset,
      pageHeight: value.pageHeight - offset,
      fixed: false,
    } : undefined);
    if (!value.text.trim()) return value.entry ? enqueue(() => annotation.delete(value.entry!.ref)) : writes.current;
    return enqueue(async () => {
      try {
        await writeText(value);
      } catch (error) {
        if (!live.current) set(value);
        throw error;
      }
    });
  }

  function place(placement: Placement, flat: boolean) {
    if (hasOverflow()) {
      run(() => finish(), 'Could not save the text entry.');
      return;
    }
    const { page, point, width, height, spot } = placement;
    const turn = spot ? 0 : placement.turn;
    const alignment = spot && formTextPlacement(spot);
    const defaults = annotation.tools.getDefaults('free-text');
    const defaultFont = textFonts.find(name => name === String(defaults.fontFamily).replace(/-bold$/, '')) ?? 'lato';
    const face = flat ? font : defaultFont;
    const size = alignment ? Math.max(minimumSize, alignment.fontSize) : flat ? 11 : Number(defaults.fontSize ?? 18);
    const limit = turnPoint({ x: width, y: height }, turn);
    const bounds = { width: Math.abs(limit.x), height: Math.abs(limit.y) };
    const relative = turnPoint(point, -turn);
    const low = turnPoint({ x: width, y: height }, -turn);
    const origin = { x: relative.x - Math.min(0, low.x), y: relative.y - Math.min(0, low.y) };
    const x = Math.min(origin.x, bounds.width - 30);
    const y = Math.min(origin.y, bounds.height - size * 1.5 - 4);
    const local = { x: x + Math.min(0, low.x), y: y + Math.min(0, low.y) };
    const baselineOffset = formTextBaselineOffset(face, size);
    const anchor = alignment ? { x: alignment.x, y: spot.kind === 'box'
      ? Math.max(spot.box.y + .5, alignment.baseline - baselineOffset) : alignment.baseline - baselineOffset }
      : turnPoint(local, turn);
    const pageWidth = bounds.width - (alignment ? anchor.x : x) - 7;
    const pageHeight = bounds.height - (alignment ? anchor.y : y) - 4;
    const value: Draft = {
      id: ++revision.current, page, anchor, turn,
      maxWidth: Math.max(12, alignment ? alignment.width : pageWidth),
      maxHeight: alignment && spot.kind === 'box' ? spot.box.y + spot.box.height - anchor.y : pageHeight,
      pageWidth, pageHeight,
      font: face,
      size, color: flat ? '#252525' : String(defaults.fontColor ?? '#252525'),
      bold: !flat && (defaults.bold === true || String(defaults.fontFamily).endsWith('-bold')),
      align: flat ? 'left' : defaults.textAlign === 'center' || defaults.textAlign === 'right' ? defaults.textAlign : 'left',
      flat, text: '', spot, fixed: flat && spot?.kind === 'box',
    };

    function drawMark(kind: 'check' | 'cross' | 'dot', center: Point, subject: string, extent: number) {
      const radius = extent / 2;
      const { x, y } = center;
      if (kind === 'dot') return annotation.create(page, {
        subtype: 'circle', subject, color: '#252525', interiorColor: '#252525', strokeWidth: 0,
        rect: { x: x - radius, y: y - radius, width: extent, height: extent },
      });
      const strokes = kind === 'check'
        ? [[{ x: x - radius, y }, { x: x - radius * .28, y: y + radius * .75 }, { x: x + radius, y: y - radius * .8 }]]
        : [[{ x: x - radius, y: y - radius }, { x: x + radius, y: y + radius }],
          [{ x: x + radius, y: y - radius }, { x: x - radius, y: y + radius }]];
      return annotation.create(page, {
        subtype: 'ink', inkList: strokes, subject, color: '#252525', strokeWidth: Math.max(.8, extent / 5),
      });
    }

    const done = finish();
    run(() => done, 'Could not save the text entry.');
    if (flat && spot && (spot.kind === 'radio' || spot.kind === 'checkbox')) {
      const { box, kind } = spot;
      const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      const subject = markerSubject(spot);
      run(() => enqueue(async () => {
        const existing = annotation.list({ pages: [page] }).find(item => 'subject' in item && item.subject === subject);
        if (existing) await annotation.delete(existing.ref);
        else await drawMark(kind === 'radio' || mark === 'dot' ? 'dot' : mark === 'cross' ? 'cross' : 'check', center, subject,
          Math.min(box.width, box.height) * (kind === 'radio' ? .48 : .65));
      }), 'Could not change this mark.');
    } else if (flat && mark !== 'text') {
      run(() => enqueue(() => mark === 'date'
        ? writeText({ ...value, text: new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date()) })
        : drawMark(mark, spot ? { x: spot.box.x + 8, y: spot.box.y + spot.box.height / 2 } : point,
          `${flatFormSubject}${mark}`, 9)), 'Could not place this form mark.');
    } else {
      set(value);
    }
  }

  function hasOverflow() {
    const value = live.current;
    return Boolean(value?.text.trim() && textLayout(value).overflow);
  }

  return {
    draft, place, finish, font, setFont, mark, setMark, pageSpots, failed, enabled,
    fontSize: draft && textLayout(draft).size,
    edit(item: TextEntry) {
      if (hasOverflow()) return;
      run(() => finish(), 'Could not save the text entry.');
      annotation.selection.select([item.ref]);
      set({ ...placedDraft(item), id: ++revision.current });
    },
    move(item: TextEntry, rect: Box, resize: boolean) {
      const draft = live.current;
      if (draft?.entry && entryKey(draft.entry.ref) === entryKey(item.ref) && draft.page.objectNumber === item.ref.page.objectNumber) {
        set(resizeDraft(draft, rect));
        return;
      }
      const value = resizeDraft(placedDraft(item), rect);
      if (resize && textLayout(value).overflow) {
        run(() => Promise.reject(new Error(formTextOverflow)), formTextOverflow);
        return;
      }
      run(() => enqueue(() => resize ? writeText(value) : annotation.update(item.ref, { rect })), 'Could not move or resize the text entry.');
    },
    remove(item: TextEntry) {
      run(() => enqueue(() => annotation.delete(item.ref)), 'Could not delete the text entry.');
    },
    resizeFont(item: TextEntry | undefined, override?: number) {
      const size = override === undefined ? undefined : Math.max(minimumSize, Math.min(maximumSize, override));
      if (live.current?.flat) set({ ...live.current, override: size });
      else if (item) run(() => enqueue(() => writeText({ ...placedDraft(item), override: size })), 'Could not change the font size.');
    },
    select(ref: AnnotationRef) { annotation.selection.select([ref]); },
    clearSelection() { annotation.selection.clear(); },
    hasOverflow,
    commit(next: boolean, id: number, text: string) {
      if (live.current?.id === id && live.current.text !== text) set({ ...live.current, text });
      run(() => finish(next, id), 'Could not save the text entry.');
    },
    update(text: string) { if (live.current) set({ ...live.current, text }); },
    pending: enabled && !failed && pageSpots[current] === undefined,
  };
}

export type FormTyping = ReturnType<typeof useEditorFormTyping>;

const corners = [
  { name: 'top left', x: -1, y: -1 },
  { name: 'top right', x: 1, y: -1 },
  { name: 'bottom left', x: -1, y: 1 },
  { name: 'bottom right', x: 1, y: 1 },
] as const;
type Corner = typeof corners[number];
const bound = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max));

function PlacedTextBox({ item, selected, draft, typing, focusPage }: {
  item: TextEntry; selected: boolean; draft?: Draft; typing: FormTyping; focusPage: () => void;
}) {
  const page = usePage();
  const { viewScale: scale, contentWidth, contentHeight, rotation } = page.transform;
  const width = contentWidth / scale;
  const height = contentHeight / scale;
  const wrapper = useRef<HTMLDivElement>(null);
  const [preview, setPreview] = useState<{ rect: Box; snapped?: boolean }>();
  const drag = useRef<{ pointer: number; origin: Point; rect: Box; corner?: Corner }>(null);
  const box = draft ? rotatedBox(draft, draft.maxWidth, draft.maxHeight) : item.rect;
  const { x, y, width: w, height: h } = preview?.rect ?? box;

  function change(rect: Box, dx: number, dy: number, corner?: Corner): Box {
    if (!corner) return { ...rect, x: bound(rect.x + dx, 0, width - rect.width), y: bound(rect.y + dy, 0, height - rect.height) };
    const minW = Math.min(16, rect.width);
    const minH = Math.min(11, rect.height);
    const left = corner.x < 0 ? bound(rect.x + dx, 0, rect.x + rect.width - minW) : rect.x;
    const top = corner.y < 0 ? bound(rect.y + dy, 0, rect.y + rect.height - minH) : rect.y;
    const right = corner.x > 0 ? bound(rect.x + rect.width + dx, rect.x + minW, width) : rect.x + rect.width;
    const bottom = corner.y > 0 ? bound(rect.y + rect.height + dy, rect.y + minH, height) : rect.y + rect.height;
    return { x: left, y: top, width: right - left, height: bottom - top };
  }

  function position(event: PointerEvent, active: NonNullable<typeof drag.current>) {
    const next = page.toPagePoint(event.clientX, event.clientY);
    const rect = change(active.rect, next.x - active.origin.x, next.y - active.origin.y, active.corner);
    if (active.corner || !event.shiftKey || item.rotation || (rect.x === active.rect.x && rect.y === active.rect.y)) return { rect };
    const value = placedDraft(item);
    let distance = 6 / scale;
    let snapped: Box | undefined;
    for (const spot of typing.pageSpots[page.pageIndex] ?? []) {
      if (spot.kind !== 'line' && spot.kind !== 'box') continue;
      const alignment = formTextPlacement(spot);
      const top = alignment.baseline - formTextBaselineOffset(value.font, value.size);
      const y = spot.kind === 'box' ? Math.max(spot.box.y + .5, top) : top;
      const gap = Math.hypot(alignment.x - rect.x, y - rect.y);
      if (gap < distance) {
        distance = gap;
        snapped = change(rect, alignment.x - rect.x, y - rect.y);
      }
    }
    return snapped ? { rect: snapped, snapped: true } : { rect };
  }

  useLayoutEffect(() => {
    const element = wrapper.current!;
    // The Stage listens below React's delegated pointer handlers.
    function down(event: PointerEvent) {
      if (event.button !== 0 || !event.isPrimary || drag.current || !(event.target instanceof HTMLButtonElement)) return;
      event.stopPropagation();
      event.preventDefault();
      const target = event.target;
      typing.select(item.ref);
      if (!draft) target.focus({ preventScroll: true });
      target.setPointerCapture(event.pointerId);
      const corner = corners.find(candidate => candidate.name === target.dataset.corner);
      drag.current = { pointer: event.pointerId, origin: page.toPagePoint(event.clientX, event.clientY), rect: box, corner };
    }
    function move(event: PointerEvent) {
      if (event.pointerId !== drag.current?.pointer) return;
      event.stopPropagation();
      setPreview(position(event, drag.current));
    }
    function up(event: PointerEvent) {
      const active = drag.current;
      if (event.pointerId !== active?.pointer) return;
      event.stopPropagation();
      const { rect } = position(event, active);
      cancel();
      if (rect.x !== active.rect.x || rect.y !== active.rect.y || rect.width !== active.rect.width || rect.height !== active.rect.height) {
        typing.move(item, rect, Boolean(active.corner));
      }
    }
    function cancel() { drag.current = null; setPreview(undefined); }
    element.addEventListener('pointerdown', down);
    element.addEventListener('pointermove', move);
    element.addEventListener('pointerup', up);
    element.addEventListener('lostpointercapture', cancel);
    return () => {
      element.removeEventListener('pointerdown', down);
      element.removeEventListener('pointermove', move);
      element.removeEventListener('pointerup', up);
      element.removeEventListener('lostpointercapture', cancel);
    };
  });

  return <div ref={wrapper} className={styles.placedText} data-selected={selected} data-snapped={preview?.snapped} data-form-text-box
    data-editing-form-box={Boolean(draft) || undefined} data-filekit-placement-control
    style={{ left: x * scale, top: y * scale, width: w * scale, height: h * scale }}
    onKeyDown={event => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const directions: Record<string, Point> = {
        ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 },
      };
      const direction = directions[event.key];
      const corner = corners.find(candidate => event.target instanceof HTMLElement && candidate.name === event.target.dataset.corner);
      if (direction) {
        const delta = turnPoint(direction, -rotation);
        const step = event.shiftKey ? 10 : 1;
        typing.move(item, change(box, delta.x * step, delta.y * step, corner), Boolean(corner));
      } else if (event.key === 'Enter' && !corner) typing.edit(item);
      else if (event.key === 'Escape') { typing.clearSelection(); focusPage(); }
      else return;
      event.preventDefault();
      event.stopPropagation();
    }}>
    {!draft && <button type="button" className={styles.placedTextTarget} aria-label={`Form text: ${item.contents}`}
      aria-pressed={selected} aria-keyshortcuts="Enter ArrowUp ArrowDown ArrowLeft ArrowRight Delete Escape"
      title="Drag to move. Hold Shift to snap to a nearby form spot. Double-click to edit."
      onFocus={() => typing.select(item.ref)} onDoubleClick={() => typing.edit(item)} />}
    {selected && corners.map(corner => <button key={corner.name} type="button" className={styles.textCorner} data-corner={corner.name}
      aria-label={`Resize form text from ${corner.name}`} />)}
  </div>;
}

export function FormTypingLayer({ typing, spots, place, focusPage }: {
  typing: FormTyping;
  spots: readonly FormSpot[];
  place: (spot: FormSpot) => void;
  focusPage: () => void;
}) {
  const page = usePage();
  const scale = page.transform.viewScale;
  const annotations = useAnnotationList({ pages: [page.ref] });
  const selected = useAnnotationState(state => state.selected[0]);
  const draft = typing.draft?.page.objectNumber === page.ref.objectNumber ? typing.draft : undefined;
  const layout = draft && textLayout(draft);
  const input = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const editor = input.current;
    if (!editor || draft?.id === undefined) return;
    const stop = (event: Event) => event.stopPropagation();
    editor.addEventListener('pointerdown', stop);
    editor.addEventListener('wheel', stop);
    editor.focus({ preventScroll: true });
    return () => {
      editor.removeEventListener('pointerdown', stop);
      editor.removeEventListener('wheel', stop);
    };
  }, [draft?.id]);
  const [, fontsReady] = useState(0);
  useEffect(() => {
    if (!layout) return;
    let live = true;
    void document.fonts.load(layout.cssFont).then(() => { if (live) fontsReady(n => n + 1); }, () => {});
    return () => { live = false; };
  }, [layout?.cssFont]);
  const marked = new Set(annotations.flatMap(item => 'subject' in item && item.subject ? [item.subject.split('|')[0]] : []));
  const totals = { box: 0, line: 0, checkbox: 0, radio: 0 };

  function pointFor({ kind, box }: FormSpot) {
    const toggle = kind === 'checkbox' || kind === 'radio';
    return {
      x: toggle ? box.x + box.width / 2 : box.x + 5,
      y: kind === 'line' ? box.y - 8 : box.y + box.height / 2,
    };
  }

  return <div className={styles.typingLayer}>
    {spots.map(spot => {
      const { kind } = spot;
      const toggle = kind === 'checkbox' || kind === 'radio';
      const active = marked.has(markerSubject(spot));
      const number = ++totals[kind];
      if (active && !toggle) return null;
      const label = kind === 'line' ? 'Type on line' : kind === 'box' ? 'Type in box' : kind === 'checkbox' ? 'Toggle checkbox' : 'Toggle radio circle';
      const Icon = kind === 'radio' ? Circle : toggle ? Check : TextCursorInput;
      const { x, y } = pointFor(spot);
      return <button key={markerSubject(spot)} type="button" className={styles.formSpot}
        data-filekit-placement-control data-kind={kind} data-filled={active}
        aria-pressed={toggle ? active : undefined}
        aria-label={`${label} ${number}`} title={label}
        style={{ left: x * scale, top: y * scale }}
        onClick={event => {
          if (event.detail === 0) { place(spot); return; }
          const point = page.toPagePoint(event.clientX, event.clientY);
          const distance = (candidate: FormSpot) => {
            const center = pointFor(candidate);
            return Math.hypot(center.x - point.x, center.y - point.y);
          };
          // Choose the closest visible marker when tap targets overlap.
          place(spots.reduce((nearest, candidate) => {
            const available = candidate.kind === 'checkbox' || candidate.kind === 'radio' || !marked.has(markerSubject(candidate));
            return available && distance(candidate) < distance(nearest) ? candidate : nearest;
          }, spot));
        }}><Icon aria-hidden /></button>;
    })}
    {typing.enabled && annotations.filter(isFormText).map(item => {
      const key = entryKey(item.ref);
      const editing = draft?.entry && entryKey(draft.entry.ref) === key ? draft : undefined;
      return <PlacedTextBox key={key} item={item} draft={editing}
        selected={Boolean(editing || (!draft && selected && selected.ref.page.objectNumber === page.ref.objectNumber && entryKey(selected.ref) === key))}
        typing={typing} focusPage={focusPage} />;
    })}
    {draft && layout && <textarea key={draft.id} ref={input} data-filekit-placement-control className={styles.textDraft}
      aria-label="PDF text entry" value={draft.text} spellCheck={false}
      style={{
        left: draft.anchor.x * scale, top: draft.anchor.y * scale,
        transform: `rotate(${draft.turn}deg)`,
        width: layout.width * scale, height: layout.height * scale,
        fontFamily: fontFaces[draft.font].label, fontWeight: draft.bold ? 700 : 400,
        fontSize: layout.size * scale, color: draft.color, textAlign: draft.align,
      }}
      onChange={event => typing.update(event.target.value)}
      onBlur={event => {
        if (!draft.flat || !(event.relatedTarget instanceof Element && event.relatedTarget.closest('[data-form-text-properties], [data-editing-form-box]'))) {
          typing.commit(false, draft.id, event.currentTarget.value);
        }
      }}
      onKeyDown={event => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === 'Escape' || event.key === 'Tab' && draft.flat && !event.shiftKey) {
          event.preventDefault();
          event.stopPropagation();
          typing.commit(event.key === 'Tab', draft.id, event.currentTarget.value);
          if (event.key === 'Escape' && !layout.overflow) focusPage();
        }
      }} />}
  </div>;
}
