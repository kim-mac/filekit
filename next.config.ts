import { readFileSync } from 'node:fs';
import type { NextConfig } from 'next';
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants';

export default function configure(phase: string): NextConfig {
  return {
    output: 'export',
    trailingSlash: true,
    // The client uses the static PDFium worker. Keep the engine's optional
    // native Node add-ons out of Turbopack's static prerender bundles.
    serverExternalPackages: ['@embedpdf/engine'],
    ...(phase === PHASE_DEVELOPMENT_SERVER && {
      async headers() {
        const global = readFileSync('public/_headers', 'utf8').split(/\r?\n\r?\n/, 1)[0];
        const headers = global.split(/\r?\n/).slice(1).map(line => {
          const separator = line.indexOf(':');
          return {
            key: line.slice(0, separator).trim(),
            // Next's development renderer emits live Flight scripts and HMR
            // evaluates source-mapped modules. The static export uses hashes.
            value: line.slice(separator + 1).trim().replace('# SCRIPT_HASHES', "'unsafe-inline' 'unsafe-eval'"),
          };
        });
        return [{ source: '/:path*', headers }];
      },
    }),
  };
}
