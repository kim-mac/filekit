import { OptionLabel } from '../../../components/ui/option-tip';
import { defaultConvertOptions } from './formats';
import { imageOptionTips } from './option-tips';
import { OutputEstimate } from '../../../components/workspace/output-estimate';
import { Button } from '../../../components/ui/button';
import { ChoiceGroup } from '../../../components/ui/choice-group';
import { useEffect, useId, useRef, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { FlipHorizontal2, FlipVertical2, RotateCcw, RotateCw } from 'lucide-react';
import type { ImageToolContext } from './context';
import { adjustCropBounds, centeredCrop, cropHandles as handles, type CropHandle as Handle } from '../../core/crop-bounds';
import { useCropDrag } from './use-crop-drag';
import { cropPresets, type CropOptions, type CropPreset } from './crop';
import {
  combineOrientations, editGeometry, fullGeometry, geometrySize, orientBounds, orientedSize, orientationMatrix,
  type Orientation, type Size,
} from './geometry';

const transformControls = [
  { label: 'Rotate left', shortcut: 'Shift+R', orientation: 8, Icon: RotateCcw },
  { label: 'Rotate right', shortcut: 'R', orientation: 6, Icon: RotateCw },
  { label: 'Flip horizontal', shortcut: 'H', orientation: 2, Icon: FlipHorizontal2 },
  { label: 'Flip vertical', shortcut: 'V', orientation: 4, Icon: FlipVertical2 },
] as const;

export function CropEditor({ value, context, onChange, children, label = 'Crop box' }: PanelProps & {
  children?: ReactNode; label?: string;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const instructions = useId();
  const { bounds, orientation, preset = 'Free' } = value;
  const size = orientedSize(context.size, orientation);
  const sourceIsTransposed = orientation >= 5;
  const { left, top, right, bottom } = bounds;
  const { width, height } = size;
  const { setDraftSize } = context;

  useEffect(() => {
    setDraftSize({ width, height });
    return () => setDraftSize(undefined);
  }, [width, height, setDraftSize]);

  useEffect(() => {
    const cropBox = box.current;
    if (!cropBox) return;
    // Opening the tool places keyboard and touch users at the image.
    cropBox.focus({ preventScroll: true });
    cropBox.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, []);

  const drag = useCropDrag(context.disabled, size, cropPresets[preset]);

  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    const next = drag.moveDrag(event);
    if (next) onChange({ ...value, bounds: next });
  }

  function finishDrag(event: PointerEvent<HTMLDivElement>) {
    const initial = drag.finishDrag(event);
    if (initial && event.type === 'pointercancel') onChange({ ...value, bounds: initial });
  }

  function nudge(event: KeyboardEvent<HTMLElement>, handle: Handle) {
    const directions = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as const;
    if (context.disabled || !Object.hasOwn(directions, event.key) || !viewport.current) return;
    event.preventDefault();
    event.stopPropagation();
    const [x, y] = directions[event.key as keyof typeof directions];
    const step = event.shiftKey ? 10 : 1;
    const visible = viewport.current.getBoundingClientRect();
    const dx = x * step / Math.min(size.width, visible.width);
    const dy = y * step / Math.min(size.height, visible.height);
    onChange({ ...value, bounds: adjustCropBounds(bounds, handle, dx, dy, size, cropPresets[preset]) });
  }

  return (
    <div className="crop-editor" onPointerDown={(event) => event.stopPropagation()} onPointerUp={(event) => event.stopPropagation()}>
      <div className="crop-viewport" ref={viewport} style={{
        aspectRatio: size.width / size.height,
        width: `min(100cqw, ${100 * size.width / size.height}cqh)`,
      }}>
        {context.previewUrl && (
          /* eslint-disable-next-line @next/next/no-img-element -- The source is a local preview Blob. */
          <img
            className="crop-source" alt="" src={context.previewUrl} draggable={false}
            style={{
              width: sourceIsTransposed ? `${100 * size.height / size.width}%` : '100%',
              height: sourceIsTransposed ? `${100 * size.width / size.height}%` : '100%',
              transform: `translate(-50%, -50%) matrix(${orientationMatrix[orientation].join(',')},0,0)`,
            }}
          />
        )}
        <div
          ref={box} className="crop-box" role="group" aria-label={label} aria-describedby={instructions}
          tabIndex={context.disabled ? -1 : 0} aria-disabled={context.disabled}
          style={{ borderRadius: value.shape === 'circle' ? '50%' : undefined, left: `${left * 100}%`, top: `${top * 100}%`, right: `${(1 - right) * 100}%`, bottom: `${(1 - bottom) * 100}%` }}
          onPointerDown={(event) => drag.startDrag(event, 'move', bounds, viewport.current)}
          onPointerMove={moveDrag}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
          onLostPointerCapture={finishDrag}
          onKeyDown={(event) => nudge(event, 'move')}
        >
          {(Object.keys(handles) as (keyof typeof handles)[]).map((corner) => (
            <button
              key={corner} className={`crop-handle ${corner}`} type="button"
              aria-label={`Resize crop from ${corner.replace('-', ' ')}`} disabled={context.disabled}
              onPointerDown={(event) => drag.startDrag(event, corner, bounds, viewport.current)}
              onKeyDown={(event) => nudge(event, corner)}
            />
          ))}
        </div>
        <span id={instructions} className="sr-only">Drag the box or its corners. Use arrow keys to move the focused box or corner.</span>
        {children}
      </div>
    </div>
  );
}

interface PanelProps {
  readonly context: Pick<ImageToolContext, 'size' | 'previewUrl' | 'setDraftSize' | 'disabled'>;
  readonly value: CropOptions;
  readonly onChange: (value: CropOptions) => void;
}

export default function CropOptionsPanel({ value, context, onChange }: PanelProps & { context: ImageToolContext }) {
  const { orientation, bounds, preset = 'Free' } = value;
  const dimension = geometrySize(editGeometry(fullGeometry(context.size), bounds, orientation));

  function transform(next: Orientation) {
    const turnsQuarter = next === 6 || next === 8;
    let nextPreset = preset;
    if (turnsQuarter) {
      if (preset === '16:9') nextPreset = '9:16';
      if (preset === '9:16') nextPreset = '16:9';
      if (preset === '4:5') nextPreset = 'Free';
    }
    onChange({
      ...value, orientation: combineOrientations(orientation, next), bounds: orientBounds(bounds, next), preset: nextPreset,
    });
  }

  useEffect(() => {
    function keydown(event: globalThis.KeyboardEvent) {
      if (context.disabled || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
      const key = `${event.shiftKey ? 'Shift+' : ''}${event.key.toUpperCase()}`;
      const control = transformControls.find(({ shortcut }) => shortcut === key);
      if (!control) return;
      event.preventDefault();
      transform(control.orientation);
    }
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  });

  return (
    <div className="option-fields">
      {context.previewTarget && createPortal(<CropEditor context={context} value={value} onChange={onChange} />, context.previewTarget)}
      <fieldset>
        <legend><OptionLabel tip={imageOptionTips.crop.shape} /></legend>
        <ChoiceGroup label="Shape" items={[{ value: 'rectangle', label: 'Rectangle' }, { value: 'circle', label: 'Circle' }] as const}
          value={value.shape ?? 'rectangle'} disabled={context.disabled} onChange={shape =>
            onChange({ ...value, shape, preset: shape === 'circle' ? '1:1' : 'Free',
              bounds: shape === 'circle' ? centeredCrop(orientedSize(context.size, orientation), 1) : bounds })} />
      </fieldset>
      {value.shape === 'circle' ? <p className="section-note">Circle exports as PNG with a transparent background</p> : <fieldset>
        <legend><OptionLabel tip={imageOptionTips.crop.ratio} /></legend>
        <ChoiceGroup label="Crop ratio" className="crop-ratios"
          items={(Object.keys(cropPresets) as CropPreset[]).map(name => ({ value: name, label: name }))}
          value={preset} disabled={context.disabled} onChange={name => {
            const aspect = cropPresets[name];
            onChange({ ...value, preset: name, bounds: aspect ? centeredCrop(orientedSize(context.size, orientation), aspect) : bounds });
          }} />
      </fieldset>}
      <div className="transform-controls" role="group" aria-label="Rotate and flip">
        {transformControls.map(({ label, shortcut, orientation: next, Icon }) => (
          <Button
            key={label} type="button" variant="outline" aria-keyshortcuts={shortcut}
            title={`${label} (${shortcut})`} onClick={() => transform(next)}
          >
            <Icon aria-hidden /> {label}
          </Button>
        ))}
      </div>
      {context.original && <>
        <p className="setting-row">Image size <output className="crop-size" aria-label="Crop size">{dimension.width} × {dimension.height} px</output></p>
        <OutputEstimate estimator={context.estimator} preview={context.previewBlob} output={value.shape === 'circle' ? defaultConvertOptions : context.output}
          size={dimension} crop={{ bounds, orientation }} paused={context.disabled} />
      </>}
      <p className="section-note" id="crop-instructions">Drag the box or its corners. Use arrow keys to move the focused box or corner.</p>
    </div>
  );
}
