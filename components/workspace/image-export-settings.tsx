import { useEffect, useId, useState } from 'react';
import { ColorField } from '../ui/color-field';
import { DisabledOptions } from '../ui/control-hint';
import { OptionCheckbox, OptionLabel } from '../ui/option-tip';
import { Select } from '../ui/select';
import { Slider } from '../ui/slider';
import { Toggle } from '../ui/toggle';
import { canReuseEncoding, defaultConvertOptions, iconSizes, outputFormats, resolveOutput, type ConvertOptions, type OutputSelection } from '../../lib/tools/image/formats';
import { activeCommands, type EditStack } from '../../lib/core/edit-stack';
import { imageOptionTips } from '../../lib/tools/image/option-tips';
import { formatBytes, formatDimensions, formatIconDimensions } from '../../lib/tools/image/size-estimate';
import { ImageWorkerClient } from '../../lib/workers/image-client';
import type { ImageInfo } from '../../lib/workers/image/types';
import { OutputEstimate, type SizeEstimator } from './output-estimate';

export function ImageExportSettings({ id, stack, value, info, onChange, estimator, preview, disabled }: {
  id?: string;
  stack?: EditStack;
  value: ConvertOptions;
  info?: ImageInfo;
  onChange: (options: ConvertOptions) => void;
  estimator: SizeEstimator;
  preview?: Blob;
  disabled: boolean;
}) {
  const formatId = useId();
  const qualityDescriptionId = useId();
  const output = resolveOutput(info?.format ?? 'png', value);
  const { format } = output;
  const commands = stack ? activeCommands(stack) : [];
  const originalBytes = info && stack && canReuseEncoding(info.format, output, commands.some(command => command.toolId !== 'convert'))
    ? output.keepMetadata ? stack.original.size : info.strippedBytes : undefined;
  // Reuse the preview estimate for AI edits. Replaying inference just to measure the file can exhaust device memory.
  const measurePng = originalBytes === undefined && format === 'png' &&
    !commands.some(command => command.toolId === 'upscale' || command.toolId === 'remove-background');
  const [measured, setMeasured] = useState<{ stack: EditStack; bytes: number | null }>();
  useEffect(() => {
    if (!id || !stack || !measurePng || disabled) return;
    const client = new ImageWorkerClient();
    let current = true;
    const timer = window.setTimeout(async () => {
      try {
        const result = await client.run((worker, progress) =>
          worker.exportImage({ id, original: stack.original, commands: activeCommands(stack), output: defaultConvertOptions }, progress), () => {});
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
  const iconSizesEnabled = Boolean(info) && !disabled && format === 'ico';
  const tips = imageOptionTips.export;
  const original = info && (info.format === 'heic' ? 'HEIC' : info.format === 'jpeg' ? 'JPG' : outputFormats[info.format].label);

  return <DisabledOptions reason={!info ? 'Add a file to export' : disabled ? 'Wait for the current operation to finish.' : undefined}>
  <div className="image-export-settings">
    <div className="setting-row format-row">
      <OptionLabel htmlFor={formatId} tip={tips.format} />
      <Select id={formatId} value={value.format} disabled={disabled}
        onChange={event => onChange({ ...value, format: event.currentTarget.value as OutputSelection })}>
        <option value="original">Keep original format{original && ` (${original})`}</option>
        {Object.entries(outputFormats).map(([id, { label }]) => <option key={id} value={id}>{label}</option>)}
      </Select>
    </div>
    {value.format === 'original' && info?.format === 'heic' && <p className="section-note setting-row">HEIC input is exported as JPG.</p>}
    {format === 'gif' && originalBytes === undefined && <p className="section-note setting-row">Exports one frame. Animated inputs use their first frame.</p>}
    <DisabledOptions reason={!outputFormats[format].lossy ? 'Choose a lossy format such as JPG to set quality.' : undefined}>
    <div className="setting-block quality-field">
      <div className="option-value-label">
        <OptionLabel tip={tips.quality} descriptionId={qualityDescriptionId} />
        <output>{value.quality}%</output>
      </div>
      <Slider className="h-9" aria-label="Quality" min={1} max={100} value={[value.quality]}
        aria-describedby={qualityDescriptionId} onValueChange={([quality]) => onChange({ ...value, quality })} disabled={disabled} />
    </div>
    </DisabledOptions>
    <DisabledOptions reason={outputFormats[format].alpha ? 'This format supports transparency.' : !info?.hasAlpha ? 'This image has no transparent pixels.' : undefined}>
    <div className="setting-block">
      <ColorField tip={tips.fill} value={value.background} disabled={disabled} onChange={background => onChange({ ...value, background })} />
    </div>
    </DisabledOptions>
    <DisabledOptions reason={format !== 'ico' ? 'Choose ICO to set icon sizes.' : undefined}>
    <fieldset className="setting-block">
      <div id={`${formatId}-sizes`}><OptionLabel tip={tips.sizes} /></div>
      <div className="icon-sizes" role="group" aria-labelledby={`${formatId}-sizes`}>
        {iconSizes.map(size => <Toggle key={size} variant="outline" pressed={iconSizesEnabled && sizes.includes(size)} disabled={disabled}
          onPressedChange={active => {
            const next = iconSizes.filter(candidate => candidate === size ? active : sizes.includes(candidate));
            if (next.length) onChange({ ...value, iconSizes: next });
          }}>{size} px</Toggle>)}
      </div>
    </fieldset>
    </DisabledOptions>
    <div className="setting-block">
      <OptionCheckbox className="image-metadata-check" tip={tips.metadata} checked={value.keepMetadata === true} disabled={disabled}
        onChange={event => onChange({ ...value, keepMetadata: event.currentTarget.checked })} />
    </div>
    {info && stack && <>
    <p className="setting-row">Dimensions <strong>{format === 'ico' ? formatIconDimensions(sizes) : formatDimensions(info)}</strong></p>
    {originalBytes !== undefined || measurePng && (measured?.stack !== stack || measured.bytes !== null)
      ? <p className="output-estimate">Estimated output size <strong aria-live="polite">
        {originalBytes !== undefined ? formatBytes(originalBytes) : measured?.stack === stack && measured.bytes !== null
          ? formatBytes(measured.bytes) : disabled ? '—' : 'Estimating…'}
      </strong></p>
      : <OutputEstimate estimator={estimator} preview={preview} output={output} size={info} paused={disabled} label="Estimated output size" />}
    </>}
  </div></DisabledOptions>;
}
