import { audioFormats } from '../audio/settings';
import type { AudioFormat } from '../audio/types';
import { categories, workspaceCategories } from '../core/categories';
import type { CatalogCategory as Category } from '../core/categories';
import { outputFormats, type OutputFormat } from '../tools/image/formats';
import { conversionCopy, formatComparison } from './conversion-copy';
import { formatFacts, type FormatId } from './format-facts';
import { audioInputs, imageInputs, videoInputs } from './formats';
import type { Comparison, FormatGuide, Question, Steps } from './page-copy';
import registryIndex from './registry.generated.json';
import { taskGuides } from './task-guides';
import { toolBenefits } from './tool-benefits';
import { pdfEditVariants, toolCopy } from './tool-copy';
import type { SearchEntry, WorkspaceLaunch } from './workspace-launch';

type PageIdentity = { slug: string; task: string; workspace: WorkspaceLaunch; keywords: string };
type ToolDraft = PageIdentity & { steps: Steps; question: Question; pair?: [FormatId, FormatId]; title?: string };

export type TaskPage = PageIdentity & {
  parent?: string;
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
  guide?: FormatGuide;
  pair?: [FormatId, FormatId];
};

const categoryLabel = { image: 'image', pdf: 'PDF', audio: 'audio', video: 'video', social: 'social media image' };
function taskHeading(title: string) {
  return title + (/ [–—-] /.test(title) ? ', ' : ' — ') + 'free, no signup';
}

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
  if (workspace.category === 'pdf' || workspace.category === 'social' || workspace.category === 'data') throw new Error('This category uses dedicated tool copy');
  const pair: [FormatId, FormatId] = [from, to];
  const name = formatHeading(pair);
  const slug = `${from}-to-${to}`;
  const extractsAudio = workspace.category === 'audio' && videoInputs.some(input => input === from);
  const copy = conversionCopy(from, to, workspace.category, extractsAudio);
  const action = extractsAudio ? `Extract its soundtrack as ${formatFacts[to].name}` : `Make a copy in ${formatFacts[to].name}`;
  return {
    slug, task: `Convert ${name}`, workspace: { ...workspace, tool: 'convert' }, keywords: name,
    title: `${name} Converter${titleSuffix}`,
    heading: taskHeading(`Convert ${name}`),
    description: `Convert ${name} free with no signup or uploads. ${copy.detail}`,
    answer: 'guide' in copy ? copy.intro : copy.intro + ' ' + (copy.intro === formatFacts[from].about
      ? `${action} for free in your browser, with no account or file uploads.` : privacy),
    why: `Why convert ${name}`,
    reasons: copy.reasons,
    comparisonHeading: `${formatFacts[from].name} vs ${formatFacts[to].name}`,
    comparison: copy.comparison,
    howTo: `How to convert ${name}`,
    steps: copy.steps,
    faq: 'faq' in copy ? copy.faq : faq(copy.quality, copy.question),
    guide: 'guide' in copy ? copy.guide : undefined,
    pair,
  };
}

const howToPhrases: Record<string, string> = {
  'edit-pdf-without-uploading': 'edit a PDF without uploading it',
  'offline-pdf-editor': 'edit a PDF offline',
  'adjust-image': 'adjust an image',
  'annotate-image': 'annotate an image',
  'add-text-to-image': 'add text to an image',
  'combine-images': 'combine images',
  'favicon-generator': 'create a favicon',
  'watermark-image': 'add a watermark to a photo',
  'beautify-screenshot': 'beautify a screenshot',
  'resize-image': 'resize an image',
  'crop-image': 'crop an image',
  'blur-image': 'blur part of an image',
  'remove-background': 'remove an image background',
  'upscale-image': 'upscale an image',
  'compress-image': 'compress an image',
  'image-to-text': 'extract text from an image',
  'convert-image': 'convert an image',
  'organize-pdf': 'organize PDF pages',
  'merge-pdf': 'merge PDFs',
  'split-pdf': 'split a PDF',
  'images-to-pdf': 'convert images to PDF',
  'pdf-to-images': 'convert PDF pages to images',
  'edit-pdf': 'edit a PDF',
  'watermark-pdf': 'watermark a PDF',
  'number-pdf-pages': 'add page numbers to a PDF',
  'compress-pdf': 'compress a PDF',
  'protect-pdf': 'protect a PDF with a password',
  'unlock-pdf': 'unlock a PDF',
  'edit-pdf-metadata': 'edit PDF metadata',
  'ocr-pdf': 'make a scanned PDF searchable',
  'trim-audio': 'trim an audio file',
  'fade-audio': 'fade audio in or out',
  'adjust-audio-volume': 'adjust audio volume',
  'change-audio-speed': 'change audio speed',
  'merge-audio': 'merge audio files',
  'convert-audio': 'convert an audio file',
  'convert-video': 'convert a video',
  'trim-video': 'trim a video',
  'crop-video': 'crop or rotate a video',
  'compress-video': 'compress a video',
  'edit-video-audio': 'edit the audio in a video',
  'change-video-speed': 'change video speed',
  'video-to-gif': 'convert a video to GIF',
  'extract-video-frames': 'extract frames from a video',
  'combine-videos': 'combine videos side by side',
  'merge-video': 'merge videos',
  'social-media-image-resizer': 'resize an image for social media',
  'instagram-grid-maker': 'split an image into an Instagram grid',
  'instagram-carousel-splitter': 'split an image for an Instagram carousel',
  'youtube-thumbnail-resizer': 'resize a YouTube thumbnail',
  'post-screenshot-card': 'turn a post screenshot into a card',
  'circle-crop': 'crop an image into a circle',
  'rounded-corners': 'round image corners',
  'screenshot-background': 'add a screenshot background',
  'photo-filters': 'apply photo filters',
  'black-and-white-photo': 'make a black-and-white photo',
  'screenshot-to-text': 'extract text from a screenshot',
  'meme-generator': 'make a meme',
  'caption-image': 'caption an image',
  'highlight-image': 'highlight part of an image',
  'screenshot-arrow': 'add an arrow to a screenshot',
  'video-to-webp': 'convert a video to animated WebP',
  'compress-jpg': 'compress a JPG',
  'compress-png': 'compress a PNG',
};

function toolPage(draft: ToolDraft): TaskPage {
  const { slug, task, pair } = draft;
  const [intro, detail, reason, original, result, size, use, quality] = toolBenefits[slug];
  const name = pair ? formatHeading(pair) : task;
  const phrase = pair ? 'convert ' + name : howToPhrases[slug];
  if (!phrase) throw Error('Missing how-to phrase for ' + slug);
  const columns: Comparison['columns'] = ['Original file', 'Result'];
  return {
    ...draft,
    title: `${draft.title ?? (pair ? name + ' Converter' : name)}${titleSuffix}`,
    heading: taskHeading(pair ? 'Convert ' + name : name),
    description: `${task} for free with no signup or uploads. ${detail}`,
    answer: `${intro} ${privacy}`,
    why: 'Why ' + phrase,
    reasons: [reason, use],
    comparisonHeading: pair ? pair.map(id => formatFacts[id].name).join(' vs ') : 'Original vs edited file',
    comparison: pair ? formatComparison(...pair) : { columns, rows: [
      ['Contents', original, result], ['File size', 'Size of your source.', size], ['Use', 'Keep for reference or future edits.', use],
    ] },
    howTo: 'How to ' + phrase,
    faq: faq(quality, draft.question),
  };
}

export function formatName(format: string) {
  return format === 'webp' ? 'WebP' : format === 'webm' ? 'WebM' : format.toUpperCase();
}

const tools = registryIndex.map(({ category: id, id: tool, name }): ToolDraft => {
  const category = id as Category;
  const [slug, task, input, action, download, question, answer] = toolCopy[`${category}/${tool}`];
  const workspace: WorkspaceLaunch = category === 'pdf'
    ? { category, tool, format: tool === 'pdf-convert' ? 'docx' : undefined }
    : category === 'image' && tool === 'convert' ? { category, tool, format: 'jpeg' }
    : category === 'audio' && tool === 'convert' ? { category, tool, format: 'mp3' }
    : category === 'video' && tool === 'convert' ? { category, tool, format: 'mp4' }
    : { category, tool };
  const intake = slug === 'image-to-text' ? 'Paste, drop, or select one or more images.'
    : `${tool === 'beautify' ? 'Paste, drop, or select' : 'Drop or select'} ${input}.`;
  return {
    slug, task, workspace, steps: [intake, action, download], question: { question, answer },
    keywords: slug === 'combine-videos' ? 'compare two videos side by side put videos side by side video side by side maker'
      : tool === 'combine' ? 'combine images merge photos side by side stitch images'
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
  { slug: 'social-media-image-resizer', task: 'Social Media Image Resizer', keywords: 'resize social media images posts banners profile photos Instagram Facebook LinkedIn X Twitter TikTok YouTube',
    workspace: { category: 'social' }, steps: ['Choose X, Instagram, LinkedIn, YouTube, TikTok, or Facebook.',
      'Add an image and pick a size. Use Fill to crop or Fit + background to keep the full picture.', 'Choose your image format and export.'],
    question: { question: 'Do the guides appear in my image?', answer: 'The guides appear only on the canvas. Profile photos download as square files so the platform can crop them to a circle.' } },
  { slug: 'instagram-grid-maker', task: 'Instagram Grid Maker', keywords: 'Instagram split grid photo tiles panorama profile 3x3',
    workspace: { category: 'social', platform: 'instagram', tool: 'split-grid' }, steps: ['Add the image you want to split.',
      'Pick one to three rows and choose portrait or square tiles. Check the numbered canvas.', 'Export the ZIP and publish the tiles in filename order, starting at the bottom right.'],
    question: { question: 'Which tile goes first?', answer: 'Post tile 1 first. It goes at the bottom right of the finished grid. Continue left across the row, then move up one row.' } },
  { slug: 'instagram-carousel-splitter', task: 'Instagram Carousel Splitter', keywords: 'Instagram carousel panorama swipe split image slides',
    workspace: { category: 'social', platform: 'instagram', tool: 'carousel-split' }, steps: ['Add a wide image.',
      'Choose the slide size and count, or use Auto. Choose Fill or Fit + background.', 'Export the ZIP and add the slides to a carousel in filename order.'],
    question: { question: 'How do the slides line up?', answer: 'Each slide starts where the previous slide ends. Add them from left to right for a continuous swipe.' } },
  { slug: 'youtube-thumbnail-resizer', task: 'YouTube Thumbnail Resizer', keywords: 'resize YouTube thumbnail 1280 720 16:9 video cover crop',
    workspace: { category: 'social', platform: 'youtube', tool: 'thumbnail' }, steps: ['Choose a photo, graphic, or video still.',
      'Use Fill or Fit + background. Keep key details clear of the timestamp guide.', 'Export the 1280 × 720 thumbnail.'],
    question: { question: 'What does the corner guide show?', answer: 'It marks the bottom-right area where YouTube may display the video duration.' } },
  { slug: 'post-screenshot-card', task: 'Post Screenshot Card', title: 'Tweet Screenshot Card', keywords: 'tweet screenshot beautify tweet screenshot X Twitter post screenshot card',
    workspace: { category: 'social', platform: 'x', tool: 'post-card' }, steps: ['Paste, drop, or select an X post screenshot.',
      'Choose a background and adjust the padding, corners, and shadow.', 'Choose a wide, portrait, or square output and export the card.'],
    question: { question: 'Can I use a tweet URL?', answer: 'Start with a screenshot you already have. FileKit styles that image on your device without contacting X.' } },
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
  .filter(to => to !== from && (to !== 'webm' || !videoInputs.some(input => input === from)))
  .map(to => formatPage(from, to, { category: 'audio', format: to, ...(from === 'opus' && to === 'ogg' ? { preserveMetadata: true } : {}) })));

const videoConversions = videoInputs.filter(from => from !== 'mp4')
  .map(from => formatPage(from, 'mp4', { category: 'video', format: 'mp4' }));

const guides = taskGuides.map(({ task, phrase, detail, faq, comparison, ...draft }): TaskPage => ({
  ...draft, task, keywords: phrase, comparison, comparisonHeading: comparison.columns.join(' vs '),
  title: task + titleSuffix, heading: taskHeading(task),
  description: task + ' – ' + detail + ' Free with no signup or uploads. Works offline.',
  why: 'Why ' + phrase, howTo: 'How to ' + phrase, faq: [...standardFaq, ...faq],
}));

const retitles: Record<string, [lead: string, summary: string, answer: string]> = {
  'merge-pdf': ['Merge PDF Files', 'Join documents in the order you choose.',
    'Merge PDF files into one document for printing or sharing. Add the files, arrange them in reading order and save the combined PDF on your device.'],
  'compress-pdf': ['PDF Compressor – Reduce PDF Size', 'Shrink scans for email or a file limit.',
    'PDF Compressor reduces PDF size by shrinking embedded images. Make a scan, report, or attachment smaller with Balanced, then check fine print before trying stronger compression.'],
  'compress-video': ['MP4 Compressor – Compress Video', 'Adjust resolution or aim for a target file size.',
    'MP4 Compressor lets you compress video for an attachment or a size limit. Choose a smaller resolution or target size, then check movement and captions in the saved copy.'],
  'trim-audio': ['Audio Trimmer – MP3 Cutter', 'Cut out a pause or keep a single clip.',
    'Audio Trimmer lets you cut an MP3 by marking a range on the waveform. Keep the selected clip or remove a pause in the middle, then export a new audio file.'],
  'merge-audio': ['Audio Joiner – Merge MP3 Files', 'Combine clips in order with an optional crossfade.',
    'Audio Joiner merges MP3 files into one recording. Put the clips in playback order, listen to the transitions and add a crossfade if you want the tracks to overlap.'],
  'combine-images': ['Merge Images – Combine Two Images', 'Place photos side by side or in a grid.',
    'Merge images into a single picture for a before-and-after comparison. Combine two images side by side, stack them vertically or arrange a larger set in a grid.'],
  'webm-to-mp4': ['WebM to MP4 Converter', 'Turn a WebM recording into H.264 video with AAC sound.',
    'WebM to MP4 Converter saves a screen recording as an MP4 with H.264 video and AAC sound. Open the WebM on your device, check that Convert shows MP4 and start with Original resolution and Balanced quality. Choose Export video to download your copy.'],
};

function retitle(page: TaskPage): TaskPage {
  const copy = retitles[page.slug];
  if (!copy) return page;
  const [lead, summary, answer] = copy;
  const title = lead + titleSuffix;
  return { ...page, title: title.length > 60 ? lead + ' – Free | FileKit' : title,
    heading: taskHeading(lead), answer,
    description: lead + '. ' + summary + ' Free with no signup or uploads. Works offline.' };
}

export const taskPages = [...tools.map(toolPage), ...variants.map(toolPage), ...imageConversions, ...audioConversions,
  ...videoConversions, ...guides].map(retitle);
if (new Set(taskPages.map(({ slug }) => slug)).size !== taskPages.length) throw new Error('Duplicate tool page slug');

export function convertHref(workspace: WorkspaceLaunch) {
  if (workspace.tool !== 'convert' || !('format' in workspace) || !workspace.format) return;
  const href = workspaceCategories.find(({ id }) => id === workspace.category)!.href;
  return href + '?tool=convert&to=' + (workspace.format === 'jpeg' ? 'jpg' : workspace.format);
}

export function toolHref(slug: string) {
  return '/tools/' + slug + '/';
}

export const searchEntries: SearchEntry[] = [
  ...categories.map(({ name, href, id }) => ({ title: name, href, keywords: categoryLabel[id] + ' workspace' })),
  ...taskPages.filter(page => page.workspace.category !== 'data').map(({ task, slug, keywords }) => {
    const title = { 'annotate-image': 'Markup', 'adjust-image': 'Adjust' }[slug];
    return { title: title ?? task, href: toolHref(slug), keywords: title ? task + ' ' + keywords : keywords };
  }),
];
