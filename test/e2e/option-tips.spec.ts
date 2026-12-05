import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { chooseOption, fixturePath, openImageWorkspace, pick, selectFormat, waitForEstimates, waitForImage } from './helpers';

for (const colorScheme of ['light', 'dark'] as const) {
  test(`option tips work and are accessible in ${colorScheme}`, async ({ page }, info) => {
    const touch = info.project.name === 'android-chromium' || info.project.name === 'iphone-webkit';
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await openImageWorkspace(page);
    await pick(page, 'reference.webp');
    await waitForImage(page, 'reference.webp');
    await selectFormat(page, 'JPG');
    await waitForEstimates(page);
    const trigger = page.getByRole('button', { name: 'About Quality', exact: true });
    const tip = page.getByRole('tooltip');
    const slider = page.getByRole('slider', { name: 'Quality' });
    await trigger.scrollIntoViewIfNeeded();
    const position = () => slider.evaluate(node => {
      const { x, y, width, height } = node.getBoundingClientRect();
      return { x: x + window.scrollX, y: y + window.scrollY, width, height };
    });
    const before = await position();
    await expect(tip).toBeHidden();

    if (touch) await trigger.tap();
    else await trigger.hover();
    await expect(tip).toBeVisible();
    await expect(tip).toHaveAttribute('id', (await trigger.getAttribute('aria-describedby'))!);
    await expect(trigger).toHaveAccessibleDescription(/Higher keeps more detail/);
    expect(await position()).toEqual(before);

    if (['desktop-chromium', 'android-chromium'].includes(info.project.name)) {
      const { violations } = await new AxeBuilder({ page }).setLegacyMode()
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice']).analyze();
      expect(violations.filter(({ impact }) => impact === 'serious' || impact === 'critical')).toEqual([]);
      await page.evaluate(() => document.fonts.ready);
      const name = `option-tip-${colorScheme}.png`;
      if (process.platform === 'linux' || info.config.updateSnapshots === 'all') {
        await expect(page).toHaveScreenshot(name, { animations: 'disabled', maxDiffPixelRatio: .015 });
      }
    }

    if (touch) {
      await page.getByText('This file:', { exact: true }).tap();
      await expect(tip).toBeHidden();
      await trigger.tap();
      await expect(tip).toBeVisible();
      await trigger.tap();
      await expect(tip).toBeHidden();
    } else {
      await tip.hover();
      await expect(tip).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(tip).toBeHidden();
      await slider.focus();
      await page.keyboard.press('Shift+Tab');
      await expect(trigger).toBeFocused();
      await expect(tip).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(tip).toBeHidden();
      await expect(trigger).toBeFocused();
      await expect(trigger).toHaveAccessibleDescription(/Higher keeps more detail/);
    }
  });
}

test('opens tips for conditional audio options and inside the PDF editor export menu', async ({ page }, info) => {
  test.skip(!['desktop-chromium', 'android-chromium'].includes(info.project.name), 'Representative workspace flows on Chromium');
  const tip = page.getByRole('tooltip');
  await page.goto('/audio/');
  await page.getByLabel('Audio and video files').setInputFiles(fixturePath('audio/stereo.wav'));
  await page.getByRole('tab', { name: 'Volume', exact: true }).click();
  await chooseOption(page.getByRole('combobox', { name: 'Volume adjustment' }), 'loudness');
  await page.getByRole('button', { name: 'About Loudness target' }).click();
  await expect(tip).toContainText('−14 for streaming');
  await expect(page.getByRole('combobox', { name: 'Loudness target' })).toHaveAttribute('data-select-value', '-14');

  await page.goto('/pdf/');
  await page.getByLabel('PDF and image files').setInputFiles(fixturePath('pdf/form.pdf'));
  await page.getByRole('tab', { name: 'Edit', exact: true }).click();
  await page.getByRole('button', { name: 'Export options', exact: true }).click();
  const options = page.getByRole('dialog', { name: 'PDF export options' });
  const trigger = options.getByRole('button', { name: 'About Make fields non-editable' });
  await trigger.click();
  await expect(tip).toContainText('filled answers part of the page');
  await expect(options.getByRole('checkbox', { name: 'Make fields non-editable' })).not.toBeChecked();
  await page.keyboard.press('Escape');
  await expect(tip).toBeHidden();
  await expect(options).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(options).toBeHidden();

  await page.getByRole('button', { name: 'Text', exact: true }).click();
  const properties = page.getByRole('complementary', { name: 'Object and tool properties' });
  const expand = properties.getByRole('button', { name: 'Expand properties', exact: true });
  if (await expand.isVisible()) await expand.click();
  const fontSizeTip = properties.getByRole('button', { name: 'About Font size (pt)', exact: true });
  await fontSizeTip.click();
  await expect(tip).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(tip).toBeHidden();
  await expect(fontSizeTip).toBeVisible();
});
