import { describe, expect, it } from 'vitest';
import registry from '../../lib/launch/registry.generated.json';
import { registryIndex } from '../../lib/launch/registry-index';
import { searchEntries, taskPages, toolHref } from '../../lib/launch/catalog';
import { knownPages, llmsText } from '../../lib/launch/discovery';
import { fileCategory, groupFiles } from '../../lib/launch/formats';
import { absolute } from '../../lib/launch/metadata';

describe('launch catalog', () => {
  it('stays in sync with the registered tools', () => {
    expect(registry).toEqual(registryIndex());
    for (const { category, id, inExport } of registry) {
      expect(taskPages.some(({ workspace }) => workspace.category === category &&
        workspace.tool === (inExport ? undefined : id))).toBe(true);
    }
  });

  it('publishes each task in both LLM references and the sitemap', () => {
    const concise = llmsText();
    const full = llmsText(true);
    expect(new Set(knownPages).size).toBe(knownPages.length);
    for (const { slug, steps, faq } of taskPages) {
      const path = toolHref(slug);
      expect(knownPages).toContain(path);
      expect(concise).toContain(absolute(path));
      expect(full).toContain(absolute(path));
      expect(steps).toHaveLength(3);
      expect(faq).toHaveLength(3);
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
    expect(taskPages.find(page => page.slug === slug)?.workspace).toEqual({ category: 'image', tool: 'text' });
    expect(searchEntries.some(entry => entry.href === toolHref(slug))).toBe(true);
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
