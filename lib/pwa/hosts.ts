export function serviceWorkerHost(hostname: string) {
  if (hostname === 'www.filekit.xyz' || hostname === 'filekit-2aj.pages.dev') return 'retire';
  if (hostname === 'filekit.xyz' || hostname === 'localhost' || hostname === '127.0.0.1' ||
    hostname === '[::1]' || hostname.endsWith('.filekit-2aj.pages.dev')) return 'register';
  return 'ignore';
}
