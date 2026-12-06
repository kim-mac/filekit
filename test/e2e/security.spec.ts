import { expect, test } from '@playwright/test';

const pages = ['/', '/images/', '/audio/', '/pdf/', '/video/', '/tools/', '/tools/compress-pdf/',
  '/compare/', '/compare/ilovepdf/', '/formats/', '/privacy/', '/about/', '/about/licenses/', '/missing-page/'];

for (const path of pages) {
  test(`serves ${path} with an enforced CSP and no violations`, async ({ page }) => {
    const violations: string[] = [];
    page.on('console', message => {
      if (/content security policy|violates.*directive/i.test(message.text())) violations.push(message.text());
    });
    await page.addInitScript(() => {
      document.addEventListener('securitypolicyviolation', event => {
        console.error(`Content Security Policy: ${event.effectiveDirective} blocked ${event.blockedURI}`);
      });
    });
    const response = await page.goto(path);
    const headers = response?.headers();
    expect(headers?.['content-security-policy']).toContain("connect-src 'self'");
    expect(headers?.['content-security-policy']).toMatch(/script-src 'self' 'wasm-unsafe-eval' 'sha256-/);
    expect(headers?.['x-content-type-options']).toBe('nosniff');
    expect(headers?.['referrer-policy']).toBe('no-referrer');
    expect(headers?.['permissions-policy']).toBe('camera=(), microphone=(), geolocation=(), payment=(), usb=()');
    expect(headers?.['cross-origin-embedder-policy']).toBe('require-corp');
    await expect(page.locator('h1').first()).toBeVisible();
    expect(violations).toEqual([]);
  });
}

test('blocks a cross-origin fetch before it reaches the network', async ({ page }) => {
  const origin = 'https://filekit-csp-test.invalid';
  let requests = 0;
  await page.route(`${origin}/**`, route => {
    requests++;
    return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' } });
  });
  await page.goto('/');
  const blocked = await page.evaluate(async url => {
    const controller = new AbortController();
    const violation = new Promise<string>(resolve => {
      document.addEventListener('securitypolicyviolation', event => {
        if (event.blockedURI.startsWith(url)) resolve(event.effectiveDirective);
      }, { signal: controller.signal });
    });
    const deadline = new Promise<null>(resolve => setTimeout(() => resolve(null), 5000));
    const rejected = await fetch(`${url}/upload`).then(() => false, () => true);
    const directive = rejected ? await Promise.race([violation, deadline]) : null;
    controller.abort();
    return { rejected, directive };
  }, origin);
  expect(blocked).toEqual({ rejected: true, directive: 'connect-src' });
  expect(requests).toBe(0);
});
