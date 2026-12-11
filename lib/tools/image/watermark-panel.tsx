import { useEffect, useId, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { ChoiceGroup } from '../../../components/ui/choice-group';
import { ColorField } from '../../../components/ui/color-field';
import { OptionInput } from '../../../components/ui/control-hint';
import { FilePicker } from '../../../components/ui/field-inputs';
import { Notice } from '../../../components/ui/notice';
import { OptionCheckbox, OptionField, OptionLabel, type OptionTipText } from '../../../components/ui/option-tip';
import { Select, SelectGroup, SelectOption } from '../../../components/ui/select';
import { Slider } from '../../../components/ui/slider';
import { Toggle } from '../../../components/ui/toggle';
import { useObjectUrl } from '../../../components/workspace/use-object-url';
import type { EditStack } from '../../core/edit-stack';
import { processingMessage } from '../../core/processing-error';
import type { ImageToolContext } from './context';
import { imageOptionTips } from './option-tips';
import { textFontGroups, textFonts } from './text-options';
import { hasWatermark, watermarkLimits, watermarkRotation, watermarkTextLimit, type WatermarkOptions } from './watermark-options';
import { useWatermarkPreview, WatermarkPreview } from './watermark-preview';
import './text-panel.css';
import './watermark-panel.css';

const tips = imageOptionTips.watermark;
const modes = [{ value: 'text', label: 'Text' }, { value: 'logo', label: 'Logo' }] as const;
const layouts = [{ value: 'single', label: 'Single' }, { value: 'tiled', label: 'Tiled' }] as const;
const positions = [
  ['Top left', '↖', 0, 0], ['Top center', '↑', 50, 0], ['Top right', '↗', 100, 0],
  ['Middle left', '←', 0, 50], ['Center', '•', 50, 50], ['Middle right', '→', 100, 50],
  ['Bottom left', '↙', 0, 100], ['Bottom center', '↓', 50, 100], ['Bottom right', '↘', 100, 100],
] as const;

function Range({ tip, value, limits: [min, max], unit, onChange }: {
  tip: OptionTipText; value: number; limits: readonly [number, number]; unit: string; onChange: (value: number) => void;
}) {
  const id = useId();
  return <div className="quality-field">
    <div className="option-value-label"><OptionLabel tip={tip} descriptionId={id} /><output>{value}{unit}</output></div>
    <Slider className="h-11" aria-label={tip[0]} aria-describedby={id} min={min} max={max}
      value={[value]} onValueChange={([next]) => onChange(next)} />
  </div>;
}

export default function WatermarkPanel({ value, context }: { value: WatermarkOptions; context: ImageToolContext }) {
  const { watermark, disabled, size } = context;
  const revision = watermark?.revision;
  const hasHistory = revision?.commands.some(command => command.toolId === 'watermark');
  const target = watermark?.previewTarget?.querySelector('.preview-media');
  const [draftRevision, setDraftRevision] = useState<EditStack>();
  const [opening, setOpening] = useState(false);
  const [logoError, setLogoError] = useState<string>();
  const request = useRef(0);
  const latest = useRef({ value, revision });
  latest.current = { value, revision };
  const thumbnail = useObjectUrl(value.logo?.thumbnail);
  const preview = useWatermarkPreview(watermark, value,
    Boolean(target && !disabled && hasWatermark(value) && (!hasHistory || draftRevision === revision)));
  const fontId = useId();
  const positionId = useId();
  const tiled = value.layout === 'tiled';

  useEffect(() => () => { request.current++; }, []);

  function change(settings: Partial<WatermarkOptions>) {
    if (disabled || !watermark) return;
    setDraftRevision(revision);
    watermark.change({ ...value, ...settings });
  }

  async function openLogo(file: File) {
    if (!watermark || disabled) return;
    const id = ++request.current;
    setOpening(true);
    setLogoError(undefined);
    try {
      const logo = await watermark.prepareLogo(file);
      if (request.current !== id) return;
      setDraftRevision(latest.current.revision);
      watermark.change({ ...latest.current.value, logo }, true);
    } catch (error) {
      if (request.current === id) setLogoError(processingMessage(error, 'Could not open this logo. Choose a PNG, JPG, WebP, or SVG.'));
    } finally {
      if (request.current === id) setOpening(false);
    }
  }

  function clearLogo(reset: boolean) {
    if (disabled || !watermark) return;
    request.current++;
    setOpening(false);
    setLogoError(undefined);
    setDraftRevision(revision);
    if (reset) watermark.reset();
    else watermark.change({ ...value, logo: undefined }, true);
  }

  const range = (key: keyof typeof watermarkLimits, unit = '%') =>
    <Range tip={tips[key]} value={value[key]} limits={watermarkLimits[key]} unit={unit} onChange={next => change({ [key]: next })} />;

  return <div className="option-fields watermark-fields">
    {target && preview?.draft && <WatermarkPreview target={target} draft={preview.draft}
      options={value} size={size} onMove={position => change({ position })} />}
    <div className="field">
      <OptionLabel tip={tips.mode} />
      <ChoiceGroup label={tips.mode[0]} items={modes} value={value.mode} onChange={mode => change({ mode })} />
    </div>
    {value.mode === 'text' ? <>
      <OptionField tip={tips.text} className="field grid">
        <OptionInput type="text" className="text-content placeholder:text-muted-foreground" placeholder="© 2026 Your name"
          maxLength={watermarkTextLimit} value={value.text} onChange={event => change({ text: event.currentTarget.value })} />
      </OptionField>
      <div className="field">
        <OptionLabel htmlFor={fontId} tip={tips.font} />
        <Select id={fontId} value={value.font} onValueChange={font => change({ font })}>
          {textFontGroups.map(group => <SelectGroup key={group} label={group}>
            {textFonts.filter(([, , category]) => category === group).map(([id, name]) => <SelectOption key={id} value={id}>{name}</SelectOption>)}
          </SelectGroup>)}
        </Select>
      </div>
      <ColorField tip={tips.color} value={value.color} onChange={color => change({ color })} />
    </> : <div className="watermark-logo">
      {thumbnail && <div className="watermark-logo-thumbnail checkerboard">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={thumbnail} alt="Watermark logo preview" />
      </div>}
      <FilePicker tip={tips.logo} buttonLabel={opening ? 'Opening logo…' : value.logo ? 'Replace logo' : 'Choose logo file'}
        accept=".png,.jpg,.jpeg,.webp,.svg" disabled={opening} onFile={openLogo} />
      {value.logo && <Button type="button" variant="outline" className="h-11" data-tone="danger" onClick={() => clearLogo(false)}>
        <Trash2 aria-hidden /> Remove logo
      </Button>}
      {logoError && <Notice variant="error" onDismiss={() => setLogoError(undefined)}>{logoError}</Notice>}
    </div>}
    {range('size')}
    {range('opacity')}
    {range('rotation', '°')}
    {value.mode === 'text' && <OptionCheckbox tip={tips.outline} checked={value.outline}
      onChange={event => change({ outline: event.currentTarget.checked })} />}
    <div className="field">
      <OptionLabel tip={tips.layout} />
      <ChoiceGroup label={tips.layout[0]} items={layouts} value={value.layout}
        onChange={layout => change({ layout, rotation: watermarkRotation[layout] })} />
    </div>
    <div className="field">
      <OptionLabel tip={tips.position} id={positionId} />
      <div className="watermark-position" role="group" aria-labelledby={positionId}>
        {positions.map(([label, icon, x, y]) => <Toggle key={label} type="button" variant="outline" className="size-11"
          aria-label={label} title={label} disabled={tiled} pressed={!tiled && value.position.x === x && value.position.y === y}
          onPressedChange={() => change({ position: { x, y } })}><span aria-hidden>{icon}</span></Toggle>)}
      </div>
    </div>
    {tiled ? range('spacing') : range('margin')}
    {watermark && watermark.count > 1 && <OptionCheckbox tip={[`Apply to all ${watermark.count} images`, tips.batch[1]]}
      checked={value.applyToAll !== false} onChange={event => watermark.change({ ...value, applyToAll: event.currentTarget.checked })} />}
    {preview?.error && <Notice variant="error">{preview.error}</Notice>}
    <div><Button type="button" variant="link" size="sm" className="h-11 px-0 underline" onClick={() => clearLogo(true)}>Reset</Button></div>
  </div>;
}
