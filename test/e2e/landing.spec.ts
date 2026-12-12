import { expect, test } from '@playwright/test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { categories } from '../../lib/core/categories';
import { CONTACT_EMAIL } from '../../lib/site-config';
import { socialHref, socialHomeTools } from '../../lib/social/presets';
import { audioTools } from '../../lib/tools/audio';
import { imageTools } from '../../lib/tools/image';
import { pdfTools } from '../../lib/tools/pdf';
import { videoTools } from '../../lib/tools/video';
import { waitForFonts } from './helpers';

const registries = { image: imageTools, pdf: pdfTools, audio: audioTools, video: videoTools };

test('the shared navbar links to GitHub from every page', async ({ page }) => {
  for (const path of ['/', ...categories.map(({ href }) => href), '/about/licenses/']) {
    await page.goto(path);
    const link = page.getByRole('banner').getByRole('link', { name: 'GitHub', exact: true });
    await expect(link).toHaveAttribute('href', 'https://github.com/kim-mac/filekit');
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  }
});

test('the landing footer links to X and the support address', async ({ page }) => {
  await page.goto('/');
  const footer = page.locator('footer');
  await expect(footer.getByRole('link', { name: 'Licenses' })).toHaveAttribute('href', '/about/licenses/');
  await expect(footer.getByRole('link', { name: 'Changelog' })).toHaveAttribute('href', '/changelog/');
  const contact = footer.getByRole('link', { name: '@kimwmac on X' });
  await expect(contact).toHaveAttribute('href', 'https://x.com/kimwmac');
  await expect(contact).toHaveAttribute('target', '_blank');
  await expect(contact).toHaveAttribute('rel', 'noopener noreferrer');
  expect(CONTACT_EMAIL).toBe('support@filekit.xyz');
  await expect(footer.getByText(/Bug or feature request\? Contact @kimwmac on X or email support@filekit\.xyz/)).toBeVisible();
  await expect(footer.getByRole('link', { name: CONTACT_EMAIL })).toHaveAttribute('href', `mailto:${CONTACT_EMAIL}`);
});

test('the static footer includes the email link when configured', async ({ page }) => {
  const { SiteFooter } = await import('../../components/site-footer');
  await page.setContent(renderToStaticMarkup(createElement(SiteFooter, { contactEmail: 'help@example.com' })));
  await expect(page.getByText(/or email/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'help@example.com' })).toHaveAttribute('href', 'mailto:help@example.com');
  await page.setContent(renderToStaticMarkup(createElement(SiteFooter, { contactEmail: '' })));
  await expect(page.getByText(/or email/)).toHaveCount(0);
  await expect(page.locator('a[href^="mailto:"]')).toHaveCount(0);
});

test('the homepage lists registered tools and expands the remaining PDF tools', async ({ page }) => {
  await page.goto('/');
  for (const item of ['No account', 'Open source', 'Local']) await expect(page.getByText(item, { exact: true })).toBeVisible();
  const pdf = page.locator('.category-card').filter({ has: page.getByRole('heading', { name: 'PDF' }) });
  const more = pdf.getByText('+6 more', { exact: true });
  await expect(pdf.locator('.tool-chip:visible')).toHaveCount(8);
  await more.click();
  const less = pdf.getByText('Show less', { exact: true });
  await expect(less).toBeVisible();
  await expect(more).toBeHidden();
  await expect(pdf.locator('.tool-chip:visible')).toHaveCount(14);
  const images = page.locator('.category-card').filter({ has: page.getByRole('heading', { name: 'Images', exact: true }) });
  await expect(images.getByRole('link', { name: 'Text', exact: true })).toBeVisible();
  await expect(images.locator('a[href="/images/?tool=markup"]')).toHaveCount(0);
  await expect(images.locator('a[href="/images/?tool=adjust"]')).toHaveCount(0);
  await images.getByText('+4 more', { exact: true }).click();

  for (const { id, name, href } of categories) {
    const card = page.locator('.category-card').filter({ has: page.getByRole('heading', { name, exact: true }) });
    if (id === 'social') {
      for (const { platform, tool, name } of socialHomeTools) {
        await expect(card.getByRole('link', { name, exact: true })).toHaveAttribute('href', socialHref(platform, tool));
      }
      await expect(card.locator('.tool-chip:visible')).toHaveCount(6);
      continue;
    }
    const tools = registries[id].list().filter(({ id: toolId }) => id !== 'image' || !['markup', 'adjust'].includes(toolId));
    for (const tool of tools) {
      const name = id === 'image' && tool.id === 'compress' ? 'Compress' : tool.name;
      const chip = card.getByRole('link', { name, exact: true });
      await expect(chip).toHaveAttribute('href', `${href}?tool=${tool.id}`);
      await expect(chip.locator('svg')).toHaveAttribute('aria-hidden', 'true');
    }
    const hasExport = id === 'image' || id === 'audio';
    if (hasExport) {
      await expect(card.getByRole('link', { name: 'Convert format' })).toHaveAttribute('href', `${href}#export`);
    }
    await expect(card.locator('.tool-chip:visible')).toHaveCount(tools.length + Number(hasExport) + Number(id === 'audio'));
  }

  await less.click();
  await expect(more).toBeVisible();
  await expect(pdf.locator('.tool-chip:visible')).toHaveCount(8);
  await page.getByRole('link', { name: 'Video', exact: true }).click();
  await expect(page).toHaveURL('/video/');
});

for (const { category, label, tabLabel, path, id, fallback } of [
  { category: 'Images', label: 'Crop', path: '/images/', id: 'crop', fallback: 'Resize' },
  { category: 'Images', label: 'Compress', tabLabel: 'Compress image', path: '/images/', id: 'compress', fallback: 'Resize' },
  { category: 'Images', label: 'Beautify', path: '/images/', id: 'beautify', fallback: 'Resize' },
  { category: 'Images', label: 'Text', path: '/images/', id: 'text', fallback: 'Resize' },
  { category: 'PDF', label: 'Compress', path: '/pdf/', id: 'compress', fallback: 'Organize' },
  { category: 'Audio', label: 'Fade', path: '/audio/', id: 'fade', fallback: 'Trim & cut' },
  { category: 'Video', label: 'Extract frames', path: '/video/', id: 'frames', fallback: 'Trim & cut' },
]) {
  test(`${category} selects ${label} from its chip and on reload`, async ({ page }) => {
    await page.goto('/');
    const card = page.locator('.category-card').filter({ has: page.getByRole('heading', { name: category, exact: true }) });
    if (category === 'PDF') await card.getByText('+6 more', { exact: true }).click();
    await card.getByRole('link', { name: label, exact: true }).click();
    await expect(page).toHaveURL(`${path}?tool=${id}`);
    const tool = page.getByRole('tab', { name: tabLabel ?? label, exact: true });
    await expect(tool).toHaveAttribute('aria-selected', 'true');
    await page.reload();
    await expect(tool).toHaveAttribute('aria-selected', 'true');
    const other = page.getByRole('tab', { name: fallback, exact: true });
    await other.click();
    await expect(other).toHaveAttribute('aria-selected', 'true');
  });
}

test('the Audio Extract chip opens the workspace ready for a video', async ({ page }) => {
  await page.goto('/');
  const audio = page.locator('.category-card').filter({ has: page.getByRole('heading', { name: 'Audio', exact: true }) });
  await audio.getByRole('link', { name: 'Extract', exact: true }).click();
  await expect(page).toHaveURL('/audio/?tool=extract');
  await expect(page.getByRole('button', { name: /Drop a video to extract its audio/ })).toBeVisible();
  await page.getByLabel('Audio and video files').setInputFiles('test/fixtures/video/bars.mp4');
  await expect(page.getByRole('button', { name: 'Export audio', exact: true })).toBeEnabled({ timeout: 25_000 });
});

test('the drop card aligns to Audio and Video on desktop and spans the mobile content', async ({ page, isMobile }) => {
  test.skip(isMobile, 'The desktop context checks both layout breakpoints');
  const box = async (selector: string) => {
    const bounds = await page.locator(selector).boundingBox();
    expect(bounds).toBeTruthy();
    return bounds!;
  };
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/');
  await waitForFonts(page);
  let hero = await box('.home-intake');
  const audio = await box('.category-card:nth-child(3)');
  const video = await box('.category-card:nth-child(4)');
  const heading = await box('.home-intro h1');
  const values = await box('.home-values');
  expect(hero.x).toBeCloseTo(audio.x, 0);
  expect(hero.x + hero.width).toBeCloseTo(video.x + video.width, 0);
  expect(hero.y).toBeCloseTo(heading.y, 0);
  expect(hero.y + hero.height).toBeCloseTo(values.y + values.height, 0);
  await page.setViewportSize({ width: 360, height: 800 });
  hero = await box('.home-intake');
  const content = await box('.home main');
  const mobileValues = await box('.home-values');
  expect(hero.x).toBeCloseTo(content.x, 0);
  expect(hero.width).toBeCloseTo(content.width, 0);
  expect(hero.y).toBeGreaterThan(mobileValues.y + mobileValues.height);
});

test('unknown tool links select the default tool', async ({ page }) => {
  await page.goto('/pdf/?tool=unknown');
  await expect(page.getByRole('tab', { name: 'Organize' })).toHaveAttribute('aria-selected', 'true');
});

test('format conversion chips lead to the Export panel', async ({ page }) => {
  for (const [category, path] of [['Images', '/images/'], ['Audio', '/audio/']]) {
    await page.goto('/');
    const card = page.locator('.category-card').filter({ has: page.getByRole('heading', { name: category, exact: true }) });
    if (category === 'Images') await card.getByText(/^\+\d+ more$/).click();
    await card.getByRole('link', { name: 'Convert format' }).click();
    await expect(page).toHaveURL(`${path}#export`);
    await expect(page.getByRole('region', { name: 'Export' })).toBeInViewport();
  }
});

test('the landing cards have equal desktop heights before and after expansion', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Desktop grid');
  await page.goto('/');
  await waitForFonts(page);
  const cards = page.locator('.category-card');
  const more = page.locator('.category-more summary');
  for (const width of [1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    for (const state of ['closed', 'open']) {
      const heights = await cards.evaluateAll(nodes => nodes.slice(0, 4).map(node => node.getBoundingClientRect().height));
      expect(new Set(heights).size, `${width}px, ${state}`).toBe(1);
      for (const toggle of await more.all()) await toggle.click();
    }
  }
});

for (const [width, height] of [[1280, 720], [1366, 768], [1440, 900], [1536, 864], [1920, 1080]]) {
  test(`keeps the original card row visible at ${width}×${height} and all cards reachable`, async ({ page, isMobile }) => {
    test.skip(isMobile, 'Mobile landing pages scroll');
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await waitForFonts(page);
    if (width === 1280) {
      const imagesCard = page.locator('.category-card').filter({ has: page.getByRole('heading', { name: 'Images', exact: true }) });
      const text = (await imagesCard.getByRole('link', { name: 'Text', exact: true }).boundingBox())!;
      const more = (await imagesCard.locator('summary').boundingBox())!;
      expect(more.y, 'Images overflow shares the final chip row').toBeCloseTo(text.y, 0);
    }
    await expect(page.getByRole('heading', { name: 'FileKit.' })).toBeInViewport({ ratio: 1 });
    await expect(page.locator('.home-values')).toBeInViewport({ ratio: 1 });
    const cardsOnPage = await page.locator('.category-card').all();
    expect(cardsOnPage).toHaveLength(5);
    for (const card of cardsOnPage.slice(0, 4)) await expect(card).toBeInViewport({ ratio: 1 });
    const footer = page.getByRole('contentinfo');

    const footerBounds = (await footer.boundingBox())!;
    const cards = (await page.getByRole('region', { name: 'Tool categories' }).boundingBox())!;
    const intake = page.getByRole('region', { name: 'Drop a file' });
    const dropCard = (await intake.boundingBox())!;
    const plus = (await intake.locator('.category-icon').boundingBox())!;
    const title = (await intake.getByRole('heading').boundingBox())!;
    const choose = (await intake.getByRole('button', { name: 'Choose file' }).boundingBox())!;
    const paste = (await intake.getByRole('button', { name: 'Paste' }).boundingBox())!;
    const privacy = (await intake.getByText('Nothing leaves this device').boundingBox())!;

    const pageHeight = await page.evaluate(() => document.documentElement.scrollHeight);
    expect(pageHeight - footerBounds.y - footerBounds.height, 'footer bottom inset').toBeLessThanOrEqual(32);
    expect(footerBounds.y - cards.y - cards.height, 'gap above the footer').toBeGreaterThanOrEqual(16);
    expect(title.x + title.width / 2).toBeCloseTo(dropCard.x + dropCard.width / 2, 0);
    expect(plus.y + plus.height).toBeLessThan(title.y);
    expect(choose.y).toBeCloseTo(paste.y, 0);
    expect(choose.x).toBeLessThan(paste.x);
    expect((choose.x + paste.x + paste.width) / 2).toBeCloseTo(dropCard.x + dropCard.width / 2, 0);
    expect((plus.y + privacy.y + privacy.height) / 2).toBeCloseTo(dropCard.y + dropCard.height / 2, 0);
    if (height === 1080) {
      const heroGap = cards.y - dropCard.y - dropCard.height;
      expect(heroGap).toBeGreaterThanOrEqual(48);
      expect(heroGap).toBeLessThanOrEqual(64);
    }
    await cardsOnPage[4].scrollIntoViewIfNeeded();
    await expect(cardsOnPage[4]).toBeInViewport({ ratio: .99 });
    await footer.scrollIntoViewIfNeeded();
    await expect(footer).toBeInViewport({ ratio: .99 });
  });
}

test('the small-screen GitHub icon and landing cards fit on narrow screens', async ({ page, isMobile }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  for (const path of ['/', '/images/']) {
    await page.goto(path);
    await waitForFonts(page);
    const link = page.getByRole('link', { name: 'GitHub', exact: true });
    await expect(link).toBeInViewport();
    await expect(link.getByText('GitHub')).toBeHidden();
    expect((await link.boundingBox())?.width).toBeGreaterThanOrEqual(44);
    await expect(page.getByRole('button', { name: 'Files stay on this device' })).toBeInViewport({ ratio: 1 });
    if (!isMobile) {
      await link.focus();
      await expect(page.getByRole('tooltip', { name: 'GitHub' })).toBeVisible();
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  }
  await page.setViewportSize({ width: 500, height: 800 });
  await expect(page.getByRole('button', { name: 'Files stay on this device' })).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(500);
});
