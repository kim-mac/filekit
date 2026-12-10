import { audioPairCopy } from './audio-pair-copy';
import { audioPairNotes } from './audio-pair-notes';
import { formatFacts, type FormatId } from './format-facts';
import { imagePairCopy } from './image-pair-copy';
import { imagePairNotes } from './image-pair-notes';
import type { Comparison, FormatCopy, Question, Steps } from './page-copy';
import { videoPairCopy } from './video-pair-copy';

export const handwrittenConversions = { ...imagePairCopy, ...audioPairCopy, ...videoPairCopy };

export function formatComparison(from: FormatId, to: FormatId, custom?: FormatCopy): Comparison {
  const a = formatFacts[from], b = formatFacts[to];
  const [quality, size, plays] = custom?.comparison ?? [[a.quality, b.quality], [a.size, b.size], [a.compatibility, b.compatibility]];
  return { columns: [a.name, b.name], rows: [
    ['Quality', ...quality], ['File size', ...size], ['Compatibility', ...plays],
  ] };
}

const imageIntake: Partial<Record<FormatId, string>> = {
  jpg: 'Open a JPG from your camera, photo editor, or downloads.',
  png: 'Add the PNG screenshot or graphic and look for transparent edges in the preview.',
  webp: 'Save the WebP image locally from your browser and open it here.',
  avif: 'Select the .avif from your downloads and check the still in the preview.',
  gif: 'Open the GIF and confirm that its first frame is the one you want to export.',
  heic: 'Open a .heic or .heif from the Photos export or camera folder on your device.',
};

const imageCaveats: Partial<Record<FormatId, string>> = {
  jpg: 'The JPG’s existing compression artifacts remain in the decoded image.',
  png: 'Keep the PNG if you need the original graphic or APNG animation.',
  webp: 'Animated WebP inputs are reduced to a still here.',
  avif: 'A wide-gamut or HDR source can look different in an ordinary SDR export.',
  gif: 'FileKit uses the first frame and its existing palette.',
  heic: 'The exported raster contains the main still, without Live Photo motion or depth information.',
};

const imageSettings: Partial<Record<FormatId, string>> = {
  jpg: 'Choose JPG (JPEG) in Export, set Quality, and fill any transparent areas with your chosen background color.',
  png: 'Select PNG in Export to retain the decoded colors and any transparent edges.',
  webp: 'Select WebP in Export and adjust Quality for the detail and weight you want on the page.',
  avif: 'Select AVIF and set Quality. Check gradients and fine details at their intended display size.',
  gif: 'Choose GIF for a still with a small palette. Preview gradients and translucent edges before relying on the copy.',
  bmp: 'Choose BMP in Export. Pick a background fill if the preview has transparent areas.',
  tiff: 'Confirm TIFF in Export and keep the image dimensions required by the receiving editor or print service.',
  ico: 'Select ICO in Export and check the icon sizes you need for the browser tab or Windows app.',
};

function imageCopy(from: FormatId, to: FormatId) {
  const a = formatFacts[from], b = formatFacts[to];
  const [reason, question, answer, settings] = imagePairNotes[`${from}-to-${to}`];
  const quality = ({
    jpg: `JPEG re-encodes the ${a.name} as a lossy still and fills clear pixels.`,
    webp: `The decoded ${a.name} pixels get a new quality-based encode that can affect fine detail.`,
    avif: `AVIF re-encodes the ${a.name} still, so check gradients and colors at the chosen quality.`,
    gif: 'Export can reduce colors to a 256-color palette and simplify transparency to a single clear entry.',
    ico: 'Artwork is resized to the selected icon dimensions, where thin lines or lettering can disappear.',
    bmp: 'The bitmap stores decoded pixels, with any transparent areas filled by the export background.',
  } as Partial<Record<FormatId, string>>)[to] ?? `${b.name} preserves the decoded still without a lossy compression step.`;
  return {
    reasons: [reason, b.use],
    steps: [imageIntake[from]!, settings ?? imageSettings[to]!, `Choose Export image and save the .${to} for your ${to === 'ico' ? 'icon project' : to === 'tiff' ? 'print or scan workflow' : 'target app'}.`] as Steps,
    quality: `${quality} ${imageCaveats[from] ?? ''}`.trim(),
    question: { question, answer },
  };
}

const audioSettings: Record<string, string> = {
  mp3: 'Choose MP3 and set the bitrate to suit the recording. Start around 128 kbps for speech or higher for music.',
  wav: 'Select WAV and keep the source sample rate unless your editor asks for a specific rate.',
  m4a: 'Choose AAC (M4A) and set the bitrate for your phone, editor, or delivery specification.',
  ogg: 'Select Opus (OGG) and choose a bitrate the recipient’s player can use.',
  opus: 'Choose Opus (.opus) and select a bitrate for the recording. A single speaking voice can use less than stereo music.',
  webm: 'Choose Opus (WebM) to save an audio-only WebM. Use Variable bitrate for audio with quiet and busy passages.',
  flac: 'Select FLAC and keep Source for channels and sample rate where possible.',
};

const soundSources: Partial<Record<FormatId, string>> = {
  mp3: 'Add the MP3 from your audio library or podcast downloads.',
  wav: 'Open the WAV mix, sample, or field recording from your device.',
  aac: 'Add the standalone .aac file from your recorder or stream capture.',
  m4a: 'Save the Voice Memos or music file locally, then add the .m4a.',
  ogg: 'Open the Ogg recording and check that the preview plays its audio track.',
  opus: 'Add the locally saved .opus voice note or recording.',
  flac: 'Open the FLAC archive track or field recording.',
  mp4: 'Add your MP4 lesson or camera clip and listen for the audio you need.',
  mov: 'Open the iPhone or QuickTime MOV. Preview the sound to check that the recording includes a microphone or system audio track.',
  webm: 'Open the local WebM and listen to the preview to confirm the browser recording includes sound.',
  mkv: 'Open the MKV and check the preview for the language or soundtrack you expect.',
};

function audioCopy(from: FormatId, to: FormatId, extractsAudio: boolean) {
  const a = formatFacts[from], b = formatFacts[to];
  if (from === 'ogg' && to === 'opus') return {
    reasons: ['Give an Ogg Opus recording the .opus extension required by a receiving app.',
      'Encode a decodable Vorbis recording as Opus when the destination expects that codec.'],
    steps: [soundSources.ogg!, 'Choose Opus (.opus). To copy an Opus source, turn on Keep metadata, use the default encoder settings, and leave the clip unedited.',
      'Select Export audio and test the .opus in your destination player.'] as Steps,
    quality: 'FileKit can copy an unchanged Ogg Opus stream when settings and tags stay intact. Vorbis sources and audio edits require a lossy Opus encode.',
    question: { question: 'Does every .ogg file already contain Opus?', answer: 'Ogg can also contain Vorbis and other codecs. The output always contains Opus, with the .opus extension.' },
  };
  const [reason, question, answer, settings] = audioPairNotes[`${from}-to-${to}`];
  const quality = to === 'wav' ? `The ${a.name} track is decoded to 16-bit PCM without a new lossy encode.`
    : to === 'flac' ? `FLAC losslessly compresses the samples prepared for export. It cannot recover any detail already discarded by the ${a.name} source codec.`
      : `${b.name} uses a new lossy encode here. A higher bitrate can preserve more of the decoded ${a.name} audio.`;
  return {
    reasons: [reason, b.use],
    steps: [soundSources[from]!, settings ?? audioSettings[to], `Select Export audio and save the .${to} ${extractsAudio ? 'soundtrack' : 'recording'} to your device.`] as Steps,
    quality: extractsAudio ? `${quality} The result contains the primary audio track only.` : quality,
    question: { question, answer },
  };
}

export function conversionCopy(from: FormatId, to: FormatId, category: 'image' | 'audio' | 'video', extractsAudio = false): {
  intro: string; detail: string; reasons: string[]; steps: Steps; quality: string; question: Question; comparison: Comparison;
} {
  const a = formatFacts[from], b = formatFacts[to];
  const custom = handwrittenConversions[`${from}-to-${to}`];
  const standard = custom ?? (category === 'image' ? imageCopy(from, to) : audioCopy(from, to, extractsAudio));
  return {
    ...standard,
    intro: custom?.intro ?? a.about,
    detail: custom?.detail ?? (extractsAudio ? 'Save the primary audio track.' : b.detail.split('. ')[0].replace(/\.$/, '') + '.'),
    reasons: standard.reasons.filter((reason): reason is string => Boolean(reason)),
    comparison: formatComparison(from, to, custom),
  };
}
