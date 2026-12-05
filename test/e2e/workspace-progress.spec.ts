import { expect, test, type Page } from '@playwright/test';
import { chooseOption, fixturePath, toolTab } from './helpers';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const overlay = (page: Page) => page.getByRole('progressbar', { name: 'Preview operation progress' });
const toast = (page: Page) => page.getByRole('progressbar', { name: 'Floating operation progress' });

// Hold one real worker request so even small fixtures stay busy until the UI has been checked.
async function holdWorkerCall(page: Page, method: string) {
  await page.evaluate(method => {
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (message, transfer) {
      const options = Array.isArray(transfer) ? { transfer } : transfer;
      if ((message?.type === 'APPLY' && message.path?.[0] === method) || message?.kind === method) {
        Worker.prototype.postMessage = post;
        if (message.kind === method) {
          const worker = this;
          // The viewer's queue outlives the canceled save. Let a late reply settle the held request.
          window.addEventListener('release-viewer-request', () => post.call(worker, message, options), { once: true });
        }
        document.documentElement.dataset.heldWorkerCall = method;
      } else post.call(this, message, options);
    };
  }, method);
}

const workspaces = [
  { path: 'images', picker: 'Image files', file: 'transparent.png', tool: 'Resize', apply: 'Apply resize',
    applyMethod: 'renderPreview', export: 'Export image', exportMethod: 'exportImage' },
  { path: 'audio', picker: 'Audio and video files', file: 'audio/tone.wav', tool: 'Volume', apply: 'Apply volume',
    applyMethod: 'preview', export: 'Export audio', exportMethod: 'exportAudio' },
  { path: 'pdf', picker: 'PDF and image files', file: 'pdf/image-heavy.pdf', tool: 'Compress', apply: 'Compress PDF',
    applyMethod: 'export', export: 'Export PDF', exportMethod: 'export' },
  { path: 'video', picker: 'Video files', file: 'video/bars.mp4', tool: 'Trim & cut', apply: 'Apply trim',
    applyMethod: 'snapTrim', export: 'Export video', exportMethod: 'exportVideo' },
] as const;

async function open(page: Page, workspace: Pick<typeof workspaces[number], 'path' | 'picker' | 'export'> & { file: string }) {
  await page.goto(`/${workspace.path}/`);
  const input = page.getByLabel(workspace.picker, { exact: true });
  await expect(input).toBeEnabled();
  await input.setInputFiles(fixturePath(workspace.file));
  await expect(button(page, workspace.export)).toBeEnabled();
  await expect(page.getByText('Opening tool…', { exact: true })).toBeHidden();
}

async function checkProgress(page: Page, action: string, inlineLabel: string, method: string) {
  const inline = page.getByRole('progressbar', { name: inlineLabel, exact: true });
  await expect(page.locator('html')).toHaveAttribute('data-held-worker-call', method);
  await expect(button(page, action)).toBeHidden();
  await expect(inline).toBeInViewport();
  await overlay(page).scrollIntoViewIfNeeded();
  await expect(overlay(page)).toBeInViewport();
  await expect(overlay(page)).toHaveAttribute('aria-valuenow', /^\d+$/);
  await expect(toast(page)).toBeHidden();
}

async function start(page: Page, name: string) {
  const action = button(page, name);
  await action.evaluate(element => element.scrollIntoView({ block: 'center' }));
  await action.click();
}

for (const workspace of workspaces) {
  test(`${workspace.path} apply shows progress in the options and preview`, async ({ page }, info) => {
    test.skip(!['desktop-chromium', 'android-chromium'].includes(info.project.name), 'Desktop and touch progress placement');
    await open(page, workspace);
    await toolTab(page, workspace.tool).click();
    if (workspace.path === 'images') await page.getByRole('spinbutton', { name: 'Width', exact: true }).fill('72');
    if (workspace.path === 'audio') await page.getByLabel('Gain (dB)', { exact: true }).fill('3');
    if (workspace.path === 'video') await chooseOption(page.getByLabel('Trim method', { exact: true }), 'fast');
    await holdWorkerCall(page, workspace.applyMethod);
    await start(page, workspace.apply);
    await checkProgress(page, workspace.apply, 'Tool progress', workspace.applyMethod);
    if (workspace.path === 'video' && info.project.name === 'desktop-chromium') {
      await page.keyboard.press('BracketRight');
      await expect(overlay(page)).toBeInViewport();
      await expect(toast(page)).toBeHidden();
      await page.keyboard.press('BracketRight');
    }
    await page.getByRole('button', { name: 'Cancel preview operation', exact: true }).click();
    await expect(overlay(page)).toBeHidden();
    await expect(button(page, workspace.apply)).toBeVisible();
  });

  test(`${workspace.path} export shows in-view progress and a toast when scrolled away`, async ({ page }, info) => {
    test.skip(!['desktop-chromium', 'android-chromium'].includes(info.project.name), 'Desktop and touch progress placement');
    await open(page, workspace);
    await holdWorkerCall(page, workspace.exportMethod);
    await start(page, workspace.export);
    await checkProgress(page, workspace.export, 'Export progress', workspace.exportMethod);
    if (workspace.path === 'pdf') await button(page, 'Single page').click({ trial: true });
    if (workspace.path === 'video' && info.project.name === 'desktop-chromium') {
      await button(page, 'Fullscreen').click();
      await expect.poll(() => overlay(page).evaluate(bar => document.fullscreenElement?.contains(bar) ?? false)).toBe(true);
      await expect(overlay(page)).toBeInViewport();
      await button(page, 'Exit fullscreen').click();
    }
    await page.evaluate(() => {
      const spacer = document.createElement('div');
      spacer.id = 'offscreen-progress-test-spacer';
      spacer.style.height = '100vh';
      document.body.append(spacer);
      spacer.scrollIntoView();
    });
    await expect(page.getByRole('progressbar', { name: 'Export progress', exact: true })).not.toBeInViewport();
    await expect(overlay(page)).not.toBeInViewport();
    await expect(toast(page)).toBeInViewport();
    await overlay(page).scrollIntoViewIfNeeded();
    await expect(toast(page)).toBeHidden();
    await page.locator('#offscreen-progress-test-spacer').scrollIntoViewIfNeeded();
    await expect(overlay(page)).not.toBeInViewport();
    await expect(toast(page)).toBeInViewport();
    await page.getByRole('button', { name: 'Cancel floating operation', exact: true }).click();
    await expect(toast(page)).toBeHidden();
    await expect(button(page, workspace.export)).toBeEnabled();
  });
}

test('the focused PDF editor reports and cancels a form export', async ({ page }, info) => {
  test.skip(!['desktop-chromium', 'android-chromium'].includes(info.project.name), 'Desktop and touch progress placement');
  await open(page, { ...workspaces[2], file: 'pdf/form.pdf' });
  await toolTab(page, 'Edit').click();
  await expect(button(page, 'Done editing')).toBeEnabled();
  await button(page, 'Export options').click();
  await page.getByRole('checkbox', { name: 'Make fields non-editable' }).check();
  await button(page, 'Export options').click();
  for (const method of ['document.saveBuffer', 'export']) {
    await holdWorkerCall(page, method);
    await start(page, 'Export PDF');
    await checkProgress(page, 'Export PDF', 'Export progress', method);
    await button(page, 'Cancel preview operation').click();
    await expect(overlay(page)).toBeHidden();
    await expect(page.getByText('Export canceled.', { exact: true })).toBeVisible();
    await expect(button(page, 'Export PDF')).toBeEnabled();
    if (method === 'document.saveBuffer') {
      await page.evaluate(() => window.dispatchEvent(new Event('release-viewer-request')));
    }
  }
});
