import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { OfflineApp } from '../components/pwa/offline-app';
import { TouchFeedback } from '../components/touch-feedback';
import { initTheme } from '../lib/theme-preference';
import './globals.css';
import '../components/workspace/workspace-cards.css';

export const metadata: Metadata = {
  title: 'FileKit',
  manifest: '/manifest.webmanifest',
  icons: { icon: '/icons/filekit.svg', apple: { url: '/icons/filekit-180.png', sizes: '180x180' } },
  appleWebApp: { capable: true, title: 'FileKit', statusBarStyle: 'default' },
};

export const viewport: Viewport = { themeColor: '#126c3c' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: initTheme }} /></head>
      <body>
        <TouchFeedback />
        <OfflineApp>{children}</OfflineApp>
      </body>
    </html>
  );
}
