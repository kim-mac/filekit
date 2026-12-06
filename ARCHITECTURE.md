# FileKit architecture

FileKit is a privacy-first browser application for image, PDF, audio, and video tools. The image workspace supports intake, conversion, crop, rotation, flips, Resize, background removal, Blur, and Upscale. PDF, Audio, and Video have their own workspaces with the same file management and editing conventions.

## Folder structure

```text
app/                         App Router layouts and routes
  page.tsx                   Home with file intake and category links
  images/page.tsx            Image workspace entry point
  pdf/page.tsx               PDF workspace entry point
  audio/page.tsx             Audio workspace entry point
  video/page.tsx             Video workspace entry point
  tools/                     Tool directory and individual tool pages
  compare/                   Comparison directory and reference pages
  about/, formats/, privacy/  Public reference pages
  share/                     Static Open Graph images
  globals.css                Tailwind CSS and shared styles
components/
  workspace/                 File list, preview, toolbar, history, and export
  ui/                        shadcn/ui primitives and shared form controls
lib/
  launch/                    Catalog, metadata, comparisons, formats, and discovery
  core/                      Tool contracts, category registry, edit history, and job types
  tools/
    image/
      index.ts               Image tool registration
      crop.tsx               Crop, rotate, and flip plugin
      resize.tsx             Pixel and percentage resizing plugin
      remove-background.tsx  AI matte and background settings
  workers/
    image.worker.ts          Worker entry point and Comlink exposure
    image-client.ts          Typed Comlink proxy and worker lifecycle
    image/                   WASM decoding, pixel rendering, encoding, and ZIP
    audio/                   Audio codecs, streaming edit replay, and analysis
    video/                   Video demuxing, packet copy, frame rendering, and muxing
    bg0/                     Dedicated Comlink matte worker and verified asset transport
scripts/build-worker.mjs     Static module worker and lazy codec bundles
test/
  unit/                      Edit stack, registry, and tool apply tests
  golden/                    Golden-file assertions
  fixtures/                  Known and redistributable reference files
  e2e/                       Playwright smoke, workflow, privacy, and performance tests
  screenshots/               Mobile and desktop screenshot baselines
.github/workflows/test.yml    Test suite on every push and pull request
```

Use the Next.js App Router and TypeScript with `output: 'export'`. Cloudflare Pages builds with `npm run build` and serves `out/`. Routes generate static HTML. The interactive workspace runs in a Client Component. Prioritize desktop and laptop with larger previews, side panels, keyboard shortcuts, and the highest-quality models that the device can run. Mobile is supported with touch-friendly controls, accessible progress and errors, light and dark modes, and save-to-device downloads. Mobile may use lighter models, smaller inference inputs, or simpler controls. Show the active model quality and fall back on devices with limited memory or unavailable hardware acceleration.

For background removal, capable desktop hardware uses full BiRefNet through bg0 on WebGPU. Constrained devices and browsers without usable WebGPU use lite, with WASM fallback. The same-origin runtime caches verified model assets. Keep the non-destructive edit history and materialize output from the original decoded raster.

## Workspaces and public pages

- The home page links to Images, PDF, Audio, and Video. The global file intake routes supported files to the matching workspace. Ctrl/⌘+K opens tool search.
- The interface uses local shadcn/ui components, Tailwind v4 tokens, and a green accent in light and dark themes. FileKit serves Inter, icons, and component scripts from the same origin.
- The tool registry generates the catalog used by tool pages, search, Open Graph images, the sitemap, and the LLM reference files. Individual tool pages can open the relevant workspace with the tool selected. Comparison pages, the format reference, and the privacy and license pages are static routes.
- Desktop places Files directly below Canvas and stacks Tools above Export at the side. Mobile orders Canvas, Tools, Files and Export. The empty Canvas opens the file picker and accepts drop or paste. After intake, an Add file card opens the picker and the whole workspace accepts drops. The Files card wraps bounded worker-generated Blob thumbnails in grid and list views. Each ready file can download from its own edit history and export settings without changing the selection.
- The Files strip stores order and optional output base names beside the edit stacks. Preview navigation and ZIP export use the same order. The worker adds the resolved format extension and disambiguates ZIP names before writing entries.
- The preview, comparison layers, and drawing tools share one zoom and pan transform. Fit uses the limiting canvas edge, and 100% uses the current image dimensions while displaying the bounded preview raster. Crop and blur use the transformed frame rectangle to map to normalized image coordinates. Two-finger gestures cancel a single-pointer edit in progress. Compare loads the original framing locally and uses the same transform for both layers.
- A debounced estimate encodes a sample up to 384 px on the long edge in a dedicated worker. The estimate uses encoded bytes directly for images at sample size and scales by pixel count for larger outputs. It uses padded row size for 24-bit BMP and the encoded icon bundle size for ICO. Crop estimates use the drawn bounds and Upscale estimates use the requested dimensions.
- Original details are read in the image worker from local bytes. Only display fields and a location-present flag leave that worker. Download, ZIP, and clipboard export remove private metadata by default. For unchanged JPG, PNG, and WebP, the worker can remove metadata directly from the container, preserve compressed pixels and color profiles, and display the exact output size. Orientation changes and other formats use the encoding path. Keep metadata opts into the full original bytes when no encoding changes are needed.
- Accept JPG, PNG, WebP, AVIF, GIF, and HEIC. Use the first frame of animated input and decode HEIC with `libheif-js`. Read EXIF orientation on decode and apply it once to the preview or export geometry.
- The Crop plugin provides a movable and resizable crop box with Pointer Events for mouse and touch. It offers free crop and 1:1, 4:5, 16:9, and 9:16 presets. Arrow keys move the focused box or resize the focused corner. In Crop, R and Shift+R rotate by 90°, H flips horizontally, and V flips vertically. Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z undo and redo applied edits.
- Export a single file or a ZIP of multiple results. The Export card defaults to Keep original format and shows the decoded format in the selector. HEIC input defaults to JPG. HEIC encoding is excluded because it is patent-encumbered and poorly supported in browsers. JPG, PNG, WebP, AVIF, static GIF, BMP, TIFF and ICO are available as output. ICO fits the image onto transparent squares and writes the selected 16, 32, 48, 64, 128 and 256 px entries into one file.
- A quality slider is available for JPG, WebP and AVIF. JPG and BMP export uses a separate fill color, default white, when the edited raster contains transparency. The preview retains alpha. Remove background owns only the appearance of the edited raster. Edited PNGs use the same-origin Oxipng WASM encoder. A cancellable worker measures their full-resolution export size for regular edits, and AI edits use the preview-based estimate to avoid rerunning inference.
- Maintain per-file processing progress and actionable errors for unsupported, corrupt, canceled, or failed operations. Announce status changes to assistive technology and preserve focus around editing and export controls.

## Tool contract and registry

Each plugin supplies its UI, option defaults and validation, and implementation. The options panel edits draft options. Confirming a tool records a validated command in the file's history. A tool may prepare its options asynchronously with progress and cancellation before committing the command. The worker runs `apply` when it replays that history.

```ts
type Category = 'image' | 'pdf' | 'audio' | 'video';

interface ToolDefinition<Input, Options, Output, Context = undefined> {
  readonly id: string;
  readonly name: string;
  readonly category: Category;
  readonly icon: ComponentType<{ size?: number; 'aria-hidden'?: boolean }>;
  readonly OptionsPanel: ComponentType<{
    value: Options;
    context: Context;
    onChange: (options: Options) => void;
  }>;
  readonly defaultOptions: Options;
  parseOptions(value: unknown): Options;
  apply(input: Input, options: Options): Promise<Output>;
}

interface EditCommand {
  readonly toolId: string;
  readonly options: unknown;
}
```

The category registry lists tools in toolbar order, looks them up by stable ID, and rejects duplicate IDs or a category mismatch. The image registry registers Resize, Crop, Blur, Remove background, and Upscale. Add a tool by creating its plugin module and registering it. Open the options panel using the registry entry and resolve commands through the same registry in the worker. Keep plugin modules safe to import in the worker and load dependencies that need the DOM inside the UI path. Pass commands as plain structured-cloneable data.

Image plugins replay raster and geometry edits. Crop composes source bounds and orientation. Resize uses alpha-aware area resampling to materialize the requested dimensions in the worker. Resize and Upscale each start a new pixel coordinate space for later edits. Per-file format, quality, fill, and icon sizes travel with the export request and stay independent of undo and redo. Remove background stores a compact matte and the background appearance. The matte maps to the EXIF-normalized original, so crop, resize, and background can replay in either order. Blur records the geometry at each region edit. The pipeline materializes the final geometry from one raster after replay. The final export encodes once after replaying all edits, so undo, redo, and repeated export avoid cumulative quality loss.

## Edit history and rendering

```ts
interface EditStack {
  readonly original: File;
  readonly commands: readonly EditCommand[];
  readonly cursor: number;
}
```

Store an immutable original and a separate command history per file. Render the active prefix `commands.slice(0, cursor)`. Undo and redo move the cursor within the history bounds. Applying a new command after undo truncates the redo branch. Store crop bounds as normalized coordinates in the oriented frame at that point in the history. The worker rounds crop edges in full-resolution coordinates, composes the edit history, and projects the result onto the preview base. The preview displays the full-resolution output dimensions.

Cache the selected file’s orientation-normalized frame and an area-averaged preview base with a maximum edge of 2,048 px (at most 4,194,304 canvas pixels). Preview commands render from the base, and format, quality and export fill changes reuse the encoded raster preview. Encode large JPG previews at 95% quality when OffscreenCanvas is available. Evict the cache on selection change. Before validating another file or exporting, release the cached full-size raster and keep the selected preview base. Export materializes full-resolution edits from the original or a retained full-resolution AI stage derived from that original. Resize uses a bounded preview raster for display when the history has no Upscale stage. Resize supports up to 64 MP and 16,380 px per side on desktop, and 16 MP and 8,192 px per side on mobile. Strip source EXIF when re-encoding. Use the relevant `@jsquash` WASM codecs on raw ImageData in the worker. GIF decode uses the Squoosh GIF codec. The same-origin ImageMagick WASM codec (14.77 MiB) loads on first GIF, BMP, TIFF or ICO export. It encodes GIF, BMP, TIFF and the PNG entries stored in ICO. Reserve canvas and OffscreenCanvas for previews. To stay below the iOS Safari canvas limit of approximately 16.7 MP, never send full-resolution images above 16,000,000 pixels through canvas. Use `fflate` for ZIP generation and feed finished files to the archive one at a time.

## Worker setup and privacy

```ts
interface ImageWorkerApi {
  retainPreview(id: string): void;
  renderPreview(request: PreviewRequest, onProgress: ProgressCallback): Promise<PreviewResult>;
  renderComparison(request: ComparisonRequest): Promise<Blob>;
  exportImage(request: ImageRequest, onProgress: ProgressCallback): Promise<ImageExport>;
  exportZip(request: readonly ImageRequest[], onProgress: ProgressCallback): Promise<ZipResult>;
  // The client cancels by terminating the worker and settling the active job.
}
```

Build the image worker as a code-split ES module under `public/workers/` before building or running Next.js. Instantiate it with `new Worker(new URL('/workers/image.worker.js', window.location.origin), { type: 'module' })`. Use Comlink `wrap` in the client, `expose` in the worker, and `proxy` for progress callbacks. Requests include file IDs, original file references, command snapshots, and the preview bounds. Pass File or Blob references through structured clone and transfer ArrayBuffers when ownership can move. Return preview or output blobs without sending decoded full-size pixel buffers to the UI.

Serialize full-resolution work and process batch files one at a time. Prioritize the active preview and discard results from superseded edits. The client cancels active WASM calls by terminating the worker and supersedes previews when the selection changes. Ignore responses belonging to canceled or superseded jobs. Release bitmaps, temporary pixel buffers, callbacks, and object URLs when the job or UI no longer needs them. The 6000 × 4000 fixture accounts for the following worker memory during export.

| Live raster storage for the 6000 × 4000 fixture | Bytes | MiB |
| --- | ---: | ---: |
| One decoded RGBA raster | 96,000,000 | 91.55 |
| Cached 2048 × 1365 preview base | 11,182,080 | 10.66 |
| Non-square transpose scratch, one bit per pixel | 3,000,000 | 2.86 |
| Plain export raster subtotal | 107,182,080 | 102.22 |
| Quarter-turn export raster subtotal | 110,182,080 | 105.08 |

A new full-size transposed raster would use 91.55 MiB. Export composes EXIF with the edits before applying the final orientation in place. JPG, PNG, and WebP crops over one quarter of the source area compact rows in place. Smaller crops allocate a compact raster and release the source before encoding. AVIF crops use a separate tightly packed raster because its codec wrapper reads the entire backing buffer.

Raster subtotals count live buffers owned by FileKit. The browser, compressed blobs, GPU surfaces, and WASM linear memory add to process memory. The Chromium performance test also logs the Linux renderer high-water RSS before intake and after plain and rotated exports. RSS includes earlier work and the browser runtime. Mobile profiles run on the desktop test host.

Bundle scripts, Inter, worker modules, and WASM as same-origin static assets. Cloudflare Pages, Next development and the static preview server serve COOP `same-origin`, COEP `require-corp`, and CORP `same-origin` site-wide. This enables shared WASM memory. The preview server uses Last-Modified because serve omits isolation headers on ETag-based 304 responses and WebKit then blocks the worker module. ONNX uses up to eight threads on desktop and two on mobile when shared memory is available. The bundled AVIF encoder uses its threaded build when supported, including its same-origin pthread module. The bundled JPG, PNG and WebP encoders use their existing single-thread builds. Load each WASM codec on first use from same-origin static assets. Allow same-origin GET requests for bundled JS, WASM, and verified static model assets. Reject any request to an external domain, any request with a body, and any request whose URL contains file names or file data. Keep all file data, names, metadata, previews, and results in the browser. Generate downloads from local blobs. The app has zero uploads, API routes, accounts, or tracking.

## Region blur

The Blur plugin records brush and eraser paths, rectangles, and ellipses as normalized coordinates in the oriented frame at the time of editing. Brush diameter scales with the shorter edge. The worker projects the edit’s geometry onto the preview or export raster and applies its mask through a strided view of the original. Crops, rotations, and flips before a blur define its frame. Later geometry carries the modified pixels along. Undo and redo replay the active command prefix. Background masks keep their source coordinates and the latest background replacement takes effect at its position among the blur commands.

The worker builds a one-bit mask and applies either origin-aligned pixelation or a Gaussian approximation using three separable box filters with running sums. Strength and block size scale with the image. The effect preserves alpha and weights neighboring colors by alpha. Gaussian scratch storage uses two one-byte planes for opaque input and an additional one-byte plane for transparency. A fully selected 6000 × 4000 opaque image needs 48 MB of scratch in addition to the decoded raster and cached preview base. A region mask uses at most 3 MB at that size. Blur has full-resolution export on both desktop and mobile.

Drafts and committed previews share the raster renderer. The image worker returns a transferable, bounded ImageData to the editor while the user draws. Full-resolution export replays those edits against the decoded original through the WASM codec path. Two-finger touch gestures cancel any in-progress stroke and pan or zoom the editor.

The Detect faces button starts a dedicated worker with a preview of the current frame. The worker lazily fetches and verifies the same-origin YuNet weights and uses the shared ONNX Runtime Web WASM assets for inference. It caches the most recent set of normalized boxes for the selected file, committed edit prefix and YuNet checkpoint. The user can adjust or remove those boxes before applying the edit. Export replays the saved regions. [Model provenance and license](THIRD_PARTY_NOTICES.md#face-detection).

## Background removal

A disposable Comlink worker invokes the pinned bg0 library. FileKit decodes the original with its existing codecs, makes a bounded PNG for inference, and releases the original raster ahead of the bg0 session. Capable desktops choose Full on hardware WebGPU. Lite is available on WebGPU or WASM, and iOS uses bg0's dedicated quantized Lite worker. The device remembers Auto, Best quality, or Fast. Best quality and Fast pin the corresponding bg0 tier. iOS runs quantized Lite. Failed Full runs fall back to Lite, and the panel reports the model that produced the matte. A tab marker enables Lite after an interrupted Full run. Canceling tears down the dedicated worker and preserves the current edit history.

The desktop PNG sent to bg0 is capped at 1,600 px on the long edge and uses bg0's quality refinement. Android and iOS use smaller inference inputs and fast refinement. The stored alpha is a bounded grayscale Blob. Preview and export guide its upscale with the source RGB and unmix nearby background colors at partially transparent edges. Transparent, solid, and blurred backgrounds reuse the same source-space matte. The selected file keeps its latest successful matte for the bg0 model policy and preprocessing options. A committed background edit embeds its compact alpha in history for export. Desktop and Android encode the original edited pixel dimensions. For background removal on the original stage, iOS caps the EXIF-normalized source at a 1,280 px long edge before replay. The control panel displays the active tier and the applicable cap.

The Cloudflare build downloads pinned weights as build inputs and publishes only same-origin assets. It splits large model and runtime assets into files below 24 MiB. The browser checks each chunk against SHA-256 before caching or use. The separately launched benchmark requires `FILEKIT_BENCH=1` and stays outside the Next export. [Integration, data sizes, and laptop testing](docs/bg0-integration.md).

The shared model notice reports model bytes and estimates the remaining time from network bytes received. Cached chunks count toward the completed model without affecting the transfer rate. A fully cached model skips the download notice. Processing reports tiles or named steps with elapsed time.

## Upscale

Upscale records a 2× or 4× operation in the edit stack. In the worker, each upscale consumes the full-resolution raster from all earlier geometry and raster edits. The following crop, rotation and blur operations then use the scaled dimensions. Remove background keeps the latest settings and samples its original-space matte through any earlier crop, rotation and upscale. A background edit applied after Upscale uses the scaled dimensions on iOS as well. Convert still encodes only once, after replay. The worker retains the latest post-inference stage for the selected file. Its key includes the raster edit prefix, inference options and checkpoint hashes. Conversion and later raster edits can share it. Export replays the remaining edits on the retained full-resolution result and copies pixels before any operation that would mutate that result. A cache miss replays from the decoded original. The full-resolution cache holds one stage up to 96 MiB on desktop, 32 MiB on mobile or a device reporting at most 4 GiB of RAM, and 16 MiB on a device reporting at most 2 GiB. Beyond that budget the worker retains only the bounded preview. Changing files evicts the working raster and inference caches. Committed mattes and accepted face regions remain part of edit history.

Photo uses Real-ESRGAN General and Graphics uses Real-ESRGAN Anime. Desktop tries hardware WebGPU, then restarts the current inference with WASM if WebGPU fails. Mobile uses smaller WASM tiles and a smaller thread pool. A tile reads its overlap plus the model's full receptive-field halo. The worker feathers RGB across neighbors into the output raster and interpolates alpha independently. The native model runs at 4×. A 2× edit averages 2×2 output samples during compositing and avoids allocating an intermediate 4× raster. Upscale caps the output at 64 MP on desktop and 16 MP on mobile. The per-side limits are 16,380 px and 8,192 px, respectively.

Applying Upscale runs a tentative edit in the image worker with per-tile progress. Cancel terminates that worker and the command remains uncommitted. The model loader uses the shared verified-chunk transport and pins both the expected byte length and SHA-256 in the worker bundle. The static export serves model files as content-addressed chunks below 24 MiB and the browser re-verifies cached chunks. [Model choice and timings](docs/upscale-eval.md)

## PDF workspace

The PDF workspace uses the shared floating navbar, workspace header, file strip, option tips, and progress components. On desktop, the tool rail and the column containing Tool options and Export match the height of the preview. The preview uses the shared bottom-edge resize handle from Images and keeps its own device-local height preference. Fit page follows the available stage dimensions. The desktop rail collapses below 1280 px. On mobile the tools scroll horizontally and the options can open in a bottom sheet. Native scroll regions use the shared ScrollArea. Each document holds stable references to original pages, images, and blank page sizes. The shared edit stack tracks page operations and replays the current history on export. Merge builds a draft from the Files strip order. Dragging a page onto another PDF copies the selected pages to its end. The Merge panel provides a keyboard and touch alternative.

The Comlink worker lazy-loads PDF.js on first intake or preview. PDF.js parses in its own same-origin worker and draws in the Comlink worker. The grid renders visible thumbnails serially, retains a bounded set of 48 thumbnail blobs, and revokes object URLs when thumbnails leave the grid. The worker keeps up to two parsed PDFs within a 48 MiB source budget, with room for one active original above that budget. Fonts, CMaps, ICC profiles, and decoder WASM are packaged with PDF.js and loaded on demand. QPDF WASM unlocks encrypted documents in local memory after PDF.js validates the password. Exports of unlocked documents are unencrypted.

Browsers without worker canvas support still show page numbers and details and can organize and export PDFs. Preview and PDF-to-images use worker canvas. OCR and Word export fall back to PDFium WASM rendering on raw pixels, capped at 16 MP and 8,192 pixels per side.

The export worker returns the original bytes when the PDF and export settings require no rewrite. For modified PDFs, it uses pdf-lib to reuse vector and text content. It retains the primary document catalog when all of its pages remain, remaps internal links and bookmarks when copying pages, and removes unreachable PDF objects after extraction. Rewrites use object streams and apply lossless compression to suitable unfiltered streams. Export preserves primary metadata by default and offers an option to remove PDF Info and XMP metadata. Image inputs use the same EXIF-aware WASM decoders as Images. For PDF to images, PDF.js renders tiles into a pixel buffer and the existing WASM codecs write PNG, JPG, or WebP. Mobile limits each image to 16 MP and 8,192 pixels per side. Desktop preserves the selected DPI up to 64 MP and 16,380 pixels per side, with an error prompting a lower DPI for larger pages. Multi-file exports stream completed files into a ZIP.

The Edit tool lazy-loads EmbedPDF’s React headless plugins and its PDFium engine. Separate virtualized stage lenses supply the continuous page view and the thumbnail rail. The stage handles zoom and maps gestures to an unrotated, crop-relative page coordinate system. The render plugin draws a bounded base picture and visible tiles. The PDFium worker, image encoder worker, WASM, and fonts are static same-origin assets. The viewer opens local bytes and its URL loader rejects requests. Form script validation and document actions are disabled. PDF.js and the Comlink PDF worker serve intake, Organize, image encoding, and PDF assembly.

The working PDF in the editor owns annotations, AcroForm values, and per-object undo and redo. When the user chooses Done editing, the editor rewrites that PDF and the workspace records its Blob as one undoable edit command. Stable FileKit page IDs carry over, and page references point to the rewritten PDF’s page indices with workspace rotations already applied. Organize reorders, rotates, deletes, or copies these references. Reopening Edit uses the latest workspace history prefix. Export saves a separate copy and keeps the editor’s history. Flattening annotations paints their vector appearances in an isolated PDFium document; pdf-lib handles optional form flattening. Original navigation stays in the PDF as the writer reuses the document catalog or remaps destinations during assembly.

Forms reads EmbedPDF's live form model. The editor repairs widget-only fields on open, before building its undo history. XFA-only documents can use Type on form. Signature fields use the local signature controls to write the widget's appearance. Optional field flattening paints the widgets' normal appearance streams in page coordinates and removes the field tree.

Type on form analyzes the current page in the Comlink PDF worker on demand. A separate read-only PDFium session uses the same static WASM to inspect paths and glyph positions, and renders a bounded grayscale preview for scan detection and blank-area checks. Smart spots and placed text boxes use crop-relative page coordinates. Text shrinks to 7 pt before wrapping, and the properties panel can fix the size. Moving, resizing, editing, and deleting a text box update its entry in EmbedPDF annotation history. Export paints the form text appearances into the page. Other annotations can remain editable.

Signatures use the local drawing pad, bundled script fonts, or an image prepared in the Comlink worker with light-paper removal. The worker creates a vector PDF for drawn and typed signatures and for built-in marks. EmbedPDF places those assets as stamp annotations. Users may opt in to storing their signature assets in IndexedDB.

Marked redactions block export and the workspace handoff until they are removed or confirmed. On confirmation, EmbedPDF applies the marks through PDFium, including equivalent areas on copies of the same source page in this document. The editor saves with a full rewrite and hands those bytes to the Comlink PDF worker, which removes metadata and attachments, prunes unreachable objects, and asks QPDF to remove unused resources. Text outside redacted areas stays selectable. Earlier unredacted bytes remain local for workspace history.

Compress measures image use in PDF drawing coordinates, downsamples supported opaque images on raw pixels, and recompresses them with the bundled JPEG WASM codec. It keeps identical image streams once, removes thumbnails and ancillary image metadata, and uses QPDF to discard unreachable objects and write compressed object streams. Optional Fast web view linearizes the output. The worker tries each preset on the same prepared PDF used for export. It measures full runs up to 16 MiB and samples representative image streams in larger PDFs. The session caches the results by document revision and export settings. Export reports the actual size and flags a difference greater than 10% when an estimate is available. The export keeps the exact input to compression if the rewrite would increase its size or save no bytes. Compression preserves page dimensions. Unsupported or ambiguous image streams retain their original encoding. Individual source images above 64 MP on desktop or 16 MP on mobile and low-memory devices also retain their original encoding.

Protect and Unlock use the same lazy, same-origin QPDF WASM runtime. The QPDF Apache-2.0 license and the WASM wrapper's ISC license are published on the licenses page. Protect applies AES-256 and uses a random owner password so compatible readers apply the configured printing, copying, and editing permissions to the open password. History records the encrypted output. Unlock makes its decrypted bytes the active source so later edits and exports start from the actual unlocked document. Password input and worker buffers are cleared after each attempt.

Watermark and Page numbers record vector or image stamps against stable page IDs. The worker draws a draft on the current page for Single page preview and uses the same placement code for export. Metadata reads PDF Info and standard XMP fields. Applying changes updates those fields in the output. Remove all metadata clears Info and embedded PDF metadata packets.

OCR and Convert work from the current page order and materialize workspace edits before examining the text. OCR skips pages with extractable text by default, including text from a previous OCR pass. It renders the remaining pages at up to 300 DPI in the PDF worker and uses a Tesseract pool with two to four engines on desktop and one on mobile. The active recognition raster has a 16 MP and 8,192-pixel edge cap. Tesseract corrects orientation and skew for recognition, then FileKit maps word bounds through the original page viewport and appends PDF text in invisible rendering mode 3 with a Unicode mapping. Reprocessing replaces FileKit's previous layer on the page. The searchable PDF becomes an undoable workspace checkpoint. The editor uses the same text selection, clipboard and search capabilities on that layer as on native text. Canceling terminates the processing worker and its child workers.

The static build stages Apache-2.0 Tesseract models from pinned upstream revisions and verifies SHA-256. English is included in both quality modes, with Accurate as the desktop default and Fast as the mobile default. The runtime loads and verifies only the requested packs and orientation data using same-origin GET requests. It stores verified packs in Cache Storage when available. The browser uses standard SIMD where supported and falls back to scalar WASM. Tesseract.js 7's relaxed SIMD build fails with unquantized Accurate models.

Convert reconstructs reading order and document structure from PDF.js text positions, font metadata, and drawing operations. Plain text and Markdown can preserve page breaks. Word export uses docx for editable text and images, or renders full-page images at up to 300 DPI on desktop and 150 DPI on mobile. Word limits page dimensions to 22 inches. In Exact look mode, optional extracted text follows each full-page image on its own page. Word → PDF is out of scope because in-browser rendering of DOCX does not reliably reproduce its layout.

## Audio workspace

Images and Audio share the workspace header, preview toolbar, Files card, tool layout, and Export card. The preview and tool panels provide category-specific controls. Each entry keeps its original `File` and edit stack. Trim and cut use positions on the current timeline. Audio, Video, and PDF merge snapshot the sources in Files order and add a selected result after the last source. The result has its own history, starting with the merge. Undoing that first operation removes the result, and Redo restores it from its snapshot.

The Files cards summarize the edited result and use the same per-file size estimates as the Export summary. Export ZIP packages the current outputs in Files order. The app downloads completed exports automatically where supported and keeps a Save again link. On iOS, Save to device starts the download from a tap.

A dedicated Comlink module worker inspects local audio and video, replays the edit commands with the Audio tool registry, and streams planar PCM through trims, fades, gain, speed, channel mixing, and resampling. Trim snaps within 5 ms when enabled. Loudness normalization uses BS.1770 K-weighting and gating. The waveform flags sample peaks above full scale. Pitch-preserving speed uses waveform-similarity overlap-add. Merge buffers only the portions needed for the current crossfade. Length-changing operations use full-resolution sample positions.

The worker uses Mediabunny to read the primary audio track from an audio file or an MP4, MOV, WebM, or MKV video. It prefers WebCodecs and loads the software codecs from same-origin assets when needed. Waveform peaks are computed from chunked PCM and drawn on canvas. For playback the worker creates a local WAV preview for short clips and a compact MP3 preview for longer ones. Mobile uses a lower-rate mono preview for recordings over one minute and shows a notice on files over 15 minutes. Export streams the original through the edits and uses the chosen sample rate and channel layout. Finished bytes accumulate as Blob parts for save-to-device and ZIP downloads. The output has no fixed mobile duration cap.

The Export card offers MP3, WAV, AAC in M4A, Opus in Ogg or WebM, and FLAC. Each file keeps its format, bitrate, sample rate, channels, and metadata choice alongside its edit history. The default keeps a matching original audio format when possible and uses WAV for extracted tracks or other input formats. Title, artist, album, and supported cover art are optional on export and stripped by default. Codec versions, licenses, and source links are listed in [Third-party notices](THIRD_PARTY_NOTICES.md).

## Video workspace

Video uses the shared preview, Files, Tools, Export, and history components. Each entry holds its original File and an edit stack. Video plugins replay trims, transforms, compression settings, audio edits, speed changes, and merges into a timeline. Merge snapshots the Files order and the input edit stacks. The first clip sets the frame rate and dimensions for the merged output. Crossfades mix video frames and planar audio on that timeline.

The Comlink worker opens local blobs with Mediabunny. It reads MP4, QuickTime MOV, WebM, and Matroska, and writes MP4 or WebM. Compatible container changes and fast trims copy the encoded video and audio packets. Fast trim aligns cut points to nearby video keyframes. Exact trim decodes and retains presentation timestamps, including variable frame timing. A requested encoder is probed with the selected size and bitrate. FileKit identifies an available fallback codec and container in the export notice.

Video transcodes stream samples into WebCodecs with backpressure. The worker releases each frame after submitting it and holds only active frames during a crossfade. Pixel transforms use raw RGBA. When the browser cannot copy decoded frames as RGBA, the worker can convert through a native bitmap or copy the decoder’s pixel planes. The existing image WASM codecs write GIF, WebP, PNG, and JPEG. The preview may use a 480p rendered copy. Export replays the same timeline at the selected resolution from the original tracks. Encoded bytes accumulate as immutable Blob ranges, and long MP4 exports use fragments. The long-video metric reports renderer memory separately from the worker’s tracked raw raster allocations.

The audio worker modules provide fallback decoding, gain, normalization, and pitch-preserving speed. Video mixes those audio blocks at 48 kHz and writes AAC in MP4 or Opus in WebM. Standalone audio exports use MP3, M4A, or WAV. GPS and other descriptive metadata are removed by default. The retained metadata option supports recognized tags and textual container metadata. The worker loads codec assets from the same origin. See the [third-party notices](THIRD_PARTY_NOTICES.md) and [generated video fixtures](test/fixtures/video/SOURCES.md).

## Offline app and loading recovery

The production static export generates a service worker from an allowlist of its exported pages and assets. It precaches the app shell, worker JavaScript, and the codecs needed for basic offline editing. Category pages also prefetch the core worker modules at low priority. Additional codecs and runtimes enter the cache on first use under their content hashes. OCR and image-model loaders keep their existing verified caches and recheck SHA-256 before using model bytes. File inputs, intermediate results, and downloads stay outside these caches.

The privacy badge shows when the four workspaces are ready offline and which optional assets need a download. The service worker keeps each cached document with the scripts from its build while checking for updates in the background. Reload applies a waiting update. Cached responses retain the server's isolation headers.

Engine startup and asset downloads allow three attempts with backoff. A loading failure gives the user a Retry action in the relevant panel or Files card. A missing content-hashed chunk prompts a reload. The browser console retains technical details for debugging.

## Testing plan

Run `npm ci`, `npx playwright install --with-deps chromium firefox webkit`, and `npm run test:all`. The last command runs Vitest, builds the static export, then serves `out/` locally for Playwright. CI stages the pinned model assets through a keyed dependency cache, sets `FILEKIT_BG_E2E=1`, and runs the same command on every push and pull request.

| Suite | Coverage |
| --- | --- |
| Vitest unit | Edit stack boundaries, redo branch truncation, per-file isolation, registry lookup and validation, and each plugin's `apply()`, including error cases. |
| Golden files | Use reference JPG, PNG, WebP, HEIC, AVIF, and animated GIF inputs plus a 6000 × 4000 image and a transparent PNG in `test/fixtures`. Verify output signatures and MIME types, decodability, dimensions, alpha handling, GIF first frame, EXIF orientation and stripping, and exported ZIP contents. Compare decoded pixels with a tolerance for lossy formats. Load codec WASM from disk in Vitest and exercise browser-specific decode and worker paths in Playwright with the same fixtures. |
| Playwright | Chromium, Firefox, and WebKit on desktop, with iPhone WebKit and Android Chromium touch emulation. Exercise picker, drop, paste, multiple files, output settings, resize presets, crop presets, pointer resizing, rotation, flips, progress, errors, and single and ZIP download. Cover keyboard editing and history on desktop and touch controls on mobile. |
| Privacy | Start network observation before page initialization. Block service workers. Fail on any request to an external domain, any request with a body, or any request whose URL contains fixture filenames or file data. Allow same-origin GET requests for bundled JS, WASM, and verified static model assets. Check downloaded files still succeed. |
| Screenshots | Capture each screen and its key states at mobile and desktop sizes in `test/screenshots`, using stable fixtures, self-hosted Inter, and Playwright screenshot assertions after `document.fonts.ready`. |
| Performance | Run a 6000 × 4000 image through preview and export on desktop and mobile emulation. Assert a responsive workspace, job completion, and full output dimensions after a format change. Log the first preview, live size estimates, rotated preview, and export timing per project. Verify that changing quality reuses the current preview and log its export memory high-water marks. |
| Audio | Generated tone, stereo, spoken, video, and one-hour fixtures cover streaming decode and encode, time and signal accuracy, extraction, metadata, and long recordings. Playwright exercises waveform interaction, playback, edits, downloads, accessibility, and read-only same-origin requests. The desktop Chromium test logs time spent preparing playback, reading and replaying, decoding, and encoding. |
| Video | Generated camera and browser containers cover packet-copy and exact trims, variable-rate timing, output dimensions and codecs, location stripping, animation, and frame extraction. Playwright exercises the editor and records runtime codec support, Chromium encode time and memory, and Linux screenshots for desktop and mobile in both themes. |
