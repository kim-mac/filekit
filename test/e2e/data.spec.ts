import { test, expect } from '@playwright/test';
import { waitForFonts } from './helpers';

const sample = { name:'customers.csv', mimeType:'text/csv', buffer:Buffer.from(
  'Name,City,Sales\nAlice,Boston,310\nDaniel,Chicago,54\nAlice,Boston,310\nAnna,Boston,59') };

test('local preview, panel, chaining, undo and ZIP download',async ({page,isMobile}) => {
  const violations:string[] = [];
  page.on('request',r => {
    if (r.url().startsWith('blob:') || r.url().startsWith('data:')) return;
    if (new URL(r.url()).origin !== 'http://127.0.0.1:4173' || r.method() !== 'GET' || r.postData() ||
      /customers|Alice|Boston/.test(r.url())) violations.push(r.url());
  });
  await page.goto('/data/');
  const button = (name:string) => page.getByRole('button',{name,exact:true});
  await page.getByLabel('Add data files').setInputFiles(sample);
  await expect(page.getByText('Duplicate',{exact:true})).toBeVisible();
  if (isMobile) await button('Show side panel').click();
  await button('Hide side panel').click();
  await expect(button('Show side panel')).toBeVisible();
  await page.keyboard.press('Control+.');
  await button('Apply: remove 1 duplicate').click();
  await expect(page.getByText('Duplicate',{exact:true})).toHaveCount(0);
  await button('Undo last step').click();
  await expect(page.getByText(/4 rows · 3 columns/)).toBeVisible();
  await button('Split file').click();
  await page.getByRole('spinbutton').fill('2');
  await button('Apply: split into 2 files').click();
  const download = page.waitForEvent('download');
  await button('Export ZIP').click();
  expect((await download).suggestedFilename()).toMatch(/\.zip$/);
  expect(violations).toEqual([]);
});

test('100k rows stay virtualized and searchable',async ({page}) => {
  await page.goto('/data/');
  const buffer = Buffer.from('id,name\n'+Array.from({length:100001},(_,i)=>i+',item'+i).join('\n'));
  await page.getByLabel('Add data files').setInputFiles({...sample,buffer});
  await expect(page.getByText(/100001 rows · 2 columns/)).toBeVisible();
  expect(await page.locator('tbody tr').count()).toBeLessThan(100);
  await page.getByRole('searchbox').fill('item100000');
  await expect(page.getByRole('cell',{name:'item100000'})).toBeVisible();
});

test('Data and Images keep the same workspace edges',async ({page,isMobile},info) => {
  test.skip(isMobile || info.project.name !== 'desktop-chromium');
  for(const [width,height] of [[1440,900],[390,844]]) {
    await page.setViewportSize({width,height});
    const edges = [];
    for(const route of ['data','images']) {
      await page.goto('/'+route+'/');
      await waitForFonts(page);
      if(route==='data') {
        await page.getByLabel('Add data files').setInputFiles(sample);
        await expect(page.getByText('Duplicate',{exact:true})).toBeVisible();
      }
      const box = (await page.locator('.workspace-heading').boundingBox())!;
      edges.push([box.x,box.width]);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
      await page.screenshot({path:info.outputPath(route+'-'+width+'.png')});
    }
    expect(edges[0]).toEqual(edges[1]);
  }
});

test.describe('offline', () => {
  test.use({serviceWorkers:'allow'});
  test('opens Data and exports Excel without a connection',async ({page,context,browserName}) => {
    test.skip(browserName !== 'chromium');
    test.setTimeout(90000);
    await page.goto('/');
    await page.getByRole('button',{name:'Files stay on this device'}).click();
    await expect(page.getByText('Data · Offline ready',{exact:true})).toBeVisible({timeout:45000});
    await context.setOffline(true);
    await page.goto('/data/?tool=convert');
    await page.getByLabel('Add data files').setInputFiles(sample);
    const show = page.getByRole('button',{name:'Show side panel'});
    await expect(page.getByRole('table')).toBeVisible();
    if (await show.isVisible()) await show.click();
    await page.getByRole('button',{name:'Apply: convert to XLSX'}).click();
    const download = page.waitForEvent('download');
    await page.getByRole('button',{name:'Export XLSX'}).click();
    expect((await download).suggestedFilename()).toMatch(/\.xlsx$/);
  });
});

test('merges in selection order and treats cell markup as text',async ({page,isMobile}) => {
  await page.goto('/data/');
  const file = (name:string, value:string) => ({name,mimeType:'text/csv',buffer:Buffer.from('Name,City\n'+value+',LA')});
  await page.getByLabel('Add data files').setInputFiles([sample,file('two.csv','<b>two</b>'),file('three.csv','three')]);
  await page.getByRole('button',{name:'Merge files',exact:true}).click();
  if (isMobile) await page.getByRole('button',{name:'Hide side panel'}).click();
  await page.locator('.data-files button').filter({hasText:'three.csv'}).click();
  await page.locator('.data-files button').filter({hasText:'two.csv'}).click();
  await expect(page.locator('tbody tr').last()).toContainText('<b>two</b>');
  await expect(page.locator('tbody b')).toHaveCount(0);
  if (isMobile) await page.getByRole('button',{name:'Show side panel'}).click();
  await page.getByRole('button',{name:'Apply: merge 3 files'}).click();
  await expect(page.locator('tbody tr').nth(4)).toContainText('three');
  await expect(page.locator('tbody tr').last()).toContainText('<b>two</b>');
});

for (const [slug, tool, option] of [
  ['remove-duplicates-excel', 'Remove duplicates', 'All columns'],
  ['csv-to-excel', 'Convert', 'Excel (.xlsx)'],
  ['xlsx-to-csv', 'Convert', 'CSV'],
  ['json-to-csv', 'Convert', 'CSV'],
  ['csv-to-json', 'Convert', 'JSON'],
  ['json-to-excel', 'Convert', 'Excel (.xlsx)'],
  ['csv-viewer', null],
  ['excel-viewer', null],
  ['merge-csv-files', 'Merge files'],
  ['split-csv', 'Split file', 'Row count'],
  ['xls-to-xlsx', 'Convert', 'Excel (.xlsx)'],
  ['', 'Remove duplicates', 'All columns'],
] as const) {
  test('Data preset opens ' + (slug || 'the unchanged default'), async ({page, isMobile}, info) => {
    const path = slug ? '/tools/' + slug + '/' : '/data/';
    const capture = info.project.name === 'desktop-chromium' && slug;
    const references = capture && slug === 'csv-to-excel' ? ['/tools/svg-to-png/', '/tools/'] : [];
    for (const route of [...references, path]) {
      await page.goto(route);
      if (!capture) continue;
      await waitForFonts(page);
      for (const [width,height] of [[1440,900],[390,844]]) {
        await page.setViewportSize({width,height});
        if (route === '/tools/') await page.locator('[data-category="data"]').scrollIntoViewIfNeeded();
        const name = route.split('/')[2] || 'tools';
        await page.screenshot({path:info.outputPath(name + '-' + width + '.png'), animations:'disabled'});
      }
      await page.setViewportSize({width:1440,height:900});
    }

    const href = slug ? await page.locator('.tool-intro a').getAttribute('href') : null;
    if (slug) expect(href).toMatch(/^\/data\/\?tool=/);
    for (const destination of href ? [path, href] : [path]) {
      if (destination !== path) await page.goto(destination);
      if (destination === path && slug) await expect(page.locator('.workspace:not([inert])')).toBeVisible();
      const picker = page.waitForEvent('filechooser');
      await page.getByRole('button', {name:'Add files', exact:true}).click();
      await (await picker).setFiles(sample);
      await expect(page.getByRole('table', {name:'Data preview'})).toBeVisible();
      const active = page.locator('.data-toolbar [aria-pressed="true"]');
      if (!tool) {
        await expect(active).toHaveCount(0);
        continue;
      }
      await expect(active).toHaveText(tool);
      const show = page.getByRole('button', {name:'Show side panel'});
      if (isMobile && await show.isVisible()) await show.click();
      const choices = page.locator('.option-fields').getByRole('combobox');
      if (option) await expect(choices.first()).toHaveText(option);
      if (!slug) await expect(choices.last()).toHaveText('First match');
    }
  });
}
