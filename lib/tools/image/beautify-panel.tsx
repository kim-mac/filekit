import { useId, useLayoutEffect } from 'react';
import { Shuffle } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { ColorField } from '../../../components/ui/color-field';
import { OptionInput } from '../../../components/ui/control-hint';
import { NumberInput } from '../../../components/ui/field-inputs';
import { Notice } from '../../../components/ui/notice';
import { OptionCheckbox, OptionLabel, type OptionTipText } from '../../../components/ui/option-tip';
import { Select, SelectOption } from '../../../components/ui/select';
import { Slider } from '../../../components/ui/slider';
import { Tooltip, TooltipContent, TooltipTrigger } from '../../../components/ui/tooltip';
import { BeautifyBackgroundPicker } from './beautify-background-picker';
import {
  abstractPalettes, beautifyBorders, beautifyCanvases, beautifyCaptions, beautifyFrames,
  beautifyImageModes, beautifyImagePositions, beautifyLayout, beautifyShadows, defaultBeautify, type BeautifyOptions,
} from './beautify-options';
import type { ImageToolContext } from './context';
import { imageOptionTips } from './option-tips';
import { formatDimensions } from './size-estimate';
import './beautify-panel.css';

const tips = imageOptionTips.beautify;
const paletteChoices = Object.keys(abstractPalettes).map(name => [name, name] as const);

function Choice<Value extends string>({ tip, value, choices, onChange }: {
  tip: OptionTipText; value: Value; choices: readonly (readonly [string, string])[]; onChange: (value: Value) => void;
}) {
  const id = useId();
  return <div className="field">
    <OptionLabel htmlFor={id} tip={tip} />
    <Select id={id} value={value} onValueChange={next => onChange(next as Value)}>
      {choices.map(([key, label]) => <SelectOption key={key} value={key}>{label}</SelectOption>)}
    </Select>
  </div>;
}

function Range({ tip, value, min = 0, max, unit, onChange }: {
  tip: OptionTipText; value: number; min?: number; max: number; unit: string; onChange: (value: number) => void;
}) {
  const id = useId();
  return <div className="quality-field">
    <div className="option-value-label">
      <OptionLabel tip={tip} descriptionId={id} />
      <output>{value}{unit}</output>
    </div>
    <Slider className="h-11" aria-label={tip[0]} aria-describedby={id}
      min={min} max={max} value={[value]} onValueChange={([next]) => onChange(next)} />
  </div>;
}

function CanvasDimension({ tip, value, onChange }: { tip: OptionTipText; value: number; onChange: (value: number) => void }) {
  const id = useId();
  return <div>
    <OptionLabel htmlFor={id} tip={tip} />
    <NumberInput id={id} suffix="px" min={1} max={8192} value={value} onChange={event => {
      const next = event.currentTarget.valueAsNumber;
      if (Number.isInteger(next) && next >= 1 && next <= 8192) onChange(next);
    }} />
  </div>;
}

export default function BeautifyPanel({ value, context, onChange }: {
  value: BeautifyOptions; context: ImageToolContext; onChange: (value: BeautifyOptions) => void;
}) {
  const captionId = useId();
  const { original, setBeautifyDraft, beautifyHistory } = context;
  const hasDraft = Boolean(original && (!beautifyHistory || value !== defaultBeautify));
  const { size, limited, scale } = beautifyLayout(context.size, value, context.mobile);
  useLayoutEffect(() => {
    if (hasDraft && value !== defaultBeautify) setBeautifyDraft?.(value);
    return () => setBeautifyDraft?.(undefined);
  }, [hasDraft, value, setBeautifyDraft]);

  const set = <Key extends keyof BeautifyOptions>(key: Key, next: BeautifyOptions[Key]) => onChange({ ...value, [key]: next });
  const setColor = (index: number, color: string) => {
    const colors: [string, string, string] = [...value.colors];
    colors[index] = color;
    set('colors', colors);
  };

  return <div className="option-fields">
    <div className="option-fields beautify-settings">
      <Choice tip={tips.canvas} value={value.canvas} choices={Object.entries(beautifyCanvases)} onChange={next => set('canvas', next)} />
      {value.canvas === 'custom' && <div className="resize-pair">
        <CanvasDimension tip={tips.width} value={value.customWidth} onChange={next => set('customWidth', next)} />
        <CanvasDimension tip={tips.height} value={value.customHeight} onChange={next => set('customHeight', next)} />
      </div>}
      <BeautifyBackgroundPicker value={value} context={context} onChange={onChange}
        canvasSize={{ width: size.width / scale, height: size.height / scale }} />
      {value.background === 'gradient' && value.preset === 'custom' && <>
        <ColorField tip={tips.first} value={value.colors[0]} onChange={next => setColor(0, next)} />
        <ColorField tip={tips.second} value={value.colors[1]} onChange={next => setColor(1, next)} />
        <OptionCheckbox tip={tips.three} checked={value.threeColors} onChange={event => set('threeColors', event.currentTarget.checked)} />
        {value.threeColors && <ColorField tip={tips.third} value={value.colors[2]} onChange={next => setColor(2, next)} />}
        <Range tip={tips.angle} value={value.angle} max={360} unit="°" onChange={next => set('angle', next)} />
      </>}
      {value.background === 'abstract' && <>
        <Choice tip={tips.palette} value={value.palette} choices={paletteChoices} onChange={next => set('palette', next)} />
        <Tooltip>
          <TooltipTrigger asChild>
            <Button className="min-h-11" type="button" variant="outline" onClick={() => {
              const seed = crypto.getRandomValues(new Uint32Array(1))[0];
              const previous = value.abstractSeeds?.[value.abstract] ?? value.seed;
              set('abstractSeeds', { ...value.abstractSeeds, [value.abstract]: seed === previous ? (seed + 1) >>> 0 : seed });
            }}><Shuffle aria-hidden /> Shuffle</Button>
          </TooltipTrigger>
          <TooltipContent>Draw a new variation with this palette.</TooltipContent>
        </Tooltip>
      </>}
      {value.background === 'solid' && <ColorField tip={tips.solid} value={value.solid} onChange={next => set('solid', next)} />}
      {value.background === 'custom-image' && <>
        <Choice tip={tips.imageMode} value={value.imageMode} choices={Object.entries(beautifyImageModes)} onChange={next => set('imageMode', next)} />
        <Choice tip={tips.imagePosition} value={value.imagePosition} choices={Object.entries(beautifyImagePositions)}
          onChange={next => set('imagePosition', next)} />
        <Range tip={tips.imageBlur} value={value.imageBlur} max={100} unit="%" onChange={next => set('imageBlur', next)} />
        <Range tip={tips.imageOverlay} value={value.imageOverlay} min={-100} max={100} unit="%" onChange={next => set('imageOverlay', next)} />
      </>}
      <Range tip={tips.padding} value={value.padding} max={256} unit=" px" onChange={next => set('padding', next)} />
      <Range tip={tips.radius} value={value.radius} max={128} unit=" px" onChange={next => set('radius', next)} />
      <Choice tip={tips.shadow} value={value.shadow} choices={Object.entries(beautifyShadows)} onChange={next => set('shadow', next)} />
      {value.shadow !== 'none' && <Range tip={tips.opacity} value={value.opacity} max={100} unit="%" onChange={next => set('opacity', next)} />}
      <Choice tip={tips.border} value={value.border} choices={Object.entries(beautifyBorders)} onChange={next => set('border', next)} />
      <Choice tip={tips.frame} value={value.frame} choices={Object.entries(beautifyFrames)} onChange={next => set('frame', next)} />
      <Choice tip={tips.caption} value={value.caption} choices={Object.entries(beautifyCaptions)} onChange={next => set('caption', next)} />
      {value.caption !== 'none' && <>
        <div className="field">
          <OptionLabel htmlFor={captionId} tip={tips.text} />
          <OptionInput id={captionId} type="text" value={value.text} maxLength={120} onChange={event => set('text', event.currentTarget.value)} />
        </div>
        <Range tip={tips.fontSize} value={value.fontSize} min={12} max={64} unit=" px" onChange={next => set('fontSize', next)} />
        <ColorField tip={tips.textColor} value={value.textColor} onChange={next => set('textColor', next)} />
      </>}
      <Choice tip={tips.scale} value={String(value.scale)} choices={['1', '2', '3'].map(scale => [scale, scale + '×'])}
        onChange={next => set('scale', Number(next) as BeautifyOptions['scale'])} />
    </div>
    {original && <p className="beautify-output-size"><span>Output dimensions</span>
      <output aria-label="Beautify output dimensions">{formatDimensions(hasDraft ? size : context.size)}</output>
    </p>}
    {original && context.mobile && <Notice variant={hasDraft && limited ? 'warning' : 'info'} announce={false}>
      {hasDraft && limited ? 'This export has been scaled down for your device. ' : ''}
      Mobile exports use up to 16 megapixels and 8,192 px per side.
    </Notice>}
  </div>;
}
