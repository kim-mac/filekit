import { expect, test, type Locator } from '@playwright/test';
import { fixturePath } from './helpers';

const workspaces = [
  ['images', 'Image files', 'reference.webp', 'Available tools'],
  ['audio', 'Audio and video files', 'audio/stereo.wav', 'Available tools'],
  ['pdf', 'PDF and image files', 'pdf/form.pdf', 'PDF tools'],
  ['video', 'Video files', 'video/bars.webm', 'Video tools'],
] as const;

async function expectStyledControls(panel: Locator, name: string) {
  await expect(panel).toBeVisible();
  await expect(panel.getByText('Opening tool…')).toBeHidden();
  await expect(panel.locator([
    'input[type="checkbox"]:not([data-slot="checkbox"])',
    'input[type="number"]:not([data-slot="number-input"])',
    'input[type="file"]:not([data-slot="file-picker-input"][hidden])',
    'input[type="range"]',
    'select:not([data-slot="select"] select)',
  ].join(',')), name).toHaveCount(0);
}

for (const [path, label, fixture, toolListName] of workspaces) {
  test(`uses shared controls in every ${path} tool panel`, async ({ page }) => {
    await page.goto(`/${path}/`);
    await page.getByLabel(label, { exact: true }).setInputFiles(fixturePath(fixture));
    const tabList = page.getByRole('tablist', { name: toolListName, exact: true });
    await expect(tabList.getByRole('tab').first()).toBeEnabled({ timeout: 15_000 });
    const names = await tabList.getByRole('tab').evaluateAll(tabs =>
      tabs.map(tab => tab.getAttribute('aria-label') ?? tab.textContent!.trim()));
    for (const name of names) {
      const tab = tabList.getByRole('tab', { name, exact: true });
      if (await tab.isDisabled({ timeout: 5_000 })) continue;
      await tab.click();
      if (path === 'pdf' && name === 'Edit') {
        const editor = page.getByRole('region', { name: 'PDF editor' });
        await expect(editor.getByRole('group', { name: 'PDF editing tools' })).toBeVisible();
        await expectStyledControls(editor, name);
        await editor.getByRole('button', { name: 'Done editing', exact: true }).click();
        await expect(editor).toBeHidden();
        await expect(tabList.getByRole('tab', { name: 'Organize', exact: true, selected: true })).toBeVisible();
        continue;
      }
      const panel = page.locator('.tool-panel [role="tabpanel"]:visible');
      await expectStyledControls(panel, name);
      if (path === 'pdf' && name === 'Watermark') {
        const type = panel.getByRole('combobox', { name: 'Watermark type' });
        await type.press('Enter');
        const text = page.getByRole('option', { name: 'Text', exact: true });
        await expect(text).toBeFocused();
        await text.press('ArrowDown');
        const image = page.getByRole('option', { name: 'Image', exact: true });
        await expect(image).toBeFocused();
        await image.press('Enter');
        await expect(type).toHaveAttribute('data-select-value', 'image');
        await expect(panel.getByRole('button', { name: 'Choose watermark image' })).toBeVisible();
        await expectStyledControls(panel, 'Image watermark');
      }
    }
  });
}
