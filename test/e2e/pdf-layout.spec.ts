import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { chooseOption, expectContrast, fixturePath, toolTab, waitForFonts } from './helpers';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const workspace = (page: Page) => page.getByRole('region', { name: 'Preview' });
const toolNames = [
  'Organize', 'Edit', 'Merge', 'Split / extract', 'OCR', 'Convert', 'Images to PDF', 'PDF to images',
  'Protect', 'Unlock', 'Watermark', 'Metadata', 'Compress', 'Page numbers',
];

async function openPdf(page: Page, fixture = 'mixed') {
  await page.goto('/pdf/');
  await page.getByLabel('PDF and image files').setInputFiles(fixturePath(`pdf/${fixture}.pdf`));
  await expect(button(page, 'Page 1')).toBeEnabled();
  await waitForFonts(page);
}

async function expectNoHorizontalOverflow(page: Page, selectors: string) {
  // Crossing the sidebar breakpoint can animate the grid before the final widths are available.
  await expect.poll(() => page.locator(selectors).evaluateAll(items => items.filter(item => {
    const rect = item.getBoundingClientRect();
    return rect.width > 0 && (rect.left < -1 || rect.right > document.documentElement.clientWidth + 1 ||
      item.scrollWidth > item.clientWidth + 1);
  }).map(item => item.className || item.tagName))).toEqual([]);
}

async function expectScrollbarClear(area: Locator, content: Locator) {
  const scrollbar = area.locator('[data-slot="scroll-area-scrollbar"][data-orientation="vertical"]').first();
  await expect(scrollbar).toBeVisible();
  await expect.poll(async () => {
    const track = (await scrollbar.boundingBox())!;
    const contentRight = await content.evaluateAll(items => Math.max(0, ...items
      .map(item => item.getBoundingClientRect()).filter(box => box.width > 0).map(box => box.right)));
    if (!contentRight) return 0;
    return track.x - contentRight;
  }).toBeGreaterThanOrEqual(1);
}

test('PDF rail groups all tools and keeps the workspace within supported desktop widths', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'Desktop layout sweep');
  await page.setViewportSize({ width: 1440, height: 960 });
  await openPdf(page);
  const rail = page.getByRole('tablist', { name: 'PDF tools' });
  await expect(rail.getByRole('tab')).toHaveCount(toolNames.length);
  await expect(page.locator('button:not(.option-tip-button) .lucide-info')).toHaveCount(0);
  await expect(rail.locator('.tool-group > span')).toHaveText(['Edit', 'Convert', 'Secure', 'Optimize']);
  for (const width of [1024, 1280, 1366, 1440]) {
    await page.setViewportSize({ width, height: 960 });
    if (width < 1280) {
      await expect(toolTab(page, 'Organize').locator('span')).toBeHidden();
      await button(page, 'Expand PDF tools').click();
      await expect(toolTab(page, 'Organize').locator('span')).toBeVisible();
      await button(page, 'Collapse PDF tools').click();
      // Explicit preferences persist. Clear the override to check the next width's default.
      await page.evaluate(() => localStorage.removeItem('filekit:pdf:sidebars'));
      await openPdf(page);
    } else await expect(toolTab(page, 'Organize').locator('span')).toBeVisible();
    await expectNoHorizontalOverflow(page, 'main, .site-header, .workspace-card, .workspace-context, .tool-group, .pdf-document-heading');
  }
  for (const name of toolNames.filter(name => name !== 'Edit')) {
    await toolTab(page, name).click();
    await expect(page.getByRole('tabpanel', { name, exact: true })).toBeVisible();
  }
});

test('page grid supports checkboxes, marquee, keyboard, size and footer navigation', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'Mouse marquee coverage');
  await page.setViewportSize({ width: 1440, height: 960 });
  await openPdf(page);
  const selection = page.getByRole('status', { name: 'Page grid selection' });
  await page.getByRole('checkbox', { name: 'Select page 2' }).check();
  await expect(selection).toHaveText('2 selected');
  await button(page, 'Select all pages').click();
  await expect(selection).toHaveText('4 selected');
  const first = (await button(page, 'Page 1').boundingBox())!;
  const second = (await button(page, 'Page 2').boundingBox())!;
  await page.mouse.move(first.x + first.width / 2, first.y + first.height / 2);
  await page.mouse.down();
  await page.mouse.move(second.x + second.width / 2, second.y + second.height / 2 + 12, { steps: 7 });
  await expect(page.locator('.pdf-marquee')).toBeVisible();
  await page.mouse.up();
  await expect(selection).toHaveText('2 selected');
  await button(page, 'Page 1').press('ControlOrMeta+a');
  await expect(selection).toHaveText('4 selected');
  const slider = page.getByRole('slider', { name: 'Thumbnail size' });
  await slider.press('End');
  await expect(slider).toHaveAttribute('aria-valuenow', '248');
  await expect.poll(async () => (await button(page, 'Page 1').boundingBox())!.height).toBeGreaterThan(first.height);
  await button(page, 'Single page').click();
  await expect(workspace(page).getByRole('img', { name: 'Preview of page 1' })).toBeVisible();
  await button(page, 'Next page').click();
  await expect(workspace(page).getByRole('img', { name: 'Preview of page 2' })).toBeVisible();
  await expect(page.getByLabel('Current page', { exact: true })).toHaveText('2 / 4');
  await chooseOption(page.getByRole('combobox', { name: 'Page zoom' }), '100');
  await button(page, 'Page grid').click();
  await expect(page.getByRole('checkbox', { name: 'Select page 2' })).toBeChecked();
  await expect(selection).toHaveText('4 selected');
});

test('PDF preview height is adjustable and Fit page follows the available space', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'Desktop pointer and keyboard coverage');
  await page.setViewportSize({ width: 1280, height: 900 });
  await openPdf(page);
  const handle = page.getByRole('separator', { name: 'Resize PDF preview' });
  await handle.scrollIntoViewIfNeeded();
  const initial = Number(await handle.getAttribute('aria-valuenow'));
  const shortened = Math.max(Number(await handle.getAttribute('aria-valuemin')), initial - 96);
  expect(shortened).toBeLessThan(initial);
  const box = (await handle.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 - 96, { steps: 5 });
  await page.mouse.up();
  await expect(handle).toHaveAttribute('aria-valuenow', String(shortened));
  await handle.press('ArrowDown');
  const adjusted = Math.min(initial, shortened + 16);
  await expect(handle).toHaveAttribute('aria-valuenow', String(adjusted));
  await openPdf(page);
  await expect(handle).toHaveAttribute('aria-valuenow', String(adjusted));
  await handle.press('Home');
  await expect(handle).toHaveAttribute('aria-valuenow', await handle.getAttribute('aria-valuemin') ?? '');
  await handle.dblclick();
  await expect(handle).toHaveAttribute('aria-valuenow', String(initial));
  await button(page, 'Single page').click();
  const image = workspace(page).getByRole('img', { name: 'Preview of page 1' });
  await expect(image).toBeVisible();
  await button(page, 'Zoom in').click();
  await chooseOption(page.getByRole('combobox', { name: 'Page zoom' }), 'fit');
  await expect(page.getByRole('combobox', { name: 'Page zoom' })).toHaveText('Fit page');
  await handle.press('Home');
  await expect.poll(async () => image.evaluate(img => {
    const bounds = img.getBoundingClientRect();
    const stage = img.closest('.pdf-single')!.getBoundingClientRect();
    return bounds.top >= stage.top - 1 && bounds.bottom <= stage.bottom + 1 &&
      bounds.left >= stage.left - 1 && bounds.right <= stage.right + 1;
  })).toBe(true);
});

test('PDF keeps its tool header and Compress action visible while options scroll at 1366×768', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'Desktop layout');
  await page.setViewportSize({ width: 1366, height: 768 });
  await openPdf(page, 'convert-columns');
  const viewport = page.getByRole('tabpanel').locator('[data-slot="scroll-area-viewport"]');
  await expect(page.getByRole('heading', { name: 'Organize', exact: true })).toBeInViewport({ ratio: 1 });
  await toolTab(page, 'Compress').click();
  await expect(page.getByRole('status', { name: 'Compression estimates' })).toContainText('all presets give about the same result');
  await chooseOption(page.getByRole('combobox', { name: 'Compression preset' }), 'custom');
  await expect(page.locator('[data-preset="custom"][data-bytes]')).toBeVisible();
  const apply = button(page, 'Compress PDF');
  const applyBefore = await apply.boundingBox();
  const pageScroll = await page.evaluate(() => scrollY);
  await viewport.evaluate(area => { area.scrollTop = area.scrollHeight; });
  await expect.poll(() => viewport.evaluate(area => area.scrollTop)).toBeGreaterThan(0);
  await expect(apply).toBeInViewport({ ratio: 1 });
  expect(await apply.boundingBox()).toEqual(applyBefore);
  expect(await page.evaluate(() => scrollY)).toBe(pageScroll);
});

test('mobile PDF tools scroll and the contextual options open in a bottom sheet', async ({ page, isMobile }, info) => {
  test.skip(!isMobile || info.project.name !== 'android-chromium', 'Mobile Chromium sheet coverage');
  await openPdf(page);
  const tools = page.getByRole('tablist', { name: 'PDF tools' });
  await expect(tools.getByRole('tab')).toHaveCount(toolNames.length);
  const track = page.getByRole('region', { name: 'PDF tools', exact: true })
    .locator('[data-slot="scroll-area-scrollbar"][data-orientation="horizontal"]');
  await expect(track).toBeVisible();
  const lastTab = (await toolTab(page, 'Page numbers').boundingBox())!;
  expect((await track.boundingBox())!.y - (lastTab.y + lastTab.height)).toBeGreaterThanOrEqual(1);
  await toolTab(page, 'Page numbers').click();
  await button(page, 'Tool options').click();
  await expect(button(page, 'Close tool options')).toBeFocused();
  const options = page.getByRole('complementary', { name: 'Tool options' });
  await expect(options).toHaveCSS('position', 'fixed');
  await expect(options.getByRole('tabpanel', { name: 'Page numbers' })).toBeVisible();
  await button(page, 'Close tool options').click();
  await expect(button(page, 'Tool options')).toBeFocused();
  await button(page, 'Tool options').click();
  await options.getByRole('tabpanel', { name: 'Page numbers' }).focus();
  await page.keyboard.press('BracketRight');
  await expect(button(page, 'Tool options')).toBeFocused();
  await expect(options.getByRole('tabpanel')).toBeHidden();
  await button(page, 'Tool options').click();
  await button(page, 'Page grid').focus();
  await expect(options).not.toHaveCSS('position', 'fixed');
  await expectNoHorizontalOverflow(page, 'main, .site-header, .workspace-card, .workspace-context');
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`PDF scroll areas show their themed tracks in ${colorScheme}`, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop-chromium', 'Desktop scrollbar snapshots');
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await openPdf(page, 'large');
    await toolTab(page, 'Metadata').click();
    const thumb = '[data-slot="scroll-area-thumb"]';
    const toolRail = page.getByRole('region', { name: 'PDF tools' });
    const toolOptions = page.getByRole('complementary', { name: 'Tool options' });
    await expectScrollbarClear(toolRail, toolRail.getByRole('tab'));
    await expectScrollbarClear(toolOptions, toolOptions.locator('[data-slot="scroll-area-viewport"] input, [data-slot="scroll-area-viewport"] textarea'));
    await expect(workspace(page).locator(thumb)).toBeVisible();
    // The short viewport can show just the selection controls at the top of the first row.
    const pages = workspace(page).getByRole('region', { name: 'Pages in document' });
    await pages.locator('.pdf-thumbnail').first().evaluate(thumbnail => {
      const viewport = thumbnail.closest('[data-slot="scroll-area-viewport"]')!;
      viewport.scrollTop += thumbnail.getBoundingClientRect().top - viewport.getBoundingClientRect().top;
    });
    await expect.poll(() => workspace(page).locator('.pdf-thumbnail').evaluateAll(thumbnails => {
      const viewport = thumbnails[0]?.closest('[data-slot="scroll-area-viewport"]')?.getBoundingClientRect();
      if (!viewport) return false;
      const visible = thumbnails.filter(thumbnail => {
        const bounds = thumbnail.getBoundingClientRect();
        return bounds.top < viewport.bottom && bounds.bottom > viewport.top;
      });
      return visible.length > 0 && visible.every(thumbnail => {
        const image = thumbnail.querySelector('img');
        return image?.complete && image.naturalWidth > 0;
      });
    })).toBe(true);
    await page.locator('.pdf-file-thumbnail').scrollIntoViewIfNeeded();
    await expect(page.locator('.pdf-file-thumbnail img')).toBeVisible();
    await button(page, 'Select all pages').focus();
    await page.evaluate(() => scrollTo(0, 0));
    await page.mouse.move(0, 0);
    await expect(page).toHaveScreenshot(`pdf-scroll-areas-${colorScheme}.png`, {
      fullPage: true, animations: 'disabled', maxDiffPixelRatio: .025,
    });
  });

  test(`file, dropdown, and PDF editor scrollbars clear their content in ${colorScheme}`, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop-chromium', 'Desktop scrollbar geometry');
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await openPdf(page, 'large');
    await toolTab(page, 'Edit').click();
    const editor = page.getByRole('region', { name: 'PDF editor' });
    const pages = editor.getByRole('navigation', { name: 'Page thumbnails' });
    await expectScrollbarClear(pages, pages.getByRole('button', { name: /Go to page/ }));
    await button(page, 'Page list').click();
    await expectScrollbarClear(pages, pages.getByRole('button', { name: /Go to page/ }));
    await button(page, 'Done editing').click();

    const buffer = await readFile(fixturePath('pdf/convert-columns.pdf'));
    await page.getByLabel('PDF and image files').setInputFiles(Array.from({ length: 12 }, (_, index) => ({
      name: `text-${index + 1}.pdf`, mimeType: 'application/pdf', buffer,
    })));
    await button(page, 'Show list view').click();
    const files = page.getByRole('region', { name: 'Files', exact: true });
    await expectScrollbarClear(files, files.locator('.file-list > li'));

    await page.setViewportSize({ width: 1280, height: 320 });
    await page.goto('/images/');
    await page.getByLabel('Image files', { exact: true }).setInputFiles(fixturePath('transparent.png'));
    const format = page.getByRole('combobox', { name: 'Output format' });
    await expect(format).toBeEnabled();
    await format.click();
    const listbox = page.getByRole('listbox');
    await expectScrollbarClear(listbox, listbox.getByRole('option'));
    await page.keyboard.press('Escape');
  });

  test(`PDF grid, single page and focused Forms in ${colorScheme} at supported widths`, async ({ page, isMobile }, info) => {
    test.skip(!['desktop-chromium', 'android-chromium'].includes(info.project.name), 'Chromium snapshots and axe');
    test.setTimeout(90_000);
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    const widths = isMobile ? [page.viewportSize()!.width] : [1440, 1280];
    for (const width of widths) {
      if (!isMobile) await page.setViewportSize({ width, height: 1000 });
      await openPdf(page);
      const audit = async () => {
        const { violations } = await new AxeBuilder({ page }).setLegacyMode().analyze();
        expect(violations.filter(({ impact }) => impact === 'serious' || impact === 'critical')).toEqual([]);
      };
      const capture = (name: string) => expect.soft(page).toHaveScreenshot(
        `pdf-${name}-${isMobile ? 'mobile' : width}-${colorScheme}.png`,
        { fullPage: true, animations: 'disabled', maxDiffPixelRatio: .025 },
      );
      await expect(workspace(page).locator('.pdf-thumbnail img')).toHaveCount(4);
      await page.locator('.pdf-file-thumbnail').scrollIntoViewIfNeeded();
      await expect(page.locator('.pdf-file-thumbnail img')).toBeVisible();
      await page.evaluate(() => scrollTo(0, 0));
      await audit();
      const colors = await page.locator('.pdf-workspace').evaluate(root => {
        const style = getComputedStyle(root);
        const token = (name: string) => style.getPropertyValue(name).trim();
        return {
          selection: [token('--accent'), token('--accent-subtle'), 4.5],
          export: [token('--accent-foreground'), token('--accent'), 4.5],
          outline: [token('--accent'), token('--surface'), 3],
        } satisfies Record<string, [string, string, number]>;
      });
      expectContrast(colors);
      await capture('grid');
      await button(page, 'Single page').click();
      await expect(page.getByRole('img', { name: 'Preview of page 1' })).toBeVisible();
      await page.mouse.move(0, 0);
      await capture('single');
      await toolTab(page, 'Edit').click();
      const editor = page.getByRole('region', { name: 'PDF editor' });
      await expect(editor.getByRole('heading', { name: 'PDF Editor', exact: true })).toBeVisible();
      await expect(page.getByRole('navigation', { name: 'Tool categories' })).toHaveCount(0);
      await button(page, 'Forms').click();
      await expect(editor.getByText('This PDF has no fillable fields. You can still type on it.')).toBeVisible();
      await audit();
      await capture('editor');
      for (const [action, mark] of [['Add checkmark', 'Checkmark'], ['Add dot', 'Dot'], ['Add X', 'X'], ['Date', 'Date'], ['Add text', 'Text']]) {
        await button(page, action).click();
        if (isMobile) await button(page, 'Expand properties').click();
        await expect(editor.getByRole('complementary').getByRole('button', { name: mark, exact: true })).toHaveAttribute('aria-pressed', 'true');
        await button(page, 'Forms').click();
      }
      if (!isMobile) {
        for (const viewport of [1280, 1024]) {
          await page.setViewportSize({ width: viewport, height: 1000 });
          await expect(button(page, 'Search')).toBeHidden();
          await button(page, 'More').click();
          const search = page.getByRole('menuitem', { name: 'Search' });
          await expect(search).toBeVisible();
          await page.keyboard.press('s');
          await expect(search).toBeFocused();
          await page.keyboard.press('Escape');
          await expectNoHorizontalOverflow(page, 'main, [role="group"][aria-label="PDF editing tools"], header');
        }
        await button(page, 'Page list').click();
        await button(page, 'Go to page 2').click();
        await expect(editor.getByLabel('Current page')).toHaveText('2 / 4');
      }
      await button(page, 'Done editing').click();
      await expect(page.getByRole('navigation', { name: 'Tool categories' })).toBeVisible();
    }
  });
}
