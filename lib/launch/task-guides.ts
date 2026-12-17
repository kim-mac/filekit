import { dataGuides } from './data-guides';
import type { TaskPage } from './catalog';

export type Guide = Pick<TaskPage, 'slug' | 'task' | 'workspace' | 'answer' | 'reasons' | 'steps' | 'faq'> & {
  parent?: string;
  phrase: string;
  detail: string;
  comparison: TaskPage['comparison'];
  guide: NonNullable<TaskPage['guide']>;
};

export const taskGuides: Guide[] = [
  ...dataGuides,
  {
    slug: 'gif-to-mp4', task: 'GIF to MP4 Converter', parent: 'convert-video', phrase: 'convert GIF to MP4',
    workspace: { category: 'video', tool: 'convert', format: 'mp4' },
    detail: 'Save an animated GIF as a smaller, silent H.264 video in your browser.',
    answer: 'Convert GIF to MP4 to share an animation where a video file is required. FileKit keeps the pauses between frames and turns transparent areas white. Your GIF stays on this device.',
    reasons: ['H.264 reuses parts of a scene across frames. In the four-second example below, the MP4 was 71% smaller.', 'Use a video player to pause or seek through a tutorial.'],
    comparison: { columns: ['Animated GIF', 'MP4'], rows: [
      ['Timing', 'Delay per frame', 'Same pauses in one pass'], ['Transparent pixels', 'Show the page behind them', 'White background'],
      ['Playback', 'Can repeat forever', 'Player controls looping'],
    ] },
    steps: ['Drop an animated GIF into the Video workspace.', 'Leave MP4 selected in Convert and check the preview.', 'Choose Export video and save the silent clip.'],
    guide: {
      settings: ['Keep the original resolution for small lettering. H.264 rounds odd dimensions up to the next even pixel.', 'Choose WebM for a site that requests VP9.'],
      troubleshooting: ['For a large GIF, reduce the dimensions or frame count first. The limit is 48 million pixels across all frames, 16 million per frame and 4,000 frames.', 'If your browser cannot encode H.264, try a current desktop browser.'],
    },
    faq: [
      { question: 'Will the MP4 loop like my GIF?', answer: 'The file contains one playthrough without an audio track. Most players and sites can loop short MP4s. Turn on repeat if playback stops.' },
      { question: 'What happens to transparent areas?', answer: 'H.264 MP4 has no alpha channel. FileKit fills transparent areas with white after combining each frame with the previous one.' },
      { question: 'Why do very short frames last longer?', answer: 'Like common browsers, FileKit shows frames with a delay of 0 or 10 milliseconds for 100 milliseconds.' },
    ],
  },
  {
    slug: 'rotate-image', task: 'Rotate Image', parent: 'crop-image', phrase: 'rotate an image',
    workspace: { category: 'image', tool: 'crop' }, detail: 'Turn a sideways photo left or right by 90° or rotate it 180°.',
    answer: 'Rotate an image in quarter turns with the controls in Crop. If the top of your photo points to the right, choose Rotate left once. Leave the crop box around the entire picture to keep every edge.',
    reasons: ['Turn a sideways phone photo upright.', 'Correct an upside-down scan before sending it to a reader.'],
    comparison: { columns: ['Quarter turn', 'Half turn'], rows: [
      ['Angle', '90° left or right', '180°'], ['Controls', 'One click', 'Two clicks in the same direction'],
      ['1200 × 800 photo', '800 × 1200', '1200 × 800'],
    ] },
    steps: ['Open a photo and check which way the top points.', 'Select Rotate left or Rotate right until the picture is upright.', 'Choose Apply crop, then Export image.'],
    guide: {
      settings: ['Keep Rectangle and the Free ratio to use the full frame.', 'Press R to turn right or Shift+R to turn left.'],
      troubleshooting: ['If an edge disappears, check the crop handles before applying.', 'If the saved photo is still sideways, apply the turn before exporting.'],
    },
    faq: [
      { question: 'Can I straighten a tilted horizon by a few degrees?', answer: 'These controls turn the image in 90° steps. They do not offer a custom angle.' },
      { question: 'Will a quarter turn shrink the picture?', answer: 'The width and height trade places. The full frame keeps the same number of pixels.' },
    ],
  },
  {
    slug: 'flip-image', task: 'Flip Image', parent: 'crop-image', phrase: 'flip an image',
    workspace: { category: 'image', tool: 'crop' }, detail: 'Mirror a selfie left to right or reflect a picture vertically.',
    answer: 'Use the image flipper in Crop to mirror a selfie or make a reflection. Flip horizontal swaps left and right. Flip vertical swaps top and bottom.',
    reasons: ['Make lettering on a mirrored shirt readable again.', 'Turn a subject toward the center of a layout.'],
    comparison: { columns: ['Flip horizontal', 'Flip vertical'], rows: [
      ['Left edge', 'Moves to the right', 'Stays on the left'], ['Top edge', 'Stays at the top', 'Moves to the bottom'],
      ['Example', 'Mirror selfie', 'Reflection in water'],
    ] },
    steps: ['Add your image and leave the crop box at full size.', 'Choose Flip horizontal or Flip vertical and inspect the preview.', 'Select Apply crop, then Export image to save the reflection.'],
    guide: {
      settings: ['Use H for a horizontal flip or V for a vertical flip.', 'Keep the Free ratio to preserve the original proportions.'],
      troubleshooting: ['If nothing seems to change, look for an asymmetric detail near a corner.', 'If the picture looks upside down, check whether both flips are active. Repeat one flip to cancel it.'],
    },
    faq: [
      { question: 'Can I flip just one person in a group photo?', answer: 'The flip affects the entire picture. Crop around the person first if you want a separate portrait.' },
      { question: 'Will a mirror image have the same dimensions?', answer: 'Yes. A flip alone leaves both pixel dimensions unchanged.' },
    ],
  },
  {
    slug: 'pixelate-image', task: 'Pixelate Image', parent: 'blur-image', phrase: 'pixelate an image',
    workspace: { category: 'image', tool: 'blur', blurEffect: 'pixelate' }, detail: 'Turn a selected area or a whole photo into a mosaic of color blocks.',
    answer: 'The image pixelator opens Blur with Pixelate selected. Brush over a detail or draw a rectangle around it. Increase Block size for a coarser mosaic.',
    reasons: ['Make a mosaic portrait from a photo.', 'Reduce distracting detail in the background of a screenshot.'],
    comparison: { columns: ['Pixelate', 'Gaussian blur'], rows: [
      ['Texture', 'Square blocks', 'Smooth transitions'], ['Control', 'Block size', 'Strength'],
      ['Useful for', 'A mosaic effect', 'Softening a background'],
    ] },
    steps: ['Open the image and leave Pixelate selected.', 'Brush over a region and adjust Block size.', 'Select Apply blur and then Export image.'],
    guide: {
      settings: ['Choose Rectangle for straight edges around a label.', 'For a full mosaic, turn on Invert selected regions before drawing anything.'],
      troubleshooting: ['If the wrong area changes, check Invert selected regions.', 'If the pattern is too fine at viewing size, increase Block size and check again.'],
    },
    faq: [
      { question: 'Is pixelation safe for confidential information?', answer: 'Details can remain recognizable or be inferred. Remove sensitive content completely before sharing.' },
      { question: 'Can I keep the subject clear?', answer: 'Yes. Mark the subject and turn on Invert selected regions to pixelate everything outside it.' },
    ],
  },
  {
    slug: 'svg-to-png', task: 'SVG to PNG', parent: 'convert-image', phrase: 'turn SVG into PNG',
    workspace: { category: 'image', tool: 'convert', format: 'png' }, detail: 'Save a transparent logo, icon or illustration as a PNG.',
    answer: 'Turn SVG into PNG for an app that accepts bitmap images. Convert keeps clear areas transparent so a logo can sit on a colored slide without a white box.',
    reasons: ['Place a transparent icon in a presentation.', 'Save a diagram with crisp lines for a form that requires PNG.'],
    comparison: { columns: ['SVG', 'PNG'], rows: [
      ['Drawing', 'Shapes and paths', 'Grid of pixels'], ['Enlargement', 'Vector shapes stay sharp', 'Edges may look soft'],
      ['Transparency', 'Supported', 'Preserved'],
    ] },
    steps: ['Drop the SVG into Convert.', 'Keep PNG selected and check the pixel dimensions and clear areas.', 'Choose Export image and place the PNG over your intended background.'],
    guide: {
      settings: ['Set width and height in the source SVG before opening it for a larger rendering.', 'With no explicit size, FileKit uses the viewBox dimensions. With neither, it uses a 1024 × 1024 canvas.'],
      troubleshooting: ['If a linked picture is missing, embed it in the SVG first. External images are not fetched.', 'If lettering looks different, convert the text to paths in your vector editor.'],
    },
    faq: [
      { question: 'Why does my PNG have a white rectangle?', answer: 'A white shape drawn behind the artwork stays white. Remove that shape in the SVG to expose transparent pixels.' },
      { question: 'Can I edit the paths in the PNG?', answer: 'No. Keep the SVG for future edits to the shapes and curves.' },
    ],
  },
  {
    slug: 'svg-to-jpg', task: 'SVG to JPG', parent: 'convert-image', phrase: 'convert SVG to JPG',
    workspace: { category: 'image', tool: 'convert', format: 'jpeg' }, detail: 'Choose a solid background for transparent artwork and set JPG quality.',
    answer: 'Convert SVG to JPG for a form that requires JPEG. Choose a background that contrasts with the artwork so a light logo stays visible.',
    reasons: ['Give a product badge a consistent background across a catalog.', 'Make an illustration fit a JPG-only submission form.'],
    comparison: { columns: ['White fill', 'Custom fill'], rows: [
      ['Best for', 'Dark artwork on a white page', 'Light lettering on a colored banner'],
      ['Clear areas', 'Become white', 'Take the selected color'], ['Soft edges', 'Blend into white', 'Blend into your chosen shade'],
    ] },
    steps: ['Open the SVG with JPG selected.', 'Use Fill transparent areas with to choose the backdrop, then set Quality.', 'Select Export image and inspect the edges in the saved JPG.'],
    guide: {
      settings: ['Start at 85% quality. Raise it if small lettering shows compression marks.', 'Match the fill to the final page color to hide the rectangular edge.'],
      troubleshooting: ['If the fill control is absent, check whether the artwork already covers the canvas.', 'If the logo disappears, choose a darker or lighter background and export again.'],
    },
    faq: [
      { question: 'Can I replace the fill after saving?', answer: 'The fill becomes part of the JPG. Reopen the SVG to make another version with a different color.' },
      { question: 'Will the fill change the colors inside my design?', answer: 'Opaque shapes keep their colors before compression. Translucent shadows and soft edges blend with the fill.' },
    ],
  },
  {
    slug: 'invert-image', task: 'Invert Image', parent: 'adjust-image', phrase: 'invert image colors',
    workspace: { category: 'image', tool: 'adjust', adjustFilter: 'Invert' }, detail: 'Reverse RGB colors and control the negative effect with Strength.',
    answer: 'Invert image colors in Adjust. At full Strength, black becomes white, red becomes cyan and blue becomes yellow. Transparent areas stay clear.',
    reasons: ['Turn dark line art on white paper into light lines on a dark field.', 'Create a color negative for a poster.'],
    comparison: { columns: ['Original', 'Full inversion'], rows: [
      ['Black', 'RGB 0, 0, 0', 'RGB 255, 255, 255'], ['Orange', 'RGB 255, 128, 0', 'RGB 0, 127, 255'],
      ['Opacity', '40%', '40%'],
    ] },
    steps: ['Add a photo or illustration to Adjust.', 'Leave Invert selected and set Strength for the effect you want.', 'Choose Apply adjust, then Export image.'],
    guide: {
      settings: ['Use 100% for the exact opposite of each RGB value.', 'Choose PNG to preserve transparent parts of an icon.'],
      troubleshooting: ['A gray preview at 50% is expected. Each color is halfway between its original value and its opposite.', 'If the result looks unchanged, check that Strength is above zero and apply the filter before exporting.'],
    },
    faq: [
      { question: 'Does Invert change the opacity of a shadow?', answer: 'No. It reverses the color channels and leaves the alpha channel alone.' },
      { question: 'Will this correct a scanned film negative?', answer: 'It reverses the colors, but a color film scan may still need correction for the orange film base.' },
    ],
  },
  {
    slug: 'video-to-mp3', task: 'Video to MP3', parent: 'convert-audio', phrase: 'convert video to MP3',
    workspace: { category: 'audio', tool: 'convert', format: 'mp3' },
    detail: 'Save MP4, MOV, WebM or MKV soundtracks for listening.',
    answer: 'Video to MP3 turns a lecture, performance or interview into a file you can play on an MP3 player. Open an MP4, MOV, WebM or MKV and listen to the preview. Convert has MP3 selected. Choose Export audio to save the soundtrack on your device.',
    reasons: ['Listen to a recorded class with the screen off.', 'Make a copy for a car stereo that only reads MP3 files.'],
    comparison: { columns: ['Video', 'MP3'], rows: [
      ['Playback', 'Picture and sound', 'Sound only'], ['Tracks', 'May include several languages', 'One primary soundtrack'],
      ['Size', 'Includes every video frame', 'Depends on playing time and bitrate'],
    ] },
    steps: ['Drop a video into the audio workspace.', 'Keep MP3 selected in Convert and choose a bitrate.', 'Click Export audio and play the saved MP3.'],
    guide: {
      settings: ['Try 128 kbps for speech. A one-hour talk takes about 58 MB at that rate.', 'Start at 192 kbps for music. Listen to cymbals and quiet passages before choosing a lower rate.'],
      troubleshooting: ['If the waveform is silent, check that the original recording captured microphone or system sound.',
        'If the wrong speaker comes through, check which language is on the primary track.',
        ['For an AAC listening copy, use ', 'convert-audio', 'Convert audio', ' with M4A selected.']],
    },
    faq: [
      { question: 'Can the MP3 be bigger than the video?', answer: 'Yes. A low-bitrate screen recording or a nearly still picture may take fewer bytes per second than your chosen MP3 rate.' },
      { question: 'Can I save just the chorus?', answer: 'Use Trim to keep the section you want, then return to Convert and export the MP3.' },
    ],
  },
  {
    slug: 'extract-audio-from-video', task: 'Audio Extractor', parent: 'convert-audio', phrase: 'extract audio from video',
    workspace: { category: 'audio', tool: 'convert', format: 'm4a' },
    detail: 'Extract audio from video as an M4A file for editing or transcription.',
    answer: 'Audio Extractor saves the primary soundtrack from a video as a separate M4A file. Check the dialogue in the preview before sending a recording to a transcriber or adding a voice-over to another project. FileKit encodes the sound again as AAC and keeps the video on your device.',
    reasons: ['Give a collaborator the narration without sharing the screen recording.', 'Reuse a voice-over while cutting a new sequence of pictures.'],
    comparison: { columns: ['Original track', 'M4A export'], rows: [
      ['Container', 'Part of the video file', 'Standalone audio file'], ['Encoding', 'Depends on the recorder', 'AAC encoded from decoded audio'],
      ['Timing', 'Follows the video timeline', 'Full soundtrack unless you trim it'],
    ] },
    steps: ['Select the clip containing the sound you need.', 'In Convert, leave M4A selected and check the first and last spoken words.', 'Choose Export audio to download the M4A.'],
    guide: {
      settings: ['Keep the source sample rate for audio you plan to put back into a video.', 'Leave the channel count at Source to retain separate left and right microphones in a stereo recording.'],
      troubleshooting: ['If you hear background music over dialogue, check the source mix. Extraction keeps sounds mixed together.',
        'If a video opens without usable sound, try a copy from the recorder with a supported audio codec.',
        ['If your player cannot open M4A, open ', 'convert-audio', 'Convert audio', ' and choose MP3.']],
    },
    faq: [
      { question: 'Does extraction copy the original audio stream?', answer: 'No. Even an AAC source goes through another encode. Keep the video if you need its exact compressed stream.' },
      { question: 'Can I avoid another lossy encode?', answer: 'Choose WAV in Convert for decoded samples you can edit. WAV needs more space and cannot restore detail already lost in the recording.' },
    ],
  },
  {
    slug: 'jpg-to-pdf', task: 'JPG to PDF', parent: 'images-to-pdf', phrase: 'convert JPG to PDF',
    workspace: { category: 'pdf', tool: 'images' }, detail: 'Arrange photos or receipts in one printable document.',
    answer: 'JPG to PDF puts each photo on its own page. Add the receipts from a trip, arrange them in date order and choose a paper size. Apply the image layout and export one PDF on your device.',
    reasons: ['Submit a stack of photographed receipts as one attachment.', 'Print differently sized photos on matching sheets.'],
    comparison: { columns: ['JPG photos', 'PDF packet'], rows: [
      ['Order', 'Depends on folder sorting', 'Fixed page sequence'], ['Paper', 'Individual photo dimensions', 'Fit image, A4 or Letter'],
      ['Sharing', 'One attachment per photo', 'One document'],
    ] },
    steps: ['Select the JPG or JPEG photos together.', 'Arrange the files in reading order and choose a paper size in Images to PDF.', 'Select Apply image layout, review the pages and choose Export PDF.'],
    guide: {
      settings: ['Use Letter or A4 for a packet that will go through a printer.', 'Choose Fit image to let each page follow the shape of its photo.'],
      troubleshooting: ['For clipped edges on paper, add a margin and apply the layout again.', 'If the dates run backwards, reorder the photos before creating the document.',
        ['To correct one sideways receipt, ', 'organize-pdf', 'rotate the PDF page', ' before saving.']],
    },
    faq: [
      { question: 'Can I combine portrait and landscape photos?', answer: 'Yes. Use Auto orientation and check the preview of each page.' },
      { question: 'Will the text in my receipts be searchable?', answer: 'A photo is still an image on the page. Run OCR if you need to search for a merchant or amount.' },
    ],
  },
  {
    slug: 'png-to-pdf', task: 'PNG to PDF', parent: 'images-to-pdf', phrase: 'convert PNG to PDF',
    workspace: { category: 'pdf', tool: 'images' }, detail: 'Turn screenshots and diagrams into PDF pages.',
    answer: 'PNG to PDF turns screenshots, charts and diagrams into a document you can scroll through in order. Use Fit image for a tall capture or a wide diagram. Check small labels in the preview before saving your PDF locally.',
    reasons: ['Show the steps of a software issue in sequence.', 'Keep a wide diagram on a single page without splitting it across sheets.'],
    comparison: { columns: ['PNG', 'PDF'], rows: [
      ['Canvas', 'Pixel dimensions', 'Page dimensions and margins'], ['Reading order', 'Separate captures', 'Numbered pages'],
      ['Text', 'Pixels in the screenshot', 'Still part of the picture'],
    ] },
    steps: ['Add your PNG captures in sequence.', 'In Images to PDF, pick Fit image or a standard sheet and select Apply image layout.', 'Inspect the smallest lettering and click Export PDF.'],
    guide: {
      settings: ['Choose Fit image for screenshots with unusual proportions.', 'For handouts, try landscape orientation on a wide chart and leave room for notes in the margins.'],
      troubleshooting: ['If labels look fuzzy, start with the full screenshot instead of a messaging app thumbnail.',
        'Check light artwork against the page background before printing a transparent PNG.',
        ['To leave a private screenshot out of the final packet, ', 'organize-pdf', 'remove its page', '.']],
    },
    faq: [
      { question: 'Will my diagram turn into vector artwork?', answer: 'No. The PDF holds the raster image. Zooming in far enough will reveal the original pixels.' },
      { question: 'Can I put several screenshots in one PDF?', answer: 'Yes. Add the files together and use New PDF from open images to give each capture its own page.' },
    ],
  },
  {
    slug: 'heic-to-pdf', task: 'HEIC to PDF', parent: 'images-to-pdf', phrase: 'convert HEIC to PDF',
    workspace: { category: 'pdf', tool: 'images' }, detail: 'Save iPhone photos as PDF pages without a separate JPG conversion.',
    answer: 'HEIC to PDF opens a phone photo directly in Images to PDF. Choose the page shape, check the orientation and save a document that a recipient can read in a PDF viewer. The original HEIC stays on your device.',
    reasons: ['Send a photographed form to someone whose computer cannot open HEIC.', 'Skip making an intermediate JPEG for every photo in a set.'],
    comparison: { columns: ['HEIC photo', 'PDF page'], rows: [
      ['Viewer', 'Needs HEIC decoding', 'Opens in a PDF reader'], ['Content', 'Camera image', 'Still picture on a page'],
      ['Layout', 'Camera framing', 'Chosen sheet and margins'],
    ] },
    steps: ['Choose the original HEIC files from your device.', 'Review each photo in Images to PDF, set the orientation and apply the image layout.', 'Choose Export PDF and save the document.'],
    guide: {
      settings: ['Start with Auto orientation for upright phone photos.', 'For a photographed form, use the same paper size as the form and check all four corners.'],
      troubleshooting: ['If the file is unavailable, save the full photo to local storage first.', 'On a phone with limited memory, try fewer photos at a time.',
        ['If you also need an ordinary image attachment, ', 'heic-to-jpg', 'save a JPG copy', ' from the original.']],
    },
    faq: [
      { question: 'Does the reader need an iPhone?', answer: 'No. Send the exported PDF. The reader only needs a PDF viewer.' },
      { question: 'Does the PDF include Live Photo motion?', answer: 'The page shows a still image. Keep the original photo and video if you need motion or sound.' },
    ],
  },
  {
    slug: 'delete-pdf-pages', task: 'Delete Pages from PDF', parent: 'organize-pdf', phrase: 'remove pages from a PDF',
    workspace: { category: 'pdf', tool: 'organize' }, detail: 'Remove pages from PDF files, including blanks and duplicate scans.',
    answer: 'Delete pages from PDF files by selecting unwanted pages in Organize and choosing Delete. Check the pages on either side of each gap, then export a shorter copy. The original document stays on your device.',
    reasons: ['Clear blank backs left by a double-sided scanner.', 'Remove a duplicate sheet without scanning the whole document again.'],
    comparison: { columns: ['Before deletion', 'Saved PDF'], rows: [
      ['Selection', 'Choose pages to discard', 'Only remaining pages appear'], ['Order', 'Original sequence', 'Gaps close automatically'],
      ['Printed numbers', 'Part of the page artwork', 'Numbers on retained sheets stay the same'],
    ] },
    steps: ['Open your PDF and find the unwanted thumbnails.', 'Select the pages to discard and press Delete in Organize.', 'Check the page count and select Export PDF.'],
    guide: {
      settings: ['Use the thumbnail grid to spot blank or repeated pages.', 'Zoom in on faint scans before deciding a sheet is empty.'],
      troubleshooting: ['Use Undo if you delete a page by mistake.', 'Keep at least one page in the document.',
        ['If it is easier to mark the pages you want to keep, ', 'split-pdf', 'extract those pages', ' into a new document.']],
    },
    faq: [
      { question: 'Can I remove the cover only?', answer: 'Select just the first page. After deletion the next sheet becomes the first page of the exported file.' },
      { question: 'Will the file shrink by the same percentage as the page count?', answer: 'Usually the savings vary. A page of text may use very little space, and multiple pages can share the same fonts or pictures.' },
    ],
  },
  {
    slug: 'rotate-pdf', task: 'Rotate PDF', parent: 'organize-pdf', phrase: 'rotate PDF pages',
    workspace: { category: 'pdf', tool: 'organize' }, detail: 'Turn sideways scans and save the corrected orientation.',
    answer: 'Rotate PDF pages in quarter turns and save the new orientation in the exported document. Select a sideways scan in Organize, turn it left or right and check the text at the top. Leave correctly oriented pages alone.',
    reasons: ['Correct a sheet that went through the scanner sideways.', 'Make a landscape insert readable alongside portrait pages.'],
    comparison: { columns: ['Viewer rotation', 'Organize and export'], rows: [
      ['Effect', 'Changes the current view', 'Writes page rotation into a PDF'], ['Scope', 'Depends on the viewer', 'Selected pages'],
      ['Sharing', 'The recipient may need to turn the view', 'The saved copy opens with the correction'],
    ] },
    steps: ['Open the PDF and select the pages facing the wrong way.', 'Choose Rotate left or Rotate right in Organize.', 'Verify the thumbnails and click Export PDF.'],
    guide: {
      settings: ['For an upside-down sheet, turn it twice in the same direction.', 'Group pages that need the same correction and handle other orientations separately.'],
      troubleshooting: ['If the change disappears when reopening, check that you opened the exported copy.', 'A quarter turn cannot straighten a slightly tilted scan.',
        ['To discard an extra sheet while correcting the orientation, ', 'organize-pdf', 'delete the page', ' in Organize.']],
    },
    faq: [
      { question: 'Will rotation move my pages?', answer: 'The page stays in the same position. Only the direction it faces changes.' },
      { question: 'Can I turn a single landscape table?', answer: 'Yes. Select its thumbnail alone and turn it until the column headings read across the top.' },
    ],
  },
  {
    slug: 'extract-pdf-pages', task: 'Extract Pages from PDF', parent: 'split-pdf', phrase: 'extract pages from a PDF',
    workspace: { category: 'pdf', tool: 'split' }, detail: 'Save selected pages or ranges together as a separate PDF.',
    answer: 'Extract pages from PDF documents to share just a chapter, an invoice or a signed sheet. Split / extract opens with Extract selected pages ready. Mark the pages you want to keep and save them together in a separate PDF on your device.',
    reasons: ['Hand out one chapter without distributing the full manual.', 'Collect the signature sheets from a longer agreement.'],
    comparison: { columns: ['Extract selected pages', 'One PDF per page'], rows: [
      ['Selection', 'Only the marked sheets', 'Every sheet'], ['Download', 'One PDF', 'ZIP archive'],
      ['Best for', 'A continuous excerpt', 'Filing each sheet separately'],
    ] },
    steps: ['Open a PDF and select the thumbnail of each page you need.', 'Leave Split method on Extract selected pages.', 'Choose Export split or extract and open the downloaded excerpt.'],
    guide: {
      settings: ['Use the default selection for a few isolated pages.', 'For longer sections, choose Extract ranges into one PDF and enter a list such as 2-4, 7.'],
      troubleshooting: ['Check the thumbnail positions if the printed numbers start after a cover.', 'If you get a ZIP, switch back to an extraction method that makes one document.',
        ['For the opposite selection, ', 'organize-pdf', 'remove unwanted pages', ' and keep the rest.']],
    },
    faq: [
      { question: 'Does extraction remove pages from the source?', answer: 'No. You get a separate download and can return to the complete document to make another excerpt.' },
      { question: 'How do I save only page three?', answer: 'Click the third thumbnail, confirm it is the only selection and export with Extract selected pages.' },
    ],
  },
  {
    slug: 'image-splitter', task: 'Image Splitter', parent: 'instagram-grid-maker', phrase: 'split an image into tiles',
    workspace: { category: 'social', platform: 'instagram', tool: 'split-grid' }, detail: 'Cut one picture into 3, 6 or 9 numbered tiles in a ZIP.',
    answer: 'Image Splitter cuts one picture into three columns and up to three rows. Choose portrait or square tiles, line up your subject with the grid and export a ZIP. The numbers show the posting order for an Instagram profile.',
    reasons: ['Spread a panorama across a single row of posts.', 'Check where a face or a headline crosses a seam before publishing.'],
    comparison: { columns: ['One row', 'Three rows'], rows: [
      ['Layout', '3 × 1', '3 × 3'], ['Files', 'Three tiles', 'Nine tiles'], ['Best fit', 'Wide banner', 'Poster or large portrait'],
    ] },
    steps: ['Add the picture to Split grid.', 'Choose a grid layout and tile size, then inspect the numbered preview.', 'Select Export ZIP and unpack the numbered images.'],
    guide: {
      settings: ['Use Square for equal tile sides or Portrait for 1080 × 1350 px pieces.', 'Choose Fit to keep the full picture in view or Fill to cover the grid.'],
      troubleshooting: ['If a letter crosses a cut, adjust the framing before exporting.', 'For a profile grid, start with tile 1 at the bottom right.',
        ['For a picture people swipe through, use the ', 'instagram-carousel-splitter', 'carousel splitter', ' instead.']],
    },
    faq: [
      { question: 'Can I split an image in half?', answer: 'Split grid always makes three columns. Choose one, two or three rows for three, six or nine pieces.' },
      { question: 'Why is the first piece on the right?', answer: 'New posts appear ahead of earlier posts. Posting in filename order builds the image from the bottom right up to the top left.' },
    ],
  },
  {
    slug: 'jfif-to-jpg', task: 'JFIF to JPG', parent: 'convert-image', phrase: 'convert JFIF to JPG',
    workspace: { category: 'image', tool: 'convert', format: 'jpeg', acceptJfif: true }, detail: 'Re-save a .jfif image with a .jpg filename and adjustable quality.',
    answer: 'JFIF to JPG opens a .jfif picture and saves a fresh JPEG with the .jpg extension. Use it when a form filters out .jfif files or when you want to change the quality. The original stays on your device.',
    reasons: ['Prepare a downloaded picture for a file picker that lists only .jpg files.', 'Remove embedded photo metadata when saving a new copy.'],
    comparison: { columns: ['JFIF input', 'JPG output'], rows: [
      ['Filename', 'Usually ends in .jfif', 'Ends in .jpg'], ['Image data', 'JPEG in a JFIF file', 'Newly encoded JPEG'],
      ['Quality', 'Set by the source', 'Controlled by the Quality slider'],
    ] },
    steps: ['Drop a .jfif file or select it in the image picker.', 'Check that Convert shows JPG and adjust Quality if needed.', 'Choose Export image and look for the .jpg download.'],
    guide: {
      settings: ['Start at 85% for an ordinary photo. Inspect fine edges before lowering it.', 'Keep metadata off to leave camera tags out of the new file.'],
      troubleshooting: ['If the picker hides the file, drag it into the workspace.', 'If decoding fails, check that the download is a complete picture.',
        ['For a file that already ends in .jpeg, use ', 'convert-image', 'Convert image', ' to adjust quality or just rename the extension to .jpg.']],
    },
    faq: [
      { question: 'What does JFIF mean?', answer: 'JPEG File Interchange Format describes a way to store JPEG image data. Some programs save these pictures with a .jfif extension.' },
      { question: 'Does a JPG filename guarantee a smaller picture?', answer: 'No. The detail in the image and the chosen compression quality determine how many bytes the new file needs.' },
    ],
  },
  {
    slug: 'jpeg-to-jpg', task: 'JPEG to JPG', parent: 'convert-image', phrase: 'convert JPEG to JPG',
    workspace: { category: 'image', tool: 'convert', format: 'jpeg' }, detail: 'JPEG and JPG are the same format. Save a .jpg copy and optionally set quality.',
    answer: 'JPEG to JPG re-saves your photo with a .jpg extension. JPEG and JPG are the same image format. If you only need a different filename, rename a copy on your device to preserve every byte. Use Convert when you also want to adjust quality or remove metadata.',
    reasons: ['Make a .jpg copy with a smaller file size for a form.', 'Choose whether camera information travels with the exported photo.'],
    comparison: { columns: ['Rename a copy', 'Export JPG'], rows: [
      ['Pixels', 'Original encoded data', 'Decoded and encoded again'], ['Size', 'Unchanged', 'Varies with quality'],
      ['Metadata', 'All original tags remain', 'Removed by default'],
    ] },
    steps: ['Open your .jpeg photo.', 'Keep JPG selected in Convert and optionally change Quality.', 'Click Export image and check the .jpg copy at full size.'],
    guide: {
      settings: ['Try the default of 85% first. Raise it if you see blocky edges around small details.', 'Always work from the original JPEG when testing a second quality setting.'],
      troubleshooting: ['If the export is larger, the original may already have stronger compression.', 'Saving at maximum quality cannot bring back detail lost in an earlier save.',
        ['For a stricter attachment limit, try the ', 'compress-jpg', 'JPG compressor', '.']],
    },
    faq: [
      { question: 'Is a .jpeg photo higher quality than a .jpg photo?', answer: 'The extension tells you nothing about quality. Both names can refer to identical bytes.' },
      { question: 'Will the dimensions change?', answer: 'A plain format export keeps the displayed dimensions. Applying a crop or resize first changes the output dimensions.' },
    ],
  },
  {
    slug: 'sign-pdf', task: 'Sign PDF', parent: 'edit-pdf', phrase: 'sign a PDF',
    workspace: { category: 'pdf', tool: 'edit', editPreset: 'signature' }, detail: 'Draw, type or place an image of your signature.',
    answer: 'Sign a PDF by drawing your name, typing it in a script font or choosing a signature image. Place the mark on the signature line and export a copy. This PDF signature is a visual mark. It does not use a digital certificate.',
    reasons: ['Return a permission slip without printing and scanning it.', 'Save a frequently used signature in this browser on your device.'],
    comparison: { columns: ['Visual signature', 'Certificate-based digital signature'], rows: [
      ['Appearance', 'A visible mark on the page', 'May include a visible mark'],
      ['Verification', 'No cryptographic proof of identity', 'Uses a certificate and signing key'],
      ['When to use', 'The recipient accepts a visual mark', 'The recipient requires certificate verification'],
    ] },
    steps: ['Open the PDF and find the signature line.', 'In Signature, choose Draw, Type or Choose image. Select Use signature, then click or tap the line.', 'Check the size and position of the mark and select Export PDF.'],
    guide: {
      settings: ['Draw with a finger or stylus for a handwritten mark. Choose Type to try a script font.', 'Use an image with a transparent background to keep the line visible.'],
      troubleshooting: ['If the mark covers nearby text, select it and resize it.', 'Saved signatures stay in this browser profile on this device only. Clearing site data can remove them.'],
    },
    faq: [
      { question: 'Is this a certificate-based digital signature?', answer: 'No. FileKit places a visual signature on the page. If the recipient needs a certificate or a tamper check, use their required signing process.' },
      { question: 'Do I have to save my signature?', answer: 'No. Choose Use signature for a single placement. Avoid Save signature on a shared device.' },
    ],
  },
  {
    slug: 'fill-pdf', task: 'Fill PDF', parent: 'edit-pdf', phrase: 'fill a PDF form',
    workspace: { category: 'pdf', tool: 'edit', editPreset: 'forms' }, detail: 'Use a private PDF form filler for interactive fields and scans.',
    answer: 'Your tax, medical and job forms stay on your device. This PDF form filler opens Forms so you can enter answers in real fields. For a flat or scanned form, choose Type on form and place text on the printed lines.',
    reasons: ['Fill in personal details without sending a copy to a server.', 'Complete a scanned application even if the printed boxes do not respond to a click.'],
    comparison: { columns: ['Fillable form', 'Flat or scanned form'], rows: [
      ['Where to type', 'Inside an existing field', 'On top of the page'],
      ['Choices', 'Select a checkbox or radio button', 'Place a checkmark over a printed box'],
      ['Saved result', 'Field values can remain editable', 'Placed text follows annotation export settings'],
    ] },
    steps: ['Open the form and check the field count in Forms.', 'Select a field to enter an answer, or choose Type on form and tap a blank line.', 'Review each page, select Export PDF and reopen the copy to check your answers.'],
    guide: {
      settings: ['Leave Make fields non-editable off when someone else needs to finish the form.', 'On a scan, zoom in before placing a short answer in a narrow box.'],
      troubleshooting: ['If a printed line does not accept typing, switch to Type on form.', 'For an unsupported XFA form, ask the sender for a standard fillable PDF if they need electronic field values.'],
    },
    faq: [
      { question: 'Can I fill a PDF without creating an account?', answer: 'Yes. Open the file directly and save the completed copy to your device. FileKit does not submit it to the recipient.' },
      { question: 'Does typing on a scan create fillable fields?', answer: 'No. The text sits over the scan. Use a form with real fields if the recipient needs to collect answers automatically.' },
    ],
  },
  {
    slug: 'flatten-pdf', task: 'Flatten PDF', parent: 'edit-pdf', phrase: 'flatten a PDF',
    workspace: { category: 'pdf', tool: 'edit', editPreset: 'flatten' }, detail: 'Fix form answers and annotations in place for sharing or printing.',
    answer: 'Flatten a PDF to make filled answers and supported annotations part of the page. The exported copy shows the marks without live form controls or movable notes. Keep the original if you may need to revise the answers.',
    reasons: ['Send a completed form that the recipient can read without clicking into fields.', 'Prepare a print copy with review marks fixed in position.'],
    comparison: { columns: ['Editable PDF', 'Flattened copy'], rows: [
      ['Form answers', 'Can be changed in fields', 'Appear as page content'],
      ['Annotations', 'Can be selected separately', 'Become part of the page'],
      ['Best for', 'Another round of edits', 'A finished copy for delivery'],
    ] },
    steps: ['Open the completed PDF and review the answers.', 'In Export options, leave Make fields non-editable checked and Keep annotations editable off.', 'Select Export PDF. Reopen the copy and check that the answers are visible and the fields no longer accept input.'],
    guide: {
      settings: ['Finish entering answers before exporting. Empty fields will also lose their controls.', 'Leave Keep annotations editable off to include supported highlights and drawings in the page.'],
      troubleshooting: ['Make fields non-editable appears only when the editor finds form fields.', 'If a value is missing, return to the original, check the field and export again.'],
    },
    faq: [
      { question: 'Can I undo flattening after closing the file?', answer: 'The flattened copy no longer contains the original interactive controls. Save a separate working copy before you export.' },
      { question: 'Does flattening prevent all changes to the PDF?', answer: 'No. A PDF editor can still change page content. Flattening also does not securely remove sensitive information.' },
    ],
  },
  {
    slug: 'add-text-to-pdf', task: 'Add Text to PDF', parent: 'edit-pdf', phrase: 'add text to a PDF',
    workspace: { category: 'pdf', tool: 'edit', editPreset: 'free-text' }, detail: 'Place a name, date or label anywhere on a page.',
    answer: 'Add text to a PDF by clicking the page with Text selected and typing in a new box. Place a date on a scan, label a diagram or add a short note in the margin. The original words stay in place.',
    reasons: ['Label an image or drawing without changing the artwork.', 'Add a reference number in the same document you received.'],
    comparison: { columns: ['New text box', 'Existing page text'], rows: [
      ['Location', 'Choose a spot on the page', 'Already laid out in the source'],
      ['Style', 'Choose the size and color', 'Original styling stays in place'],
      ['Spacing', 'Move the box to fit', 'Paragraphs do not reflow around it'],
    ] },
    steps: ['Open your PDF with Text selected.', 'Click or tap a blank area, type your words and adjust the box to fit.', 'Check the text at reading size and select Export PDF.'],
    guide: {
      settings: ['Use a dark color on light paper and match nearby lettering in size.', 'Choose Keep annotations editable in Export options if you want to move the box again later.'],
      troubleshooting: ['If a label overlaps a line, move the box or reduce the font size.', 'To replace words in a paragraph, edit the source document. Covering words with a box leaves the underlying text intact.'],
    },
    faq: [
      { question: 'Can I add text to a scanned PDF?', answer: 'Yes. You can place a new text box over the image without recognizing the printed words first.' },
      { question: 'Can I change a sentence that is already on the page?', answer: 'The Text tool adds a separate box. It cannot rewrite the original paragraph.' },
    ],
  },
  {
    slug: 'highlight-pdf', task: 'Highlight PDF', parent: 'edit-pdf', phrase: 'highlight PDF text',
    workspace: { category: 'pdf', tool: 'edit', editPreset: 'highlight' }, detail: 'Mark selectable words and passages for review.',
    answer: 'Highlight PDF text by dragging across the words you want to mark. Highlight follows the selected text, so you can call out a deadline or a clause while keeping the words readable underneath.',
    reasons: ['Pick out the dates and amounts in a long agreement.', 'Mark key sentences in a reading assignment for a second pass.'],
    comparison: { columns: ['Text highlight', 'Freehand mark'], rows: [
      ['Target', 'Selectable words', 'Any area of the page'],
      ['Movement', 'Follows the text selection', 'Follows your pointer'],
      ['Best for', 'A sentence or phrase', 'An image or handwritten passage'],
    ] },
    steps: ['Open a PDF containing selectable text.', 'With Highlight active, drag from the first word to the last and release.', 'Review the marked passage and select Export PDF.'],
    guide: {
      settings: ['Mark one short passage at a time in a multi-column article.', 'Turn on Keep annotations editable to let a reviewer select the highlight later.'],
      troubleshooting: ['If the drag selects nothing, the page may be a scan. Use Freehand draw to underline the image instead.', 'If the mark crosses columns, undo it and select shorter runs of text.'],
    },
    faq: [
      { question: 'Will my highlights appear in the downloaded file?', answer: 'Yes. The default export puts the color on the page. You can also keep highlights as editable annotations in Export options.' },
      { question: 'Can a highlight hide confidential words?', answer: 'No. The words remain visible and selectable. Use redaction when information must be removed.' },
    ],
  },
  {
    slug: 'annotate-pdf', task: 'Annotate PDF', parent: 'edit-pdf', phrase: 'annotate a PDF',
    workspace: { category: 'pdf', tool: 'edit', editPreset: 'annotate' }, detail: 'Add handwritten marks, shapes, arrows and text comments.',
    answer: 'Annotate a PDF with a freehand sketch, an arrow pointing to a detail or a text comment in the margin. Mark up diagrams, scanned pages and drafts even when there are no words to select.',
    reasons: ['Circle a measurement on a plan and write the correction nearby.', 'Point to a specific part of a photograph when giving feedback.'],
    comparison: { columns: ['Drawing or shape', 'Text comment'], rows: [
      ['Purpose', 'Show where to look', 'Explain what to change'],
      ['Tool', 'Freehand draw, Rectangle or Arrow', 'Text'],
      ['Placement', 'Around or beside the detail', 'In a clear margin'],
    ] },
    steps: ['Open the PDF and choose Freehand draw from Annotate. On compact screens it starts selected.', 'Draw on the page, choose Shapes for an arrow or use Text to add a comment.', 'Choose whether to keep annotations editable in Export options, then select Export PDF.'],
    guide: {
      settings: ['Use a thin stroke to keep small diagram labels legible.', 'Keep annotations editable for another review round. Leave that option off for a fixed print copy.'],
      troubleshooting: ['Switch to Select to move an object without drawing another stroke.', 'On compact screens, open More to find arrows and other shapes.'],
    },
    faq: [
      { question: 'Can I comment on a scanned diagram?', answer: 'Yes. Draw directly over the image or place a text box beside it. Neither action requires selectable text.' },
      { question: 'Are comments threaded conversations?', answer: 'Comments are visible text boxes on the page. There are no reply threads or notifications.' },
    ],
  },
];
