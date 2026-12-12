import { expect, test, type Page } from '@playwright/test';
import { categories } from '../../lib/core/categories';
import { socialHomeTools, socialPresets } from '../../lib/social/presets';
import { audioTools } from '../../lib/tools/audio';
import { imageTools } from '../../lib/tools/image';
import { pdfTools } from '../../lib/tools/pdf';
import { videoTools } from '../../lib/tools/video';

const registries = { image: imageTools, pdf: pdfTools, audio: audioTools, video: videoTools };

type Destination = { name: string; suffix: string; tab?: string; homeChip?: boolean };

async function expectDestination(page: Page, category: string, destination: Destination) {
  await expect(page).toHaveURL(url =>
    url.pathname.replace(/\/$/, '') === category.replace(/\/$/, '') && url.search + url.hash === destination.suffix);
  if (destination.tab) {
    await expect(page.getByRole('tab', { name: destination.tab, exact: true, selected: true })).toBeVisible();
  } else {
    await expect(page.getByRole('region', { name: 'Export', exact: true })).toBeInViewport();
  }
}

for (const { id, name, href } of categories) {
  const destinations: Destination[] = id === 'social' ? socialHomeTools.map(({ name, tool, platform }) => ({
    name, suffix: `?platform=${platform}&tool=${tool}`, tab: socialPresets[platform].find(preset => preset.id === tool)!.name,
  })) : registries[id].list().map(({ id: toolId, name }) => ({
    name: id === 'image' && toolId === 'compress' ? 'Compress' : name,
    suffix: `?tool=${toolId}`,
    tab: name,
    homeChip: id !== 'image' || !['markup', 'adjust'].includes(toolId),
  }));
  if (id === 'image' || id === 'audio') destinations.push({ name: 'Convert format', suffix: '#export' });

  async function clickChip(page: Page, destination: Destination) {
    await page.goto('/');
    const card = page.locator('.category-card').filter({ has: page.getByRole('heading', { name, exact: true }) });
    const chip = card.getByRole('link', { name: destination.name, exact: true });
    if (!await chip.isVisible()) await card.getByText(/^\+\d+ more$/).click();
    await chip.click();
    await expectDestination(page, href, destination);
  }

  test(`${name} deep links work before service worker installation`, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop-chromium', 'Run the full deep-link matrix in Chromium');
    test.setTimeout(90_000);
    for (const destination of destinations) {
      await test.step(destination.name, async () => {
        if (destination.homeChip !== false) await clickChip(page, destination);
        await page.goto(href.slice(0, -1) + destination.suffix);
        await expectDestination(page, href, destination);
      });
    }
  });

  test.describe(`${name} with an installed service worker`, () => {
    test.use({ serviceWorkers: 'allow' });

    test('deep links work online, on hard reload, and offline', async ({ page, context }, info) => {
      test.skip(info.project.name !== 'desktop-chromium', 'Chromium hard reload uses CDP');
      test.setTimeout(120_000);
      await page.goto('/');
      await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), undefined, { timeout: 45_000 });
      const cdp = await context.newCDPSession(page);
      await cdp.send('Network.enable');
      await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
      for (const destination of destinations) {
        await test.step(destination.name, async () => {
          if (destination.homeChip === false) {
            await page.goto(href + destination.suffix);
            await expectDestination(page, href, destination);
          } else {
            await clickChip(page, destination);
          }
          // A hard reload can bypass the worker, so exercise that path online.
          await cdp.send('Network.setBypassServiceWorker', { bypass: true });
          await Promise.all([page.waitForEvent('load'), cdp.send('Page.reload', { ignoreCache: true })]);
          await expectDestination(page, href, destination);
          await cdp.send('Network.setBypassServiceWorker', { bypass: false });
          const response = await page.reload();
          expect(response?.fromServiceWorker()).toBe(true);
          await expectDestination(page, href, destination);

          await context.setOffline(true);
          if (destination.homeChip !== false) {
            await clickChip(page, destination);
            await page.reload();
            await expectDestination(page, href, destination);
          }
          const offlineResponse = await page.goto(href.slice(0, -1) + destination.suffix);
          expect(offlineResponse?.fromServiceWorker()).toBe(true);
          await expectDestination(page, href, destination);
          await context.setOffline(false);
        });
      }
    });
  });
}
