import type { NextConfig } from 'next';
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants';
import preview from './serve.json';

export default function configure(phase: string): NextConfig {
  return {
    output: 'export',
    trailingSlash: true,
    // The client uses the static PDFium worker. Keep the engine's optional
    // native Node add-ons out of Turbopack's static prerender bundles.
    serverExternalPackages: ['@embedpdf/engine'],
    ...(phase === PHASE_DEVELOPMENT_SERVER && {
      async headers() {
        return [{ source: '/:path*', headers: preview.headers[0].headers }];
      },
    }),
  };
}
