import type { Category } from './contracts';

export const categories = [
  { id: 'image', name: 'Images', description: 'Convert photos and graphics to JPG, PNG, WebP, or AVIF.', href: '/images/' },
  { id: 'pdf', name: 'PDF', description: 'Organize, merge, split, and convert PDF pages.', href: '/pdf/' },
  { id: 'audio', name: 'Audio', description: 'Convert, trim, and merge audio or extract a video’s audio track.', href: '/audio/' },
  { id: 'video', name: 'Video', description: 'Trim, compress, and convert MP4, MOV, WebM, and MKV videos.', href: '/video/' },
] as const satisfies readonly {
  id: Category;
  name: string;
  description: string;
  href: string;
}[];
