import type { OutputFormat } from '../tools/image/formats';
import type { MarkupKind } from '../tools/image/markup-options';
import type { AudioFormat } from '../audio/types';
import type { Category } from '../core/contracts';

export type WorkspaceLaunch =
  | { category: 'image'; shape?: 'circle'; tool?: string; format?: OutputFormat; compressionFormat?: 'jpeg' | 'png'; markupKind?: MarkupKind }
  | { category: 'pdf'; tool?: string; format?: 'txt' | 'md' | 'docx' }
  | { category: 'audio'; tool?: string; format?: AudioFormat; preserveMetadata?: boolean }
  | { category: 'video'; tool?: string; format?: 'mp4' | 'webm'; animation?: 'gif' | 'webp' };

export type LaunchProps<C extends Category> = Omit<Extract<WorkspaceLaunch, { category: C }>, 'category'> & {
  embedded?: boolean;
};

export type SearchEntry = { title: string; href: string; keywords: string };
