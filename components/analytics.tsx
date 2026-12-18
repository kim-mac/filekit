'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect } from 'react';
import { pageview } from '../lib/analytics/client';

export function Analytics() {
  const path = usePathname();
  const search = useSearchParams();
  useEffect(() => {
    if (document.readyState === 'complete') pageview();
    else window.addEventListener('load', pageview, { once: true });
    return () => window.removeEventListener('load', pageview);
  }, [path, search]);
  return null;
}
