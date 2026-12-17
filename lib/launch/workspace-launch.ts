import type { OutputFormat } from '../tools/image/formats';
import type { MarkupKind } from '../tools/image/markup-options';
import type { AudioFormat } from '../audio/types';
import type { Category } from '../core/contracts';
import type { Format, Tool } from '../tools/data/types';
import type { Platform } from '../social/presets';

export type WorkspaceLaunch =
  | { category: 'image'; acceptJfif?: boolean; shape?: 'circle'; tool?: string; format?: OutputFormat;
      compressionFormat?: 'jpeg' | 'png'; markupKind?: MarkupKind; blurEffect?: 'pixelate'; adjustFilter?: 'Invert' }
  | { category: 'pdf'; editPreset?: 'signature' | 'forms' | 'flatten' | 'free-text' | 'highlight' | 'annotate'; tool?: string; format?: 'txt' | 'md' | 'docx' }
  | { category: 'audio'; tool?: string; format?: AudioFormat; preserveMetadata?: boolean }
  | { category: 'video'; tool?: string; format?: 'mp4' | 'webm'; animation?: 'gif' | 'webp' }
  | { category: 'data'; tool?: Tool | 'view'; format?: Format }
  | { category: 'social'; platform?: Platform; tool?: string };

export type LaunchProps<C extends Category> = Omit<Extract<WorkspaceLaunch, { category: C }>, 'category'> & {
  embedded?: boolean;
};

export type SearchEntry = { title: string; href: string; keywords: string };
