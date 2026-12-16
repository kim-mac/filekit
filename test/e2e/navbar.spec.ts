import { expect, test, type Locator } from '@playwright/test';
import { categories } from '../../lib/core/categories';
import { openImageWorkspace, pick, waitForFonts, waitForImage } from './helpers';

async function edges(element: Locator) {
  return element.evaluate(node => {
    const { left, right } = node.getBoundingClientRect();
    return { left, right };
  });
}

test('GitHub, privacy, and theme controls align on every navbar', async ({ page, isMobile }) => {
  await page.setViewportSize({ width: isMobile ? 360 : 1280, height: 780 });
  for (const path of ['/', ...categories.map(({ href }) => href), '/about/licenses/']) {
    await page.goto(path);
    const header = page.getByRole('banner');
    await expect(header.locator('.wordmark img:visible')).toHaveCount(1);
    const controls = [
      header.getByRole('link', { name: 'GitHub' }),
      header.getByRole('button', { name: 'Files stay on this device' }),
      header.getByRole('button', { name: 'Theme', exact: true }),
    ];
    const [github, privacy, theme] = await Promise.all(controls.map(async control => {
      await expect(control).toBeInViewport({ ratio: 1 });
      return (await control.boundingBox())!;
    }));
    for (const control of [github, theme]) {
      expect(Math.abs(control.height - privacy.height)).toBeLessThanOrEqual(1);
      expect(Math.abs(control.y - privacy.y)).toBeLessThanOrEqual(1);
    }
    expect(theme.x).toBeGreaterThan(privacy.x);
  }
});

test('the theme menu and logo follow System and apply saved themes before hydration', async ({ page, isMobile }, info) => {
  if (isMobile) await page.setViewportSize({ width: 441, height: 780 });
  await page.addInitScript(() => {
    const captureFirstStyledFrame = () => {
      if (document.querySelector('.wordmark') && getComputedStyle(document.body).getPropertyValue('--ground')) {
        document.documentElement.dataset.firstFrameBackground = getComputedStyle(document.body).backgroundColor;
        const visibleMark = [...document.querySelectorAll('.wordmark img')].find(image => image.getClientRects().length);
        document.documentElement.dataset.firstFrameMark = visibleMark?.getAttribute('src') ?? '';
      } else {
        requestAnimationFrame(captureFirstStyledFrame);
      }
    };
    requestAnimationFrame(captureFirstStyledFrame);
  });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  const theme = page.getByRole('button', { name: 'Theme', exact: true });
  const root = page.locator('html');
  const body = page.locator('body');
  const light = 'rgb(245, 245, 245)';
  const dark = 'rgb(20, 20, 20)';
  const logo = page.getByRole('link', { name: 'FileKit home' }).locator('img:visible');
  const markPath = (mode: 'light' | 'dark') => `/brand/${mode}/icon-64.png`;
  const expectLogo = async (mode: 'light' | 'dark') => {
    await expect(logo).toHaveAttribute('src', markPath(mode));
    await expect(logo).toHaveJSProperty('naturalWidth', 64);
    await expect(logo).toHaveCSS('height', '20px');
  };
  const captureNavbar = async (mode: 'light' | 'dark') => {
    if (info.project.name !== 'desktop-chromium') return;
    await waitForFonts(page);
    await theme.blur();
    await page.mouse.move(0, 0);
    const path = info.outputPath(`navbar-${mode}.png`);
    await page.getByRole('banner').screenshot({ path, animations: 'disabled' });
    await info.attach(`Navbar in ${mode} mode`, { path, contentType: 'image/png' });
  };
  await expect(page.locator('link[rel="preload"][as="font"][href="/fonts/wordmark.woff2"]')).toHaveCount(1);
  const hero = page.locator('.home-wordmark');
  await expect(hero).toHaveCSS('font-style', 'italic');
  await expect(hero).toHaveCSS('font-family', 'Gelasio, serif');
  await expect(page.locator('.wordmark')).toHaveCSS('font-family', await hero.evaluate(el => getComputedStyle(el).fontFamily));
  await expectLogo('light');
  await captureNavbar('light');
  if (!isMobile) {
    await theme.focus();
    await expect(page.getByRole('tooltip', { name: 'Theme' })).toBeVisible();
  }
  await expect(body).toHaveCSS('background-color', light);
  await theme.click();
  await expect(page.getByRole('menuitemradio', { name: 'System' })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('menuitemradio', { name: 'Dark' }).click();
  await expect(body).toHaveCSS('background-color', dark);
  await expectLogo('dark');
  await captureNavbar('dark');
  await page.getByRole('link', { name: 'Images', exact: true }).click();
  await expect(page).toHaveURL('/images/');
  await expect(body).toHaveCSS('background-color', dark);

  // Hold hydration out of the reload so only the initial document can set the theme.
  const scripts = /\/_next\/static\/.*\.js(?:\?|$)/;
  await page.route(scripts, route => route.abort());
  await page.reload();
  await expect(body).toHaveCSS('background-color', dark);
  await expect(root).toHaveCSS('color-scheme', 'dark');
  await expect(root).toHaveAttribute('data-first-frame-background', dark);
  await expect(root).toHaveAttribute('data-first-frame-mark', markPath('dark'));
  await expectLogo('dark');
  await page.unroute(scripts);
  await page.reload();

  await theme.click();
  await expect(page.getByRole('menuitemradio', { name: 'Dark' })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('menuitemradio', { name: 'Light' }).click();
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(body).toHaveCSS('background-color', light);
  await page.route(scripts, route => route.abort());
  await page.reload();
  await expect(body).toHaveCSS('background-color', light);
  await expect(root).toHaveCSS('color-scheme', 'light');
  await expect(root).toHaveAttribute('data-first-frame-background', light);
  await expect(root).toHaveAttribute('data-first-frame-mark', markPath('light'));
  await expectLogo('light');
  await page.unroute(scripts);
  await page.reload();

  await theme.click();
  await page.getByRole('menuitemradio', { name: 'System' }).click();
  await expect(body).toHaveCSS('background-color', dark);
  await expectLogo('dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(body).toHaveCSS('background-color', light);
  await expectLogo('light');
  await page.reload();
  await theme.click();
  await expect(page.getByRole('menuitemradio', { name: 'System' })).toHaveAttribute('aria-checked', 'true');
});

for (const width of [1280, 1440]) {
  test(`aligns the floating navbar with home and workspace cards at ${width}px`, async ({ page, isMobile }) => {
    test.skip(isMobile, 'Desktop card alignment');
    await page.setViewportSize({ width, height: 720 });
    await page.goto('/');
    const header = page.getByRole('banner');
    const home = await edges(header);
    const cards = page.getByRole('region', { name: 'Tool categories' });
    const images = cards.getByRole('link', { name: 'Images', exact: true });
    const first = await edges(cards.locator('.category-card').filter({ has: page.getByRole('heading', { name: 'Images' }) }));
    const last = await edges(cards.locator('.category-card').filter({ has: page.getByRole('heading', { name: width >= 1366 ? 'Social' : 'Video' }) }));
    expect(Math.abs(home.left - first.left)).toBeLessThanOrEqual(1);
    expect(Math.abs(home.right - last.right)).toBeLessThanOrEqual(1);

    await images.click();
    await expect(page).toHaveURL('/images/');
    const workspace = await edges(header);
    const preview = await edges(page.getByRole('region', { name: 'Canvas' }));
    const tools = await edges(page.getByRole('region', { name: 'Tools' }));
    expect(Math.abs(workspace.left - preview.left)).toBeLessThanOrEqual(1);
    expect(Math.abs(workspace.right - tools.right)).toBeLessThanOrEqual(1);
  });
}

test('scrolls the floating navbar out of view with the workspace', async ({ page, isMobile }) => {
  await page.setViewportSize({ width: isMobile ? 360 : 1280, height: 540 });
  await openImageWorkspace(page);
  await pick(page, 'oriented.png', 'transparent.png');
  await waitForImage(page, 'oriented.png');
  await waitForFonts(page);

  const header = page.getByRole('banner');
  const preview = page.getByRole('region', { name: 'Canvas' });
  const initialHeader = (await header.boundingBox())!;
  const initialPreview = (await preview.boundingBox())!;
  expect(initialHeader.y).toBeGreaterThan(0);
  await expect(header).toBeInViewport({ ratio: 1 });
  const scrollY = await page.evaluate(() => {
    window.scrollTo(0, 180);
    return window.scrollY;
  });
  expect(scrollY).toBeGreaterThan(initialHeader.y + initialHeader.height);
  await expect(header).not.toBeInViewport();
  expect((await header.boundingBox())!.y + scrollY).toBeCloseTo(initialHeader.y, 0);
  expect((await preview.boundingBox())!.y + scrollY).toBeCloseTo(initialPreview.y, 0);
});

test('six categories fit across the workspace header breakpoints', async ({ page }) => {
  await openImageWorkspace(page);
  await waitForFonts(page);
  const header = page.getByRole('banner');
  for (const width of [840, 959, 960, 1000, 1024, 1099, 1100]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(header.locator(width < 960 ? '.category-dropdown' : '.category-segments')).toBeVisible();
    expect(await header.evaluate(el => el.scrollWidth - el.clientWidth), `${width}px`).toBeLessThanOrEqual(1);
  }
});

test('the desktop switcher marks Images and links every category', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Inline navigation is desktop-only');
  await openImageWorkspace(page);
  const nav = page.getByRole('navigation', { name: 'Tool categories' });
  const images = nav.getByRole('link', { name: 'Images' });
  await expect(images).toHaveAttribute('aria-current', 'page');
  await expect(nav.getByRole('link', { name: 'PDF' })).toHaveAttribute('href', '/pdf/');
  await expect(nav.getByRole('link', { name: 'Audio' })).toHaveAttribute('href', '/audio/');
  await expect(nav.getByRole('link', { name: 'Video' })).toHaveAttribute('href', '/video/');
  await expect(nav.getByRole('link', { name: 'Social' })).toHaveAttribute('href', '/social/');
  await expect(nav.getByRole('link', { name: 'Data' })).toHaveAttribute('href', '/data/');
  await expect(nav.locator('.category-segments > :is(a, button) > svg[aria-hidden="true"]')).toHaveCount(6);
  await images.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/images/');
  await page.getByRole('link', { name: 'FileKit home' }).click();
  await expect(page).toHaveURL('/');
});

test('the mobile dropdown fits the logo and privacy badge and supports keyboard navigation', async ({ page, isMobile }) => {
  await page.setViewportSize({ width: 441, height: 780 });
  await openImageWorkspace(page);
  const header = page.getByRole('banner');
  await waitForFonts(page);
  expect(await header.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
  await page.setViewportSize({ width: 360, height: 780 });
  await expect(header.getByRole('link', { name: 'FileKit home' })).toBeInViewport();
  const privacy = header.getByRole('button', { name: 'Files stay on this device' });
  await expect(privacy).toBeInViewport();
  expect((await privacy.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  if (isMobile) {
    await privacy.tap();
    await expect(page.getByRole('dialog', { name: 'File privacy' }).getByText('Files stay on this device', { exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(privacy).toBeFocused();
  }
  const trigger = header.getByRole('button', { name: /Switch category/ });
  await expect(trigger).toBeInViewport();
  await trigger.focus();
  await page.keyboard.press('Enter');
  const menu = page.getByRole('menu', { name: /Switch category/ });
  await expect(menu).toBeVisible();
  const images = menu.getByRole('menuitem', { name: 'Images' });
  await expect(images).toHaveAttribute('aria-current', 'page');
  await expect(menu.getByRole('menuitem', { name: 'PDF' })).toHaveAttribute('href', '/pdf/');
  await expect(menu.getByRole('menuitem', { name: 'Audio' })).toHaveAttribute('href', '/audio/');
  await expect(menu.getByRole('menuitem', { name: 'Video' })).toHaveAttribute('href', '/video/');
  await expect(menu.getByRole('menuitem', { name: 'Social' })).toHaveAttribute('href', '/social/');
  await expect(menu.getByRole('menuitem', { name: 'Data' })).toHaveAttribute('href', '/data/');
  await expect(menu.locator('[role="menuitem"] > svg[aria-hidden="true"]')).toHaveCount(6);
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(images).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(menu).toHaveCount(0);
  await expect(page).toHaveURL('/images/');
});
