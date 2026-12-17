import { expect, test } from '@playwright/test';
import sharp from 'sharp';
import { readFileSync } from 'node:fs';
import { categories } from '../../lib/core/categories';
import { taskPages, toolHref } from '../../lib/launch/catalog';
import { comparisons } from '../../lib/launch/comparisons';
import { knownPages } from '../../lib/launch/discovery';
import { absolute, categoryMetadata, homeMetadata } from '../../lib/launch/metadata';
import { siteDescription } from '../../lib/launch/site';
import { lastUpdated } from '../../lib/launch/updated';
import registry from '../../lib/launch/registry.generated.json';
import { downloadResult, fixtureBytes, fixturePath, sendFiles, waitForImage } from './helpers';

const pdfEditors = ['edit-pdf-without-uploading', 'offline-pdf-editor'] as const;
const discoveryPages = [
  homeMetadata,
  ...Object.values(categoryMetadata),
  { title: 'FileKit Changelog',
    description: 'See what’s new in FileKit’s browser-based image, PDF, audio, and video tools, including features and fixes since launch.',
    alternates: { canonical: absolute('/changelog/') } },
  ...pdfEditors.map(slug => {
    const { title, description } = taskPages.find(task => task.slug === slug)!;
    return { title, description, alternates: { canonical: absolute(toolHref(slug)) } };
  }),
];

for (const { title, description, alternates: { canonical } } of discoveryPages) {
  const path = new URL(canonical).pathname;
  const tool = pdfEditors.some(slug => path === toolHref(slug));
  test(path + ' serves its canonical metadata and JSON-LD without CSP errors', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop-chromium', 'Static metadata and CSP only need one project');
    const violations: string[] = [];
    page.on('console', message => {
      if (message.type() === 'error' && /content security policy/i.test(message.text())) violations.push(message.text());
    });
    await page.addInitScript(() => {
      document.addEventListener('securitypolicyviolation', event => console.error('Content Security Policy: ' + event.violatedDirective));
    });
    const response = await page.goto(path);
    expect(response?.headers()['content-security-policy']).toContain("script-src 'self'");
    await expect(page).toHaveTitle(title);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', description);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', canonical);
    const graphs = (await page.locator('script[type="application/ld+json"]').allTextContents())
      .map(json => JSON.parse(json));
    expect(graphs.every(graph => graph['@context'] === 'https://schema.org')).toBe(true);
    const nodes = graphs.flatMap(graph => graph['@graph']);
    expect(nodes.map(node => node['@type'])).toEqual(tool
      ? ['Organization', 'WebSite', 'SoftwareApplication', 'FAQPage', 'HowTo', 'BreadcrumbList']
      : ['Organization', 'WebSite', 'WebPage']);
    for (const node of nodes.slice(0, 2)) expect(node.description).toBe(siteDescription.long);
    const webPage = nodes.find(node => node['@type'] === (tool ? 'FAQPage' : 'WebPage'));
    expect(webPage).toMatchObject({ url: canonical, dateModified: lastUpdated(path), description });
    if (tool) {
      await expect(page.getByRole('tab', { name: 'Edit', selected: true, exact: true })).toBeVisible();
    }
    expect(violations).toEqual([]);
  });
}

test('opens global search, fuzzy-matches tools, and lists recent tools first', async ({ page, isMobile }) => {
  await page.goto('/');
  const search = page.getByRole('button', { name: 'Search FileKit' });
  await search.click();
  const input = page.getByRole('combobox', { name: 'Search categories, tools, and actions' });
  await input.fill('cmprs pdf');
  await input.press('Enter');
  await expect(page).toHaveURL('/tools/compress-pdf/');
  await expect(page.getByRole('tab', { name: 'Compress', selected: true })).toBeVisible();
  if (isMobile) await search.click();
  else await page.keyboard.press('Control+k');
  await expect(input).toBeFocused();
  await expect(page.getByRole('listbox').getByRole('option').first()).toHaveText('Compress a PDF');
  await input.fill('toggle theme');
  await input.press('Enter');
  await expect(page.locator('html')).toHaveAttribute('data-theme', /^(dark|light)$/);
});

for (const entry of [
  { path: '/images/', fixture: 'transparent.png', method: 'drop' },
  { path: '/pdf/', fixture: 'pdf/scan.pdf', method: 'paste' },
  { path: '/audio/', fixture: 'audio/tone.wav', method: 'drop' },
  { path: '/video/', fixture: 'video/bars.webm', method: 'drop' },
] as const) {
  test('routes home ' + entry.method + ' to ' + entry.path + ' with the file loaded', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Choose file', exact: true }).focus();
    await expect(async () => {
      if (new URL(page.url()).pathname === '/') await sendFiles(page, entry.method, [entry.fixture], true);
      if (entry.path === '/images/' && new URL(page.url()).pathname === '/') {
        await page.getByRole('button', { name: 'Open in Images' }).click({ timeout: 1500 });
      }
      await expect(page).toHaveURL(entry.path, { timeout: 800 });
    }).toPass({ timeout: 15_000 });
    const name = entry.fixture.split('/').at(-1)!;
    await expect(page.getByRole('region', { name: 'Files', exact: true }).getByRole('button', {
      name: 'Actions for ' + name, exact: true,
    })).toBeVisible();
    expect(decodeURIComponent(page.url())).not.toContain(name);
  });
}

test('opens the majority workspace and retains other files until their links are used', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Choose files', { exact: true }).setInputFiles([
    'pdf/scan.pdf', 'transparent.png', 'oriented.png', 'unsupported.txt',
  ].map(fixturePath));
  await expect(page).toHaveURL('/images/');
  await waitForImage(page, 'transparent.png');
  await expect(page.locator('.intake-notice').getByRole('alert')).toContainText('unsupported.txt');
  await expect(page.getByRole('status').filter({ hasText: 'Open the remaining files' })).toContainText('scan.pdf');
  await page.getByRole('link', { name: 'Open in PDF' }).click();
  await expect(page).toHaveURL('/pdf/');
  await expect(page.getByRole('region', { name: 'Files', exact: true }).getByText('scan.pdf', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open in PDF' })).toHaveCount(0);
});

test('opens the file picker from home and reports unsupported files', async ({ page }) => {
  await page.goto('/');
  const chooser = page.waitForEvent('filechooser', { timeout: 12_000 });
  await page.getByRole('button', { name: 'Choose file', exact: true }).click();
  await (await chooser).setFiles(fixturePath('unsupported.txt'));
  await expect(page.locator('.intake-notice').getByRole('alert')).toContainText('unsupported.txt');
  await expect(page).toHaveURL('/');
});

test('the hero picker routes a supported file and announces it', async ({ page }) => {
  await page.goto('/');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('region', { name: 'Drop a file' }).getByRole('button', { name: 'Choose file', exact: true }).press('Enter');
  await (await chooser).setFiles(fixturePath('transparent.png'));
  await expect(page).toHaveURL('/images/');
  await expect(page.getByRole('status').filter({ hasText: 'Opening 1 file in Images.' })).toHaveCount(1);
  await waitForImage(page, 'transparent.png');
});

test('the hero Paste button opens a clipboard file', async ({ page }) => {
  await page.addInitScript(bytes => {
    Object.defineProperty(navigator, 'clipboard', { value: {
      read: async () => [{
        types: ['text/plain', 'image/png'],
        getType: async (type: string) => new Blob([new Uint8Array(bytes)], { type }),
      }],
    } });
  }, [...await fixtureBytes('transparent.png')]);
  await page.goto('/');
  await page.getByRole('region', { name: 'Drop a file' }).getByRole('button', { name: 'Paste', exact: true }).click();
  await page.getByRole('button', { name: 'Open in Images' }).click();
  await expect(page).toHaveURL('/images/');
  await waitForImage(page, 'Pasted file.png');
});

test('dragging a file over the page highlights the hero and clearing it resets the card', async ({ page }) => {
  await page.goto('/');
  const card = page.getByRole('region', { name: 'Drop a file' });
  const drag = (type: 'dragenter' | 'dragleave') => page.evaluate(type => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File(['sample'], 'sample.pdf', { type: 'application/pdf' }));
    document.querySelector('main')!.dispatchEvent(new DragEvent(type, { bubbles: true, dataTransfer }));
  }, type);
  await expect(async () => {
    await drag('dragenter');
    try {
      await expect(card).toHaveAttribute('data-drag-over', 'true', { timeout: 1000 });
    } finally {
      await drag('dragleave');
    }
  }).toPass({ timeout: 10_000 });
  await expect(card).not.toHaveAttribute('data-drag-over', 'true');
});

test('an image conversion page exports the advertised format', async ({ page }) => {
  await page.goto('/tools/png-to-jpg/');
  const chooser = page.waitForEvent('filechooser', { timeout: 12_000 });
  await page.getByRole('button', { name: /Drop images here/ }).click();
  await (await chooser).setFiles(fixturePath('transparent.png'));
  await waitForImage(page, 'transparent.png');
  const { bytes, name } = await downloadResult(page, 'Export image');
  expect(name).toBe('transparent.jpg');
  expect(await sharp(bytes).metadata()).toMatchObject({ format: 'jpeg' });
});

test('renders public reference pages without JavaScript', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  try {
    const page = await context.newPage();
    for (const [path, heading] of [
      ['/about/', 'About FileKit'], ['/formats/', 'Supported formats and limits'],
      ['/privacy/', 'FileKit privacy'], ['/tools/compress-pdf/', 'PDF Compressor – Reduce PDF Size'],
    ]) {
      await page.goto(path);
      await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
    }
    await expect(page.getByText(/Make a scan, report, or attachment smaller/)).toBeVisible();
    for (const [slug, comparison] of Object.entries(comparisons)) {
      await page.goto('/compare/' + slug + '/');
      await expect(page.getByRole('table')).toBeVisible();
      await expect(page.locator('time')).toHaveAttribute('datetime', comparison.checked);
      await expect(page.getByRole('link', { name: new RegExp('source for') })).toHaveCount(5);
    }
  } finally {
    await context.close();
  }
});

test('exports all tool pages, matching metadata and structured steps, and discovery assets', async ({ request }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'Static artifact matrix only needs one project');
  const [sitemap, robots, llms, full] = await Promise.all(['/sitemap.xml', '/robots.txt', '/llms.txt', '/llms-full.txt']
    .map(async path => {
      const response = await request.get(path);
      expect(response.ok(), path).toBe(true);
      return response.text();
    }));
  expect(robots).toMatch(/User-Agent: \*\s+Allow: \//i);
  expect(robots).toContain(absolute('/sitemap.xml'));
  for (const path of knownPages) expect(sitemap).toContain('<loc>' + absolute(path) + '</loc>');
  for (let index = 0; index < taskPages.length; index += 8) {
    await Promise.all(taskPages.slice(index, index + 8).map(async task => {
      const path = toolHref(task.slug);
      const response = await request.get(path);
      expect(response.ok(), path).toBe(true);
      const html = await response.text();
      const canonical = absolute(path);
      expect(html).toContain('rel="canonical" href="' + canonical + '"');
      expect(html).toContain('property="og:image" content="' + absolute('/share/' + task.slug + '.png') + '"');
      expect(html).toContain('name="twitter:card" content="summary_large_image"');
      if (task.workspace.category === 'social' && !task.workspace.platform) expect(html).toContain('aria-label="Platforms"');
      else if (task.workspace.category === 'data') expect(html).toContain('class="data-empty"');
      else expect(html).toContain('class="empty-state empty-picker"');
      expect(html).toContain(`<h1>${task.heading}</h1><p>`);
      expect(html).toContain('name="description" content="');
      expect(html).toContain('id="related">Related</h2>');
      const nodes = [...html.matchAll(/<script type="application\/ld\+json">([^<]+)<\/script>/g)]
        .flatMap(match => JSON.parse(match[1])['@graph']);
      const schema = Object.fromEntries(nodes.map(node => [node['@type'], node]));
      expect(schema.Organization.sameAs).toHaveLength(2);
      expect(schema.WebSite.url).toBe(absolute('/'));
      expect(schema.SoftwareApplication.url).toBe(canonical);
      expect(schema.HowTo.step.map(({ text }: { text: string }) => text)).toEqual(task.steps);
      expect(schema.FAQPage.mainEntity.map(({ name, acceptedAnswer }: { name: string; acceptedAnswer: { text: string } }) =>
        ({ question: name, answer: acceptedAnswer.text }))).toEqual(task.faq);
      expect(schema.BreadcrumbList.itemListElement.at(-1).item).toBe(canonical);
      expect(llms).toContain(canonical);
      expect(full).toContain(canonical);

    }));
  }
  for (const slug of ['filekit', ...categories.map(({ href }) => href.split('/')[1]), 'compress-pdf']) {
    const response = await request.get('/share/' + slug + '.png');
    expect(response.ok()).toBe(true);
    expect(await sharp(await response.body()).metadata()).toMatchObject({ format: 'png', width: 1200, height: 630 });
  }
  expect(readFileSync('docs/cloudflare-redirects.csv', 'utf8').trim().split(/\r?\n/).map(row => row.split(','))).toEqual([
    ['www.filekit.xyz/', 'https://filekit.xyz/', '301', 'TRUE', 'FALSE', 'TRUE', 'TRUE'],
    ['filekit-2aj.pages.dev/', 'https://filekit.xyz/', '301', 'TRUE', 'FALSE', 'TRUE', 'TRUE'],
  ]);
});

test('links to canonical tool pages from the home, category, and directory pages', async ({ request }) => {
  const paths = ['/', ...categories.map(({ href }) => href), '/tools/', '/formats/'];
  const html = await Promise.all(paths.map(async path => (await request.get(path)).text()));
  for (const [index, path] of paths.slice(0, 5).entries()) {
    expect(html[index], path).toContain('href="/tools/"');
  }
  expect(html[0]).toContain('href="/tools/compress-pdf/"');
  expect(html[paths.indexOf('/pdf/')]).toContain('href="/tools/compress-pdf/"');
  for (const task of taskPages) {
    expect(html[paths.indexOf('/tools/')]).toContain(`href="${toolHref(task.slug)}"`);
    if (task.parent) {
      const link = `href="${toolHref(task.slug)}"`;
      for (const [index, path] of paths.entries()) {
        if (path !== '/tools/') expect(html[index], path).not.toContain(link);
      }
      expect(await (await request.get(toolHref(task.parent))).text(), task.parent).toContain(link);
    }
    if (task.pair) expect(html[paths.indexOf('/formats/')]).toContain(`href="${toolHref(task.slug)}"`);
  }
});

test('selects the registered tool in each tool page workspace', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'One pass through the registered editor tools');
  test.setTimeout(120_000);
  for (const tool of registry) {
    const task = taskPages.find(({ workspace }) => workspace.category === tool.category && workspace.tool === tool.id);
    expect(task, tool.name).toBeDefined();
    await page.goto(toolHref(task!.slug));
    await expect(page.getByRole('tab', { name: tool.name, selected: true, exact: true })).toBeVisible();
  }
});

test('new routes and handoff make only same-origin read requests', async ({ page, context, baseURL }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'One pass through the static launch routes');
  test.setTimeout(120_000);
  const paths = ['/', '/about/', '/formats/', '/privacy/', '/tools/', '/compare/',
    ...Object.keys(comparisons).map(slug => '/compare/' + slug + '/'),
    '/tools/remove-background/', '/tools/compress-pdf/', '/tools/mp4-to-mp3/', '/tools/video-to-gif/'];
  const violations: string[] = [];
  context.on('request', request => {
    const url = new URL(request.url());
    if (url.protocol === 'blob:' || url.protocol === 'data:') return;
    if (url.origin !== baseURL || request.method() !== 'GET' || request.postDataBuffer() || /transparent\.png/i.test(url.href)) {
      violations.push(request.method() + ' ' + url.href);
    }
  });
  for (const path of paths) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  }
  await page.goto('/');
  await page.getByLabel('Choose files', { exact: true }).setInputFiles(fixturePath('transparent.png'));
  await waitForImage(page, 'transparent.png');
  expect(violations).toEqual([]);
});

test.describe('with the offline app installed', () => {
  test.use({ serviceWorkers: 'allow' });

  test('opens a launch page from search and can reload it offline after a visit', async ({ page, context }, info) => {
    test.skip(info.project.name !== 'desktop-chromium', 'One service worker navigation check');
    await page.goto('/');
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), undefined, { timeout: 45_000 });
    await page.getByRole('button', { name: 'Search FileKit' }).click();
    const input = page.getByRole('combobox', { name: 'Search categories, tools, and actions' });
    await input.fill('compress pdf');
    await input.press('Enter');
    await expect(page).toHaveURL('/tools/compress-pdf/');
    await expect(page.getByRole('tab', { name: 'Compress', selected: true })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'PDF Compressor – Reduce PDF Size', level: 1 })).toBeVisible();
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole('tab', { name: 'Compress', selected: true })).toBeVisible();
    await page.goto('/formats/');
    await expect(page.getByRole('heading', { name: 'This page is unavailable offline' })).toBeVisible();
  });
});

for (const [slug, tool, format] of [
  ['video-to-mp3', 'Convert', 'MP3'], ['extract-audio-from-video', 'Convert', 'M4A'],
  ['jpg-to-pdf', 'Images to PDF'], ['png-to-pdf', 'Images to PDF'], ['heic-to-pdf', 'Images to PDF'],
  ['delete-pdf-pages', 'Organize'], ['rotate-pdf', 'Organize'], ['extract-pdf-pages', 'Split / extract'],
  ['image-splitter', 'Split grid'], ['jfif-to-jpg', 'Convert', 'JPG'], ['jpeg-to-jpg', 'Convert', 'JPG'],
] as const) {
  test(slug + ' opens its preset', async ({ page }) => {
    await page.goto(toolHref(slug));
    await expect(page.getByRole('tab', { name: tool, selected: true, exact: true })).toBeVisible();
    const panel = page.getByRole('tabpanel', { name: tool, exact: true });
    if (format) await expect(panel.getByRole('button', { name: format, exact: true })).toHaveAttribute('aria-pressed', 'true');
    if (slug === 'extract-pdf-pages') await expect(panel.getByLabel('Split method', { exact: true })).toHaveAttribute('data-select-value', 'selected');
    if (slug === 'jfif-to-jpg') await expect(page.getByLabel('Image files', { exact: true })).toHaveAttribute('accept', /\.jfif/);
  });
}

for (const [slug, tool] of [
  ['sign-pdf', 'pointer'], ['fill-pdf', 'pointer'], ['flatten-pdf', 'pointer'],
  ['add-text-to-pdf', 'free-text'], ['highlight-pdf', 'highlight'], ['annotate-pdf', 'pointer'],
  ['edit-pdf', 'pointer'],
] as const) {
  test(slug + ' initializes the PDF editor', async ({ page, isMobile }) => {
    await page.goto(toolHref(slug));
    const input = page.getByLabel('PDF and image files');
    await expect(input).toBeEnabled();
    await input.setInputFiles(fixturePath('pdf/form-mixed.pdf'));
    const pages = page.locator('[aria-label="PDF pages"]');
    await expect(pages).toHaveAttribute('data-tool', slug === 'annotate-pdf' && isMobile ? 'ink' : tool, { timeout: 30_000 });
    if (slug === 'annotate-pdf' && !isMobile) {
      await expect(page.getByRole('menuitem', { name: 'Freehand draw' })).toBeVisible();
      await page.keyboard.press('Escape');
    }
    await expect(page.getByRole('button', { name: 'Export PDF', exact: true })).toBeEnabled();
    if (slug === 'sign-pdf') await expect(page.getByLabel('Signature method', { exact: true })).toBeVisible();
    if (slug === 'fill-pdf') {
      await expect(page.getByRole('button', { name: 'Forms', exact: true })).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByRole('textbox', { name: 'Applicant', exact: true })).toBeEditable();
    }
    if (slug === 'edit-pdf') {
      await expect(page.getByRole('complementary', { name: 'Object and tool properties' })).toHaveCount(0);
      await expect(page.getByRole('menu')).toHaveCount(0);
    }
    if (slug === 'flatten-pdf' || slug === 'edit-pdf') {
      await page.getByRole('button', { name: 'Export options' }).click();
      await expect(page.getByLabel('Make fields non-editable', { exact: true })).toBeChecked({ checked: slug === 'flatten-pdf' });
    }
  });
}
