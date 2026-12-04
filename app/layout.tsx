import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';
import '../components/workspace/workspace-cards.css';

export const metadata: Metadata = {
  title: 'FileKit',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
      </body>
    </html>
  );
}
