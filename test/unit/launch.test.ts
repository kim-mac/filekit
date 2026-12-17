import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ToolContent } from '../../components/tool-content';
import { StructuredData, siteSchema } from '../../components/structured-data';
import registry from '../../lib/launch/registry.generated.json';
import { registryIndex } from '../../lib/launch/registry-index';
import { convertHref, searchEntries, taskPages, toolHref, type TaskPage } from '../../lib/launch/catalog';
import { changelog } from '../../lib/launch/changelog';
import { knownPages, llmsText } from '../../lib/launch/discovery';
import { audioInputs, fileCategory, formats, groupFiles, videoInputs } from '../../lib/launch/formats';
import { absolute, categoryMetadata, homeMetadata } from '../../lib/launch/metadata';
import { formatFacts } from '../../lib/launch/format-facts';
import examples from '../../lib/launch/format-examples.json';
import { featuredToolLinks, isConversion, relatedTools } from '../../lib/launch/tool-links';
import { handwrittenConversions } from '../../lib/launch/conversion-copy';
import { toolSchema } from '../../lib/launch/tool-schema';
import sitemap from '../../app/sitemap';
import manifest from '../../app/manifest';
import About, { metadata as aboutMetadata } from '../../app/about/page';

describe('FileKit discovery metadata', () => {
  it('uses the same FileKit description across the site and README', () => {
    const short = 'Free, open-source file tools that run in your browser. Edit, convert and compress images, PDFs, audio and video. No uploads, no signup, works offline.';
    const long = short + ' Open a file once and use every tool on it.';
    expect(homeMetadata.description).toBe(short);
    expect(aboutMetadata.description).toBe(short);
    expect(About().props.intro).toBe(long);
    expect(manifest().description).toBe(short);
    expect(llmsText()).toContain(long);
    const [, , intro] = readFileSync('README.md', 'utf8').trim().split(/\r?\n\r?\n/);
    expect(intro).toBe(long);
    expect(siteSchema.map(node => node.description)).toEqual([long, long]);
  });

  it('publishes concise home and workspace metadata', () => {
    expect(homeMetadata.title).toBe('FileKit – Free Online File Tools, No Signup, No Uploads');
    const categories = { image: 'Image', pdf: 'PDF', audio: 'Audio', video: 'Video' } as const;
    const descriptions = Object.entries(categories).map(([category, label]) => {
      const metadata = categoryMetadata[category as keyof typeof categories];
      expect(metadata.title).toBe(`${label} Tools – Free, No Signup | FileKit`);
      expect(metadata.description).toMatch(/Files never leave your device/);
      expect(metadata.description.length).toBeLessThanOrEqual(160);
      return metadata.description;
    });
    expect(new Set(descriptions).size).toBe(4);
  });

  it('dates all sitemap pages, including routes with a date from merged PRs', () => {
    const entries = new Map(sitemap().map(({ url, lastModified }) => [url, lastModified]));
    for (const path of knownPages) expect(entries.get(absolute(path)), path).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    for (const [slug, date] of [
      ['image-to-text', '2026-12-08'], ['beautify-screenshot', '2026-12-08'],
      ['add-text-to-image', '2026-12-09'], ['adjust-image', '2026-12-15'],
      ['mp3-to-opus', '2026-12-13'], ['opus-to-mp3', '2026-12-14'],
    ]) {
      expect(entries.get(absolute(toolHref(slug))), slug).toBe(date);
    }
    expect(knownPages).toContain('/changelog/');
  });

  it('publishes distinct local and offline PDF pages that select Edit & sign', () => {
    const slugs = ['edit-pdf-without-uploading', 'offline-pdf-editor'];
    for (const slug of slugs) {
      const path = toolHref(slug);
      expect(knownPages).toContain(path);
      expect(sitemap().some(({ url }) => url === absolute(path))).toBe(true);
      expect(taskPages.find(page => page.slug === slug)?.workspace).toMatchObject({ category: 'pdf', tool: 'edit' });
    }
    const editors = taskPages.filter(({ slug }) => [...slugs, 'edit-pdf'].includes(slug));
    for (const field of ['title', 'description', 'heading', 'answer'] as const) {
      expect(new Set(editors.map(page => page[field])).size).toBe(3);
    }
    for (const page of editors) {
      expect(relatedTools(page).map(link => link.slug)).toEqual(expect.arrayContaining(
        editors.filter(other => other !== page).map(other => other.slug),
      ));
    }
  });

  it('groups changelog entries by unique dates, newest first', () => {
    const dates = changelog.map(({ date }) => date);
    expect(dates).toEqual([...new Set(dates)].sort().reverse());
    expect(dates.at(-1)).toBe('2026-12-06');
    for (const { date, changes } of changelog) {
      expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(changes.length).toBeGreaterThan(0);
    }
  });
});

function guideText(guide: NonNullable<TaskPage['guide']>) {
  return [...guide.settings, ...guide.troubleshooting.map(item =>
    typeof item === 'string' ? item : item[0] + item[2] + item[3])];
}

describe('launch catalog', () => {
  it('publishes distinct pairs and preselects each media conversion in both editors', () => {
    for (const { pair, slug, workspace } of taskPages) {
      if (pair) expect(pair[0], slug).not.toBe(pair[1]);
      if (!pair || workspace.category === 'pdf' || slug === 'jpg-to-text') continue;
      expect(workspace.tool, slug).toBe('convert');
      const path = workspace.category === 'image' ? '/images/' : '/' + workspace.category + '/';
      expect(convertHref(workspace), slug).toBe(path + '?tool=convert&to=' + pair[1]);
    }
    for (const [slug, target] of [['convert-image', 'jpg'], ['convert-audio', 'mp3']]) {
      expect(convertHref(taskPages.find(page => page.slug === slug)!.workspace)).toContain('?tool=convert&to=' + target);
    }
    for (const text of [knownPages.join(' '), llmsText(), llmsText(true), JSON.stringify(sitemap())]) {
      expect(text).not.toContain('/tools/opus-to-opus/');
    }
  });

  it('starts every how-to with a verb and capitalizes only brands and format names', () => {
    const names = new Set(['YouTube', 'Instagram', 'PDFs', 'CSV', 'Excel', 'JSON', 'XLS', 'XLSX', 'JFIF', 'JPEG', 'SVG', ...Object.values(formatFacts).map(fact => fact.name)]);
    for (const { howTo, slug } of taskPages) {
      expect(howTo, slug).toMatch(/^How to (add|adjust|annotate|apply|beautify|blur|caption|change|combine|compress|convert|create|crop|edit|extract|fade|fill|flatten|flip|highlight|invert|make|merge|open|organize|pixelate|protect|remove|resize|rotate|round|sign|split|trim|turn|unlock|upscale|watermark) /);
      for (const word of howTo.slice(7).match(/[A-Z][a-zA-Z0-9]*/g) ?? []) expect(names.has(word), howTo).toBe(true);
    }
  });

  it('stays in sync with the registered tools', () => {
    expect(registry).toEqual(registryIndex());
    for (const { category, id } of registry) {
      expect(taskPages.some(({ workspace }) => workspace.category === category &&
        workspace.tool === id)).toBe(true);
    }
  });

  it('publishes each task in both LLM references and the sitemap', () => {
    const concise = llmsText();
    const full = llmsText(true);
    const listed = new Set(sitemap().map(({ url }) => url));
    expect(new Set(knownPages).size).toBe(knownPages.length);
    for (const { slug, steps, faq } of taskPages) {
      const path = toolHref(slug);
      expect(knownPages).toContain(path);
      expect(listed.has(absolute(path)), path).toBe(true);
      expect(concise).toContain(absolute(path));
      expect(full).toContain(absolute(path));
      expect(steps).toHaveLength(3);
      expect(faq.length).toBeGreaterThanOrEqual(5);
    }
  });

  it('publishes unique metadata, reviewed facts, and relevant links for all pages', () => {
    for (const { slug, title, heading, description } of taskPages) {
      expect(title.length, slug).toBeLessThanOrEqual(60);
      expect(title, slug).toMatch(slug === 'combine-images' ? / – Free \| FileKit$/ : / – Free, No Signup \| FileKit$/);
      expect(heading, slug).toMatch(/( —|,) free, no signup$/);
      expect(heading.match(/ [–—-] /g), slug).toHaveLength(1);
      expect(description.length, slug).toBeLessThanOrEqual(155);
      expect(description, slug).toMatch(/free.*no signup or uploads/i);
    }
    for (const field of ['title', 'description'] as const) {
      expect(new Set(taskPages.map(page => page[field])).size).toBe(taskPages.length);
    }
    const indexed = new Set(knownPages);
    for (const category of ['image', 'audio', 'video', 'pdf'] as const) {
      for (const { href } of featuredToolLinks(category)) expect(indexed.has(href), href).toBe(true);
    }
    for (const { input, output } of Object.values(formats)) {
      for (const format of new Set([...input, ...output])) {
        expect(formatFacts, format).toHaveProperty(format === 'webp (animated)' ? 'webp' : format);
      }
    }
    for (const page of taskPages) {
      const links = relatedTools(page);
      if (page.workspace.category === 'data') {
        expect(links).toEqual([]);
        continue;
      }
      const conversions = links.filter(isConversion).length;
      expect(new Set(links.map(link => link.slug)).size, page.slug).toBe(links.length);
      expect(conversions, page.slug).toBeGreaterThanOrEqual(page.workspace.category === 'social' ? 0 : 4);
      expect(conversions, page.slug).toBeLessThanOrEqual(6);
      expect(links.length - conversions, page.slug).toBeGreaterThanOrEqual(1);
      expect(links.length - conversions, page.slug).toBeLessThanOrEqual(page.slug === 'edit-pdf' ? 8 : page.workspace.category === 'social' ? 4 : 2);
      for (const link of links) {
        expect(link.slug).not.toBe(page.slug);
        expect(indexed.has(toolHref(link.slug)), link.slug).toBe(true);
      }
    }
  });

  it('has hand-written copy for all priority conversions and OPUS routes for all media inputs', () => {
    for (const slug of [
      'opus-to-mp3', 'mov-to-mp3', 'mp3-to-ogg', 'aac-to-wav', 'mp3-to-flac', 'mkv-to-mp3', 'heic-to-avif',
      'mp3-to-m4a', 'm4a-to-ogg', 'ogg-to-m4a', 'jpg-to-tiff', 'gif-to-avif', 'heic-to-jpg', 'png-to-jpg',
      'jpg-to-png', 'webp-to-jpg', 'webp-to-png', 'avif-to-jpg', 'mp4-to-mp3', 'mov-to-mp4', 'webm-to-mp4',
      'mkv-to-mp4', 'wav-to-mp3', 'm4a-to-mp3', 'flac-to-mp3', 'ogg-to-mp3', 'opus-to-wav',
    ]) {
      expect(handwrittenConversions, slug).toHaveProperty(slug);
      expect(taskPages.find(page => page.slug === slug)?.steps).toEqual(handwrittenConversions[slug].steps);
    }
    for (const input of [...audioInputs, ...videoInputs]) {
      if (input === 'opus') continue;
      expect(taskPages.find(page => page.slug === `${input}-to-opus`)?.workspace).toMatchObject({ category: 'audio', format: 'opus' });
    }
    expect(taskPages.find(page => page.slug === 'opus-to-ogg')?.workspace)
      .toMatchObject({ category: 'audio', format: 'ogg', preserveMetadata: true });
  });

  it('publishes distinct recommendations, answers and troubleshooting for the ten format guides', () => {
    const slugs = ['webm-to-mp4', 'webm-to-mp3', 'opus-to-mp3', 'mov-to-mp3', 'mp3-to-ogg',
      'mp3-to-m4a', 'wav-to-ogg', 'aac-to-wav', 'mkv-to-mp3', 'heic-to-avif'];
    const guides = taskPages.filter(page => page.guide && page.pair);
    expect(guides.map(page => page.slug).sort()).toEqual(slugs.sort());
    const answers = new Set<string>(), questions = new Set<string>();
    for (const { slug, answer, guide, faq, steps, comparison, reasons } of guides) {
      const words = answer.split(/\s+/).length;
      expect(words, slug).toBeGreaterThanOrEqual(40);
      expect(words, slug).toBeLessThanOrEqual(60);
      expect(answer).toContain('your device');
      const target = slug.split('-to-')[1].toUpperCase();
      const download = target === 'AVIF' ? 'Export image' : target === 'MP4' ? 'Export video' : 'Export audio';
      expect(answer, slug).toContain('Convert');
      expect(answer, slug).toContain(target);
      expect(steps[1], slug).toContain('Convert');
      expect(steps[1], slug).toContain(target);
      expect(steps.slice(0, 2).join(' '), slug).not.toContain('Export');
      expect(steps[2], slug).toContain(download);
      expect(answer.replace(download, ''), slug).not.toContain('Export');
      expect(answers.has(answer), slug).toBe(false);
      answers.add(answer);
      expect(faq.length).toBeGreaterThanOrEqual(4);
      expect(faq.length).toBeLessThanOrEqual(6);
      for (const item of faq) {
        expect(questions.has(item.question), item.question).toBe(false);
        questions.add(item.question);
        expect(item.answer.trim()).not.toBe('');
      }
      const { settings, troubleshooting } = guide!;
      expect(settings.length).toBeGreaterThanOrEqual(2);
      expect(troubleshooting.length).toBeGreaterThanOrEqual(3);
      expect(troubleshooting.length).toBeLessThanOrEqual(5);
      const links = troubleshooting.flatMap(item => typeof item === 'string' ? [] : [item[1]]);
      expect(new Set(links).size).toBeGreaterThanOrEqual(2);
      expect(links.length).toBeLessThanOrEqual(3);
      for (const target of links) expect(knownPages).toContain(toolHref(target));
      const count = [answer, ...reasons, ...comparison.rows.flat(), ...steps, ...guideText(guide!),
        ...faq.flatMap(item => [item.question, item.answer])].join(' ').split(/\s+/).length;
      expect(count, slug).toBeGreaterThanOrEqual(300);
      expect(count, slug).toBeLessThanOrEqual(600);
      expect(sitemap()).toContainEqual({ url: absolute(toolHref(slug)), lastModified: slug === 'webm-to-mp4' ? '2026-12-15' : '2026-12-14' });
    }
  });

  it('records a dated environment and real export measurements for each example', () => {
    expect(examples.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(examples.browser).toMatch(/\d+\./);
    expect(examples.machine.trim()).not.toBe('');
    expect(Object.keys(examples.results).sort()).toEqual(taskPages.filter(page => page.guide && page.pair).map(page => page.slug).sort());
    for (const [slug, result] of Object.entries(examples.results)) {
      expect(result.sample.trim()).not.toBe('');
      expect(result.settings.trim()).not.toBe('');
      for (const metric of [result.inputBytes, result.outputBytes, result.elapsedMs]) expect(metric).toBeGreaterThan(0);
      if (slug === 'heic-to-avif') {
        expect(result.durationSeconds).toBeNull();
        expect(result.sample).toContain('4032 × 3024');
      } else {
        const video = /^(webm|mov|mkv)-/.test(slug);
        expect(result.durationSeconds, slug).toBeCloseTo(video ? 30 : 60, 1);
        if (video) expect(result.sample).toContain('1920 × 1080 at 30 fps');
        if (!slug.endsWith('-mp4')) expect(result.settings).toMatch(/Source \((44,100|48,000) Hz\), stereo/);
      }
    }
  });

  it('keeps body-text similarity below 40% for every pair of conversion pages', () => {
    function phrases(page: TaskPage, editorialOnly = false) {
      const body = [page.heading, page.answer, page.why, ...page.reasons, page.comparisonHeading,
        ...page.comparison.rows.flat(), page.howTo, ...page.steps,
        ...(page.guide ? guideText(page.guide) : []),
        ...(editorialOnly && !page.guide ? page.faq.slice(3) : page.faq).flatMap(item => [item.question, item.answer])];
      const words = body.join(' ').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
      return new Set(words.slice(4).map((_, index) => words.slice(index, index + 5).join(' ')));
    }
    const pages = taskPages.filter(isConversion).map(page => ({ slug: page.slug, all: phrases(page), editorial: phrases(page, true) }));
    const duplicates: string[] = [];
    for (const [index, page] of pages.entries()) {
      for (const other of pages.slice(index + 1)) {
        // Jaccard similarity on verbatim five-word sequences from each full body.
        const similarity = page.all.intersection(other.all).size / page.all.union(other.all).size;
        // Also cap overlap with the shorter article after removing the required site-wide FAQ items.
        const overlap = page.editorial.intersection(other.editorial).size / Math.min(page.editorial.size, other.editorial.size);
        if (similarity > .4 || overlap > .4) duplicates.push(`${page.slug} vs ${other.slug}: ${similarity.toFixed(3)} similarity, ${overlap.toFixed(3)} overlap`);
      }
    }
    expect(duplicates).toEqual([]);
  });

  it('renders the required sections in order and publishes matching JSON-LD', () => {
    for (const page of taskPages) {
      const path = absolute(toolHref(page.slug));
      const html = renderToStaticMarkup(createElement(ToolContent, { page }));
      const sections = ['FileKit benefits', 'id="why-convert"', 'id="compare-formats"', 'id="how-it-works"', 'id="questions"', 'id="related"'];
      let cursor = -1;
      for (const section of sections) {
        const position = html.indexOf(section);
        expect(position, `${page.slug}: ${section}`).toBeGreaterThan(cursor);
        cursor = position;
      }
      expect(page.reasons.length).toBeGreaterThanOrEqual(2);
      expect(page.reasons.length).toBeLessThanOrEqual(3);
      expect(html).toContain('<table>');
      for (const badge of ['Free', 'No signup', 'No upload', 'Works offline']) expect(html).toContain(`<li>${badge}</li>`);
      const schema = renderToStaticMarkup(createElement(StructuredData, { nodes: [...siteSchema, ...toolSchema(page, page.workspace.category)] }));
      const data = JSON.parse(schema.match(/<script type="application\/ld\+json">(.+)<\/script>/)![1]);
      expect(data['@context']).toBe('https://schema.org');
      const [organization, website, app, faq, how, crumbs] = data['@graph'];
      expect(data['@graph'].map((node: { '@type': string }) => node['@type'])).toEqual(
        ['Organization', 'WebSite', 'SoftwareApplication', 'FAQPage', 'HowTo', 'BreadcrumbList'],
      );
      expect(organization).toMatchObject({ name: 'FileKit', url: absolute('/'),
        logo: absolute('/brand/light/icon-512.png'), sameAs: ['https://github.com/kim-mac/filekit', 'https://x.com/kimwmac'] });
      expect(website).toMatchObject({ name: 'FileKit', url: absolute('/'), publisher: { '@id': organization['@id'] } });
      expect(app).toMatchObject({ '@type': 'SoftwareApplication', url: path, name: page.heading, description: page.answer,
        offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' } });
      expect(faq).toMatchObject({ '@type': 'FAQPage', url: path, dateModified: sitemap().find(entry => entry.url === path)?.lastModified,
        isPartOf: { '@id': website['@id'] }, about: { '@id': app['@id'] }, mainEntity: page.faq.map(({ question, answer }) => ({
        '@type': 'Question', name: question, acceptedAnswer: { '@type': 'Answer', text: answer },
      })) });
      for (const { question, answer } of page.faq) {
        expect(html).toContain(renderToStaticMarkup(createElement('h3', null, question)));
        expect(html).toContain(renderToStaticMarkup(createElement('p', null, answer)));
      }
      expect(how).toMatchObject({ '@type': 'HowTo', name: page.howTo, step: page.steps.map((step, i) =>
        ({ '@type': 'HowToStep', position: i + 1, text: step, url: `${path}#step-${i + 1}` })) });
      for (const [index, step] of page.steps.entries()) {
        expect(html).toContain(renderToStaticMarkup(createElement('li', { id: `step-${index + 1}` }, step)));
      }
      expect(crumbs).toMatchObject({ '@type': 'BreadcrumbList', itemListElement: ['/', '/tools/', toolHref(page.slug)].map((href, i) =>
        ({ '@type': 'ListItem', position: i + 1, item: absolute(href) })) });
    }
  });

  it.each(['beautify-screenshot', 'rounded-corners', 'screenshot-background'])('opens Beautify and indexes %s for search', slug => {
    expect(taskPages.find(page => page.slug === slug)?.workspace).toEqual({ category: 'image', tool: 'beautify' });
    expect(searchEntries.some(entry => entry.href === toolHref(slug))).toBe(true);
  });

  it.each(['adjust-image', 'photo-filters', 'black-and-white-photo'])('opens Adjust and publishes %s for discovery', slug => {
    const path = toolHref(slug);
    expect(taskPages.find(page => page.slug === slug)?.workspace).toEqual({ category: 'image', tool: 'adjust' });
    expect(searchEntries.some(entry => entry.href === path)).toBe(true);
    expect(knownPages).toContain(path);
    expect(llmsText()).toContain(absolute(path));
  });

  it('routes all three image OCR pages to the Images tool', () => {
    for (const slug of ['image-to-text', 'screenshot-to-text', 'jpg-to-text']) {
      expect(taskPages.find(page => page.slug === slug)?.workspace).toMatchObject({ category: 'image', tool: 'image-to-text' });
    }
  });

  it.each(['add-text-to-image', 'meme-generator', 'caption-image'])('opens Text and indexes %s for search', slug => {
    const page = taskPages.find(page => page.slug === slug)!;
    expect(page.workspace).toEqual({ category: 'image', tool: 'text' });
    expect(searchEntries.some(entry => entry.href === toolHref(slug))).toBe(true);
    const relatedEdits = relatedTools(page).filter(link => !isConversion(link));
    expect(relatedEdits.map(link => link.slug)).toContain('watermark-image');
    expect(relatedEdits.some(link => link.workspace.tool === 'text' && link.slug !== slug)).toBe(true);
  });

  it.each(['circle-crop', 'combine-images', 'combine-videos', 'favicon-generator'])('indexes %s with unique metadata', slug => {
    const page = taskPages.find(entry => entry.slug === slug)!;
    expect(taskPages.filter(entry => entry.title === page.title || entry.description === page.description)).toEqual([page]);
    expect(knownPages).toContain(toolHref(slug));
    expect(sitemap()).toContainEqual({ url: absolute(toolHref(slug)), lastModified: slug === 'combine-images' ? '2026-12-15' : slug.startsWith('combine-') ? '2026-12-13' : '2026-12-11' });
  });

  it('indexes the image watermark guide with its own metadata and related links', () => {
    const slug = 'watermark-image';
    const page = taskPages.find(entry => entry.slug === slug)!;
    const path = toolHref(slug);
    expect(page?.workspace).toEqual({ category: 'image', tool: 'watermark' });
    expect(page.title).toBe('Add Watermark to Photos – Free, No Signup | FileKit');
    expect(taskPages.filter(entry => entry.title === page.title || entry.description === page.description)).toEqual([page]);
    expect(page.keywords).toContain('watermark images in bulk');
    expect(knownPages).toContain(path);
    expect(sitemap()).toContainEqual({ url: absolute(path), lastModified: '2026-12-11' });
    expect(relatedTools(taskPages.find(entry => entry.slug === 'add-text-to-image')!)).toContain(page);
  });

  it('opens the right Markup picker from the catalog and indexes Markup by name', () => {
    for (const [slug, markupKind] of [['annotate-image', undefined], ['highlight-image', 'highlight'], ['screenshot-arrow', 'arrow']]) {
      const workspace = taskPages.find(page => page.slug === slug)?.workspace;
      expect(workspace).toMatchObject({ category: 'image', tool: 'markup' });
      expect(workspace?.category === 'image' ? workspace.markupKind : null).toBe(markupKind);
    }
    expect(searchEntries.find(entry => entry.href === '/tools/annotate-image/')).toMatchObject({ title: 'Markup' });
  });
});

describe('home intake', () => {
  it('uses available MIME types and falls back to case-insensitive extensions', () => {
    expect(fileCategory({ name: 'image.HEIC', type: '' })).toBe('image');
    expect(fileCategory({ name: 'clipboard', type: 'image/x-ms-bmp' })).toBe('image');
    expect(fileCategory({ name: 'image.BMP', type: '' })).toBe('image');
    expect(fileCategory({ name: 'untitled', type: 'application/pdf' })).toBe('pdf');
    expect(fileCategory({ name: 'recording.webm', type: 'audio/webm' })).toBe('audio');
    expect(fileCategory({ name: 'recording', type: 'audio/ogg; codecs=opus' })).toBe('audio');
    expect(fileCategory({ name: 'recording.webm', type: '' })).toBe('video');
    expect(fileCategory({ name: 'graphic.svg', type: 'image/svg+xml' })).toBeUndefined();
  });

  it('hands off the original files, picks the majority, and breaks ties in intake order', () => {
    const audio = new File([], 'clip.wav');
    const image = new File([], 'photo.png');
    const image2 = new File([], 'second.jpg');
    const other = new File([], 'notes.txt');
    expect(groupFiles([audio, image, other]).first).toBe('audio');
    const mixed = groupFiles([audio, image, other, image2]);
    expect(mixed.first).toBe('image');
    expect(mixed.groups.get('image')?.[0]).toBe(image);
    expect(mixed.groups.get('audio')?.[0]).toBe(audio);
    expect(mixed.unsupported).toEqual(['notes.txt']);
  });
});

it.each([
  ['video-to-mp3', { category: 'audio', tool: 'convert', format: 'mp3' }],
  ['extract-audio-from-video', { category: 'audio', tool: 'convert', format: 'm4a' }],
  ['jpg-to-pdf', { category: 'pdf', tool: 'images' }],
  ['png-to-pdf', { category: 'pdf', tool: 'images' }],
  ['heic-to-pdf', { category: 'pdf', tool: 'images' }],
  ['delete-pdf-pages', { category: 'pdf', tool: 'organize' }],
  ['rotate-pdf', { category: 'pdf', tool: 'organize' }],
  ['extract-pdf-pages', { category: 'pdf', tool: 'split' }],
  ['image-splitter', { category: 'social', tool: 'split-grid', platform: 'instagram' }],
  ['jfif-to-jpg', { category: 'image', tool: 'convert', format: 'jpeg', acceptJfif: true }],
  ['jpeg-to-jpg', { category: 'image', tool: 'convert', format: 'jpeg' }],
] as const)('selects the workspace preset for %s', (slug, workspace) => {
  expect(taskPages.find(page => page.slug === slug)?.workspace).toEqual(workspace);
});

it('lists GIF to MP4 in the sitemap and links it only from Convert video among tools', () => {
  const slug = 'gif-to-mp4';
  expect(knownPages).toContain(toolHref(slug));
  expect(sitemap().map(entry => entry.url)).toContain(absolute(toolHref(slug)));
  expect(taskPages.filter(page => relatedTools(page).some(link => link.slug === slug))
    .map(page => page.slug)).toEqual(['convert-video']);
});
