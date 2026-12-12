import { useEffect, useRef, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { fillBounds, gridSlices, slices, unit, type CropPosition } from '../../../lib/social/layout';
import type { SocialOptions, socialComposition } from '../../../lib/social/options';
import type { SocialTool } from '../../../lib/social/presets';
import { useCropDrag } from '../../../lib/tools/image/use-crop-drag';
import type { Bounds, Size } from '../../../lib/tools/image/geometry';

export function SocialCanvas({ url, source, tool, options, layout, disabled, onPosition }: {
  url: string; source: Size; tool: SocialTool; options: SocialOptions; layout: ReturnType<typeof socialComposition>;
  disabled: boolean; onPosition: (position: CropPosition) => void;
}) {
  const drag = useCropDrag(disabled, source, layout.width / layout.height);
  const image = useRef<HTMLImageElement>(null);
  const frame = useRef<number | undefined>(undefined);
  const pending = useRef<Bounds | undefined>(undefined);
  useEffect(() => () => {
    if (frame.current !== undefined) cancelAnimationFrame(frame.current);
  }, []);
  const position = options.kind !== 'card' && options.mode === 'fill' ? options.position : undefined;
  const bounds = position && fillBounds(source, layout, position);
  const xRange = bounds ? Math.max(0, 1 - (bounds.right - bounds.left)) : 0;
  const yRange = bounds ? Math.max(0, 1 - (bounds.bottom - bounds.top)) : 0;
  const movable = Boolean(position && !disabled && (xRange > .00001 || yRange > .00001));
  const zones = tool.kind === 'size' && options.kind === 'size' && options.safeZone ? tool.zones : [];
  const pieces = tool.kind === 'grid' ? gridSlices(layout.rows, layout.tile) : tool.kind === 'carousel' ? slices(layout.columns, 1, layout.tile) : [];

  function transform(crop: Bounds) {
    return `translate3d(${-100 * crop.left}%, ${-100 * crop.top}%, 0)`;
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const next = drag.moveDrag(event, true);
    if (!next) return;
    pending.current = next;
    if (frame.current === undefined) frame.current = requestAnimationFrame(() => {
      frame.current = undefined;
      if (image.current && pending.current) image.current.style.transform = transform(pending.current);
    });
  }

  function finish(event: PointerEvent<HTMLDivElement>) {
    const initial = drag.finishDrag(event);
    if (!initial || !position) return;
    if (frame.current !== undefined) cancelAnimationFrame(frame.current);
    frame.current = undefined;
    const next = event.type === 'pointercancel' ? undefined : pending.current;
    pending.current = undefined;
    if (image.current) image.current.style.transform = transform(next ?? initial);
    if (next) onPosition({
      x: xRange ? unit(next.left / xRange) : position.x,
      y: yRange ? unit(next.top / yRange) : position.y,
    });
  }

  function nudge(event: KeyboardEvent<HTMLDivElement>) {
    if (!movable || !position) return;
    const moves = { ArrowLeft: [.05, 0], ArrowRight: [-.05, 0], ArrowUp: [0, .05], ArrowDown: [0, -.05] };
    if (event.key === 'Home') {
      event.preventDefault();
      onPosition({ x: .5, y: .5 });
    } else if (Object.hasOwn(moves, event.key)) {
      event.preventDefault();
      const [x, y] = moves[event.key as keyof typeof moves];
      onPosition({ x: xRange ? unit(position.x + x) : position.x, y: yRange ? unit(position.y + y) : position.y });
    }
  }

  return <div className="preview-plane">
    <div className="social-frame" aria-label={movable ? 'Reposition crop with arrow keys. Home centers the crop.' : 'Output preview'}
      role="group" tabIndex={movable ? 0 : undefined} data-movable={movable || undefined}
      style={{ '--social-ratio': layout.width / layout.height } as CSSProperties}
      onPointerDown={event => {
        if (movable && bounds) drag.startDrag(event, 'move', bounds, event.currentTarget);
      }} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish} onKeyDown={nudge}>
      <img ref={image} style={bounds ? {
        width: `${100 / (1 - xRange)}%`, height: `${100 / (1 - yRange)}%`, transform: transform(bounds),
      } : undefined} src={url} alt={`${tool.name} preview`} draggable={false} />
      {zones.map(zone => <span key={zone.name} className={`social-zone social-zone-${zone.kind}`} aria-hidden
        style={zone.kind === 'circle' ? undefined : { left: `${zone.x * 100}%`, top: `${zone.y * 100}%`,
          width: `${zone.width * 100}%`, height: `${zone.height * 100}%` }} />)}
      {pieces.map(({ number, x, y, width, height }) => <span key={number} className="social-piece"
        style={{ left: `${100 * x / layout.width}%`, top: `${100 * y / layout.height}%`,
          width: `${100 * width / layout.width}%`, height: `${100 * height / layout.height}%` }}>
        <span aria-label={`${tool.kind === 'grid' ? 'Post' : 'Slide'} ${number}`}>{number}</span>
      </span>)}
    </div>
  </div>;
}
