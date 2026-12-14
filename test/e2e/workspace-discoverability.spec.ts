import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const workspaces = [
  { category: 'images', exportName: 'Export image', exportOptions: ['Output format', 'Keep metadata'], tools: {
    Convert: ['Output format', 'Keep metadata'], Resize: ['Preset', 'Units', 'Width', 'Height', 'Lock aspect ratio'], Crop: ['Shape', 'Crop ratio'],
    Adjust: ['Filters', 'Strength', 'Brightness', 'Contrast', 'Highlights', 'Shadows', 'Saturation', 'Warmth', 'Tint', 'Sharpen', 'Vignette', 'Grain'],
    Blur: ['Region tool', 'Brush size', 'Effect', 'Strength', 'Invert selected regions'],
    'Remove background': ['Model', 'Background after removal'], Upscale: ['Scale', 'Image mode'],
    Beautify: ['Canvas size', 'Padding', 'Corner radius', 'Shadow', 'Shadow opacity', 'Inset border',
      'Background', 'Window frame', 'Caption position', 'Export scale'],
    'Compress image': ['Compression mode', 'Quality preset', 'Output format', 'Max dimensions', 'Keep metadata'],
    'Image to text': ['Language', 'Area', 'Text layout'],
    Text: ['Layer text', 'Style preset', 'Font', 'Add font', 'Font size'],
    Watermark: ['Mode', 'Watermark text', 'Font', 'Color', 'Size', 'Opacity', 'Rotation', 'Outline', 'Layout', 'Position', 'Margin'],
    Combine: ['Layout', 'Gap', 'Background'],
    Favicon: ['Padding', 'Background', 'Corner radius'],
    Markup: ['Markup type', 'Color', 'Custom color', 'Thickness', 'Opacity', 'Corner radius'],
  } },
  { category: 'audio', exportName: 'Export audio',
    exportOptions: ['Output format', 'Sample rate', 'Channels', 'Keep metadata'], tools: {
    Convert: ['Output format', 'Sample rate', 'Channels', 'Keep metadata'],
    'Trim & cut': ['Start time', 'End time', 'Snap to zero crossings'], Fade: ['Fade in (seconds)', 'Fade out (seconds)', 'Fade curve'],
    Volume: ['Volume adjustment', 'Gain (dB)'],
    'Speed & pitch': ['Speed (×)', 'Keep pitch'], Merge: ['Crossfade (seconds)'],
  } },
  { category: 'pdf', exportName: 'Export PDF', exportOptions: ['Remove PDF metadata', 'PDF annotations', 'Make fields non-editable'], tools: {
    Organize: [], Edit: [], Merge: [], 'Split / extract': ['Split method'],
    OCR: ['OCR language', 'OCR quality', 'OCR all pages anyway'],
    Convert: ['Output format', 'Include page breaks'],
    'Images to PDF': ['Image pages', 'Paper size', 'Orientation', 'Margins (pt)'], 'PDF to images': ['Image format', 'Resolution (DPI)'],
    Protect: ['Allow printing', 'Allow copying', 'Allow editing', 'Open password'], Unlock: ['PDF password'],
    Watermark: ['Watermark type', 'Watermark text', 'Font', 'Size (pt)', 'Rotation (°)',
      'Opacity (%)', 'Color', 'Position', 'Apply to'],
    Metadata: ['Title', 'Author', 'Subject'],
    Compress: ['Compression preset', 'Fast web view'],
    'Page numbers': ['Position', 'Number format', 'Start number', 'Skip first page', 'Font', 'Size (pt)', 'Margin (pt)'],
  } },
  { category: 'video', exportName: 'Export video', exportOptions: ['Format', 'Resolution', 'Quality', 'Keep metadata'], tools: {
    Convert: ['Format', 'Resolution', 'Quality', 'Keep metadata'],
    'Trim & cut': ['Trim action', 'Trim method', 'Cut segments'],
    'Crop & rotate': ['Crop shape', 'Left (%)', 'Top (%)', 'Width (%)', 'Height (%)', 'Rotate', 'Flip horizontally', 'Flip vertically'],
    Speed: ['Speed presets', 'Video speed', 'Keep audio pitch'], Merge: ['Crossfade (seconds)'],
    Combine: ['Layout', 'Size', 'Gap', 'Background', 'Labels', 'Length', 'Audio'],
    Audio: ['Mute audio', 'Volume (%)', 'Normalize loudness', 'Replace audio', 'Audio format', 'Audio quality'],
    'Resize & compress': ['Resolution', 'Quality', 'Target file size (MB)'],
    'Video to GIF/WebP': ['Animation format', 'Animation range', 'Frames per second', 'Animation width (px)', 'Repeat animation'],
    'Extract frames': ['Image format', 'Frames to save'],
  } },
];

for (const { category, exportName, exportOptions, tools } of workspaces) {
  test(`${category} exposes tools and unavailable settings before a file is added`, async ({ page, hasTouch, browserName }) => {
    await page.goto(`/${category}/`);
    const tabs = page.getByRole('tab');
    await expect(tabs).toHaveCount(Object.keys(tools).length);
    for (const [name, options] of Object.entries(tools)) {
      const tab = page.getByRole('tab', { name, exact: true });
      await tab.click();
      await expect(tab).toHaveAttribute('aria-selected', 'true');
      const panel = page.getByRole('tabpanel', { name, exact: true });
      await expect(panel.locator('.tool-empty-hint')).toContainText(`to use ${name}.`);
      if (name === 'Merge') await expect(panel.getByText('Creates a new file. Your originals stay unchanged.')).toBeVisible();
      for (const option of options) {
        await expect(panel.getByRole('button', { name: `About ${option}`, exact: true })).toBeVisible();
      }
      const controls = panel.locator('input:not([type=hidden]):visible, [role=slider]:visible, button:not(.option-tip-button):visible');
      expect(await controls.count()).toBeGreaterThan(0);
      for (const item of await controls.all()) await expect(item).toBeDisabled();
      if (options[0]) {
        const info = panel.getByRole('button', { name: `About ${options[0]}`, exact: true });
        if (hasTouch) await info.tap();
        else {
          await page.keyboard.press('Tab');
          await info.focus();
        }
        await expect(page.locator('[data-option-tip-open]')).toContainText(`to use ${name}.`);
        await page.keyboard.press('Escape');
      }
    }
    const card = page.getByRole('region', { name: 'Export', exact: true });
    for (const option of exportOptions) await expect(card.getByRole('button', { name: `About ${option}`, exact: true })).toBeVisible();
    for (const item of await card.locator('input:not([type=hidden]), [role=slider], button:not(.option-tip-button)').all()) {
      await expect(item).toBeDisabled();
    }
    const exportButton = card.getByRole('button', { name: exportName, exact: true });
    await expect(exportButton).toHaveAttribute('aria-disabled', 'true');
    await expect(exportButton).toHaveCSS('background-color', await exportButton.evaluate(button => {
      const sample = document.createElement('span');
      sample.style.backgroundColor = 'var(--stage)';
      button.parentElement!.append(sample);
      const color = getComputedStyle(sample).backgroundColor;
      sample.remove();
      return color;
    }));
    await exportButton.scrollIntoViewIfNeeded();
    await page.keyboard.press('Tab');
    await exportButton.focus();
    await expect(exportButton).toBeFocused();
    await expect(exportButton).toHaveAccessibleDescription('Add a file to export');
    await exportButton.press('Enter');
    await expect(exportButton).toBeFocused();
    await page.keyboard.press('Escape');
    if (browserName === 'chromium') {
      const { violations } = await new AxeBuilder({ page }).setLegacyMode()
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice']).analyze();
      expect(violations.filter(item => item.impact === 'serious' || item.impact === 'critical')).toEqual([]);
    }
  });
}
