import { readFileSync } from 'node:fs';
import { pageMetadata } from '../../../lib/launch/metadata';
import { browserNotices } from '../../../lib/launch/browser-notices.mjs';
import { SiteHeader } from '../../../components/site-header';
import { Card } from '../../../components/ui/card';

export const metadata = pageMetadata('/about/licenses/', 'Licenses · FileKit', 'Open-source licenses and third-party notices for FileKit.');

const licenses = [
  { name: 'bg0 browser library', license: 'bg0-Apache-2.0.txt', terms: 'Apache-2.0' },
  { name: 'BiRefNet Full, Lite and iOS Lite', license: 'BiRefNet-MIT.txt', terms: 'MIT' },
  { name: 'Transformers.js', license: 'Transformers-Apache-2.0.txt', terms: 'Apache-2.0' },
  { name: 'ONNX Runtime Web', license: 'ONNX-Runtime-MIT.txt', terms: 'MIT' },
];

export default function LicensesPage() {
  const browserPackages = browserNotices(readFileSync('THIRD_PARTY_NOTICES.md', 'utf8'));
  return (
    <>
      <SiteHeader />
      <main className="home licenses page-container">
      <Card className="license-card">
        <h1>Licenses</h1>
        <p>FileKit is available under the MIT license.</p>
        <h2>Background removal</h2>
        <ul>
          {licenses.map(({ name, license, terms }) => (
            <li key={name}><a href={`/licenses/${license}`}>{name} · {terms}</a></li>
          ))}
        </ul>
        <h2>Face detection</h2>
        <ul>
          <li><a href="/licenses/YuNet-MIT.txt">YuNet weights · MIT</a></li>
        </ul>
        <h2>Upscale</h2>
        <ul>
          <li><a href="/licenses/Real-ESRGAN-BSD-3-Clause.txt">Real-ESRGAN General and Anime · BSD-3-Clause</a></li>
          <li><a href="/licenses/ONNX-Runtime-MIT.txt">ONNX Runtime Web · MIT</a></li>
        </ul>
        <h2>Interface font</h2>
        <p><a href="/licenses/Inter-OFL.txt">Inter · SIL Open Font License 1.1</a></p>
        <h2>Interface components and image codecs</h2>
        <ul>
          <li><a href="/licenses/shadcn-MIT.txt">shadcn/ui · MIT</a></li>
          <li><a href="/licenses/Magick-WASM-Apache-2.0.txt">ImageMagick WASM · Apache-2.0</a></li>
          <li><a href="/licenses/Magick-WASM-NOTICE.txt">ImageMagick bundled library notices</a></li>
          <li><a href="/licenses/jSquash-Oxipng-Apache-2.0.txt">jSquash Oxipng · Apache-2.0</a></li>
          <li><a href="/licenses/browser/Image-codec-NOTICE.md">Image codec sources, native dependencies, and replacement instructions</a></li>
        </ul>
        <h2>PDF tools</h2>
        <ul>
          <li><a href="/licenses/pdf/EmbedPDF-Apache-2.0.txt">EmbedPDF 3.4.0 viewer, engine and plugins · Apache-2.0</a></li>
          <li><a href="/licenses/pdf/EmbedPDF-runtime-LICENSE.txt">EmbedPDF Runtime and PDFium · Apache-2.0 and BSD-3-Clause</a></li>
          <li><a href="/licenses/pdf/EmbedPDF-runtime-upstream-NOTICE.txt">EmbedPDF Runtime attribution</a></li>
          <li><a href="/licenses/pdf/EmbedPDF-Noto-Apache-2.0.txt">Noto Hebrew and Arabic fallback fonts · Apache-2.0</a> · <a href="/licenses/pdf/EmbedPDF-Noto-NOTICE.md">Noto attribution</a></li>
          <li><a href="/licenses/pdf/PDF.js-Apache-2.0.txt">PDF.js · Apache-2.0</a></li>
          <li><a href="/licenses/pdf/Tesseract.js-Apache-2.0.txt">Tesseract.js · Apache-2.0</a></li>
          <li><a href="/licenses/pdf/Tesseract-core-Apache-2.0.txt">Tesseract.js-core · Apache-2.0</a> · <a href="/licenses/pdf/ocr/NOTICE.md">Native dependencies</a></li>
          <li><a href="/licenses/pdf/wasm-feature-detect-Apache-2.0.txt">WASM Feature Detect · Apache-2.0</a></li>
          <li><a href="/licenses/pdf/ocr/tessdata_fast-Apache-2.0.txt">Tesseract Fast and orientation data · Apache-2.0</a></li>
          <li><a href="/licenses/pdf/ocr/tessdata_best-Apache-2.0.txt">Tesseract Accurate data · Apache-2.0</a></li>
          <li><a href="/licenses/pdf/docx-MIT.txt">docx · MIT</a></li>
          <li><a href="/licenses/pdf/pdf-lib-MIT.txt">pdf-lib · MIT</a></li>
          <li><a href="/licenses/pdf/pdf-lib-standard-fonts-MIT.txt">pdf-lib standard fonts module · MIT</a></li>
          <li><a href="/licenses/pdf/pdf-lib-upng-MIT.txt">pdf-lib UPNG module · MIT</a></li>
          <li><a href="/licenses/pdf/pdf-lib-fontkit-MIT.txt">pdf-lib fontkit · MIT</a></li>
          <li><a href="/licenses/pdf/xmldom-MIT.txt">xmldom · MIT</a></li>
          {[
            ['Lato', 'lato'], ['Crimson Text', 'crimsontext'], ['IBM Plex Mono', 'ibmplexmono'],
            ['Pacifico', 'pacifico'], ['Great Vibes', 'greatvibes'],
          ].map(([font, file]) => <li key={file}><a href={`/licenses/pdf-fonts/${file}-OFL.txt`}>{font} · SIL Open Font License 1.1</a></li>)}
          <li><a href="/licenses/pdf/QPDF-Apache-2.0.txt">QPDF · Apache-2.0</a></li>
          <li><a href="/licenses/pdf/QPDF-NOTICE.md">QPDF third-party notices</a></li>
          <li><a href="/licenses/pdf/qpdf-wasm-ISC.txt">QPDF WASM wrapper · ISC</a></li>
          <li><a href="/licenses/pdf/PDF.js-CMaps.txt">Adobe CMaps license</a></li>
          <li><a href="/licenses/pdf/PDF.js-Foxit.txt">Foxit fonts license</a></li>
          <li><a href="/licenses/pdf/PDF.js-Liberation.txt">Liberation fonts license</a></li>
          <li><a href="/licenses/pdf/PDF.js-ICC.txt">PDF.js ICC profiles license</a></li>
          {['JBIG2', 'OPENJPEG', 'QCMS', 'QUICKJS'].map(codec => <li key={codec}>
            <a href={`/licenses/pdf/PDF.js-${codec}.txt`}>{codec} license</a> · <a href={`/licenses/pdf/PDF.js-PDFJS_${codec}.txt`}>PDF.js wrapper license</a>
          </li>)}
        </ul>
        <h2>Audio tools</h2>
        <ul>
          <li><a href="/licenses/audio/Mediabunny-MPL-2.0.txt">Mediabunny and AAC and FLAC extensions · MPL-2.0</a></li>
          <li><a href="/licenses/audio/FFmpeg-LGPL-2.1.txt">FFmpeg AAC encoder and audio decoders · LGPL-2.1-or-later</a></li>
          <li><a href="/licenses/audio/libFLAC-BSD-3-Clause.txt">libFLAC · BSD-3-Clause</a></li>
          <li><a href="/licenses/audio/audiojs-MIT.txt">audiojs MP3 encoder · MIT</a></li>
          <li><a href="/licenses/audio/WasmMediaEncoders-MIT.txt">wasm-media-encoders · MIT</a></li>
          <li><a href="/licenses/audio/SWC-helpers-Apache-2.0.txt">SWC helpers · Apache-2.0</a></li>
          <li><a href="/licenses/audio/LAME-LGPL-2.0.txt">LAME MP3 encoder · LGPL-2.0-or-later</a></li>
          <li><a href="/licenses/audio/libopus-wasm-MIT.txt">libopus-wasm · MIT</a></li>
          <li><a href="/licenses/audio/libopus-BSD-3-Clause.txt">libopus · BSD-3-Clause</a></li>
          <li><a href="/licenses/audio/Emscripten-license.txt">Emscripten · MIT or UIUC</a></li>
          <li><a href="/licenses/audio/Emscripten-musl-MIT.txt">musl · MIT and additional notices</a></li>
          <li><a href="/licenses/audio/NOTICE.md">Audio codec sources and build instructions</a></li>
        </ul>
        <h2>Video tools</h2>
        <p>Video encoding and decoding use the browser’s WebCodecs implementation. Video audio uses the same codecs as Audio, and frame and animation exports use the existing image codecs.</p>
        <ul>
          <li><a href="/licenses/audio/Mediabunny-MPL-2.0.txt">Mediabunny demuxing and muxing · MPL-2.0</a></li>
          <li><a href="/licenses/audio/NOTICE.md">Shared audio codecs and build sources</a></li>
        </ul>
        <h2>Browser packages and bundled libraries</h2>
        <ul>
          {browserPackages.map(({ name, terms, license, source }) => (
            <li key={name}><a href={license}>{name} · {terms}</a> · <a href={source}>Source for {name}</a></li>
          ))}
        </ul>
        <p><a href="/licenses/THIRD_PARTY_NOTICES.md">Third-party notices and model attribution</a></p>
        <p><a href="/licenses/ONNX-Runtime-ThirdPartyNotices.txt">ONNX Runtime third-party notices</a></p>
        <p><a href="/licenses/FileKit-MIT.txt">FileKit license</a></p>
      </Card>
      </main>
    </>
  );
}
