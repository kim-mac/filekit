import { expect, test, type Locator } from '@playwright/test';
import { chooseOption, fixturePath } from './helpers';

const workspaces = [
  ['images', 'Image files', 'reference.webp'],
  ['audio', 'Audio and video files', 'audio/stereo.wav'],
  ['pdf', 'PDF and image files', 'pdf/form.pdf'],
  ['video', 'Video files', 'video/bars.webm'],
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

for (const [path, label, fixture] of workspaces) {
  test(`uses shared controls in every ${path} tool panel`, async ({ page }) => {
    await page.goto(`/${path}/`);
    await page.getByLabel(label, { exact: true }).setInputFiles(fixturePath(fixture));
    const tabs = page.getByRole('tablist').first().getByRole('tab');
    await expect(tabs.first()).toBeEnabled({ timeout: 45_000 });
    for (const tab of await tabs.all()) {
      if (await tab.isDisabled()) continue;
      const name = await tab.getAttribute('aria-label') ?? await tab.innerText();
      await tab.click();
      if (path === 'pdf' && name === 'Edit') {
        const editor = page.getByRole('region', { name: 'PDF editor' });
        await expect(editor.getByRole('group', { name: 'PDF editing tools' })).toBeVisible();
        await expectStyledControls(editor, name);
        await editor.getByRole('button', { name: 'Done editing', exact: true }).click();
        await expect(page.getByRole('tab', { name: 'Organize', exact: true, selected: true })).toBeVisible();
        continue;
      }
      const panel = page.locator('.tool-panel [role="tabpanel"]:visible');
      await expectStyledControls(panel, name);
      if (path === 'pdf' && name === 'Watermark') {
        await chooseOption(panel.getByRole('combobox', { name: 'Watermark type' }), 'image');
        await expect(panel.getByRole('button', { name: 'Choose watermark image' })).toBeVisible();
        await expectStyledControls(panel, 'Image watermark');
      }
    }
  });
}
