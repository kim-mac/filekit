import { expect, test } from '@playwright/test';
import { fixturePath, openImageWorkspace, pick, toolTab, waitForFonts, waitForImage } from './helpers';

for (const category of ['Images', 'Audio'] as const) {
  test(`${category} keeps every tool and file card visible at desktop widths`, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop-chromium', 'Desktop clipping regression');
    if (category === 'Images') {
      await openImageWorkspace(page);
      await pick(page, 'transparent.png', 'oriented.png', 'reference.webp', 'reference.avif');
      await waitForImage(page, 'transparent.png');
    } else {
      await page.goto('/audio/');
      await page.getByLabel('Audio and video files').setInputFiles(
        ['speech.mp3', 'stereo.wav', 'tone.wav', 'video.mp4'].map(name => fixturePath(`audio/${name}`)),
      );
      await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeEnabled();
    }
    const tabs = page.getByRole('tablist', { name: 'Available tools' });
    await expect(tabs.getByRole('tab')).toHaveCount(5);
    await expect(page.locator('.file-tile')).toHaveCount(4);
    await expect(page.locator('button:not(.option-tip-button) .lucide-info')).toHaveCount(0);
    await waitForFonts(page);
    for (const width of [1024, 1280, 1366, 1440]) {
      await page.setViewportSize({ width, height: 960 });
      await expect(tabs).toHaveAttribute('aria-orientation', width >= 1366 ? 'vertical' : 'horizontal');
      const clipped = await page.evaluate(() => {
        const inside = (outer: DOMRect, inner: DOMRect) => inner.left >= outer.left - 1 && inner.right <= outer.right + 1 &&
          inner.top >= outer.top - 1 && inner.bottom <= outer.bottom + 1;
        const items = document.querySelectorAll<HTMLElement>('.tool-bar [role="tab"], .file-list > li, .workspace-card button');
        return [...items].filter(item => {
          const card = item.closest('.workspace-card')!;
          const bounds = item.getBoundingClientRect();
          if (!bounds.width || !bounds.height) return false;
          const walker = document.createTreeWalker(item, NodeFilter.SHOW_TEXT);
          for (let text = walker.nextNode(); text; text = walker.nextNode()) {
            if (!text.textContent?.trim() || text.parentElement?.closest('.file-name, .sr-only')) continue;
            const range = document.createRange();
            range.selectNodeContents(text);
            if ([...range.getClientRects()].some(rect => rect.width > 0 && !inside(bounds, rect))) return true;
          }
          return item.scrollWidth > item.clientWidth + 1 || !inside(card.getBoundingClientRect(), bounds);
        }).map(item => item.getAttribute('aria-label') ?? item.textContent?.trim());
      });
      expect(clipped, `${category} at ${width}px`).toEqual([]);
      await expect(page.getByRole('button', { name: 'Add file', exact: true })).toBeVisible();
    }
  });
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`fits the supported widths in ${colorScheme}`, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop-chromium', 'Viewport and theme sweep uses Chromium');
    test.setTimeout(60_000);
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });

    async function checkWidth() {
      const wideElements = await page.evaluate(() => {
        const width = document.documentElement.clientWidth;
        return [...document.querySelectorAll('main, header, .workspace-card, .panel-heading, .export-buttons, .tool-bar, .option-fields, .notice')]
          .filter(node => node.getBoundingClientRect().right > width ||
            (!node.matches('.tool-panel[data-orientation="horizontal"] .tool-bar') && node.scrollWidth > node.clientWidth + 1))
          .map(node => node.className || node.tagName);
      });
      expect(wideElements).toEqual([]);
    }

    for (const width of [360, 768, 1024, 1280, 1440]) {
      await page.setViewportSize({ width, height: width <= 768 ? 900 : 960 });
      await page.goto('/');
      await waitForFonts(page);
      await checkWidth();
      if (width !== 1024) await info.attach(`home-${width}-${colorScheme}`, {
        body: await page.screenshot({ fullPage: true }), contentType: 'image/png',
      });
      await openImageWorkspace(page);
      await checkWidth();
      if (width !== 1024) await info.attach(`empty-${width}-${colorScheme}`, {
        body: await page.screenshot({ fullPage: true }), contentType: 'image/png',
      });
      await pick(page, 'oriented.png', 'transparent.png', 'reference.webp');
      await waitForImage(page, 'oriented.png');
      await expect(page.getByRole('button', { name: 'Export ZIP' })).toBeEnabled();
      await waitForFonts(page);
      for (const tool of ['Resize', 'Crop', 'Blur', 'Remove background', 'Upscale']) {
        await toolTab(page, tool).click();
        await expect(page.getByRole('button', { name: `Apply ${tool.toLowerCase()}` })).toBeVisible();
        await checkWidth();
      }
      await toolTab(page, 'Resize').click();
      if (width !== 1024) await info.attach(`workspace-${width}-${colorScheme}`, {
        body: await page.screenshot({ fullPage: true }), contentType: 'image/png',
      });
    }
  });
}
