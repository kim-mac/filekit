import type { Category } from './contracts';

export const categories = [
  { id: 'image', name: 'Images', href: '/images/' },
  { id: 'pdf', name: 'PDF', href: '/pdf/' },
  { id: 'audio', name: 'Audio', href: '/audio/' },
  { id: 'video', name: 'Video', href: '/video/' },
  { id: 'social', name: 'Social', href: '/social/' },
] as const satisfies readonly {
  id: Category;
  name: string;
  href: string;
}[];

export type CatalogCategory = (typeof categories)[number]['id'];
export const workspaceCategories = [...categories, { id: 'data', name: 'Data', href: '/data/' }] as const;
