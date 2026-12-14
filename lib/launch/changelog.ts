type ChangelogEntry = { date: string; changes: readonly string[] };

// Use the merge date for each user-facing change.
export const changelog: readonly ChangelogEntry[] = [
  { date: '2026-12-14', changes: [
    'Added recommended settings, measured exports, and troubleshooting to ten conversion guides, including WebM to MP4 and Opus to MP3.',
  ] },
  { date: '2026-12-13', changes: [
    'Compare up to four videos side by side, stacked, or in a grid. Sync the clips, add labels, and save one MP4 with your choice of audio.',
  ] },
  { date: '2026-12-12', changes: [
    'Hide files to leave them out of merges, batch edits, and ZIP exports. Select a hidden file to show it again.',
    'Compare images in Combine with equal-sized tiles and optional labels in the preview and export.',
  ] },
  { date: '2026-12-11', changes: [
    'Added Social for resizing images for six platforms, splitting Instagram grids and carousels, and styling post screenshots.',
    'Combine images side by side, in a stack, or in a grid, create a favicon ZIP, and crop a photo to a transparent circle.',
    'Added Watermark for images: text or logo, single or tiled, applied to all images at once.',
  ] },
  { date: '2026-12-10', changes: [
    'Added Adjust for images, with brightness, contrast, color, grain, and photo filters.',
    'Added OPUS audio export, including audio extracted from video. OPUS can be saved as OGG at its source bitrate.',
    'The OPUS to OGG guide opens Audio with Keep metadata selected.',
    'Expanded the tool guides with steps, quality notes, FAQs, and related tools.',
    'Added links to popular tools on the home page and in each workspace.',
    'Improved offline updates so FileKit can recover from stale assets and let you finish with open files before reloading.',
  ] },
  { date: '2026-12-09', changes: [
    'Added image Markup with highlights, arrows, and shapes, plus a Dim effect in Blur.',
    'Added editable text layers for labels, captions, and memes.',
    'Made workspace controls easier to reach on short desktop screens and moved Export beside Files in PDF and Video on wider screens.',
  ] },
  { date: '2026-12-08', changes: [
    'Added Image to text to recognize text in screenshots and photos, with options to edit, copy, or save it.',
    'Added Beautify for screenshots, with rounded corners, padding, and solid, gradient, or custom image backgrounds.',
    'Refined the home page and tool directory, added a shortcut for extracting audio from video, and fixed offline tool links.',
  ] },
  { date: '2026-12-07', changes: [
    'Added image compression for JPG and PNG, with adjustable quality or compression settings and a before-and-after size.',
  ] },
  { date: '2026-12-06', changes: [
    'Launched FileKit with browser-based tools for images, PDFs, audio, and video.',
    'Published the tool directory, supported formats and limits, privacy information, and web tool comparisons.',
    'Added tool search, direct links to individual tools, and browser installation for offline use.',
    'Published third-party licenses for bundled codecs, the PDF editor, and background-removal models.',
  ] },
];
