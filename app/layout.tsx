import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { preload } from 'react-dom';
import { OfflineApp } from '../components/pwa/offline-app';
import { TouchFeedback } from '../components/touch-feedback';
import { initTheme } from '../lib/theme-preference';
import { CommandPalette } from '../components/command-palette';
import { FileIntake } from '../components/file-intake';
import { SiteFooter } from '../components/site-footer';
import { StructuredData, siteSchema } from '../components/structured-data';
import { categories } from '../lib/core/categories';
import { taskGuides } from '../lib/launch/task-guides';
import { searchEntries } from '../lib/launch/catalog';
import { homeMetadata } from '../lib/launch/metadata';
import { SITE_URL } from '../lib/site-config';
import './globals.css';
import '../components/workspace/workspace-cards.css';

export const metadata: Metadata = {
  ...homeMetadata,
  metadataBase: new URL(SITE_URL),
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      { url: '/brand/light/favicon.ico', type: 'image/x-icon' },
      ...['light', 'dark'].flatMap(mode => {
        const media = `(prefers-color-scheme: ${mode})`;
        return [
          { url: `/brand/${mode}/favicon.ico`, type: 'image/x-icon', media },
          ...[16, 32].map(size => ({
            url: `/brand/${mode}/icon-${size}.png`, sizes: `${size}x${size}`, type: 'image/png', media,
          })),
        ];
      }),
    ],
    apple: { url: '/brand/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
  },
  appleWebApp: { capable: true, title: 'FileKit', statusBarStyle: 'default' },
};

export const viewport: Viewport = { themeColor: '#126c3c' };

const related = Object.fromEntries(categories.map(({ id, href }) => [href, taskGuides
  .filter(({ workspace }) => workspace.category === id || (id === 'video' && workspace.category === 'audio'))
  .map(({ task, slug }): [string, string] => [task, slug])]));

export default function RootLayout({ children }: { children: ReactNode }) {
  preload('/fonts/wordmark.woff2', { as: 'font', type: 'font/woff2', crossOrigin: 'anonymous' });
  return (
    <html lang="en" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: initTheme }} /></head>
      <body>
        <TouchFeedback />
        <StructuredData nodes={siteSchema} />
        <OfflineApp><FileIntake><CommandPalette entries={searchEntries}>{children}</CommandPalette></FileIntake></OfflineApp>
        <SiteFooter related={related} />
      </body>
    </html>
  );
}
