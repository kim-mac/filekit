import { audioFormats } from '../audio/settings';
import type { AudioFormat } from '../audio/types';
import { categories } from '../core/categories';
import type { Category } from '../core/contracts';
import { outputFormats, type OutputFormat } from '../tools/image/formats';
import { conversionCopy, formatComparison } from './conversion-copy';
import { formatFacts, type FormatId } from './format-facts';
import { audioInputs, imageInputs, videoInputs } from './formats';
import type { Comparison, Question, Steps } from './page-copy';
import registryIndex from './registry.generated.json';
import { toolBenefits } from './tool-benefits';
import { pdfEditVariants, toolCopy } from './tool-copy';
import type { SearchEntry, WorkspaceLaunch } from './workspace-launch';

type PageIdentity = { slug: string; task: string; workspace: WorkspaceLaunch; keywords: string };
type ToolDraft = PageIdentity & { steps: Steps; question: Question; pair?: [FormatId, FormatId]; title?: string };

export type TaskPage = PageIdentity & {
  title: string;
  heading: string;
  description: string;
  answer: string;
  why: string;
  reasons: string[];
  comparisonHeading: string;
  comparison: Comparison;
  howTo: string;
  steps: Steps;
  faq: Question[];
  pair?: [FormatId, FormatId];
};

const categoryLabel = { image: 'image', pdf: 'PDF', audio: 'audio', video: 'video' };
const titleSuffix = ' – Free, No Signup | FileKit';
const privacy = 'It’s free to use in your browser, with no account and no file uploads.';
const standardFaq: Question[] = [
  { question: 'Is it free?', answer: 'Yes. You can use FileKit for free as often as you need.' },
  { question: 'Do I need to sign up or create an account?', answer: 'No. Open the tool and start working with your file.' },
  { question: 'Are my files uploaded?', answer: 'No. The original and the result stay on your device.' },
];

function faq(quality: string, question: Question) {
  return [...standardFaq, { question: 'Will I lose quality?', answer: quality }, question];
}

function formatHeading(pair: [FormatId, FormatId]) {
  return pair.map(id => formatFacts[id].name).join(' to ');
}

function formatPage(from: FormatId, to: FormatId, workspace: WorkspaceLaunch): TaskPage {
  if (workspace.category === 'pdf') throw new Error('PDF conversions use the PDF tool copy');
  const pair: [FormatId, FormatId] = [from, to];
  const name = formatHeading(pair);
  const slug = `${from}-to-${to}`;
  const extractsAudio = workspace.category === 'audio' && videoInputs.some(input => input === from);
  const copy = conversionCopy(from, to, workspace.category, extractsAudio);
  const action = extractsAudio ? `Extract its soundtrack as ${formatFacts[to].name}` : `Make a copy in ${formatFacts[to].name}`;
  return {
    slug, task: `Convert ${name}`, workspace, keywords: name,
    title: `${name} Converter${titleSuffix}`,
    heading: `Convert ${name} — free, no signup`,
    description: `Convert ${name} free with no signup or uploads. ${copy.detail}`,
    answer: copy.intro + ' ' + (copy.intro === formatFacts[from].about
      ? `${action} for free in your browser, with no account or file uploads.` : privacy),
    why: `Why convert ${name}`,
    reasons: copy.reasons,
    comparisonHeading: `${formatFacts[from].name} vs ${formatFacts[to].name}`,
    comparison: copy.comparison,
    howTo: `How to convert ${name}`,
    steps: copy.steps,
    faq: faq(copy.quality, copy.question),
    pair,
  };
}

function toolPage(draft: ToolDraft): TaskPage {
  const { slug, task, pair } = draft;
  const [intro, detail, reason, original, result, size, use, quality] = toolBenefits[slug];
  const name = pair ? formatHeading(pair) : task;
  const columns: Comparison['columns'] = ['Original file', 'Result'];
  return {
    ...draft,
    title: `${draft.title ?? (pair ? name + ' Converter' : name)}${titleSuffix}`,
    heading: `${pair ? 'Convert ' : ''}${name} — free, no signup`,
    description: `${task} for free with no signup or uploads. ${detail}`,
    answer: `${intro} ${privacy}`,
    why: `Why ${pair ? 'convert ' + name : task[0].toLowerCase() + task.slice(1)}`,
    reasons: [reason, use],
    comparisonHeading: pair ? pair.map(id => formatFacts[id].name).join(' vs ') : 'Original vs edited file',
    comparison: pair ? formatComparison(...pair) : { columns, rows: [
      ['Contents', original, result], ['File size', 'Size of your source.', size], ['Use', 'Keep for reference or future edits.', use],
    ] },
    howTo: pair ? `How to convert ${name}` : `How to ${task[0].toLowerCase() + task.slice(1)}`,
    faq: faq(quality, draft.question),
  };
}

export function formatName(format: string) {
  return format === 'webp' ? 'WebP' : format === 'webm' ? 'WebM' : format.toUpperCase();
}

const tools = registryIndex.map(({ category: id, id: tool, name, inExport }): ToolDraft => {
  const category = id as Category;
  const [slug, task, input, action, download, question, answer] = toolCopy[`${category}/${tool}`];
  const workspace: WorkspaceLaunch = category === 'pdf'
    ? { category, tool, format: tool === 'pdf-convert' ? 'docx' : undefined }
    : { category, tool: inExport ? undefined : tool };
  const intake = slug === 'image-to-text' ? 'Paste, drop, or select one or more images.'
    : `${tool === 'beautify' ? 'Paste, drop, or select' : 'Drop or select'} ${input}.`;
  return {
    slug, task, workspace, steps: [intake, action, download], question: { question, answer },
    keywords: tool === 'combine' ? 'combine images merge photos side by side stitch images'
      : tool === 'favicon' ? 'favicon generator png to ico'
      : slug === 'watermark-image' ? 'add watermark to photo watermark images in bulk logo text'
      : `${name} ${categoryLabel[category]}${slug === 'image-to-text' ? ' OCR' : ''}`,
    title: slug === 'watermark-image' ? 'Add Watermark to Photos' : undefined,
    pair: slug === 'pdf-to-word' ? ['pdf', 'docx'] : undefined,
  };
});

function bySlug(slug: string) {
  return tools.find(tool => tool.slug === slug)!;
}

const adjust = bySlug('adjust-image');
const beautify = bySlug('beautify-screenshot');
const compress = bySlug('compress-image');
const imageOcr = bySlug('image-to-text');
const text = bySlug('add-text-to-image');
const markup = bySlug('annotate-image');
const gif = bySlug('video-to-gif');
const word = bySlug('pdf-to-word');

const variants: ToolDraft[] = [
  { slug: 'circle-crop', task: 'Circle Crop Image', keywords: 'crop image to circle round profile picture',
    workspace: { category: 'image', tool: 'crop', shape: 'circle' },
    steps: ['Choose an image.', 'Drag the circle to frame your subject and select Apply crop.', 'Export the round picture as a PNG.'],
    question: { question: 'Why is the file still square?', answer: 'PNG files have rectangular dimensions. The pixels outside the circle are transparent.' } },
  ...pdfEditVariants.map(({ copy: [slug, task, input, action, download, question, answer], title, keywords }): ToolDraft => ({
    slug, task, workspace: bySlug('edit-pdf').workspace, title, keywords,
    steps: [`Drop or select ${input}.`, action, download], question: { question, answer },
  })),
  ...(['jpeg', 'png'] as const).map(compressionFormat => {
    const name = compressionFormat === 'jpeg' ? 'JPG' : 'PNG';
    return { ...compress, slug: `compress-${name.toLowerCase()}`, task: `Compress ${name}`, keywords: `compress image ${name}`,
      workspace: { category: 'image', tool: 'compress', compressionFormat } as const,
      steps: [`Drop or select a ${name} file.`, compress.steps[1], compress.steps[2]] as Steps };
  }),
  { ...beautify, slug: 'rounded-corners', task: 'Round image corners', keywords: 'rounded corners screenshot image beautify',
    steps: [beautify.steps[0], 'Adjust Corner radius and select Transparent for clear corners.', beautify.steps[2]] },
  { ...beautify, slug: 'screenshot-background', task: 'Add a screenshot background', keywords: 'screenshot background gradient wallpaper beautify',
    steps: [beautify.steps[0], 'Choose a background, then adjust the padding to reveal it.', beautify.steps[2]] },
  { ...adjust, slug: 'photo-filters', task: 'Apply photo filters', keywords: 'photo filters preset vivid vintage warm cool adjust',
    steps: [adjust.steps[0], 'Choose a filter thumbnail and fine-tune it with the sliders.', adjust.steps[2]] },
  { ...adjust, slug: 'black-and-white-photo', task: 'Make a black-and-white photo', keywords: 'black and white photo grayscale monochrome desaturate adjust',
    steps: [adjust.steps[0], 'Choose B&W and leave Strength at 100% for a fully grayscale image.', adjust.steps[2]] },
  { ...imageOcr, slug: 'screenshot-to-text', task: 'Extract text from a screenshot', keywords: 'screenshot to text OCR',
    steps: ['Paste a screenshot, or drop or select a saved screenshot.', imageOcr.steps[1], imageOcr.steps[2]] },
  { ...imageOcr, slug: 'jpg-to-text', task: 'Extract text from a JPG', keywords: 'jpg to text OCR', pair: ['jpg', 'txt'],
    steps: ['Paste, drop, or select a JPG image.', imageOcr.steps[1], imageOcr.steps[2]] },
  { ...text, slug: 'meme-generator', task: 'Make a meme', keywords: 'add text to image meme generator',
    steps: [text.steps[0], 'Add your text and choose the Meme preset. Add another layer for a second line.', text.steps[2]] },
  { ...text, slug: 'caption-image', task: 'Caption an image', keywords: 'add text to image photo caption label',
    steps: [text.steps[0], 'Add your caption and choose Caption bar to give the text a colored backing.', text.steps[2]] },
  { ...markup, slug: 'highlight-image', task: 'Highlight part of an image', keywords: 'highlight image screenshot marker markup',
    workspace: { category: 'image', tool: 'markup', markupKind: 'highlight' },
    steps: [markup.steps[0], 'Draw over the part you want to highlight. Adjust the color and opacity as needed.', markup.steps[2]] },
  { ...markup, slug: 'screenshot-arrow', task: 'Add an arrow to a screenshot', keywords: 'draw arrow screenshot image markup',
    workspace: { category: 'image', tool: 'markup', markupKind: 'arrow' },
    steps: [markup.steps[0], 'Draw an arrow, then adjust its color, thickness, or arrowhead size.', markup.steps[2]] },
  { ...gif, slug: 'video-to-webp', task: 'Convert a video to animated WebP', workspace: { category: 'video', tool: 'animation', animation: 'webp' },
    steps: ['Add the source video and scrub to the start of the moment you want to show.',
      'Set the start and end times in Video to GIF/WebP. Choose a width suitable for the web page.',
      'Select Export WebP, then test the saved animation at its intended display size.'],
    question: { question: 'Does animated WebP include audio?', answer: 'Animated WebP stores image frames without audio.' } },
  ...(['txt', 'md'] as const).map((format): ToolDraft => {
    const output = format === 'txt' ? 'plain text' : 'Markdown';
    return { ...word, slug: format === 'txt' ? 'pdf-to-text' : 'pdf-to-markdown', task: `Convert a PDF to ${output}`,
      workspace: { category: 'pdf', tool: 'pdf-convert', format }, pair: ['pdf', format],
      steps: format === 'txt'
        ? ['Open a PDF with selectable text, or open a searchable PDF saved after OCR.',
          'In Convert, choose Plain text and decide whether to mark page breaks.', 'Export the .txt and check reading order in a text editor.']
        : ['Open the PDF you want to turn into an editable documentation draft.',
          'Select Markdown in Convert and decide whether to include page breaks as you work.', 'Export the .md and review structure in your Markdown editor.'],
      question: format === 'txt'
        ? { question: 'What if I can’t select the words in my PDF?', answer: 'A scan may store only pictures of the words. Run OCR to make it searchable before exporting TXT.' }
        : { question: 'Will my PDF’s columns and styles become Markdown syntax?', answer: 'The result is a text extraction. Review the sequence of paragraphs and add headings or other markup where your document needs them.' } };
  }),
];

const imageConversions = imageInputs.flatMap(from => Object.entries(outputFormats)
  .filter(([, format]) => format.extension !== from)
  .map(([format, { extension }]) => formatPage(from, extension, { category: 'image', format: format as OutputFormat })));

const audioConversions = [...audioInputs, ...videoInputs].flatMap(from => (Object.keys(audioFormats) as AudioFormat[])
  .filter(to => (to !== from || to === 'opus') && (to !== 'webm' || !videoInputs.some(input => input === from)))
  .map(to => formatPage(from, to, { category: 'audio', format: to, ...(from === 'opus' && to === 'ogg' ? { preserveMetadata: true } : {}) })));

const videoConversions = videoInputs.filter(from => from !== 'mp4')
  .map(from => formatPage(from, 'mp4', { category: 'video', format: 'mp4' }));

export const taskPages = [...tools.map(toolPage), ...variants.map(toolPage), ...imageConversions, ...audioConversions, ...videoConversions];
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
