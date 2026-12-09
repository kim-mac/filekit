import { readFileSync } from 'node:fs';
import { LaunchArticle, ReferenceTable } from '../../../components/launch-article';
import { pageMetadata } from '../../../lib/launch/metadata';
import { browserNotices } from '../../../lib/launch/browser-notices.mjs';

export const metadata = pageMetadata('/about/licenses/', 'Licenses · FileKit', 'Open-source licenses and third-party notices for FileKit.');

type LicenseRow = [name: string, terms: string, file: string, extraFile?: string, extraLabel?: string];
const ofl = 'SIL Open Font License 1.1';
const groups: { title: string; note?: string; rows: LicenseRow[] }[] = [
  { title: 'Background removal', rows: [
    ['bg0 browser library', 'Apache-2.0', 'bg0-Apache-2.0.txt'],
    ['BiRefNet Full, Lite and iOS Lite', 'MIT', 'BiRefNet-MIT.txt'],
    ['Transformers.js', 'Apache-2.0', 'Transformers-Apache-2.0.txt'],
    ['ONNX Runtime Web', 'MIT', 'ONNX-Runtime-MIT.txt'],
  ] },
  { title: 'Face detection', rows: [['YuNet weights', 'MIT', 'YuNet-MIT.txt']] },
  { title: 'Upscale', rows: [
    ['Real-ESRGAN General and Anime', 'BSD-3-Clause', 'Real-ESRGAN-BSD-3-Clause.txt'],
    ['ONNX Runtime Web', 'MIT', 'ONNX-Runtime-MIT.txt'],
  ] },
  { title: 'Interface font', rows: [['Inter', ofl, 'Inter-OFL.txt']] },
  { title: 'Image Text fonts', rows: [
    ...[["Inter","inter"],["Roboto","roboto"],["Montserrat","montserrat"],["Poppins","poppins"],["Playfair Display","playfairdisplay"],["Lora","lora"],["Oswald","oswald"],["Anton","anton"],["Bebas Neue","bebasneue"],["Caveat","caveat"],["JetBrains Mono","jetbrainsmono"]].map(([font, file]): LicenseRow => [font, ofl, `image-fonts/${file}-OFL.txt`]),
    ...[["Lato","lato"],["Pacifico","pacifico"],["IBM Plex Mono","ibmplexmono"]].map(([font, file]): LicenseRow => [font, ofl, `pdf-fonts/${file}-OFL.txt`]),
  ] },
  { title: 'Interface components and image codecs', rows: [
    ['shadcn/ui', 'MIT', 'shadcn-MIT.txt'],
    ['ImageMagick WASM', 'Apache-2.0', 'Magick-WASM-Apache-2.0.txt', 'Magick-WASM-NOTICE.txt', 'Bundled library notices'],
    ['jSquash Oxipng', 'Apache-2.0', 'jSquash-Oxipng-Apache-2.0.txt'],
    ['Image codec sources, native dependencies, and replacement instructions', 'Multiple licenses', 'browser/Image-codec-NOTICE.md'],
  ] },
  { title: 'PDF tools', rows: [
    ['EmbedPDF 3.4.0 viewer, engine and plugins', 'Apache-2.0', 'pdf/EmbedPDF-Apache-2.0.txt'],
    ['EmbedPDF Runtime and PDFium', 'Apache-2.0 and BSD-3-Clause', 'pdf/EmbedPDF-runtime-LICENSE.txt',
      'pdf/EmbedPDF-runtime-upstream-NOTICE.txt', 'EmbedPDF Runtime attribution'],
    ['Noto Hebrew and Arabic fallback fonts', 'Apache-2.0', 'pdf/EmbedPDF-Noto-Apache-2.0.txt', 'pdf/EmbedPDF-Noto-NOTICE.md', 'Noto attribution'],
    ['PDF.js', 'Apache-2.0', 'pdf/PDF.js-Apache-2.0.txt'],
    ['Tesseract.js', 'Apache-2.0', 'pdf/Tesseract.js-Apache-2.0.txt'],
    ['Tesseract.js-core', 'Apache-2.0', 'pdf/Tesseract-core-Apache-2.0.txt', 'pdf/ocr/NOTICE.md', 'Native dependencies'],
    ['WASM Feature Detect', 'Apache-2.0', 'pdf/wasm-feature-detect-Apache-2.0.txt'],
    ['Tesseract Fast and orientation data', 'Apache-2.0', 'pdf/ocr/tessdata_fast-Apache-2.0.txt'],
    ['Tesseract Accurate data', 'Apache-2.0', 'pdf/ocr/tessdata_best-Apache-2.0.txt'],
    ['docx', 'MIT', 'pdf/docx-MIT.txt'],
    ['pdf-lib', 'MIT', 'pdf/pdf-lib-MIT.txt'],
    ['pdf-lib standard fonts module', 'MIT', 'pdf/pdf-lib-standard-fonts-MIT.txt'],
    ['pdf-lib UPNG module', 'MIT', 'pdf/pdf-lib-upng-MIT.txt'],
    ['pdf-lib fontkit', 'MIT', 'pdf/pdf-lib-fontkit-MIT.txt'],
    ['xmldom', 'MIT', 'pdf/xmldom-MIT.txt'],
    ...[
      ['Lato', 'lato'], ['Crimson Text', 'crimsontext'], ['IBM Plex Mono', 'ibmplexmono'],
      ['Pacifico', 'pacifico'], ['Great Vibes', 'greatvibes'],
    ].map(([font, file]): LicenseRow => [font, ofl, `pdf-fonts/${file}-OFL.txt`]),
    ['QPDF', 'Apache-2.0', 'pdf/QPDF-Apache-2.0.txt', 'pdf/QPDF-NOTICE.md', 'QPDF third-party notices'],
    ['QPDF WASM wrapper', 'ISC', 'pdf/qpdf-wasm-ISC.txt'],
    ['Adobe CMaps', 'Adobe CMaps license', 'pdf/PDF.js-CMaps.txt'],
    ['Foxit fonts', 'Foxit fonts license', 'pdf/PDF.js-Foxit.txt'],
    ['Liberation fonts', 'Liberation fonts license', 'pdf/PDF.js-Liberation.txt'],
    ['PDF.js ICC profiles', 'ICC profiles license', 'pdf/PDF.js-ICC.txt'],
    ...['JBIG2', 'OPENJPEG', 'QCMS', 'QUICKJS'].map((codec): LicenseRow =>
      [codec, 'Codec and wrapper licenses', `pdf/PDF.js-${codec}.txt`, `pdf/PDF.js-PDFJS_${codec}.txt`, 'PDF.js wrapper license']),
  ] },
  { title: 'Audio tools', rows: [
    ['Mediabunny and AAC and FLAC extensions', 'MPL-2.0', 'audio/Mediabunny-MPL-2.0.txt'],
    ['FFmpeg AAC encoder and audio decoders', 'LGPL-2.1-or-later', 'audio/FFmpeg-LGPL-2.1.txt'],
    ['libFLAC', 'BSD-3-Clause', 'audio/libFLAC-BSD-3-Clause.txt'],
    ['audiojs MP3 encoder', 'MIT', 'audio/audiojs-MIT.txt'],
    ['wasm-media-encoders', 'MIT', 'audio/WasmMediaEncoders-MIT.txt'],
    ['SWC helpers', 'Apache-2.0', 'audio/SWC-helpers-Apache-2.0.txt'],
    ['LAME MP3 encoder', 'LGPL-2.0-or-later', 'audio/LAME-LGPL-2.0.txt'],
    ['libopus-wasm', 'MIT', 'audio/libopus-wasm-MIT.txt'],
    ['libopus', 'BSD-3-Clause', 'audio/libopus-BSD-3-Clause.txt'],
    ['Emscripten', 'MIT or UIUC', 'audio/Emscripten-license.txt'],
    ['musl', 'MIT and additional notices', 'audio/Emscripten-musl-MIT.txt'],
    ['Audio codec sources and build instructions', 'Multiple licenses', 'audio/NOTICE.md'],
  ] },
  { title: 'Video tools',
    note: 'Video encoding and decoding use the browser’s WebCodecs implementation. Video audio uses the same codecs as Audio, and frame and animation exports use the existing image codecs.',
    rows: [
      ['Mediabunny demuxing and muxing', 'MPL-2.0', 'audio/Mediabunny-MPL-2.0.txt'],
      ['Shared audio codecs and build sources', 'Multiple licenses', 'audio/NOTICE.md'],
    ],
  },
];

function LicenseTable({ title, rows }: { title: string; rows: { name: string; terms: string; links: React.ReactNode }[] }) {
  return <ReferenceTable caption={`${title} licenses`}>
    <thead><tr><th scope="col">Package</th><th scope="col">License</th><th scope="col">Links</th></tr></thead>
    <tbody>{rows.map(({ name, terms, links }) => <tr key={name}>
      <th scope="row">{name}</th><td>{terms}</td><td>{links}</td>
    </tr>)}</tbody>
  </ReferenceTable>;
}

export default function LicensesPage() {
  const browserPackages = browserNotices(readFileSync('THIRD_PARTY_NOTICES.md', 'utf8'));
  return <LaunchArticle title="Licenses" intro="FileKit is available under the MIT license.">
    {groups.map(({ title, note, rows }) => <section key={title}>
      <h2>{title}</h2>
      {note && <p>{note}</p>}
      <LicenseTable title={title} rows={rows.map(([name, terms, file, extraFile, extraLabel]) => ({
        name, terms, links: <>
          <a href={`/licenses/${file}`} aria-label={`${name} ${file.endsWith('.md') ? 'notices' : 'license'}`}>
            {file.endsWith('.md') ? 'Notices' : 'License'}
          </a>
          {extraFile && <> · <a href={`/licenses/${extraFile}`}>{extraLabel}</a></>}
        </>,
      }))} />
    </section>)}
    <section>
      <h2>Browser packages and bundled libraries</h2>
      <LicenseTable title="Browser packages and bundled libraries" rows={browserPackages.map(({ name, terms, license, source }) => ({
        name, terms, links: <><a href={license} aria-label={`${name} license`}>License</a> · <a href={source}>Source for {name}</a></>,
      }))} />
    </section>
    <section>
      <h2>Project notices and attribution</h2>
      <ul>
        <li><a href="/licenses/THIRD_PARTY_NOTICES.md">Third-party notices and model attribution</a></li>
        <li><a href="/licenses/ONNX-Runtime-ThirdPartyNotices.txt">ONNX Runtime third-party notices</a></li>
        <li><a href="/licenses/FileKit-MIT.txt">FileKit license</a></li>
      </ul>
    </section>
  </LaunchArticle>;
}
