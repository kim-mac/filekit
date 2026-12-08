import { ImagePlus } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { clipboardFiles } from '../../../components/file-intake';
import { Button } from '../../../components/ui/button';
import { ControlHint, useDisabledReason } from '../../../components/ui/control-hint';
import { FilePickerInput } from '../../../components/ui/field-inputs';
import { Notice } from '../../../components/ui/notice';
import { OptionLabel } from '../../../components/ui/option-tip';
import { ScrollArea } from '../../../components/ui/scroll-area';
import { paintBeautifyBackground } from '../../workers/image/beautify-background';
import { paintCustomBackground } from '../../workers/image/beautify-custom-background';
import {
  abstractStyles, defaultBeautify, gradientPresets, imageBackgrounds, type BeautifyImage, type BeautifyImagePreview, type BeautifyOptions,
} from './beautify-options';
import type { ImageToolContext } from './context';
import type { Size } from './geometry';
import { imageOptionTips } from './option-tips';

type BackgroundChoice = Pick<BeautifyOptions, 'background'> &
  Partial<Pick<BeautifyOptions, 'preset' | 'abstract' | 'fromImage'>>;
type Swatch = { name: string; choice: BackgroundChoice };

const groups: { name: string; swatches: Swatch[] }[] = [
  { name: 'Gradients', swatches: [
    ...(Object.keys(gradientPresets) as (keyof typeof gradientPresets)[]).map(preset => ({
      name: preset, choice: { background: 'gradient' as const, preset },
    })),
    { name: 'Custom gradient', choice: { background: 'gradient', preset: 'custom' } },
  ] },
  { name: 'Abstract', swatches: (Object.keys(abstractStyles) as (keyof typeof abstractStyles)[]).map(abstract => ({
    name: abstractStyles[abstract], choice: { background: 'abstract', abstract },
  })) },
  { name: 'From image', swatches: (Object.keys(imageBackgrounds) as (keyof typeof imageBackgrounds)[]).map(fromImage => ({
    name: imageBackgrounds[fromImage], choice: { background: 'image', fromImage },
  })) },
  { name: 'Solid', swatches: [{ name: 'Solid color', choice: { background: 'solid' } }] },
  { name: 'Transparent', swatches: [{ name: 'Transparent', choice: { background: 'transparent' } }] },
];

function useSourceSample(url?: string) {
  const [sample, setSample] = useState<{ url: string; frame: ImageData }>();
  useEffect(() => {
    if (!url) return;
    let current = true;
    const image = new Image();
    image.src = url;
    void image.decode().then(() => {
      if (!current) return;
      const scale = Math.min(1, 96 / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      setSample({ url, frame: ctx.getImageData(0, 0, canvas.width, canvas.height) });
    }).catch(() => { if (current) setSample(undefined); });
    return () => { current = false; };
  }, [url]);
  return sample?.url === url ? sample?.frame : undefined;
}

function BackgroundThumbnail({ options, source, custom, canvasSize }: {
  options: BeautifyOptions; source?: ImageData; custom?: BeautifyImagePreview; canvasSize: Size;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { background, preset, abstract, fromImage } = options;
  const { colors, threeColors, angle } = background === 'gradient' && preset === 'custom' ? options : defaultBeautify;
  const palette = background === 'abstract' ? options.palette : defaultBeautify.palette;
  const seed = background === 'abstract' ? options.abstractSeeds?.[abstract] ?? options.seed : defaultBeautify.seed;
  const { solid } = background === 'solid' ? options : defaultBeautify;
  const { imageMode, imagePosition, imageBlur, imageOverlay } = custom ? options : defaultBeautify;
  const scale = Math.min(64 / canvasSize.width, 44 / canvasSize.height);
  const width = Math.max(1, Math.round(canvasSize.width * scale));
  const height = Math.max(1, Math.round(canvasSize.height * scale));
  const tileScale = imageMode === 'tile' ? scale : 1;
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    const frame = ctx.createImageData(width, height);
    if (custom) paintCustomBackground(frame, custom, { imageMode, imagePosition, imageBlur, imageOverlay }, tileScale);
    else if (source || background !== 'image') {
      paintBeautifyBackground(frame, source ?? frame, { background, preset, colors, threeColors, angle, abstract, palette, seed, fromImage, solid });
    }
    ctx.putImageData(frame, 0, 0);
  }, [source, custom, tileScale, background, preset, colors, threeColors, angle, abstract, palette, seed, fromImage, solid,
    imageMode, imagePosition, imageBlur, imageOverlay, width, height]);
  return <canvas ref={canvas} width={width} height={height} aria-hidden />;
}

function moveSwatchFocus(event: KeyboardEvent<HTMLDivElement>) {
  const { key, target } = event;
  if (!(target instanceof HTMLButtonElement) || !target.hasAttribute('data-swatch')) return;
  const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[data-swatch]'));
  const index = buttons.indexOf(target);
  let next: HTMLButtonElement | undefined;
  switch (key) {
    case 'Home': next = buttons[0]; break;
    case 'End': next = buttons.at(-1); break;
    case 'ArrowLeft': next = buttons[(index + buttons.length - 1) % buttons.length]; break;
    case 'ArrowRight': next = buttons[(index + 1) % buttons.length]; break;
    case 'ArrowUp':
    case 'ArrowDown': {
      const { x, y } = target.getBoundingClientRect();
      const direction = key === 'ArrowUp' ? -1 : 1;
      const neighbors = buttons.map(button => ({ button, ...box(button) }))
        .filter(candidate => (candidate.y - y) * direction > 2)
        .sort((a, b) => Math.abs(a.y - y) - Math.abs(b.y - y) || Math.abs(a.x - x) - Math.abs(b.x - x));
      next = neighbors[0]?.button;
      break;
    }
    default: return;
  }
  event.preventDefault();
  event.stopPropagation();
  next?.focus();
}

function box(button: HTMLButtonElement) {
  const { x, y } = button.getBoundingClientRect();
  return { x, y };
}

const uploadName = 'Upload image';
const customName = 'Custom background image';

export function BeautifyBackgroundPicker({ value, context, onChange, canvasSize }: {
  value: BeautifyOptions; context: ImageToolContext; onChange: (value: BeautifyOptions) => void; canvasSize: Size;
}) {
  const title = useId();
  const description = useId();
  const input = useRef<HTMLInputElement>(null);
  const load = useRef(0);
  const [preview, setPreview] = useState<{ id: string; image: BeautifyImagePreview }>();
  const [intake, setIntake] = useState<{ status: 'loading' | 'error' } | {
    status: 'ready'; asset: BeautifyImage; image: BeautifyImagePreview; request: number;
  }>();
  const [focused, setFocused] = useState<string>();
  const [dragging, setDragging] = useState(false);
  const disabledReason = useDisabledReason();
  const { original, editKey, previewUrl, prepareBeautifyImage } = context;
  const sample = useSourceSample(previewUrl);
  useLayoutEffect(() => {
    setIntake(undefined);
    return () => { load.current++; };
  }, [original, editKey]);
  useLayoutEffect(() => {
    if (intake?.status !== 'ready' || intake.request !== load.current || context.disabled) return;
    setPreview({ id: intake.asset.id, image: intake.image });
    onChange({ ...value, background: 'custom-image', customImage: intake.asset });
    setIntake(undefined);
  }, [intake, context.disabled, value, onChange]);

  const custom = value.customImage;
  const customPreview = preview?.id === custom?.id ? preview?.image : undefined;
  useEffect(() => {
    if (!custom || customPreview || !prepareBeautifyImage) return;
    let current = true;
    void prepareBeautifyImage(custom).then(image => {
      if (current) setPreview({ id: custom.id, image });
    }).catch(() => {});
    return () => { current = false; };
  }, [custom, customPreview, prepareBeautifyImage]);

  async function addImage(file?: File) {
    if (!file || !prepareBeautifyImage || context.disabled) return;
    const request = ++load.current;
    const image: BeautifyImage = { id: crypto.randomUUID(), blob: file };
    setIntake({ status: 'loading' });
    try {
      const thumbnail = await prepareBeautifyImage(image);
      if (load.current !== request) return;
      setIntake({ status: 'ready', asset: image, image: thumbnail, request });
    } catch {
      if (load.current === request) setIntake({ status: 'error' });
    }
  }

  const selected = ({ choice }: Swatch) => Object.entries(choice).every(([key, option]) =>
    value[key as keyof BackgroundChoice] === option);
  const customSelected = value.background === 'custom-image';
  const active = customSelected ? customName : groups.flatMap(group => group.swatches).find(selected)?.name;
  const customLabel = custom ? customName : uploadName;
  const tabStop = focused === uploadName && custom ? customName : focused ?? active;
  const unavailable = context.disabled || undefined;
  const thumbOptions = (choice: BackgroundChoice) => ({ ...value, ...choice });
  return <div className="option-fields beautify-background-picker">
    <OptionLabel id={title} tip={imageOptionTips.beautify.background} descriptionId={description} />
    <ScrollArea className="beautify-swatches-scroll">
      <div className="beautify-swatches" role="toolbar" aria-labelledby={title} aria-describedby={description}
        onKeyDown={moveSwatchFocus} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(undefined); }}>
        {groups.map(group => <div key={group.name} className="beautify-swatch-group" role="group" aria-label={group.name}>
          <div className="beautify-swatch-heading" aria-hidden>{group.name}</div>
          {group.swatches.map(swatch => <ControlHint key={swatch.name} text={disabledReason ?? swatch.name}>
            <button type="button" className="beautify-swatch" data-swatch aria-label={swatch.name}
              aria-pressed={selected(swatch)} aria-disabled={unavailable} tabIndex={swatch.name === tabStop ? 0 : -1}
              onFocus={() => setFocused(swatch.name)}
              onClick={() => { if (!context.disabled) onChange(thumbOptions(swatch.choice)); }}>
              <BackgroundThumbnail options={thumbOptions(swatch.choice)} source={swatch.choice.background === 'image' ? sample : undefined}
                canvasSize={canvasSize} />
            </button>
          </ControlHint>)}
        </div>)}
        <div className="beautify-swatch-group" role="group" aria-label="Custom image">
          <div className="beautify-swatch-heading" aria-hidden>Custom image</div>
          <ControlHint text={disabledReason ?? (custom ? customName : 'Choose, drop, or paste a background image.')}>
            <button type="button" className="beautify-swatch beautify-upload-swatch" data-swatch data-dragging={dragging || undefined}
              aria-label={customLabel} aria-disabled={unavailable} aria-pressed={custom ? customSelected : undefined}
              tabIndex={customLabel === tabStop ? 0 : -1} onFocus={() => setFocused(customLabel)}
              onClick={() => {
                if (context.disabled) return;
                if (custom) onChange({ ...value, background: 'custom-image' });
                else input.current?.click();
              }}
              onDragEnter={event => {
                if (!event.dataTransfer.types.includes('Files')) return;
                event.preventDefault();
                event.stopPropagation();
                if (!context.disabled) setDragging(true);
              }}
              onDragOver={event => {
                if (!event.dataTransfer.types.includes('Files')) return;
                event.preventDefault();
                event.stopPropagation();
                event.dataTransfer.dropEffect = context.disabled ? 'none' : 'copy';
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={event => {
                event.preventDefault();
                setDragging(false);
                void addImage(event.dataTransfer.files[0]);
              }}
              onPaste={event => {
                const [file] = clipboardFiles(event.clipboardData);
                if (!file) return;
                event.preventDefault();
                event.stopPropagation();
                void addImage(file);
              }}>
              {customPreview
                ? <BackgroundThumbnail options={value} custom={customPreview} canvasSize={canvasSize} />
                : <><ImagePlus size={17} aria-hidden /><span>{custom ? 'Custom image' : uploadName}</span></>}
            </button>
          </ControlHint>
        </div>
      </div>
    </ScrollArea>
    <FilePickerInput ref={input} accept="image/*,.heic,.heif,.avif" aria-label="Background image file"
      onFile={file => void addImage(file)} />
    {customSelected && <Button type="button" variant="outline" onClick={() => input.current?.click()}>Replace background image</Button>}
    {intake && intake.status !== 'error' && <Notice>Opening background image…</Notice>}
    {intake?.status === 'error' && <Notice variant="error" onDismiss={() => setIntake(undefined)}>Could not open the background image. Choose a supported image file.</Notice>}
  </div>;
}
