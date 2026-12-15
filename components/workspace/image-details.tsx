import { List } from 'lucide-react';
import { ScrollArea } from '../ui/scroll-area';
import { Popover } from 'radix-ui';
import { outputFormats } from '../../lib/tools/image/formats';
import type { ImageInfo } from '../../lib/workers/image/types';
import { Button } from '../ui/button';

export function ImageDetails({ info, svg }: { info: ImageInfo; svg?: boolean }) {
  const details = info.details;
  const data = [
    ['Format', svg ? 'SVG' : info.format === 'heic' ? 'HEIC' : outputFormats[info.format].label],
    ['Color mode', details?.colorMode ?? 'Unknown'],
    ['Bit depth', details?.bitDepth ? `${details.bitDepth} bit` : 'Unknown'],
    ['Transparency', (details?.transparent ?? info.hasAlpha) ? 'Yes' : 'No'],
    ['Camera make', details?.cameraMake],
    ['Camera model', details?.cameraModel],
    ['Date taken', details?.taken],
    ['Color profile', details?.profile],
  ];
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <Button type="button" variant="ghost" size="icon-sm"
          aria-label="Original image information" title="Original image information">
          <List aria-hidden />
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content className="image-details" data-accent="green" aria-label="Original image details"
          side="top" align="start" sideOffset={8} collisionPadding={12}>
          <ScrollArea className="popover-scroll-area image-metadata-scroll">
            <dl>
              {data.map(([label, value]) => value && <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
            </dl>
            {details?.hasLocation && <p className="section-note">Contains location data. Exports remove it by default.</p>}
          </ScrollArea>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
