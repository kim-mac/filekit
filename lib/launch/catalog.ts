import { audioFormats } from '../audio/settings';
import type { Category } from '../core/contracts';
import registryIndex from './registry.generated.json';
import type { AudioFormat } from '../audio/types';
import { categories } from '../core/categories';
import { outputFormats, type OutputFormat } from '../tools/image/formats';
import { audioInputs, imageInputs, videoInputs, videoOutputs } from './formats';
import { toolCopy } from './tool-copy';
import type { SearchEntry, WorkspaceLaunch } from './workspace-launch';

type Question = { question: string; answer: string };
type TaskPage = {
  slug: string;
  task: string;
  workspace: WorkspaceLaunch;
  answer: string;
  steps: [string, string, string];
  faq: Question[];
  keywords: string;
};

const categoryLabel = { image: 'image', pdf: 'PDF', audio: 'audio', video: 'video' };
const sharedQuestions: Question[] = [
  { question: 'Do I need an account?', answer: 'No. FileKit is free to use and opens files directly in your browser.' },
  { question: 'Can I work offline?', answer: 'The app and its basic tools work offline after they are cached. Download any optional codec, model, or language pack before going offline.' },
];

function toolPage(workspace: WorkspaceLaunch, label: string): TaskPage {
  const key = workspace.tool ?? 'convert';
  const [slug, task, input, action, download, question, answer] =
    toolCopy[workspace.category + '/' + key] ?? [
      key + '-' + workspace.category, label + ' (' + categoryLabel[workspace.category] + ')',
      'a supported file', 'Choose your settings in ' + label + '.', 'Save the result to your device.',
      'Where can I find supported formats?', 'See the FileKit formats page for inputs, outputs, and device limits.',
    ];
  return {
    slug, task, workspace, keywords: label + ' ' + categoryLabel[workspace.category] + (slug === 'image-to-text' ? ' OCR' : ''),
    answer: slug === 'image-to-text'
      ? 'To extract text from an image, paste a screenshot or open a file below. The image stays on your device.'
      : 'To ' + task[0].toLowerCase() + task.slice(1) + ' without uploading, open ' + input + ' in the FileKit workspace below. FileKit processes it in your browser.',
    steps: [slug === 'image-to-text' ? 'Paste, drop, or select one or more images.' : (key === 'beautify' ? 'Paste, drop, or select ' : 'Drop or select ') + input + '.', action, download],
    faq: [{ question, answer }, ...sharedQuestions],
  };
}

function formatPage(from: string, to: string, workspace: WorkspaceLaunch, notes: string): TaskPage {
  const input = formatName(from), output = formatName(to);
  return {
    slug: from + '-to-' + to, task: 'Convert ' + input + ' to ' + output, workspace, keywords: input + ' ' + output,
    answer: 'To convert ' + input + ' to ' + output + ' privately, open your ' + input + ' file below and export it as ' + output + '. FileKit converts the file in your browser without uploading it.',
    steps: ['Drop or select your ' + input + ' file.', 'Check the ' + output + ' settings in Export.', 'Download the ' + output + ' file to your device.'],
    faq: [{ question: 'What should I know about converting to ' + output + '?', answer: notes }, ...sharedQuestions],
  };
}

export function formatName(format: string) {
  if (format === 'webp') return 'WebP';
  if (format === 'webm') return 'WebM';
  return format.toUpperCase();
}

const toolPages = registryIndex.map(({ category: id, id: tool, name, inExport }) => {
  const category = id as Category;
  if (category === 'pdf') return toolPage({ category, tool, format: tool === 'pdf-convert' ? 'docx' : undefined }, name);
  return toolPage({ category, tool: inExport ? undefined : tool }, name);
});

const imageConversions = imageInputs.flatMap(from => Object.entries(outputFormats)
  .filter(([, format]) => format.extension !== from)
  .map(([format, { extension, lossy, alpha }]) => formatPage(from, extension, {
    category: 'image', format: format as OutputFormat,
  }, [
    lossy ? 'The quality setting controls the trade-off between detail and file size.' : 'The export uses the current edited dimensions, within applicable device limits.',
    alpha ? 'The format supports transparency.' : 'Transparent areas are filled with a solid color.',
    from === 'gif' ? 'FileKit uses the first frame of an animated GIF.' : '',
  ].filter(Boolean).join(' '))));

const audioConversions = [...audioInputs, ...videoInputs].flatMap(from => Object.keys(audioFormats)
  .filter(to => to !== from && (to !== 'webm' || !videoInputs.some(input => input === from)))
  .map(to => formatPage(from, to, { category: 'audio', format: to as AudioFormat },
    videoInputs.some(input => input === from)
      ? 'The audio workspace reads the audio track and exports audio. A source must have a decodable audio track.'
      : 'The export settings show the rates and channel layouts that the target codec supports.')));

const videoConversions = videoInputs.flatMap(from => videoOutputs.filter(to => to !== from && (to !== 'webm' || !videoInputs.some(input => input === from)))
  .map(to => formatPage(from, to, { category: 'video', format: to },
    'FileKit copies compatible tracks when it can. Re-encoding and available codecs depend on the browser.')));

const gif = toolPages.find(page => page.slug === 'video-to-gif')!;
const word = toolPages.find(page => page.slug === 'pdf-to-word')!;
const compressImage = toolPages.find(page => page.slug === 'compress-image')!;
const adjust = toolPages.find(page => page.slug === 'adjust-image')!;
const adjustVariants: TaskPage[] = [
  { ...adjust, slug: 'photo-filters', task: 'Apply photo filters', keywords: 'photo filters preset vivid vintage warm cool adjust',
    answer: 'To apply a filter, open a photo below and compare the filter thumbnails. Use Strength to soften the look.',
    steps: [adjust.steps[0], 'Choose a filter thumbnail and fine-tune it with the sliders.', adjust.steps[2]] },
  { ...adjust, slug: 'black-and-white-photo', task: 'Make a black-and-white photo', keywords: 'black and white photo grayscale monochrome desaturate adjust',
    answer: 'To turn a photo black and white, open it below and choose B&W. Adjust Contrast to define highlights and shadows.',
    steps: [adjust.steps[0], 'Choose B&W and leave Strength at 100% for a fully grayscale image.', adjust.steps[2]] },
];
const beautify = toolPages.find(page => page.slug === 'beautify-screenshot')!;
const beautifyVariants: TaskPage[] = [
  { ...beautify, slug: 'rounded-corners', task: 'Round image corners', keywords: 'rounded corners screenshot image beautify',
    answer: 'To round an image’s corners, paste or open it below. Choose a transparent background and save a PNG to keep the corners clear.',
    steps: [beautify.steps[0], 'Adjust Corner radius and select Transparent for clear corners.', beautify.steps[2]] },
  { ...beautify, slug: 'screenshot-background', task: 'Add a screenshot background', keywords: 'screenshot background gradient wallpaper beautify',
    answer: 'To add a screenshot background, paste or open a screenshot below and choose a gradient, an abstract pattern, or a backdrop inspired by the image itself.',
    steps: [beautify.steps[0], 'Choose a background, then adjust the padding to reveal it.', beautify.steps[2]] },
];
const compressionVariants: TaskPage[] = (['jpeg', 'png'] as const).map(format => {
  const label = format === 'jpeg' ? 'JPG' : 'PNG';
  return {
    ...compressImage,
    slug: 'compress-' + label.toLowerCase(), task: 'Compress ' + label, keywords: 'compress image ' + label,
    workspace: { category: 'image', tool: 'compress', compressionFormat: format },
    answer: 'To make a ' + label + ' smaller, open it in the FileKit workspace below. FileKit compresses the image in your browser.',
    steps: ['Drop or select a ' + label + ' file.', compressImage.steps[1], compressImage.steps[2]],
  };
});
const imageOcr = toolPages.find(page => page.slug === 'image-to-text')!;
const imageText = toolPages.find(page => page.slug === 'add-text-to-image')!;
const markup = toolPages.find(page => page.slug === 'annotate-image')!;
const markupVariants: TaskPage[] = [
  {
    ...markup, slug: 'highlight-image', task: 'Highlight part of an image', keywords: 'highlight image screenshot marker markup',
    workspace: { category: 'image', tool: 'markup', markupKind: 'highlight' },
    answer: 'To highlight part of an image, open it below and draw over the area with the translucent marker. Dark text stays readable.',
    steps: [markup.steps[0], 'Draw over the part you want to highlight. Adjust the color and opacity as needed.', markup.steps[2]],
  },
  {
    ...markup, slug: 'screenshot-arrow', task: 'Add an arrow to a screenshot', keywords: 'draw arrow screenshot image markup',
    workspace: { category: 'image', tool: 'markup', markupKind: 'arrow' },
    answer: 'To add an arrow to a screenshot, open it below and drag from where the arrow should start to the detail you want to point out.',
    steps: [markup.steps[0], 'Draw an arrow, then adjust its color, thickness, or arrowhead size.', markup.steps[2]],
  },
];
const textVariants: TaskPage[] = [
  {
    ...imageText, slug: 'meme-generator', task: 'Make a meme', keywords: 'add text to image meme generator',
    answer: 'To make a meme privately, add an image below and use the Meme preset for bold white text with a black outline.',
    steps: [imageText.steps[0], 'Add your text and choose the Meme preset. Add another layer for a second line.', imageText.steps[2]],
  },
  {
    ...imageText, slug: 'caption-image', task: 'Caption an image', keywords: 'add text to image photo caption label',
    answer: 'To caption an image privately, open it below and place a text layer where you want the caption.',
    steps: [imageText.steps[0], 'Add your caption and choose Caption bar to give the text a colored backing.', imageText.steps[2]],
  },
];
const ocrVariants: TaskPage[] = ([
  ['screenshot', 'Extract text from a screenshot', 'Paste a screenshot, or drop or select a saved screenshot.'],
  ['jpg', 'Extract text from a JPG', 'Paste, drop, or select a JPG image.'],
] as const).map(([kind, task, intake]) => ({
  ...imageOcr, slug: kind + '-to-text', task, keywords: kind + ' to text OCR',
  answer: `To extract text from a ${kind === 'jpg' ? 'JPG' : kind}, open it below. Edit, copy, or save the text as a TXT file.`,
  steps: [intake, 'Choose the languages in the image. Use Select area to focus on a portion of the image.', imageOcr.steps[2]],
}));
const otherConversions: TaskPage[] = [
  { ...gif, slug: 'video-to-webp', task: 'Convert a video to animated WebP', workspace: { category: 'video', tool: 'animation', animation: 'webp' },
    answer: 'To make an animated WebP, open a video below, choose a range, and export WebP. The conversion runs entirely in your browser.',
    steps: [gif.steps[0], gif.steps[1], 'Select Export WebP and save the animation.'],
    faq: [{ question: 'Does animated WebP include audio?', answer: 'Animated WebP stores image frames without audio.' }, ...sharedQuestions] },
  ...(['txt', 'md'] as const).map(format => {
    const output = format === 'txt' ? 'plain text' : 'Markdown';
    return {
      ...word, slug: format === 'txt' ? 'pdf-to-text' : 'pdf-to-markdown', task: 'Convert a PDF to ' + output,
      workspace: { category: 'pdf' as const, tool: 'pdf-convert', format },
      answer: 'To extract ' + output + ' from a PDF, open it below and export ' + output + ' from the Convert panel. FileKit reads the PDF on your device.',
      steps: [word.steps[0], 'Check the page break option in Convert.', 'Export ' + output + ' and save the result.'] as TaskPage['steps'],
      faq: [{ question: 'Can I extract text from a scanned PDF?', answer: 'Run OCR first to add searchable text to scanned pages.' }, ...sharedQuestions],
    };
  }),
];

export const taskPages = [...toolPages, ...compressionVariants, ...beautifyVariants, ...adjustVariants, ...ocrVariants, ...textVariants,
  ...markupVariants, ...otherConversions, ...imageConversions, ...audioConversions, ...videoConversions];
if (new Set(taskPages.map(({ slug }) => slug)).size !== taskPages.length) throw new Error('Duplicate tool page slug');

export function toolHref(slug: string) {
  return '/tools/' + slug + '/';
}

export const searchEntries: SearchEntry[] = [
  ...categories.map(({ name, href, id }) => ({ title: name, href, keywords: categoryLabel[id] + ' workspace' })),
  ...taskPages.map(({ task, slug, keywords }) => {
    const title = { 'annotate-image': 'Markup', 'adjust-image': 'Adjust' }[slug];
    return { title: title ?? task, href: toolHref(slug), keywords: title ? task + ' ' + keywords : keywords };
  }),
];
