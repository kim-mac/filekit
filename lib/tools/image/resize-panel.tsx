import { useEffect, useState } from 'react';
import { isMobileDevice } from '../../core/device';
import { OptionLabel } from '../../../components/ui/option-tip';
import { OptionInput } from '../../../components/ui/control-hint';
import { Select } from '../../../components/ui/select';
import type { ImageToolContext } from './context';
import { fitWithinEdge, type Size } from './geometry';
import { imageOptionTips } from './option-tips';
import { resizeLimitError } from './resize';

const presets = [
  ['custom', 'Custom'], ['half', '50%'], ['hd', '1080p'],
  ['wide', '1920 px wide'], ['square', 'Instagram 1080 × 1080'],
] as const;
type Preset = typeof presets[number][0];
const dimension = (value: number) => Math.min(Number.MAX_SAFE_INTEGER, Math.max(1, Math.round(value)));

function DimensionField({ axis, units, amount, onChange }: {
  axis: keyof Size;
  units: 'px' | '%';
  amount: number | '';
  onChange: (amount: number) => void;
}) {
  const [text, setText] = useState<string>();
  const id = `resize-${axis}`;
  return <div>
    <OptionLabel htmlFor={id} tip={imageOptionTips.resize[axis]} />
    <OptionInput type="number" id={id} required placeholder="—" min={units === 'px' ? 1 : .000001} step={units === 'px' ? 1 : 'any'}
      value={text ?? amount} onBlur={() => setText(undefined)} onChange={event => {
        setText(event.currentTarget.value);
        onChange(event.currentTarget.valueAsNumber);
      }} />
  </div>;
}

export default function ResizePanel({ value, context, onChange }: {
  value: Size;
  context: ImageToolContext;
  onChange: (size: Size) => void;
}) {
  const [preset, setPreset] = useState<Preset>('custom');
  const [units, setUnits] = useState<'px' | '%'>('px');
  const [locked, setLocked] = useState(true);
  const source = context.size;
  const tips = imageOptionTips.resize;
  const error = resizeLimitError(value, isMobileDevice());
  const cap = context.exportMaxEdge;
  const result = cap ? fitWithinEdge(value, cap) : value;
  useEffect(() => setPreset('custom'), [context.original, context.editKey]);

  function choose(next: Preset) {
    setPreset(next);
    if (next === 'custom') return;
    setLocked(next !== 'square');
    if (next === 'square') {
      onChange({ width: 1080, height: 1080 });
      return;
    }
    const factor = next === 'half' ? 0.5 : next === 'wide' ? 1920 / source.width
      : Math.min(1920 / source.width, 1080 / source.height);
    onChange({ width: dimension(source.width * factor), height: dimension(source.height * factor) });
  }

  function change(axis: keyof Size, amount: number) {
    if (!Number.isFinite(amount) || amount <= 0) return;
    const pixels = dimension(units === '%' ? amount * source[axis] / 100 : amount);
    const other = axis === 'width' ? 'height' : 'width';
    setPreset('custom');
    onChange({ ...value, [axis]: pixels, [other]: locked ? dimension(pixels * source[other] / source[axis]) : value[other] });
  }

  return <div className="option-fields resize-fields">
    <div className="resize-pair">
      <div><OptionLabel htmlFor="resize-preset" tip={tips.preset} />
        <Select id="resize-preset" value={preset} onChange={event => choose(event.target.value as Preset)}>
          {presets.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </Select>
      </div>
      <div><OptionLabel htmlFor="resize-units" tip={tips.units} />
        <Select id="resize-units" value={units} onChange={event => setUnits(event.target.value === '%' ? '%' : 'px')}>
          <option value="px">Pixels (px)</option><option value="%">Percent (%)</option>
        </Select>
      </div>
    </div>
    <div className="resize-pair">
      {(['width', 'height'] as const).map(axis => <DimensionField key={`${axis}-${units}`} axis={axis} units={units}
        amount={!context.original ? '' : units === 'px' ? value[axis] : Number((value[axis] * 100 / source[axis]).toFixed(6))}
        onChange={amount => change(axis, amount)} />)}
    </div>
    <div className="resize-lock">
      <OptionInput id="resize-lock" type="checkbox" checked={locked} onChange={event => setLocked(event.target.checked)} />
      <OptionLabel htmlFor="resize-lock" tip={tips.lock} />
    </div>
    {context.original && <p className="setting-row">Resulting dimensions <output aria-label="Resulting dimensions">{result.width.toLocaleString('en-US')} × {result.height.toLocaleString('en-US')} px</output></p>}
    {context.original && (error || cap || isMobileDevice()) && <p className="section-note" role="status">
      {error ?? (cap ? `Background removal limits this image to ${cap.toLocaleString('en-US')} px on the longest side.` : 'Resize supports up to 16 MP and 8,192 px per side on mobile.')}
    </p>}
  </div>;
}
