import { describe, expect, it } from 'vitest';
import { convertTarget, updateExport } from '../../lib/tools/convert';
import { toolQuery } from '../../components/workspace/use-tool-selection';
import { audioTools } from '../../lib/tools/audio';
import { imageTools } from '../../lib/tools/image';
import { videoTools } from '../../lib/tools/video';
import { videoTargets } from '../../components/workspace/video/video-export-settings';

describe('Convert', () => {
  it('is first in all three media registries and accepts only supported deep links', () => {
    for (const tools of [imageTools, audioTools, videoTools]) expect(tools.list()[0].id).toBe('convert');
    expect(toolQuery('?tool=convert&to=wav')).toEqual({ requested: 'convert', to: 'wav' });
    expect(toolQuery('?tool=trim&to=wav').to).toBeNull();
    expect(convertTarget('jpg', ['jpeg', 'png'])).toBe('jpeg');
    expect(convertTarget('MP4', videoTargets)).toBe('mp4');
    expect(convertTarget('gif', videoTargets)).toBeUndefined();
    expect(convertTarget(null, videoTargets)).toBeUndefined();
  });

  it('writes one set of export settings to visible entries and retains individual edits elsewhere', () => {
    const initial = ['one', 'two', 'three'].map(id => ({ id, output: { format: 'original', quality: 90 } }));
    const output = { format: 'webp', quality: 80 };
    const batch = updateExport(initial, new Set(['two']), 'one', true, entry => ({ ...entry, output }));
    expect(batch.map(entry => entry.output)).toEqual([output, initial[1].output, output]);
    expect(batch[1]).toBe(initial[1]);
    const single = updateExport(batch, new Set(), 'one', false, () => initial[0]);
    expect(single[2].output).toBe(output);
  });
});
