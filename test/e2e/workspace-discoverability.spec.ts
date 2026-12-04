import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const workspaces = [
  { category: 'images', exportName: 'Export image', exportOptions: ['Output format', 'Quality', 'Keep metadata', 'Icon sizes', 'Fill transparent areas with'], tools: {
    Resize: ['Preset', 'Units', 'Width', 'Height', 'Lock aspect ratio'], Crop: ['Crop ratio'],
    Blur: ['Region tool', 'Brush size', 'Effect', 'Strength', 'Block size', 'Invert selected regions'],
    'Remove background': ['Model', 'Background after removal', 'Background color'], Upscale: ['Scale', 'Image mode'],
  } },
  { category: 'audio', exportName: 'Export audio', exportOptions: [], tools: {
    Convert: ['Output format', 'Bitrate', 'Variable bitrate', 'Sample rate', 'Channels', 'Preserve metadata'],
    'Trim & cut': ['Start time', 'End time', 'Snap to zero crossings'], Fade: ['Fade in (seconds)', 'Fade out (seconds)', 'Fade curve'],
    Volume: ['Volume adjustment', 'Gain (dB)', 'Peak target (dBFS)', 'Loudness target'],
    'Speed & pitch': ['Speed (×)', 'Keep pitch'], Merge: ['Crossfade (seconds)'],
  } },
  { category: 'pdf', exportName: 'Export PDF', exportOptions: ['Remove PDF metadata', 'PDF annotations', 'Make fields non-editable'], tools: {
    Organize: [], Edit: [], Merge: ['Destination'], 'Split / extract': ['Split method', 'Page ranges', 'Pages per PDF'],
    OCR: ['OCR language', 'Also recognize English', 'OCR quality', 'OCR all pages anyway'],
    Convert: ['Output format', 'Include page breaks', 'Word layout', 'Include text below each page image'],
    'Images to PDF': ['Image pages', 'Paper size', 'Orientation', 'Margins (pt)'], 'PDF to images': ['Image format', 'Resolution (DPI)'],
    Protect: ['Allow printing', 'Allow copying', 'Allow editing', 'Open password'], Unlock: ['PDF password'],
    Watermark: ['Watermark type', 'Watermark text', 'Font', 'Watermark image', 'Size (pt)', 'Rotation (°)',
      'Opacity (%)', 'Color', 'Position', 'Apply to', 'Page range'],
    Metadata: ['Title', 'Author', 'Subject'],
    Compress: ['Compression preset', 'Image DPI cap', 'JPEG quality', 'Grayscale images', 'Fast web view'],
    'Page numbers': ['Position', 'Number format', 'Start number', 'Skip first page', 'Font', 'Size (pt)', 'Margin (pt)'],
  } },
  { category: 'video', exportName: 'Export video', exportOptions: ['Format', 'Resolution', 'Quality', 'Keep metadata'], tools: {
    'Trim & cut': ['Trim action', 'Trim method', 'Cut segments'],
    'Crop & rotate': ['Crop shape', 'Left (%)', 'Top (%)', 'Width (%)', 'Height (%)', 'Rotate', 'Flip horizontally', 'Flip vertically'],
    Speed: ['Video speed', 'Keep audio pitch'], Merge: ['Crossfade (seconds)'],
    Audio: ['Mute audio', 'Volume (%)', 'Normalize loudness', 'Replace audio', 'Extract audio'],
    'Resize & compress': ['Resolution', 'Quality', 'Target file size (MB)'],
    'Video to GIF/WebP': ['Animation format', 'Animation range', 'Frames per second', 'Animation width (px)', 'Repeat animation'],
    'Extract frames': ['Image format', 'Frames to save', 'Interval (seconds)'],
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
      for (const option of options) {
        await expect(panel.getByRole('button', { name: `About ${option}`, exact: true })).toBeVisible();
      }
      const controls = panel.locator('input:not([type=hidden]):visible, select:visible, [role=slider]:visible, button:not(.option-tip-button):visible');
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
    for (const item of await card.locator('input:not([type=hidden]), select, [role=slider], button:not(.option-tip-button)').all()) {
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
    await expect(page.getByRole('tooltip', { name: 'Add a file to export', exact: true })
      .and(page.locator('[data-slot="tooltip-content"]:not([data-state="closed"])'))).toBeVisible();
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
