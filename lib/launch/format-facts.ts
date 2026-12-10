const imageGuide = 'https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Formats/Image_types';
const audioGuide = 'https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Formats/Audio_codecs';
const containers = 'https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Formats/Containers';
const documents = 'https://www.loc.gov/preservation/resources/rfs/format-pref-summary.html';

type FormatFact = {
  name: string;
  about: string;
  quality: string;
  size: string;
  compatibility: string;
  features: string;
  use: string;
  detail: string;
  source: string;
};

export const formatFacts = {
  jpg: {
    name: 'JPG', about: 'JPG (JPEG) is the everyday photo format used by cameras, stock libraries, and photo editors.',
    quality: 'Lossy compression can soften edges or leave block artifacts.', size: 'Usually compact for photos, with size controlled by quality.',
    compatibility: 'Browsers, photo labs, office apps, and older devices.', features: 'A still image with no transparency. Can carry EXIF and color profiles.',
    use: 'Share photos with older apps, submission forms, and photo services that expect JPEG.',
    detail: 'Choose a solid background for transparent areas and raise quality if fine texture matters.', source: imageGuide + '#jpeg_image',
  },
  png: {
    name: 'PNG', about: 'PNG is a lossless raster format used for screenshots, interface art, and transparent graphics.',
    quality: 'Lossless pixel encoding, including smooth transparency.', size: 'Often larger for photos and efficient for artwork with flat colors.',
    compatibility: 'Browsers, presentation software, and most image editors.', features: 'Alpha transparency, color profiles, and optional EXIF. APNG adds animation to the format.',
    use: 'Keep text and hard edges sharp for editing, slides, or reuse in a design.',
    detail: 'The export is a single still and preserves alpha when the source has it.', source: 'https://www.w3.org/TR/png-3/',
  },
  webp: {
    name: 'WebP', about: 'WebP is an image format commonly downloaded from websites and exported by content management systems.',
    quality: 'Supports both lossy and lossless coding. FileKit uses quality-based compression for still exports.', size: 'Usually smaller than older web formats at similar visual quality.',
    compatibility: 'Current browsers and many editors. Check older publishing software.', features: 'Can store alpha, animation, ICC profiles, and EXIF or XMP.',
    use: 'Serve lightweight product photos or transparent assets in current browsers.',
    detail: 'FileKit’s Images workspace writes a still WebP. Use Video to GIF/WebP to make an animation from a video.', source: 'https://www.rfc-editor.org/rfc/rfc9649.html',
  },
  avif: {
    name: 'AVIF', about: 'AVIF packages AV1-compressed images in a HEIF-based file and is common on bandwidth-conscious websites.',
    quality: 'The format supports lossy and lossless coding. FileKit offers a quality setting for still AVIF.', size: 'Often very compact for photos at comparable visual quality.',
    compatibility: 'Current major browsers. Some older editors and upload forms require another format.', features: 'The format can carry alpha, image sequences, color information, EXIF, and XMP.',
    use: 'Reduce page weight for photographic assets on sites with AVIF support.',
    detail: 'Save a still AVIF and judge gradients and fine color detail at the size people will see.', source: 'https://aomediacodec.github.io/av1-avif/',
  },
  gif: {
    name: 'GIF', about: 'GIF is a palette-based format used for reaction loops, simple graphics, and short animations.',
    quality: 'Lossless within an indexed palette, limited to 256 colors per frame.', size: 'Simple graphics can be small. Long loops can be bulky.',
    compatibility: 'Most browsers, messaging apps, and image viewers.', features: 'Supports frame animation, a fully transparent palette entry, and comment extensions.',
    use: 'Deliver a still image to a legacy system that accepts GIF or use a graphic with a small palette.',
    detail: 'The Images workspace uses one frame. Smooth transparent edges and full-color gradients may need a different format.', source: imageGuide + '#graphics_interchange_format_gif',
  },
  heic: {
    name: 'HEIC', about: 'HEIC is a HEIF file that typically holds an HEVC-compressed photo, often from an iPhone set to High Efficiency.',
    quality: 'iPhone camera photos are typically stored with lossy HEVC compression.', size: 'Often smaller than JPEG at similar visual quality.',
    compatibility: 'Apple Photos and HEIF-aware systems. Support in browsers and older editors varies.', features: 'HEIF can carry auxiliary images, sequences, and metadata such as EXIF. This converter reads a still.',
    use: 'Keep the camera original for its companion images, depth information, or editing metadata.',
    detail: 'Only the decoded still is exported from Images.', source: 'https://www.loc.gov/preservation/digital/formats/fdd/fdd000526.shtml',
  },
  bmp: {
    name: 'BMP', about: 'BMP is a Windows bitmap format used by legacy drawing programs, utilities, and embedded systems.',
    quality: 'Often uncompressed pixel data. FileKit produces an opaque bitmap.', size: 'Often large because common BMP variants store raw pixels.',
    compatibility: 'Windows image tools, legacy software, and many raster editors.', features: 'No frame animation. Some BMP variants support alpha or color profiles.',
    use: 'Meet the input requirements of older Windows graphics tools or hardware that expects a bitmap.',
    detail: 'Pick a background color for transparent pixels before saving the opaque BMP.', source: imageGuide + '#bitmap_file_bmp',
  },
  tiff: {
    name: 'TIFF', about: 'TIFF is a tagged image container common in scans, desktop publishing, and print production.',
    quality: 'The format offers several compression schemes. FileKit writes losslessly encoded pixels.', size: 'Often bigger than JPG, with size depending on pixels and compression.',
    compatibility: 'Print and scanning software, photo editors, and some system viewers.', features: 'Can store alpha, several pages, color profiles, and EXIF tags. Rich metadata support varies by workflow.',
    use: 'Supply a single image to a print or scanning workflow that specifies TIFF.',
    detail: 'FileKit exports a single image. Confirm any printer requirements for color space and resolution.', source: imageGuide + '#tagged_image_file_format_tiff',
  },
  ico: {
    name: 'ICO', about: 'ICO is a Windows icon container that can package several sizes of the same artwork.',
    quality: 'Stores small bitmaps or PNG images. Detail can disappear when artwork is scaled down.', size: 'Each added icon size contributes to the bundle.',
    compatibility: 'Windows icon tools and browsers that accept ICO favicons.', features: 'Can store transparency and multiple resolutions. The icon entries are stills.',
    use: 'Make a favicon or a Windows icon with resolutions suited to where it will appear.',
    detail: 'Select the icon sizes you need and check that the artwork reads at 16 pixels.', source: imageGuide + '#microsoft_icon_ico',
  },
  mp3: {
    name: 'MP3', about: 'MP3 is a lossy MPEG audio format found in music libraries, podcasts, and audio downloads.',
    quality: 'Lossy perceptual audio compression.', size: 'Predictable at a fixed bitrate. 128 kbps is about 1 MB per minute.',
    compatibility: 'Phones, car stereos, browsers, and older portable audio players.', features: 'Audio only. Can carry ID3 tags and cover art.',
    use: 'Share a recording with listeners who need a file their older players can open.',
    detail: 'Try 128 kbps for spoken audio or 192 kbps and up for stereo music.', source: audioGuide + '#mp3',
  },
  wav: {
    name: 'WAV', about: 'WAV is a RIFF audio file often produced by recorders, audio editors, and music software.',
    quality: 'WAV can hold many codecs. FileKit writes uncompressed 16-bit PCM.', size: 'About 11.5 MB per minute for 48 kHz, 16-bit stereo.',
    compatibility: 'Audio editors, digital audio workstations, and most desktop players.', features: 'Audio only. Can carry INFO, Broadcast Wave, or ID3 metadata depending on the writer.',
    use: 'Hand off a waveform for detailed editing, sampling, or transcription software that asks for PCM.',
    detail: 'Leave Sample rate and Channels set to Source when preserving the current layout matters.', source: containers + '#wave_waveform_audio_file_format',
  },
  aac: {
    name: 'AAC', about: 'A standalone .aac file usually stores Advanced Audio Coding frames in ADTS, often from a recorder or a stream.',
    quality: 'Lossy compression designed for efficient audio delivery.', size: 'Compact. The encoded bitrate largely determines size.',
    compatibility: 'AAC-capable media players. Some apps expect the same codec inside M4A.', features: 'The codec carries audio. Standalone ADTS has limited tagging conventions compared with MP4 containers.',
    use: 'Keep the small recording for listening and create an editing copy as needed.',
    detail: 'The app reads supported standalone AAC input. Its AAC output uses the M4A extension.', source: audioGuide + '#aac',
  },
  m4a: {
    name: 'M4A', about: 'M4A is an audio-only MP4 file commonly saved by Apple Voice Memos and music apps.',
    quality: 'Can hold lossy AAC or lossless ALAC. FileKit writes AAC.', size: 'AAC is compact at common listening bitrates. ALAC files can be much larger.',
    compatibility: 'Apple apps, phones, and many modern media players.', features: 'Can carry tags and cover art. The .m4a extension denotes an audio file.',
    use: 'Save audio for Apple apps and players that expect an MPEG-4 audio file.',
    detail: 'Pick AAC (M4A) in Export. Keep the original if it contains a lossless track.', source: containers + '#mpeg-4_mp4',
  },
  ogg: {
    name: 'OGG', about: 'An .ogg audio file uses the Ogg container and commonly holds Vorbis or Opus, including some voice notes and game sounds.',
    quality: 'Depends on the codec inside. FileKit’s OGG export uses lossy Opus.', size: 'Varies with codec and bitrate. Opus can keep speech compact.',
    compatibility: 'Players and apps that support Ogg and the contained codec.', features: 'Ogg can carry several kinds of streams. Opus or Vorbis audio can include comment tags.',
    use: 'Provide an .ogg file to a receiver that accepts Opus in Ogg.',
    detail: 'Select Opus (OGG). Check whether your destination accepts Opus or specifically requires Vorbis.', source: containers + '#ogg',
  },
  opus: {
    name: 'OPUS', about: 'A .opus file typically contains Opus audio in Ogg, as used for voice notes and other compact recordings.',
    quality: 'Lossy Opus coding is designed for both speech and music.', size: 'Small at speech bitrates. Stereo music generally uses more data.',
    compatibility: 'Players with Ogg Opus support, including VLC and many browsers.', features: 'Audio only in this file form. OpusTags can carry comments and artwork.',
    use: 'Send a compact recording to a player or workflow that recognizes the .opus extension.',
    detail: 'Select Opus (.opus). A low bitrate suits one speaking voice. Stereo music benefits from more.', source: 'https://www.rfc-editor.org/rfc/rfc7845.html',
  },
  flac: {
    name: 'FLAC', about: 'FLAC stores losslessly compressed PCM and is common in CD rips, music archives, and field recordings.',
    quality: 'Lossless compression preserves the PCM samples passed to the encoder.', size: 'Often smaller than WAV. Typically larger than lossy audio.',
    compatibility: 'Many music players, media servers, and audio editors.', features: 'Audio only. Supports comments, pictures, cue sheets, and other metadata blocks.',
    use: 'Store an editing or listening copy with lossless compression.',
    detail: 'Keep the source sample rate and channels where available. Decoding a lossy file cannot restore missing detail.', source: 'https://www.rfc-editor.org/rfc/rfc9639.html',
  },
  mp4: {
    name: 'MP4', about: 'MP4 is a media container commonly produced by phones, cameras, and export presets for web and social video.',
    quality: 'Depends on the codecs. H.264 video with AAC audio is a common combination.', size: 'Determined mainly by track bitrates and running time.',
    compatibility: 'Typical H.264/AAC files play on phones, browsers, TVs, and editing apps.', features: 'Can carry video, audio, captions, and metadata. Track support varies across apps.',
    use: 'Deliver a video in a familiar container for phones, presentations, and playback apps.',
    detail: 'Try Default settings for a compatible copy. Codec availability depends on the browser.', source: containers + '#mpeg-4_mp4',
  },
  mov: {
    name: 'MOV', about: 'MOV is Apple’s QuickTime movie container, common in iPhone footage and editing exports.',
    quality: 'Can carry anything from compressed camera footage to high-bitrate edit masters.', size: 'Varies widely with the video and audio codecs.',
    compatibility: 'QuickTime and many editors. Playback on other devices depends on the internal codecs.', features: 'Can contain multiple media tracks and metadata, including timecode in some workflows.',
    use: 'Keep the QuickTime master for editing or for tracks that a delivery copy may omit.',
    detail: 'Keep the MOV if your editor depends on production metadata.', source: 'https://developer.apple.com/documentation/quicktime-file-format/quicktime_movie_files',
  },
  webm: {
    name: 'WebM', about: 'WebM is a web media container found in browser screen recordings and video posted on websites.',
    quality: 'Typically VP8, VP9, or AV1 video with Vorbis or Opus audio. Can contain audio alone.', size: 'Depends on track bitrates. Audio-only files are often small.',
    compatibility: 'Modern browsers and compatible players. Older devices and editors may need MP4.', features: 'Can store timed media tracks and metadata. Some video codecs support alpha in compatible workflows.',
    use: 'Deliver a clip in a format commonly used for HTML video playback.',
    detail: 'Video support depends on your browser. The Audio workspace writes Opus when exporting a WebM audio file.', source: 'https://www.w3.org/TR/mse-byte-stream-format-webm/',
  },
  mkv: {
    name: 'MKV', about: 'MKV is Matroska video, often used by recording tools and libraries where a file needs several tracks.',
    quality: 'Determined by the codecs in each track. The container itself does not compress the picture.', size: 'Depends on bitrate, duration, and how many tracks are included.',
    compatibility: 'VLC and other Matroska players. Browser and device support depends on the contents.', features: 'Can carry multiple audio and subtitle tracks, chapters, tags, and attachments.',
    use: 'Keep the Matroska original if you need its alternate tracks or attachments.',
    detail: 'Check the audio language and codec before converting a multi-track file.', source: 'https://www.rfc-editor.org/rfc/rfc9559.html',
  },
  pdf: {
    name: 'PDF', about: 'PDF is a fixed-layout document used for forms, signed copies, reports, and scans.',
    quality: 'Preserves a page’s visual layout. Text may be selectable or embedded in an image.', size: 'Scans and embedded images typically use the most space.',
    compatibility: 'Browsers, PDF readers, and printers.', features: 'Can contain searchable text, fonts, links, forms, images, and document metadata.',
    use: 'Share a copy when the layout needs to stay stable between devices.',
    detail: 'Scanned pages need OCR before text can be extracted.', source: documents,
  },
  docx: {
    name: 'Word', about: 'DOCX is a ZIP-based Office Open XML document most often created in Microsoft Word.',
    quality: 'Editable paragraphs can reflow. A page stored as an image preserves its visual appearance.', size: 'Text takes little space. Embedded page images can make the document much larger.',
    compatibility: 'Microsoft Word, LibreOffice, and other DOCX-aware editors.', features: 'Can carry styled text, images, comments, and document properties.',
    use: 'Edit and revise document text in a word processor.',
    detail: 'Choose Editable for text you can revise or Exact look for page images.', source: documents,
  },
  txt: {
    name: 'TXT', about: 'TXT is plain text used for notes, transcripts, logs, and interchange between editors.',
    quality: 'Retains characters and line breaks. Typography and page geometry are absent.', size: 'Small, because it only stores text.',
    compatibility: 'Text editors, search tools, and scripts.', features: 'No native images, animation, styled spans, or document layout metadata.',
    use: 'Move the words into notes, search tools, or a script.',
    detail: 'Review reading order and line breaks when the source uses columns.', source: documents,
  },
  md: {
    name: 'Markdown', about: 'Markdown is plain text with lightweight markup used in documentation and writing tools.',
    quality: 'Can represent headings and other structure without a fixed page layout.', size: 'Usually small. The markers add only a few characters.',
    compatibility: 'Text editors, Markdown renderers, and documentation platforms.', features: 'Can refer to other assets through links. Styling and metadata conventions depend on the Markdown flavor.',
    use: 'Bring extracted text into a documentation workflow where you can refine its structure.',
    detail: 'Review the resulting headings, breaks, and reading order before publishing.', source: 'https://www.rfc-editor.org/rfc/rfc7763.html',
  },
} satisfies Record<string, FormatFact>;

export type FormatId = keyof typeof formatFacts;
