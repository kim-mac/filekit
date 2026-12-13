import { expect, it } from 'vitest';
import { visibleFiles } from '../../components/workspace/use-file-visibility';

it.each(['images', 'pdf', 'audio', 'video', 'social'])('%s batches keep visible files in Files order', category => {
  const entries = ['third', 'first', 'second'].map(id => ({ id, category }));
  const hidden = new Set(['first']);
  expect(visibleFiles(entries, hidden)).toEqual([entries[0], entries[2]]);
  expect(visibleFiles(entries, new Set(entries.map(file => file.id)))).toEqual([]);
  expect(visibleFiles([...entries, { id: 'replacement', category }], hidden).at(-1)?.id).toBe('replacement');
});
