import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator } from '@playwright/test';
import { chooseOption, fixturePath, pick, waitForEstimates, waitForFonts, waitForImage } from './helpers';

async function color(control: Locator, token: string) {
  return control.evaluate((element, property) => {
    const sample = document.createElement('span');
    sample.style.color = `var(${property})`;
    element.parentElement!.append(sample);
    const value = getComputedStyle(sample).color;
    sample.remove();
    return value;
  }, token);
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`wordmark and text link hover stay free of boxes in ${colorScheme}`, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop-chromium', 'Fine pointer and interaction color checks');
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await page.goto('/');
    await waitForFonts(page);

    const appearance = (element: Element) => {
      const { color, backgroundColor, borderColor, boxShadow, outlineStyle, textDecorationLine } = getComputedStyle(element);
      return { color, backgroundColor, borderColor, boxShadow, outlineStyle, textDecorationLine };
    };
    const logo = page.getByRole('link', { name: 'FileKit home' });
    const idleLogo = await logo.evaluate(appearance);
    await logo.hover();
    await expect.poll(() => logo.evaluate(element => element.matches(':hover'))).toBe(true);
    expect.soft(await logo.evaluate(appearance)).toEqual(idleLogo);
    await page.keyboard.press('Tab');
    await expect(logo).toBeFocused();
    await expect(logo).toHaveCSS('outline-style', 'solid');
    await expect(logo).toHaveCSS('outline-color', await color(logo, '--accent'));
    await logo.blur();

    for (const name of ['Licenses', '@kimwmac on X']) {
      const link = page.getByRole('link', { name, exact: true });
      await page.mouse.move(0, 0);
      const idle = await link.evaluate(appearance);
      const accent = await color(link, '--accent');
      expect(idle.color).not.toBe(accent);
      await expect.poll(async () => {
        await link.hover();
        return link.evaluate(appearance);
      }).toEqual({ ...idle, color: accent });
    }
  });

  test(`shared hover and keyboard focus use the accent in ${colorScheme}`, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop-chromium', 'Fine pointer and interaction color checks');
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });

    async function highlight(control: Locator) {
      await expect.poll(async () => {
        await control.hover();
        const tint = await color(control, '--accent-subtle');
        return tint && await control.evaluate(node => getComputedStyle(node).backgroundColor) === tint;
      }).toBe(true);
      await page.mouse.move(0, 0);
      await page.keyboard.press('Tab');
      await control.focus();
      await expect(control).toHaveCSS('outline-color', await color(control, '--accent'));
      await expect(control).toHaveCSS('outline-style', 'solid');
      await control.blur();
    }

    async function noHoverBox(control: Locator, container = control) {
      await page.mouse.move(0, 0);
      const appearance = (element: Element) => {
        const { backgroundColor, borderColor, boxShadow, outlineStyle } = getComputedStyle(element);
        return { backgroundColor, borderColor, boxShadow, outlineStyle };
      };
      const idle = await container.evaluate(appearance);
      await control.hover();
      expect(await container.evaluate(appearance)).toEqual(idle);
    }

    await page.goto('/');
    await highlight(page.getByRole('link', { name: 'GitHub', exact: true }));
    const cardLink = page.getByRole('link', { name: 'Images', exact: true });
    await cardLink.hover();
    await expect.poll(() => cardLink.evaluate(link => getComputedStyle(link, '::before').backgroundColor))
      .toBe(await color(cardLink, '--accent-subtle'));
    await page.mouse.move(0, 0);
    await cardLink.focus();
    await expect.poll(() => cardLink.evaluate(link => getComputedStyle(link, '::before').outlineColor))
      .toBe(await color(cardLink, '--accent'));
    await cardLink.blur();
    const chip = page.getByRole('link', { name: 'Crop', exact: true });
    await highlight(chip);
    await chip.hover();
    if (colorScheme === 'light') {
      await waitForFonts(page);
      await expect(page).toHaveScreenshot('home-hover.png', { fullPage: true, maxDiffPixelRatio: 0.04 });
    }
    const { violations } = await new AxeBuilder({ page }).setLegacyMode().analyze();
    expect(violations.filter(({ impact }) => impact === 'serious' || impact === 'critical')).toEqual([]);

    for (const [path, label] of [['images', 'Crop'], ['pdf', 'Compress'], ['audio', 'Fade'], ['video', 'Speed']]) {
      await page.goto(`/${path}/`);
      await highlight(page.getByRole('tab', { name: label, exact: true }));
      await highlight(page.locator('button.empty-picker'));
      const disabled = page.getByRole('region', { name: 'Export', exact: true }).getByRole('button', { name: /^Export.*(image|PDF|audio|video)$/i }).first();
      await expect(disabled).toBeDisabled();
      const idle = await disabled.evaluate(node => getComputedStyle(node).backgroundColor);
      await disabled.hover({ force: true });
      await expect(disabled).toHaveCSS('background-color', idle);
    }

    await page.goto('/images/');
    await pick(page, 'transparent.png');
    await waitForImage(page, 'transparent.png');
    await waitForFonts(page);
    await waitForEstimates(page);
    const primary = page.getByRole('button', { name: 'Export image' });
    await primary.hover();
    await expect(primary).toHaveCSS('background-color', await color(primary, '--accent-hover'));
    const format = page.getByRole('combobox', { name: 'Output format', exact: true });
    await highlight(format);
    await chooseOption(format, 'jpeg');
    const metadata = page.getByRole('checkbox', { name: 'Keep metadata' });
    await noHoverBox(metadata);
    await noHoverBox(metadata, metadata.locator('..'));
    await page.getByRole('tab', { name: 'Crop', exact: true }).click();
    await noHoverBox(page.getByRole('radio', { name: '4:5', exact: true }));
    await page.getByRole('tab', { name: 'Blur', exact: true }).click();
    const invert = page.getByRole('checkbox', { name: 'Invert selected regions' });
    await noHoverBox(invert);
    await noHoverBox(invert, invert.locator('..'));
    await chooseOption(format, 'ico');
    await noHoverBox(page.getByRole('button', { name: '16 px', exact: true }));
    await highlight(page.locator('.select-file'));
    const menu = page.getByRole('button', { name: 'Actions for transparent.png' });
    await highlight(menu);
    await menu.click();
    const rename = page.getByRole('menuitem', { name: 'Rename' });
    await rename.hover();
    await expect(rename).toHaveCSS('background-color', await color(rename, '--accent-subtle'));
    const disabledItem = page.getByRole('menuitem', { name: 'Move left' });
    await expect(disabledItem).toBeDisabled();
    await disabledItem.hover();
    await expect(disabledItem).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await page.keyboard.press('Escape');

    await page.goto('/pdf/');
    await page.getByLabel('PDF and image files').setInputFiles(fixturePath('pdf/mixed.pdf'));
    await page.getByRole('button', { name: 'Page 1', exact: true }).click();
    const remove = page.getByRole('button', { name: 'Delete', exact: true });
    await expect(remove).toBeEnabled();
    await remove.hover();
    await expect(remove).toHaveCSS('color', await color(remove, '--error'));
    await expect(remove).toHaveCSS('background-color', await color(remove, '--error-subtle'));
  });
}

test('touch gives pressed feedback and clears the highlight on release', async ({ page, context }, info) => {
  test.skip(info.project.name !== 'android-chromium', 'Touch press is driven through Chromium');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const pdf = page.locator('.category-card').filter({ has: page.getByRole('heading', { name: 'PDF', exact: true }) });
  const summary = pdf.locator('.category-more summary');
  await summary.scrollIntoViewIfNeeded();
  const { x, y, width, height } = (await summary.boundingBox())!;
  const idle = await color(summary, '--surface');
  const pressed = await color(summary, '--accent-subtle');
  await expect(summary).toHaveCSS('background-color', idle);
  const touch = await context.newCDPSession(page);
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x + width / 2, y: y + height / 2 }] });
  await expect(summary).toHaveCSS('background-color', pressed);
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(pdf.getByRole('link', { name: 'Compress', exact: true })).toBeVisible();
  await expect(summary).toHaveCSS('background-color', idle);
});
