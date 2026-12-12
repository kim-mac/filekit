import { useRef, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { fillBounds, gridSlices, slices, unit, type CropPosition } from '../../../lib/social/layout';
import type { SocialOptions, socialComposition } from '../../../lib/social/options';
import type { SocialTool } from '../../../lib/social/presets';
import type { Size } from '../../../lib/tools/image/geometry';

export function SocialCanvas({ url, source, tool, options, layout, disabled, onPosition }: {
  url: string; source: Size; tool: SocialTool; options: SocialOptions; layout: ReturnType<typeof socialComposition>;
  disabled: boolean; onPosition: (position: CropPosition) => void;
}) {
  const drag = useRef<{ x: number; y: number; start: CropPosition; pointer: number }>(null);
  const position = options.kind !== 'card' && options.mode === 'fill' ? options.position : undefined;
  const bounds = position && fillBounds(source, layout, position);
  const xRange = bounds ? Math.max(0, 1 - (bounds.right - bounds.left)) : 0;
  const yRange = bounds ? Math.max(0, 1 - (bounds.bottom - bounds.top)) : 0;
  const movable = Boolean(position && !disabled && (xRange > .00001 || yRange > .00001));
  const zones = tool.kind === 'size' && options.kind === 'size' && options.safeZone ? tool.zones : [];
  const pieces = tool.kind === 'grid' ? gridSlices(layout.rows, layout.tile) : tool.kind === 'carousel' ? slices(layout.columns, 1, layout.tile) : [];

  function move(event: PointerEvent<HTMLDivElement>) {
    if (!movable || drag.current?.pointer !== event.pointerId || !drag.current) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const { start, x, y } = drag.current;
    onPosition({
      x: xRange ? unit(start.x - (event.clientX - x) / rect.width * (1 - xRange) / xRange) : start.x,
      y: yRange ? unit(start.y - (event.clientY - y) / rect.height * (1 - yRange) / yRange) : start.y,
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
        if (!movable || !position || event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { x: event.clientX, y: event.clientY, start: position, pointer: event.pointerId };
      }} onPointerMove={move} onLostPointerCapture={() => { drag.current = null; }} onKeyDown={nudge}>
      <img src={url} alt={`${tool.name} preview`} draggable={false} />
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
