import { useEffect, useId, useRef, useState, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import type { Size } from './geometry';
import { framePoint } from './preview-view';
import {
  clamp, maxTextLength, resizeText, rotatePoint, snapText, textAngle, textBounds, textHandleAt,
  type Point, type TextLayer, type TextShape, type TextShapeStyle,
} from './text-options';

const placeholder: TextShape = {
  path: '', bounds: { x: -1.5, y: -.65, width: 3, height: 1.3 }, syntheticBold: false, fallback: false,
};

type Action = 'move' | 'resize' | 'rotate';
type HandleCenters = { rotate: Point; resize: Point };
type Guides = { guideX?: number; guideY?: number };

function useShape(layer: TextLayer, shapeText: (style: TextShapeStyle) => Promise<TextShape>, onStatus: TextCanvasProps['onStatus']) {
  const { id, text, font, weight, italic, alignment, lineHeight, spacing, uppercase } = layer;
  const [shape, setShape] = useState<TextShape>();
  useEffect(() => {
    let active = true;
    shapeText({ text, font, weight, italic, alignment, lineHeight, spacing, uppercase }).then(next => {
      if (!active) return;
      setShape(next);
      onStatus(id, next.fallback ? 'The selected font is unavailable. This layer is using Lato.' : '');
    }, error => {
      if (!active) return;
      onStatus(id, error instanceof Error ? error.message : 'Could not draw this text. Choose another font and try again.');
    });
    return () => { active = false; };
  }, [id, text, font, weight, italic, alignment, lineHeight, spacing, uppercase, shapeText, onStatus]);
  return shape;
}

function Artwork({ layer, shape }: { layer: TextLayer; shape: TextShape }) {
  const filter = useId();
  const bounds = textBounds(shape, layer);
  const bold = shape.syntheticBold ? .038 : 0;
  const border = 2 * layer.outlineWidth / layer.size + bold;
  const letters = (color: string, outlineColor: string) => <>
    {layer.outline && <path d={shape.path} fill={outlineColor} stroke={outlineColor} strokeWidth={border} strokeLinejoin="round" />}
    <path d={shape.path} fill={color} stroke={bold ? color : 'none'} strokeWidth={bold} strokeLinejoin="round" />
  </>;
  const spread = 4 * layer.shadowBlur + layer.outlineWidth + layer.size * bold + 2;
  return <g opacity={layer.opacity / 100} pointerEvents="none">
    {layer.shadow && <defs>
      <filter id={filter} filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB"
        x={bounds.x - spread} y={bounds.y - spread} width={bounds.width + spread * 2} height={bounds.height + spread * 2}>
        <feGaussianBlur stdDeviation={layer.shadowBlur} />
      </filter>
    </defs>}
    {layer.shadow && <g transform={`translate(${layer.shadowX} ${layer.shadowY})`}>
      <g filter={layer.shadowBlur ? `url(#${filter})` : undefined}>
        <g transform={`scale(${layer.size})`}>{letters(layer.shadowColor, layer.shadowColor)}</g>
      </g>
    </g>}
    {layer.background && <rect {...bounds} rx={layer.backgroundRadius} fill={layer.backgroundColor} fillOpacity={layer.backgroundOpacity / 100} />}
    <g transform={`scale(${layer.size})`}>{letters(layer.color, layer.outlineColor)}</g>
  </g>;
}

function Layer({ layer, selected, editing, scale, size, handles, disabled, shapeText, onStatus, onEdit, onSelect,
  onDrag, onKeyboard, onFocus }: {
  layer: TextLayer; selected: boolean; editing: boolean; scale: number; size: Size; handles: SVGGElement | null; disabled: boolean;
  shapeText: TextCanvasProps['shapeText']; onStatus: TextCanvasProps['onStatus'];
  onEdit: () => void; onSelect: () => void; onKeyboard: (layer: TextLayer) => void;
  onFocus: (node: SVGGElement | null) => void;
  onDrag: (event: PointerEvent<SVGGElement>, layer: TextLayer, shape: TextShape, centers?: HandleCenters) => void;
}) {
  const drawn = useShape(layer, shapeText, onStatus);
  const shape = drawn ?? placeholder;
  const bounds = textBounds(shape, layer);
  const hit = 22 / scale;
  const radius = 6 / scale;
  const halfWidth = Math.max(bounds.width / 2, hit);
  const halfHeight = Math.max(bounds.height / 2, hit);
  const handleX = bounds.x + bounds.width / 2 + halfWidth;
  const handleY = bounds.y + bounds.height / 2 + halfHeight;
  const handlePoint = (x: number, y: number) => {
    const point = rotatePoint({ x, y }, layer.rotation);
    const insetX = Math.min(hit, size.width / 2);
    const insetY = Math.min(hit, size.height / 2);
    return {
      x: clamp(layer.x + point.x, insetX, size.width - insetX),
      y: clamp(layer.y + point.y, insetY, size.height - insetY),
    };
  };
  const rotate = handlePoint(0, bounds.y - hit - radius);
  const rotateAnchor = rotatePoint({ x: 0, y: bounds.y }, layer.rotation);
  const resize = handlePoint(handleX, handleY);
  const label = layer.text.trim().replace(/\s+/g, ' ').slice(0, 75) || 'Empty text';
  return <g transform={`translate(${layer.x} ${layer.y}) rotate(${layer.rotation})`}
    data-text-position={`${layer.x},${layer.y},${layer.rotation},${layer.size}`}>
    {drawn && !editing && <Artwork layer={layer} shape={shape} />}
    {!editing && !disabled && <>
      <g className="text-layer-target" role="button" tabIndex={0} aria-label={`Text layer ${label}`} ref={selected ? onFocus : undefined}
        aria-pressed={selected} onFocus={onSelect}
        onPointerDown={event => onDrag(event, layer, shape)} onDoubleClick={onEdit}
        onKeyDown={event => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            onSelect();
            onEdit();
          }
        }}>
        <rect x={bounds.x + bounds.width / 2 - halfWidth} y={bounds.y + bounds.height / 2 - halfHeight}
          width={halfWidth * 2} height={halfHeight * 2} fill="transparent" />
        <rect className="text-layer-border" {...bounds} />
      </g>
      {selected && handles && createPortal(<>
        <line className="text-layer-border" x1={layer.x + rotateAnchor.x} y1={layer.y + rotateAnchor.y} x2={rotate.x} y2={rotate.y} />
        {([
          ['rotate', rotate, 'Rotate text layer'],
          ['resize', resize, 'Resize text layer'],
        ] as const).map(([action, { x, y }, name]) => <g className="text-layer-handle" key={action} data-action={action}
          role="button" tabIndex={0} aria-label={name} onPointerDown={event => onDrag(event, layer, shape, { rotate, resize })}
          onKeyDown={event => {
            if (!['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'].includes(event.key)) return;
            event.preventDefault();
            event.stopPropagation();
            const amount = (event.key === 'ArrowUp' || event.key === 'ArrowRight' ? 1 : -1) * (event.shiftKey ? 10 : 1);
            onKeyboard(action === 'rotate'
              ? { ...layer, rotation: ((layer.rotation + amount + 540) % 360) - 180 }
              : { ...layer, size: clamp(layer.size + amount, 1, 8192) });
          }}>
          <circle className="text-handle-touch-target" cx={x} cy={y} r={hit} fill="transparent" />
          <circle cx={x} cy={y} r={10 / scale} fill="transparent" />
          <circle className="text-handle-dot" cx={x} cy={y} r={radius} />
        </g>)}
      </>, handles)}
    </>}
  </g>;
}

function InlineText({ layer, size, onDone }: { layer: TextLayer; size: Size; onDone: (text?: string) => void }) {
  const editor = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState(layer.text);
  const finished = useRef(false);
  const finish = (value?: string) => {
    if (finished.current) return;
    finished.current = true;
    onDone(value);
  };
  useEffect(() => {
    editor.current?.focus({ preventScroll: true });
    editor.current?.select();
    editor.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  return <textarea ref={editor} className="text-inline-input" data-preview-edit aria-label="Edit text on canvas"
    title="Use Ctrl/⌘+Enter to finish or Escape to cancel." value={text} maxLength={maxTextLength}
    style={{ left: `${clamp(layer.x / size.width * 100, 8, 92)}%`, top: `${clamp(layer.y / size.height * 100, 12, 88)}%` }}
    onChange={event => setText(event.currentTarget.value)} onBlur={() => finish(text)}
    onPointerDown={event => event.stopPropagation()} onKeyDown={event => {
      if (event.key === 'Escape' || (event.key === 'Enter' && (event.ctrlKey || event.metaKey))) {
        event.preventDefault();
        event.stopPropagation();
        finish(event.key === 'Escape' ? undefined : text);
      }
    }} />;
}

type TextCanvasProps = {
  size: Size;
  layers: readonly TextLayer[];
  selection?: string;
  editing?: string;
  disabled: boolean;
  shapeText: (style: TextShapeStyle) => Promise<TextShape>;
  onChange: (layer: TextLayer) => void;
  onSelect: (id?: string) => void;
  onEdit: (id: string) => void;
  onEditDone: (layer: TextLayer, text?: string) => void;
  onStatus: (id: string, message: string) => void;
};

export default function TextCanvas({ size, layers, selection, editing, disabled, shapeText,
  onSelect, onEdit, onEditDone, onChange, onStatus }: TextCanvasProps) {
  const svg = useRef<SVGSVGElement>(null);
  const focusedLayer = useRef<SVGGElement>(null);
  const drag = useRef<{
    action: Action; pointerId: number; start: Point; layer: TextLayer; shape: TextShape;
    frame: DOMRect; latest?: TextLayer;
  }>(null);
  const [scale, setScale] = useState(1);
  const [handles, setHandles] = useState<SVGGElement | null>(null);
  const [draft, setDraft] = useState<(TextLayer & Guides)>();
  const editingLayer = layers.find(layer => layer.id === editing && !layer.hidden);
  const wasEditing = useRef(false);
  useEffect(() => {
    if (wasEditing.current && !editingLayer) focusedLayer.current?.focus({ preventScroll: true });
    wasEditing.current = Boolean(editingLayer);
  }, [editingLayer]);
  useEffect(() => {
    const node = svg.current;
    if (!node) return;
    const measure = () => setScale(node.getBoundingClientRect().width / size.width || 1);
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(node);
    const zoom = new MutationObserver(measure);
    if (node.parentElement?.parentElement?.parentElement) {
      zoom.observe(node.parentElement.parentElement.parentElement, { attributes: true, attributeFilter: ['style'] });
    }
    return () => { resize.disconnect(); zoom.disconnect(); };
  }, [size.width]);

  function pointer(event: PointerEvent, frame: DOMRect) {
    const point = framePoint({ x: event.clientX, y: event.clientY }, frame);
    return { x: size.width * point.x, y: size.height * point.y };
  }
  function startDrag(event: PointerEvent<SVGGElement>, layer: TextLayer, shape: TextShape, centers?: HandleCenters) {
    if (disabled || event.button !== 0 || !svg.current || event.currentTarget.closest('.is-pan-tool')) return;
    event.stopPropagation();
    event.preventDefault();
    const frame = svg.current.getBoundingClientRect();
    const start = pointer(event, frame);
    const action = centers ? textHandleAt(start, centers) : 'move';
    const target = centers ? handles?.querySelector<SVGGElement>(`[data-action="${action}"]`) : event.currentTarget;
    target?.focus({ preventScroll: true });
    if (event.isTrusted) target?.setPointerCapture(event.pointerId);
    onSelect(layer.id);
    drag.current = { action, pointerId: event.pointerId, start, layer, shape, frame };
  }
  function move(event: PointerEvent<SVGSVGElement>) {
    const state = drag.current;
    if (!state || state.pointerId !== event.pointerId || disabled) return;
    const { action, start, layer, shape, frame } = state;
    const next = pointer(event, frame);
    const dx = next.x - start.x;
    const dy = next.y - start.y;
    if (!state.latest && Math.hypot(dx, dy) * scale < 2) return;
    let update: TextLayer & Guides;
    if (action === 'rotate') {
      update = { ...layer, rotation: textAngle(layer, start, next, layer.rotation) };
    } else if (action === 'resize') {
      const size = resizeText(layer, start, next, layer.size);
      update = { ...layer, size };
    } else {
      const position = { x: clamp(layer.x + dx, 0, size.width), y: clamp(layer.y + dy, 0, size.height) };
      const snapped = snapText(position, size, textBounds(shape, layer), layer.rotation, 6 / scale);
      update = { ...layer, x: snapped.x, y: snapped.y, guideX: snapped.guideX, guideY: snapped.guideY };
    }
    state.latest = update;
    setDraft(update);
  }
  function end(event: PointerEvent<SVGSVGElement>, commit: boolean) {
    const state = drag.current;
    if (!state || state.pointerId !== event.pointerId) return;
    drag.current = null;
    setDraft(undefined);
    if (commit && !disabled && state.latest) {
      const { x, y, rotation, size } = state.latest;
      onChange({ ...state.layer, x, y, rotation, size });
    }
  }
  return <div className="text-canvas">
    <svg ref={svg} className="text-overlay" data-preview-edit viewBox={`0 0 ${size.width} ${size.height}`}
      aria-label="Text layers on image" onPointerMove={move} onPointerUp={event => end(event, true)}
      onPointerCancel={event => end(event, false)} onLostPointerCapture={event => end(event, false)}>
      {layers.filter(layer => !layer.hidden).map(layer => <Layer key={layer.id}
        layer={draft?.id === layer.id ? draft : layer} selected={selection === layer.id} editing={editing === layer.id}
        scale={scale} size={size} handles={handles} disabled={disabled} shapeText={shapeText} onStatus={onStatus} onDrag={startDrag}
        onKeyboard={onChange} onFocus={node => { focusedLayer.current = node; }} onSelect={() => onSelect(layer.id)}
        onEdit={() => onEdit(layer.id)} />)}
      {draft?.guideX !== undefined && <line className="text-snap-guide" x1={draft.guideX} x2={draft.guideX} y1={0} y2={size.height} />}
      {draft?.guideY !== undefined && <line className="text-snap-guide" y1={draft.guideY} y2={draft.guideY} x1={0} x2={size.width} />}
      <g ref={setHandles} />
    </svg>
    {editingLayer && !disabled && <InlineText key={editingLayer.id} layer={editingLayer} size={size}
      onDone={text => onEditDone(editingLayer, text)} />}
  </div>;
}
