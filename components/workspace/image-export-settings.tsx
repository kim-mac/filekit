import { useEffect, useId, useState } from 'react';
import { ColorField } from '../ui/color-field';
import { OptionLabel } from '../ui/option-tip';
import { Select } from '../ui/select';
import { Slider } from '../ui/slider';
import { Toggle } from '../ui/toggle';
import { canKeepOriginal, iconSizes, outputFormats, resolveOutput, type ConvertOptions, type OutputSelection } from '../../lib/tools/image/formats';
import { activeCommands, type EditStack } from '../../lib/core/edit-stack';
import { imageOptionTips } from '../../lib/tools/image/option-tips';
import { formatBytes, formatDimensions, formatIconDimensions } from '../../lib/tools/image/size-estimate';
import { ImageWorkerClient } from '../../lib/workers/image-client';
import type { ImageInfo } from '../../lib/workers/image/types';
import { OutputEstimate, type SizeEstimator } from './output-estimate';

export function ImageExportSettings({ id, stack, value, info, onChange, estimator, preview, disabled }: {
  id: string;
  stack: EditStack;
  value: ConvertOptions;
  info: ImageInfo;
  onChange: (options: ConvertOptions) => void;
  estimator: SizeEstimator;
  preview?: Blob;
  disabled: boolean;
}) {
  const formatId = useId();
  const qualityDescriptionId = useId();
  const output = resolveOutput(info.format, value);
  const { format } = output;
  const commands = activeCommands(stack);
  const keep = canKeepOriginal(info.format, output, commands.some(command => command.toolId !== 'convert'));
  // Reuse the preview estimate for AI edits. Replaying inference just to measure the file can exhaust device memory.
  const measurePng = !keep && format === 'png' && !commands.some(command => command.toolId === 'upscale' || command.toolId === 'remove-background');
  const [measured, setMeasured] = useState<{ stack: EditStack; bytes: number | null }>();
  useEffect(() => {
    if (!measurePng || disabled) return;
    const client = new ImageWorkerClient();
    let current = true;
    const timer = window.setTimeout(async () => {
      try {
        const result = await client.run((worker, progress) =>
          worker.exportImage({ id, original: stack.original, commands: activeCommands(stack), format: 'png' }, progress), () => {});
        if (current) setMeasured({ stack, bytes: result.blob.size });
      } catch {
        if (current) setMeasured({ stack, bytes: null });
      } finally {
        client.stop();
      }
    }, 350);
    return () => {
      current = false;
      window.clearTimeout(timer);
      client.stop();
    };
  }, [disabled, id, measurePng, stack]);
  const sizes = value.iconSizes ?? iconSizes;
  const tips = imageOptionTips.export;
  const original = info.format === 'heic' ? 'HEIC' : info.format === 'jpeg' ? 'JPG' : outputFormats[info.format].label;

  return <div className="image-export-settings">
    <div className="setting-row format-row">
      <OptionLabel htmlFor={formatId} tip={tips.format} />
      <Select id={formatId} value={value.format} disabled={disabled}
        onChange={event => onChange({ ...value, format: event.currentTarget.value as OutputSelection })}>
        <option value="original">Keep original format ({original})</option>
        {Object.entries(outputFormats).map(([id, { label }]) => <option key={id} value={id}>{label}</option>)}
      </Select>
    </div>
    {value.format === 'original' && info.format === 'heic' && <p className="section-note setting-row">HEIC input is exported as JPG.</p>}
    {format === 'gif' && !keep && <p className="section-note setting-row">Exports one frame. Animated inputs use their first frame.</p>}
    {outputFormats[format].lossy && <div className="setting-block quality-field">
      <div className="option-value-label">
        <OptionLabel tip={tips.quality} descriptionId={qualityDescriptionId} />
        <output>{value.quality}%</output>
      </div>
      <Slider className="h-9" aria-label="Quality" min={1} max={100} value={[value.quality]}
        aria-describedby={qualityDescriptionId} onValueChange={([quality]) => onChange({ ...value, quality })} disabled={disabled} />
    </div>}
    {info.hasAlpha && !outputFormats[format].alpha && <div className="setting-block">
      <ColorField tip={tips.fill} value={value.background} disabled={disabled} onChange={background => onChange({ ...value, background })} />
    </div>}
    {format === 'ico' && <fieldset className="setting-block">
      <div id={`${formatId}-sizes`}><OptionLabel tip={tips.sizes} /></div>
      <div className="icon-sizes" role="group" aria-labelledby={`${formatId}-sizes`}>
        {iconSizes.map(size => <Toggle key={size} variant="outline" pressed={sizes.includes(size)} disabled={disabled}
          onPressedChange={active => {
            const next = iconSizes.filter(candidate => candidate === size ? active : sizes.includes(candidate));
            if (next.length) onChange({ ...value, iconSizes: next });
          }}>{size} px</Toggle>)}
      </div>
    </fieldset>}
    <p className="setting-row">Dimensions <strong>{format === 'ico' ? formatIconDimensions(sizes) : formatDimensions(info)}</strong></p>
    {keep || measurePng && (measured?.stack !== stack || measured.bytes !== null)
      ? <p className="output-estimate">Estimated output size <strong aria-live="polite">
        {keep ? formatBytes(stack.original.size) : measured?.stack === stack && measured.bytes !== null
          ? formatBytes(measured.bytes) : disabled ? '—' : 'Estimating…'}
      </strong></p>
      : <OutputEstimate estimator={estimator} preview={preview} output={output} size={info} paused={disabled} label="Estimated output size" />}
  </div>;
}
