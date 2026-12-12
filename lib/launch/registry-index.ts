import { categories } from '../core/categories';
import { audioTools } from '../tools/audio';
import { imageTools } from '../tools/image';
import { pdfTools } from '../tools/pdf';
import { videoTools } from '../tools/video';

const registries = { image: imageTools, pdf: pdfTools, audio: audioTools, video: videoTools };

export function registryIndex() {
  return categories.flatMap(({ id: category }) => {
    // Social shares tool names across platforms and has dedicated launch copy.
    if (category === 'social') return [];
    const registry = registries[category];
    const tools = [...registry.list()];
    const index = tools.map(({ id, name }) => ({ category, id, name, inExport: false }));
    if (category === 'image' || category === 'audio') {
      const { id, name } = registry.get('convert');
      index.push({ category, id, name, inExport: true });
    }
    return index;
  });
}
