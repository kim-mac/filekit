import { useId } from 'react';
import { ColorField } from '../ui/color-field';
import { DisabledOptions } from '../ui/control-hint';
import { OptionCheckbox, OptionLabel } from '../ui/option-tip';
import { Select, SelectOption } from '../ui/select';
import { Slider } from '../ui/slider';
import { Toggle } from '../ui/toggle';
import { canReuseEncoding, iconSizes, outputFormats, resolveOutput, type ConvertOptions, type OutputSelection } from '../../lib/tools/image/formats';
import { activeCommands, type EditStack } from '../../lib/core/edit-stack';
import { imageOptionTips } from '../../lib/tools/image/option-tips';
import type { ImageInfo } from '../../lib/workers/image/types';

export function ImageExportSettings({ targets, stack, value, info, onChange, disabled, combined, fixedSize }: {
  targets?: React.ReactNode;
  combined?: boolean;
  fixedSize?: boolean;
  stack?: EditStack;
  value: ConvertOptions;
  info?: ImageInfo;
  onChange: (options: ConvertOptions) => void;
  disabled: boolean;
}) {
  const formatId = useId();
  const qualityDescriptionId = useId();
  const output = resolveOutput(info?.format ?? 'png', value);
  const { format } = output;
  const commands = stack ? activeCommands(stack) : [];
  const originalBytes = info && stack && canReuseEncoding(info.format, output, commands.some(command => command.toolId !== 'convert'))
    ? output.keepMetadata ? stack.original.size : info.strippedBytes : undefined;
  const sizes = value.iconSizes ?? iconSizes;
  const iconSizesEnabled = Boolean(info) && !disabled && format === 'ico';
  const tips = imageOptionTips.export;
  const original = info && (info.format === 'heic' ? 'HEIC' : info.format === 'jpeg' ? 'JPG' : outputFormats[info.format].label);

  return <DisabledOptions reason={!info ? 'Add a file to export' : disabled ? 'Wait for the current operation to finish.' : undefined}>
  <div className="export-settings">
    {targets ?? <div className="setting-row format-row">
      <OptionLabel htmlFor={formatId} tip={tips.format} />
      <Select id={formatId} value={value.format} disabled={disabled}
        onValueChange={selection => onChange({ ...value, format: selection as OutputSelection })}>
        <SelectOption value="original">Keep original format{original && ` (${original})`}</SelectOption>
        {Object.entries(outputFormats).filter(([id]) => !fixedSize || id !== 'ico')
          .map(([id, { label }]) => <SelectOption key={id} value={id}>{label}</SelectOption>)}
      </Select>
    </div>}
    {outputFormats[format].lossy && <div className="quality-field">
      <div className="option-value-label">
        <OptionLabel tip={tips.quality} descriptionId={qualityDescriptionId} />
        <output>{value.quality}%</output>
      </div>
      <Slider className="h-9" aria-label="Quality" min={1} max={100} value={[value.quality]}
        aria-describedby={qualityDescriptionId} onValueChange={([quality]) => onChange({ ...value, quality })} disabled={disabled} />
    </div>}
    {!combined && info?.hasAlpha && (format === 'jpeg' || format === 'bmp') && <div>
      <ColorField tip={tips.fill} value={value.background} disabled={disabled} onChange={background => onChange({ ...value, background })} />
    </div>}
    {format === 'ico' && <fieldset>
      <div id={`${formatId}-sizes`}><OptionLabel tip={tips.sizes} /></div>
      <div className="icon-sizes" role="group" aria-labelledby={`${formatId}-sizes`}>
        {iconSizes.map(size => <Toggle key={size} variant="outline" pressed={iconSizesEnabled && sizes.includes(size)} disabled={disabled}
          onPressedChange={active => {
            const next = iconSizes.filter(candidate => candidate === size ? active : sizes.includes(candidate));
            if (next.length) onChange({ ...value, iconSizes: next });
          }}>{size} px</Toggle>)}
      </div>
    </fieldset>}
    {!targets && value.format === 'original' && info?.format === 'heic' && <p className="section-note setting-row">HEIC input is exported as JPG.</p>}
    {!targets && format === 'gif' && originalBytes === undefined && <p className="section-note setting-row">Exports one frame. Animated inputs use their first frame.</p>}
    {!combined && !fixedSize && <OptionCheckbox className="image-metadata-check" tip={tips.metadata} checked={value.keepMetadata === true} disabled={disabled}
      onChange={event => onChange({ ...value, keepMetadata: event.currentTarget.checked })} />}
  </div></DisabledOptions>;
}
