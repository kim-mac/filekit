# FileKit

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="public/brand/dark/icon-64.png">
  <img src="public/brand/light/icon-64.png" alt="FileKit logo" width="64" height="64">
</picture>

Free, open-source file tools that run in your browser. Edit, convert and compress images, PDFs, audio and video. No uploads, no signup, works offline. Upload a file once and use every tool on it, with no re-uploading between tools.

Open, drop, or paste a file on the home page, or use Ctrl/⌘ K to find a tool.

[Open FileKit](https://filekit.xyz/) · [Browse the tools](https://filekit.xyz/tools/) · [See supported formats](https://filekit.xyz/formats/)

![The FileKit Compress PDF page with its editing workspace](test/screenshots/desktop-chromium/compress-pdf-tool.png)

| Workspace | What you can do |
| --- | --- |
| [Images](https://filekit.xyz/images/) | Resize, crop, rotate, blur, remove backgrounds, upscale, and convert images. |
| [PDF](https://filekit.xyz/pdf/) | Organize, merge, split, compress, annotate, fill forms, watermark, protect, and unlock documents. Make scans searchable or export pages, Word, Markdown, and text. |
| [Audio](https://filekit.xyz/audio/) | Trim, cut, merge, fade, normalize volume, change speed and pitch, and convert audio. |
| [Video](https://filekit.xyz/video/) | Trim, crop, rotate, compress, merge, and change speed. Convert video or export audio, still frames, GIF, and animated WebP. |

## Privacy

Files never leave your device. The browser reads the original, renders previews, applies edits in a worker, and saves the result locally. FileKit has no accounts, cookies, analytics beacons, or third-party scripts. The site may download its own code, codecs, and optional models on first use.

To verify, open the browser's Network tab, clear the request list, then open, edit, and export a sample file. Check that the requests are same-origin reads and include no file uploads. Once the needed assets are cached, turn on airplane mode or use the browser's offline setting and repeat the edit and export. [Privacy details](https://filekit.xyz/privacy/)

## Run locally

Use a Node.js version supported by `package.json` and install the locked dependencies.

```sh
npm ci
npm run dev
```

To build and serve the Cloudflare Pages export locally, run `npm run build` and then `npm run preview`.

## Verify local processing

FileKit's Content Security Policy enforces the no-upload design with `connect-src 'self'`, which blocks browser connections to other origins. The static site has no upload endpoint. Open DevTools → Network, reload, and inspect the document's `Content-Security-Policy` response header. Then open, edit, and export a sample file. The network log should show only same-origin asset reads. In the Console, try `fetch('https://example.com/')` without any file data to see the browser block the request.

The export hashes shared inline bootstrap scripts and serves Next.js's route-specific Flight payloads as same-origin scripts. The local static preview uses the same policy. Next.js development permits inline scripts and evaluation for live rendering and hot reload, while keeping `connect-src 'self'`.

See [contributing](CONTRIBUTING.md) for setup and testing, and [security](SECURITY.md) for private reporting.

## Stack and licenses

FileKit uses Next.js static export, React, TypeScript, Tailwind CSS, and Comlink Web Workers. Local processing uses WebAssembly codecs and engines, browser media APIs, and on-device models. Cloudflare Pages serves the static build. FileKit is [MIT-licensed](LICENSE). See [third-party notices](THIRD_PARTY_NOTICES.md) for codecs, models, and other dependencies.

## Contribute

Read [AGENTS.md](AGENTS.md), [ARCHITECTURE.md](ARCHITECTURE.md), and the [UI guidelines](docs/ui-guidelines.md). Work on a branch, install Playwright Chromium with `npx playwright install chromium`, and run `npm run test:quick` plus focused tests for your changes. Open a pull request for the full GitHub Actions browser matrix.

See the [launch guide](docs/launch.md) for domain redirects, Search Console verification, and usage statistics.
