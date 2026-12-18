import { trackExport } from '@/lib/analytics/client';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Archive, Shrink } from 'lucide-react';
import { ExportDownload } from '../../../components/workspace/export-feedback';
import { InlineWorkspaceProgress } from '../../../components/workspace/workspace-progress';
import { Button } from '../../../components/ui/button';
import { NumberInput } from '../../../components/ui/field-inputs';
import { Notice } from '../../../components/ui/notice';
import { OptionCheckbox, OptionField } from '../../../components/ui/option-tip';
import { Select, SelectOption } from '../../../components/ui/select';
import { isMobileDevice } from '../../core/device';
import { processingMessage } from '../../core/processing-error';
import { ImageWorkerClient } from '../../workers/image-client';
import type { ImageExport, ImageProgress } from '../../workers/image/types';
import { compressionOptionError, type CompressionOptions } from './compress-options';
import { CompressionComparison, CompressionRow, type CompletedCompression } from './compress-results';
import type { CompressionFile, ImageToolContext } from './context';
import { imageOptionTips } from './option-tips';
import { formatBytes } from './size-estimate';
import './compress.css';

const tips = imageOptionTips.compress;
const noFiles: readonly CompressionFile[] = [];
type Job = { controller: AbortController; clients: readonly ImageWorkerClient[] };

export default function CompressPanel({ value, context }: { value: CompressionOptions; context: ImageToolContext }) {
  const [options, setOptions] = useState(value);
  const [clients] = useState(() => [new ImageWorkerClient(), new ImageWorkerClient()]);
  const [results, setResults] = useState<readonly CompletedCompression[]>([]);
  const [progress, setProgress] = useState<{ message: string; index: number; total: number }>();
  const [error, setError] = useState('');
  const [download, setDownload] = useState<ImageExport>();
  const [comparison, setComparison] = useState<{ item: CompletedCompression; reference?: Blob }>();
  const task = useRef<Job>(null);
  const files = context.compressionFiles ?? noFiles;
  const snapshot = useRef(files);
  const mobile = Boolean(context.original) && isMobileDevice();
  const validation = compressionOptionError(options);
  const disabledReason = validation ?? (context.compressionPending ? 'Wait for all images to open.' : undefined);

  const cancel = useCallback(() => {
    const job = task.current;
    if (!job) return;
    task.current = null;
    job.controller.abort();
    job.clients.forEach(client => client.stop());
    setProgress(undefined);
  }, []);

  const reset = useCallback(() => {
    cancel();
    setResults([]);
    setDownload(undefined);
    setComparison(undefined);
    setError('');
  }, [cancel]);

  useLayoutEffect(() => {
    const previous = snapshot.current;
    snapshot.current = files;
    if (previous.length !== files.length || previous.some((file, index) =>
      file.stack !== files[index].stack || file.baseName !== files[index].baseName)) reset();
  }, [files, reset]);

  useEffect(() => () => {
    task.current?.controller.abort();
    task.current = null;
    clients.forEach(client => client.stop());
  }, [clients]);

  function change<Key extends keyof CompressionOptions>(key: Key, next: CompressionOptions[Key]) {
    reset();
    setOptions(current => ({ ...current, [key]: next }));
  }

  function start(workers: readonly ImageWorkerClient[]) {
    const job = { controller: new AbortController(), clients: workers };
    task.current = job;
    return job.controller.signal;
  }

  function finish(signal: AbortSignal) {
    if (signal.aborted) return;
    task.current = null;
    setProgress(undefined);
  }

  async function compress() {
    if (task.current || context.disabled || disabledReason || !files.length) return;
    reset();
    // Keep at most one full-resolution job in memory for large photos or on
    // mobile. The same workers are reused for subsequent files and previews.
    const count = mobile || files.some(file => file.pixels > 12_000_000) ? 1 : Math.min(files.length, clients.length);
    const workers = clients.slice(0, count);
    const signal = start(workers);
    let next = 0;
    let done = 0;
    const completed: CompletedCompression[] = new Array(files.length);
    setProgress({ message: 'Preparing images', index: 1, total: files.length });
    try {
      await context.releaseImageMemory();
      await Promise.all(workers.map(async client => {
        while (!signal.aborted && next < files.length) {
          const index = next++;
          const file = files[index];
          try {
            const { id, original, commands, baseName } = file;
            const result = await client.run((worker, report) => worker.compressImage({ id, original, commands, baseName, options, mobile }, report), update => {
              if (!signal.aborted) setProgress({ message: update.stage === 'Encoding' ? 'Compressing images' : 'Preparing images',
                index: Math.min(done + 1, files.length), total: files.length });
            });
            completed[index] = { file, result };
          } catch (failure) {
            if (!signal.aborted) completed[index] = { file, error: processingMessage(failure, 'Could not compress this image. Try another format.') };
          }
          done++;
        }
      }));
      if (!signal.aborted) setResults(completed);
    } catch (failure) {
      if (!signal.aborted) setError(processingMessage(failure, 'Could not start compression. Try again.'));
    } finally {
      finish(signal);
    }
  }

  async function compare(item: CompletedCompression) {
    if (task.current || !item.result) return;
    if (comparison?.item === item) {
      setComparison(undefined);
      return;
    }
    setComparison({ item });
    setError('');
    const signal = start([clients[0]]);
    setProgress({ message: 'Preparing comparison', index: 1, total: 1 });
    try {
      const { id, original, commands } = item.file;
      const reference = await clients[0].run((worker, report) => worker.compressionReference({
        id, original, size: item.result, commands,
      }, report), () => {});
      if (!signal.aborted) setComparison({ item, reference });
    } catch (failure) {
      if (!signal.aborted) {
        setComparison(undefined);
        setError(processingMessage(failure, 'Could not open the comparison. Try again.'));
      }
    } finally {
      finish(signal);
    }
  }

  const outputs = results.flatMap(({ result }) => result ? [{ blob: result.blob, name: result.name }] : []);
  const saved = results.reduce((sum, { file, result }) =>
    sum + (result ? (result.baseline?.bytes ?? file.original.size) - result.blob.size : 0), 0);
  async function zip() {
    if (task.current || !outputs.length) return;
    const signal = start([clients[0]]);
    setDownload(undefined);
    setError('');
    setProgress({ message: 'Packaging ZIP', index: 1, total: outputs.length });
    try {
      const blob = await clients[0].run((worker, report) => worker.zipCompressed(outputs, report), (update: ImageProgress) => {
        if (!signal.aborted) setProgress({ message: 'Packaging ZIP', index: update.index, total: update.total });
      });
      if (!signal.aborted) {
        trackExport('image', 'compress', results[0].file.original.name, 'compressed-images.zip');
        setDownload({ blob, name: 'compressed-images.zip' });
      }
    } catch (failure) {
      if (!signal.aborted) setError(processingMessage(failure, 'Could not create the ZIP. Download the images individually or try again.'));
    } finally {
      finish(signal);
    }
  }

  return <div className="option-fields compression-fields">
    <OptionField tip={tips.mode}><Select value={options.mode} onValueChange={next => change('mode', next as CompressionOptions['mode'])}>
      <SelectOption value="preset">Quality preset</SelectOption><SelectOption value="target">Target size</SelectOption>
    </Select></OptionField>
    {options.mode === 'preset' ? <OptionField tip={tips.preset}><Select value={options.preset}
      onValueChange={next => change('preset', next as CompressionOptions['preset'])}>
      <SelectOption value="balanced">Balanced</SelectOption><SelectOption value="smaller">Smaller</SelectOption>
      <SelectOption value="smallest">Smallest</SelectOption>
    </Select></OptionField> : <div className="resize-pair">
      <OptionField tip={tips.target}><NumberInput min={0.000001} step="any" value={options.target}
        onChange={event => change('target', event.currentTarget.value)} /></OptionField>
      <OptionField tip={tips.unit}><Select value={options.unit} onValueChange={next => change('unit', next as CompressionOptions['unit'])}>
        <SelectOption value="KB">KB</SelectOption><SelectOption value="MB">MB</SelectOption>
      </Select></OptionField>
    </div>}
    <OptionField tip={tips.format}><Select value={options.format} onValueChange={next => change('format', next as CompressionOptions['format'])}>
      <SelectOption value="original">Keep original format</SelectOption>
      <SelectOption value="webp">Convert to WebP</SelectOption><SelectOption value="avif">Convert to AVIF</SelectOption>
      {value.format === 'jpeg' && <SelectOption value="jpeg">JPG</SelectOption>}
      {value.format === 'png' && <SelectOption value="png">PNG</SelectOption>}
    </Select></OptionField>
    <OptionCheckbox tip={tips.dimensions} checked={options.limitDimensions}
      onChange={event => change('limitDimensions', event.currentTarget.checked)} />
    {options.limitDimensions && <div className="resize-pair">
      <OptionField tip={tips.width}><NumberInput min={1} step={1} placeholder="Optional" value={options.width}
        onChange={event => change('width', event.currentTarget.value)} /></OptionField>
      <OptionField tip={tips.height}><NumberInput min={1} step={1} placeholder="Optional" value={options.height}
        onChange={event => change('height', event.currentTarget.value)} /></OptionField>
    </div>}
    <OptionCheckbox tip={tips.metadata} checked={options.keepMetadata} onChange={event => change('keepMetadata', event.currentTarget.checked)} />
    {options.format === 'original' && files.some(file => file.format === 'gif' || file.format === 'heic') &&
      <Notice variant="warning" announce={false}>GIF uses the first frame and saves as WebP. HEIC saves as JPG, or WebP if it has transparency.</Notice>}
    {options.format === 'original' && files.some(file => file.format === 'bmp') &&
      <p className="section-note">BMP files are compressed as PNG.</p>}
    {options.format === 'original' && files.some(file => file.format === 'jpeg' && file.hasAlpha) &&
      <Notice variant="warning" announce={false}>JPG images with transparent edits save as PNG to keep the transparency.</Notice>}
    {options.format === 'jpeg' && <p className="section-note">JPG fills transparent areas with white.</p>}
    {mobile && <p className="section-note">Mobile compression uses one image at a time, up to 16 MP and 8,192 px per side.</p>}
    {validation && files.length > 0 && <p className="section-note" role="status">{validation}</p>}
    {progress ? <InlineWorkspaceProgress job={{
      update: { message: progress.message, step: 1, totalSteps: 1, fraction: 0 },
      file: progress.total > 1 ? { index: progress.index, total: progress.total } : undefined,
      label: 'Compression progress', cancelLabel: 'Cancel', cancel: () => {
        cancel();
        if (!comparison?.reference) setComparison(undefined);
      },
    }} /> : <Button type="button" disabled={context.disabled || !files.length}
      disabledReason={!files.length ? 'Add an image to compress it.' : disabledReason} onClick={() => void compress()}>
      <Shrink aria-hidden />{files.length > 1 ? 'Compress images' : 'Compress image'}
    </Button>}
    {error && <Notice variant="error" onDismiss={() => setError('')}>{error}</Notice>}
    {results.length > 0 && <div className="compression-results">
      {results.length > 1 && outputs.length > 0 && <p role="status">
        <strong>{saved < 0 ? `Total size increased by ${formatBytes(-saved)}` : `Total saved ${formatBytes(saved)}`}</strong>
      </p>}
      <ul role="list" aria-label="Compression results">
        {results.map(item => <CompressionRow key={item.file.id} item={item}
          comparing={comparison?.item === item} onCompare={() => void compare(item)} />)}
      </ul>
      {comparison?.reference && comparison.item.result && <CompressionComparison key={comparison.item.file.id}
        file={comparison.item.file} result={comparison.item.result} reference={comparison.reference} />}
      {results.length > 1 && outputs.length > 0 && <Button type="button" variant="outline" disabled={Boolean(progress)} onClick={() => void zip()}>
        <Archive aria-hidden /> Download all
      </Button>}
      {download && <ExportDownload download={download} />}
    </div>}
  </div>;
}
