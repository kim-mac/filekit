# Third-party notices

FileKit's image background removal bundles the bg0 browser library, Transformers.js, and ONNX Runtime Web. FileKit distributes model assets separately as verified same-origin chunks.

| Component | License and attribution |
| --- | --- |
| [@bg0/browser 0.1.2](https://github.com/opencoredev/bg0/tree/a7a3e2b6dae9739a31c3560500c6b777fc25211f/packages/browser) | Apache-2.0, OpenCore and bg0 contributors. The vendored build is adapted for an OffscreenCanvas worker, same-origin verified chunks and FileKit's tier policy. [License](licenses/bg0/bg0-Apache-2.0.txt) |
| [BiRefNet](https://github.com/ZhengPeng7/BiRefNet) | MIT, Copyright (c) 2024 ZhengPeng. Bilateral Reference for High-Resolution Dichotomous Image Segmentation, Peng Zheng et al., CAAI AIR 2024. [License](licenses/bg0/BiRefNet-MIT.txt) |
| [Full BiRefNet 512](https://huggingface.co/naddy24/birefnet-512-webgpu/tree/ca02a86c094927479e2be583abe87f8ea73fcfda) | MIT. Browser export by naddy24, derived from the [ONNX Community export](https://huggingface.co/onnx-community/BiRefNet_512x512-ONNX) and [ZhengPeng7's checkpoint](https://huggingface.co/ZhengPeng7/BiRefNet_512x512). |
| [Lite BiRefNet 512](https://huggingface.co/studioludens/birefnet-lite-512/tree/4a3c40c36c94093cc1e724d9ea428b8fa4b57dc7) | MIT. Browser export by studioludens from [ZhengPeng7/BiRefNet_lite](https://huggingface.co/ZhengPeng7/BiRefNet_lite). |
| [iOS Lite model](https://github.com/opencoredev/bg0/blob/a7a3e2b6dae9739a31c3560500c6b777fc25211f/docs/ios-model.md) | MIT. Quantized BiRefNet-lite derived from ZhengPeng7's checkpoint. The bg0 developers adapted the per-tap GridSample export by CoderViking. The [upstream manifest](https://github.com/opencoredev/bg0/blob/a7a3e2b6dae9739a31c3560500c6b777fc25211f/packages/browser/vendor/ios/manifest.json) records the exact weights and runtime. |
| [Transformers.js 4.3.0](https://github.com/huggingface/transformers.js) | Apache-2.0, Hugging Face and contributors. FileKit carries bg0's Web build patch to allow a fallback after failed session creation or inference. [License](licenses/bg0/Transformers-Apache-2.0.txt) |
| [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) | MIT, Microsoft Corporation. [License](licenses/bg0/ONNX-Runtime-MIT.txt), [third-party notices](licenses/bg0/ONNX-Runtime-ThirdPartyNotices.txt) |

FileKit passes PNG to bg0 after normalizing the source with FileKit's existing codecs. bg0's separate HEIC decoder is outside the vendored distribution. The development-only benchmark has its own [fixture attributions](test/fixtures/bg/SOURCES.md) and [checkpoint provenance](docs/bg-removal-eval.md).

## Face detection

| Component | License and attribution |
| --- | --- |
| [YuNet ONNX weights](https://github.com/ShiqiYu/libfacedetection.train/blob/a61a428929148171b488f024b5d6774f93cdbc13/tasks/task1/onnx/yunet.onnx) | MIT, Shiqi Yu and upstream contributors. [Original license](https://github.com/ShiqiYu/libfacedetection.train/blob/a61a428929148171b488f024b5d6774f93cdbc13/LICENSE), [distributed copy](/licenses/YuNet-MIT.txt). |

FileKit distributes the 344,799-byte checkpoint without changes. The worker verifies SHA-256 `be449cd884ae1bc17e089b78e132e80df959b88452f32c487c6fb0a8c8e27f14` and runs inference using the bundled ONNX Runtime Web WASM runtime. FileKit’s anchor decoding follows the author’s [model configuration](https://github.com/ShiqiYu/libfacedetection.train/blob/a61a428929148171b488f024b5d6774f93cdbc13/tasks/task1/config.py) and [detector](https://github.com/ShiqiYu/libfacedetection.train/blob/a61a428929148171b488f024b5d6774f93cdbc13/tasks/task1/detect.py). The face detection test uses [Didi Medina’s CC0 portrait](test/fixtures/bg/SOURCES.md).

## Image upscaling

| Component | License and attribution |
| --- | --- |
| [Real-ESRGAN](https://github.com/xinntao/Real-ESRGAN/tree/a4abfb2979a7bbff3f69f58f58ae324608821e27) | BSD-3-Clause, Copyright (c) 2021, Xintao Wang. FileKit distributes dynamic ONNX exports of the authors’ `realesr-general-x4v3` and `realesr-animevideov3` checkpoints. [License](licenses/upscale/Real-ESRGAN-BSD-3-Clause.txt) |
| ONNX Runtime Web | MIT, Microsoft Corporation. Upscale shares the runtime and its notices listed above. |

[Evaluation inputs, model provenance, and comparison sheets](docs/upscale-eval.md)

## PDF workspace

| Component | License and attribution |
| --- | --- |
| [EmbedPDF 3.4.0](https://github.com/embedpdf/embed-pdf-viewer) | Apache-2.0, Copyright 2026 CloudPDF LTD. Applies to the `@embedpdf/react`, `@embedpdf/engine`, `@embedpdf/engine-runtime-wasm32`, and resolved `@embedpdf/core*`, `@embedpdf/engine*`, `@embedpdf/plugin-*`, and `@embedpdf/web` packages. Exact package versions and integrity hashes are recorded in `package-lock.json`. [Distributed license](/licenses/pdf/EmbedPDF-Apache-2.0.txt). |
| [EmbedPDF Runtime and PDFium](https://github.com/embedpdf/runtime) | CloudPDF Runtime additions are Apache-2.0. PDFium-derived parts retain the PDFium Authors’ BSD-3-Clause terms. FileKit serves the pinned runtime package’s worker and WASM files from its own origin. [Runtime and PDFium licenses](licenses/pdf/EmbedPDF-runtime-LICENSE.txt), [upstream notice](licenses/pdf/EmbedPDF-runtime-upstream-NOTICE.txt), [distribution notice](/licenses/pdf/EmbedPDF-runtime-NOTICE.md). |
| [@embedpdf/default-fallback-fonts 1.0.1](https://www.npmjs.com/package/@embedpdf/default-fallback-fonts) | Apache-2.0. Noto Sans Hebrew © 2012 Google Inc. and Noto Naskh Arabic © 2014 Google Inc. [Font license](/licenses/pdf/EmbedPDF-Noto-Apache-2.0.txt), [notice](/licenses/pdf/EmbedPDF-Noto-NOTICE.md). |
| [PDF.js 6.5.438](https://github.com/mozilla/pdf.js) | Apache-2.0, Mozilla and PDF.js contributors. The [CMaps](/licenses/pdf/PDF.js-CMaps.txt), [Foxit](/licenses/pdf/PDF.js-Foxit.txt) and [Liberation](/licenses/pdf/PDF.js-Liberation.txt) fonts, [color profiles](/licenses/pdf/PDF.js-ICC.txt), [JBIG2](/licenses/pdf/PDF.js-JBIG2.txt), [OpenJPEG](/licenses/pdf/PDF.js-OPENJPEG.txt), [qcms](/licenses/pdf/PDF.js-QCMS.txt), and [QuickJS](/licenses/pdf/PDF.js-QUICKJS.txt) ship with their upstream terms and PDF.js wrapper licenses. |
| [Tesseract.js 7.0.0](https://github.com/naptha/tesseract.js/tree/v7.0.0), [Tesseract.js-core 7.0.0](https://github.com/naptha/tesseract.js-core/tree/v7.0.0) | Apache-2.0. The browser worker distribution is patched to initialize verified in-memory language packs by their language codes. Core WASM includes Tesseract and [upstream native libraries](licenses/pdf/ocr/NOTICE.md). |
| [tessdata_fast](https://github.com/tesseract-ocr/tessdata_fast/tree/87416418657359cb625c412a48b6e1d6d41c29bd), [tessdata_best](https://github.com/tesseract-ocr/tessdata_best/tree/e12c65a915945e4c28e237a9b52bc4a8f39a0cec) | Apache-2.0. [Fast models and orientation data](licenses/pdf/ocr/tessdata_fast-Apache-2.0.txt) and [Accurate models](licenses/pdf/ocr/tessdata_best-Apache-2.0.txt). See [pinned model checksums](scripts/ocr-models.json). |
| [docx 9.16.2](https://github.com/dolanmiu/docx) | MIT, Copyright (c) 2016 Dolan. |
| [WASM Feature Detect 1.10.1](https://github.com/GoogleChromeLabs/wasm-feature-detect) | Apache-2.0. Selects the supported Tesseract.js-core build. |
| [pdf-lib 1.17.1](https://github.com/Hopding/pdf-lib) | MIT, Copyright (c) 2019 Andrew Dillon. Its standard-fonts and UPNG modules also ship under the MIT license. |
| [QPDF 12.2.0](https://github.com/qpdf/qpdf/tree/v12.2.0) | Apache-2.0, Jay Berkenbilt and contributors. [License](licenses/pdf/QPDF-Apache-2.0.txt) and [third-party notices](licenses/pdf/QPDF-NOTICE.md). |
| [@neslinesli93/qpdf-wasm 0.3.1](https://github.com/neslinesli93/qpdf-wasm) | ISC, Copyright (c) 2026 Tommaso Pifferi. This wrapper loads QPDF on first encrypted input. |

The deployed [licenses page](/about/licenses/) links to the complete license texts. See [PDF fixture provenance](test/fixtures/pdf/SOURCES.md).

The PDF editor serves [Lato](https://github.com/google/fonts/tree/5026800714d07231937d92eb4cceabf06e05d74e/ofl/lato), [Crimson Text](https://github.com/google/fonts/tree/5026800714d07231937d92eb4cceabf06e05d74e/ofl/crimsontext), [IBM Plex Mono](https://github.com/google/fonts/tree/5026800714d07231937d92eb4cceabf06e05d74e/ofl/ibmplexmono), [Pacifico](https://github.com/google/fonts/tree/5026800714d07231937d92eb4cceabf06e05d74e/ofl/pacifico), and [Great Vibes](https://github.com/google/fonts/tree/5026800714d07231937d92eb4cceabf06e05d74e/ofl/greatvibes) from the same origin. The original TrueType files and [their SIL Open Font License 1.1 notices](licenses/pdf-fonts) are bundled. [@pdf-lib/fontkit 1.1.1](https://github.com/Hopding/fontkit) provides font embedding and subsetting. [MIT license](licenses/pdf/Fontkit-MIT.txt)

## Audio workspace

| Component | License and attribution |
| --- | --- |
| Mediabunny 1.66.5 and the AAC and FLAC extensions | [MPL-2.0](licenses/audio/Mediabunny-MPL-2.0.txt), Vanilagy and contributors. [Exact source](https://github.com/Vanilagy/mediabunny/tree/52ca0157194bad6ae3f2a4238cf7cffaa7b8449a). |
| FFmpeg AAC encoder and audio decoder WASM | [LGPL-2.1-or-later](licenses/audio/FFmpeg-LGPL-2.1.txt), FFmpeg contributors. The decoders and the AAC encoder are separate audio-only builds. [Source and exact build configuration](licenses/audio/NOTICE.md). |
| libFLAC | [BSD-3-Clause](licenses/audio/libFLAC-BSD-3-Clause.txt), Xiph.Org Foundation and contributors. [Exact source](https://github.com/xiph/flac/tree/3f1ecff843dd1b8c07fbb5f59425a4ec71fe4f6c). |
| audiojs MP3 encoder 2.0.1 and wasm-media-encoders 0.7.0 | [audiojs MIT](licenses/audio/audiojs-MIT.txt), [wasm-media-encoders MIT](licenses/audio/WasmMediaEncoders-MIT.txt), [SWC helpers Apache-2.0](licenses/audio/SWC-helpers-Apache-2.0.txt). FileKit adapts the MP3 loader to instantiate embedded WASM from bytes. [Sources](licenses/audio/NOTICE.md). |
| LAME MP3 encoder | [LGPL-2.0-or-later](licenses/audio/LAME-LGPL-2.0.txt), the LAME project. [Attribution](licenses/audio/LAME-attribution.txt), [project](https://lame.sourceforge.io/), [exact source](https://github.com/arseneyr/lame/tree/98db548e8e851defbba3184125ce10725355c332). |
| libopus-wasm 0.4.1 and libopus 1.6.1 | [libopus-wasm MIT](licenses/audio/libopus-wasm-MIT.txt), OpenClaw contributors. [libopus BSD-3-Clause](licenses/audio/libopus-BSD-3-Clause.txt), Xiph.Org, Skype Limited and contributors. [Sources](licenses/audio/NOTICE.md). |
| Emscripten runtime and musl | [Emscripten MIT or UIUC](licenses/audio/Emscripten-license.txt), [musl MIT and additional notices](licenses/audio/Emscripten-musl-MIT.txt). |

FileKit serves the codec bundles from its own origin. The waveform uses FileKit's canvas renderer. See the [full source and license notice](licenses/audio/NOTICE.md) and [audio fixture provenance](test/fixtures/audio/SOURCES.md).

## Video

Video demuxing and muxing use the same Mediabunny 1.66.5 release under [MPL-2.0](licenses/audio/Mediabunny-MPL-2.0.txt). Video encoding and decoding come from the device’s WebCodecs implementation. FileKit ships no x264, x265, or other GPL video encoder. The video worker reuses the audio-only codecs listed above and the PNG, JPEG, GIF, and WebP image codecs listed in this document. The [video fixture recipe](test/fixtures/video/SOURCES.md) uses FFmpeg on the developer machine. The fixture encoder is outside the application build.

## Image Text fonts

The Text tool serves the original font files from the FileKit origin and renders the font-picker samples from their outlines. It uses Fontkit and ImageMagick WASM under the licenses listed below.

| Font | Terms | Distributed license |
| --- | --- | --- |
| [Inter](https://github.com/google/fonts/tree/1179807583d55291a13604e30b6affd988d08bb4/ofl/inter) | OFL-1.1 | [License](/licenses/image-fonts/inter-OFL.txt) |
| [Roboto](https://github.com/google/fonts/tree/1179807583d55291a13604e30b6affd988d08bb4/ofl/roboto) | OFL-1.1 | [License](/licenses/image-fonts/roboto-OFL.txt) |
| [Montserrat](https://github.com/google/fonts/tree/1179807583d55291a13604e30b6affd988d08bb4/ofl/montserrat) | OFL-1.1 | [License](/licenses/image-fonts/montserrat-OFL.txt) |
| [Poppins](https://github.com/google/fonts/tree/1179807583d55291a13604e30b6affd988d08bb4/ofl/poppins) | OFL-1.1 | [License](/licenses/image-fonts/poppins-OFL.txt) |
| [Playfair Display](https://github.com/google/fonts/tree/1179807583d55291a13604e30b6affd988d08bb4/ofl/playfairdisplay) | OFL-1.1 | [License](/licenses/image-fonts/playfairdisplay-OFL.txt) |
| [Lora](https://github.com/google/fonts/tree/1179807583d55291a13604e30b6affd988d08bb4/ofl/lora) | OFL-1.1 | [License](/licenses/image-fonts/lora-OFL.txt) |
| [Oswald](https://github.com/google/fonts/tree/1179807583d55291a13604e30b6affd988d08bb4/ofl/oswald) | OFL-1.1 | [License](/licenses/image-fonts/oswald-OFL.txt) |
| [Anton](https://github.com/google/fonts/tree/1179807583d55291a13604e30b6affd988d08bb4/ofl/anton) | OFL-1.1 | [License](/licenses/image-fonts/anton-OFL.txt) |
| [Bebas Neue](https://github.com/google/fonts/tree/1179807583d55291a13604e30b6affd988d08bb4/ofl/bebasneue) | OFL-1.1 | [License](/licenses/image-fonts/bebasneue-OFL.txt) |
| [Caveat](https://github.com/google/fonts/tree/1179807583d55291a13604e30b6affd988d08bb4/ofl/caveat) | OFL-1.1 | [License](/licenses/image-fonts/caveat-OFL.txt) |
| [JetBrains Mono](https://github.com/google/fonts/tree/1179807583d55291a13604e30b6affd988d08bb4/ofl/jetbrainsmono) | OFL-1.1 | [License](/licenses/image-fonts/jetbrainsmono-OFL.txt) |
| Lato (shared with PDF) | OFL-1.1 | [License](/licenses/pdf-fonts/lato-OFL.txt) |
| Pacifico (shared with PDF) | OFL-1.1 | [License](/licenses/pdf-fonts/pacifico-OFL.txt) |
| IBM Plex Mono (shared with PDF) | OFL-1.1 | [License](/licenses/pdf-fonts/ibmplexmono-OFL.txt) |

## Interface font

[Inter 4.1](https://github.com/rsms/inter/tree/e3a3d4c57d5ecc01453a575621882a384c1995a3) is copyright The Inter Project Authors and distributed under the SIL Open Font License 1.1. FileKit serves the authors’ variable WOFF2 from its own origin. [License](licenses/inter/Inter-OFL.txt)

## Interface components and image export

| Component | License and attribution |
| --- | --- |
| [shadcn/ui](https://github.com/shadcn-ui/ui/tree/main/apps/v4/registry/new-york-v4/ui) | MIT, Copyright (c) 2023 shadcn. Tailwind v4 components are copied into the application and adapted for FileKit. [License](licenses/shadcn/MIT.txt) |
| [ImageMagick WASM 0.0.46](https://github.com/dlemstra/magick-wasm) | Apache-2.0, Dirk Lemstra and contributors. The worker uses the 32-bit WASM distribution. [License](licenses/magick-wasm/LICENSE) · [Bundled libraries and notices](licenses/magick-wasm/NOTICE) |
| [jSquash Oxipng 2.3.0](https://github.com/jamsinclair/jSquash/tree/main/packages/oxipng) | Apache-2.0, Google and jSquash contributors. The worker uses the single-threaded WASM distribution to encode optimized PNGs. [Distributed license](/licenses/jSquash-Oxipng-Apache-2.0.txt). |

## Browser package inventory

Package names match the client and worker build reports. The table also includes CSS processed by PostCSS, dependencies prebundled by Next.js, and wrappers for copied static assets. The package lock pins the npm releases and integrity hashes.

| Package | License | Terms and source |
| --- | --- | --- |
| `@audio/encode-mp3` | MIT | [License](/licenses/audio/audiojs-MIT.txt) · [Source](https://www.npmjs.com/package/@audio/encode-mp3/v/2.0.1) |
| `@bg0/browser` | Apache-2.0 | [License](/licenses/bg0-Apache-2.0.txt) · [Source](https://www.npmjs.com/package/@bg0/browser/v/0.1.2) |
| `@discourse/gif` | Apache-2.0 | [License](/licenses/browser/jSquash-Apache-2.0.txt) · [Source](https://www.npmjs.com/package/@discourse/gif/v/1.0.0) |
| `@embedpdf/core-acrojs` | Apache-2.0 | [License](/licenses/pdf/EmbedPDF-Apache-2.0.txt) · [Source](https://www.npmjs.com/package/@embedpdf/core-acrojs/v/3.4.0) |
| `@embedpdf/core-annotation` | Apache-2.0 | [License](/licenses/pdf/EmbedPDF-Apache-2.0.txt) · [Source](https://www.npmjs.com/package/@embedpdf/core-annotation/v/3.4.0) |
| `@embedpdf/core-fonts` | Apache-2.0 | [License](/licenses/pdf/EmbedPDF-Apache-2.0.txt) · [Source](https://www.npmjs.com/package/@embedpdf/core-fonts/v/3.4.0) |
| `@embedpdf/core-form` | Apache-2.0 | [License](/licenses/pdf/EmbedPDF-Apache-2.0.txt) · [Source](https://www.npmjs.com/package/@embedpdf/core-form/v/3.4.0) |
| `@embedpdf/core-geometry` | Apache-2.0 | [License](/licenses/pdf/EmbedPDF-Apache-2.0.txt) · [Source](https://www.npmjs.com/package/@embedpdf/core-geometry/v/3.4.0) |
| `@embedpdf/core-stage` | Apache-2.0 | [License](/licenses/pdf/EmbedPDF-Apache-2.0.txt) · [Source](https://www.npmjs.com/package/@embedpdf/core-stage/v/3.4.0) |
| `@embedpdf/core-text` | Apache-2.0 | [License](/licenses/pdf/EmbedPDF-Apache-2.0.txt) · [Source](https://www.npmjs.com/package/@embedpdf/core-text/v/3.4.0) |
| `@embedpdf/core` | Apache-2.0 | [License](/licenses/pdf/EmbedPDF-Apache-2.0.txt) · [Source](https://www.npmjs.com/package/@embedpdf/core/v/3.4.0) |
| `@embedpdf/default-fallback-fonts` | Apache-2.0 | [License](/licenses/pdf/EmbedPDF-Noto-Apache-2.0.txt) · [Source](https://www.npmjs.com/package/@embedpdf/default-fallback-fonts/v/1.0.1) |
| `@embedpdf/engine-core` | Apache-2.0 | [License](/licenses/pdf/EmbedPDF-Apache-2.0.txt) · [Source](https://www.npmjs.com/package/@embedpdf/engine-core/v/3.4.0) |
| `@embedpdf/engine-runtime-wasm32` | Apache-2.0 | [License](/licenses/pdf/EmbedPDF-runtime-LICENSE.txt) · [Source](https://www.npmjs.com/package/@embedpdf/engine-runtime-wasm32/v/3.4.0) |
| `@embedpdf/engine-runtime` | Apache-2.0 | [License](/licenses/pdf/EmbedPDF-runtime-LICENSE.txt) · [Source](https://www.npmjs.com/package/@embedpdf/engine-runtime/v/3.4.0) |
| `@embedpdf/engine` | Apache-2.0 | [License](/licenses/pdf/EmbedPDF-Apache-2.0.txt) · [Source](https://www.npmjs.com/package/@embedpdf/engine/v/3.4.0) |
| `@embedpdf/plugin-actions` | Apache-2.0 | [License](/licenses/pdf/EmbedPDF-Apache-2.0.txt) · [Source](https://www.npmjs.com/package/@embedpdf/plugin-actions/v/3.4.0) |
| `@embedpdf/plugin-annotation` | Apache-2.0 | [License](/licenses/pdf/EmbedPDF-Apache-2.0.txt) · [Source](https://www.npmjs.com/package/@embedpdf/plugin-annotation/v/3.4.0) |
| `@embedpdf/plugin-fonts` | Apache-2.0 | [License](/licenses/pdf/EmbedPDF-Apache-2.0.txt) · [Source](https://www.npmjs.com/package/@embedpdf/plugin-fonts/v/3.4.0) |
| `@embedpdf/plugin-form` | Apache-2.0 | [License](/licenses/pdf/EmbedPDF-Apache-2.0.txt) · [Source](https://www.npmjs.com/package/@embedpdf/plugin-form/v/3.4.0) |
| `@embedpdf/plugin-history` | Apache-2.0 | [License](/licenses/pdf/EmbedPDF-Apache-2.0.txt) · [Source](https://www.npmjs.com/package/@embedpdf/plugin-history/v/3.4.0) |
| `@embedpdf/plugin-interaction` | Apache-2.0 | [License](/licenses/pdf/EmbedPDF-Apache-2.0.txt) · [Source](https://www.npmjs.com/package/@embedpdf/plugin-interaction/v/3.4.0) |
| `@embedpdf/plugin-redaction` | Apache-2.0 | [License](/licenses/pdf/EmbedPDF-Apache-2.0.txt) · [Source](https://www.npmjs.com/package/@embedpdf/plugin-redaction/v/3.4.0) |
| `@embedpdf/plugin-render` | Apache-2.0 | [License](/licenses/pdf/EmbedPDF-Apache-2.0.txt) · [Source](https://www.npmjs.com/package/@embedpdf/plugin-render/v/3.4.0) |
| `@embedpdf/plugin-search` | Apache-2.0 | [License](/licenses/pdf/EmbedPDF-Apache-2.0.txt) · [Source](https://www.npmjs.com/package/@embedpdf/plugin-search/v/3.4.0) |
| `@embedpdf/plugin-selection` | Apache-2.0 | [License](/licenses/pdf/EmbedPDF-Apache-2.0.txt) · [Source](https://www.npmjs.com/package/@embedpdf/plugin-selection/v/3.4.0) |
| `@embedpdf/plugin-signature` | Apache-2.0 | [License](/licenses/pdf/EmbedPDF-Apache-2.0.txt) · [Source](https://www.npmjs.com/package/@embedpdf/plugin-signature/v/3.4.0) |
| `@embedpdf/plugin-stage` | Apache-2.0 | [License](/licenses/pdf/EmbedPDF-Apache-2.0.txt) · [Source](https://www.npmjs.com/package/@embedpdf/plugin-stage/v/3.4.0) |
| `@embedpdf/react` | Apache-2.0 | [License](/licenses/pdf/EmbedPDF-Apache-2.0.txt) · [Source](https://www.npmjs.com/package/@embedpdf/react/v/3.4.0) |
| `@embedpdf/web` | Apache-2.0 | [License](/licenses/pdf/EmbedPDF-Apache-2.0.txt) · [Source](https://www.npmjs.com/package/@embedpdf/web/v/3.4.0) |
| `@floating-ui/core` | MIT | [License](/licenses/browser/floating-ui-core-LICENSE.txt) · [Source](https://www.npmjs.com/package/@floating-ui/core/v/1.8.0) |
| `@floating-ui/dom` | MIT | [License](/licenses/browser/floating-ui-core-LICENSE.txt) · [Source](https://www.npmjs.com/package/@floating-ui/dom/v/1.8.0) |
| `@floating-ui/react-dom` | MIT | [License](/licenses/browser/floating-ui-core-LICENSE.txt) · [Source](https://www.npmjs.com/package/@floating-ui/react-dom/v/2.1.9) |
| `@floating-ui/utils` | MIT | [License](/licenses/browser/floating-ui-core-LICENSE.txt) · [Source](https://www.npmjs.com/package/@floating-ui/utils/v/0.2.12) |
| `@huggingface/transformers` | Apache-2.0 | [License](/licenses/Transformers-Apache-2.0.txt) · [Source](https://www.npmjs.com/package/@huggingface/transformers/v/4.3.0) |
| `@imagemagick/magick-wasm` | Apache-2.0 | [License](/licenses/Magick-WASM-Apache-2.0.txt) · [Source](https://www.npmjs.com/package/@imagemagick/magick-wasm/v/0.0.46) |
| `@resvg/resvg-wasm` | MPL-2.0 | [License](/licenses/browser/Resvg-MPL-2.0.txt) · [Source](https://github.com/thx/resvg-js/tree/v2.6.2) |
| `@jsquash/avif` | Apache-2.0 | [License](/licenses/browser/jSquash-Apache-2.0.txt) · [Source](https://www.npmjs.com/package/@jsquash/avif/v/2.1.1) |
| `@jsquash/jpeg` | Apache-2.0 | [License](/licenses/browser/jSquash-Apache-2.0.txt) · [Source](https://www.npmjs.com/package/@jsquash/jpeg/v/1.6.0) |
| `@jsquash/oxipng` | Apache-2.0 | [License](/licenses/jSquash-Oxipng-Apache-2.0.txt) · [Source](https://www.npmjs.com/package/@jsquash/oxipng/v/2.3.0) |
| `@jsquash/png` | Apache-2.0 | [License](/licenses/browser/jSquash-Apache-2.0.txt) · [Source](https://www.npmjs.com/package/@jsquash/png/v/3.1.1) |
| `@jsquash/webp` | Apache-2.0 | [License](/licenses/browser/jSquash-Apache-2.0.txt) · [Source](https://www.npmjs.com/package/@jsquash/webp/v/1.5.0) |
| `@mediabunny/aac-encoder` | MPL-2.0 | [License](/licenses/audio/Mediabunny-MPL-2.0.txt) · [Source](https://www.npmjs.com/package/@mediabunny/aac-encoder/v/1.66.5) |
| `@mediabunny/flac-encoder` | MPL-2.0 | [License](/licenses/audio/Mediabunny-MPL-2.0.txt) · [Source](https://www.npmjs.com/package/@mediabunny/flac-encoder/v/1.66.5) |
| `@neslinesli93/qpdf-wasm` | ISC | [License](/licenses/pdf/qpdf-wasm-ISC.txt) · [Source](https://www.npmjs.com/package/@neslinesli93/qpdf-wasm/v/0.3.1) |
| `@pdf-lib/fontkit` | MIT | [License](/licenses/pdf/pdf-lib-fontkit-MIT.txt) · [Source](https://www.npmjs.com/package/@pdf-lib/fontkit/v/1.1.1) |
| `@pdf-lib/standard-fonts` | MIT | [License](/licenses/pdf/pdf-lib-standard-fonts-MIT.txt) · [Source](https://www.npmjs.com/package/@pdf-lib/standard-fonts/v/1.0.0) |
| `@pdf-lib/upng` | MIT | [License](/licenses/pdf/pdf-lib-upng-MIT.txt) · [Source](https://www.npmjs.com/package/@pdf-lib/upng/v/1.0.1) |
| `@radix-ui/number` | MIT | [License](/licenses/browser/radix-ui-number-LICENSE.txt) · [Source](https://www.npmjs.com/package/@radix-ui/number/v/1.1.3) |
| `@radix-ui/primitive` | MIT | [License](/licenses/browser/radix-ui-number-LICENSE.txt) · [Source](https://www.npmjs.com/package/@radix-ui/primitive/v/1.2.0) |
| `@radix-ui/react-arrow` | MIT | [License](/licenses/browser/radix-ui-number-LICENSE.txt) · [Source](https://www.npmjs.com/package/@radix-ui/react-arrow/v/1.1.17) |
| `@radix-ui/react-collection` | MIT | [License](/licenses/browser/radix-ui-number-LICENSE.txt) · [Source](https://www.npmjs.com/package/@radix-ui/react-collection/v/1.2.0) |
| `@radix-ui/react-compose-refs` | MIT | [License](/licenses/browser/radix-ui-number-LICENSE.txt) · [Source](https://www.npmjs.com/package/@radix-ui/react-compose-refs/v/1.1.5) |
| `@radix-ui/react-context` | MIT | [License](/licenses/browser/radix-ui-number-LICENSE.txt) · [Source](https://www.npmjs.com/package/@radix-ui/react-context/v/1.3.0) |
| `@radix-ui/react-dialog` | MIT | [License](/licenses/browser/radix-ui-number-LICENSE.txt) · [Source](https://www.npmjs.com/package/@radix-ui/react-dialog/v/1.3.1) |
| `@radix-ui/react-direction` | MIT | [License](/licenses/browser/radix-ui-number-LICENSE.txt) · [Source](https://www.npmjs.com/package/@radix-ui/react-direction/v/1.2.0) |
| `@radix-ui/react-dismissable-layer` | MIT | [License](/licenses/browser/radix-ui-number-LICENSE.txt) · [Source](https://www.npmjs.com/package/@radix-ui/react-dismissable-layer/v/1.2.1) |
| `@radix-ui/react-dropdown-menu` | MIT | [License](/licenses/browser/radix-ui-number-LICENSE.txt) · [Source](https://www.npmjs.com/package/@radix-ui/react-dropdown-menu/v/2.2.1) |
| `@radix-ui/react-focus-guards` | MIT | [License](/licenses/browser/radix-ui-number-LICENSE.txt) · [Source](https://www.npmjs.com/package/@radix-ui/react-focus-guards/v/1.2.0) |
| `@radix-ui/react-focus-scope` | MIT | [License](/licenses/browser/radix-ui-number-LICENSE.txt) · [Source](https://www.npmjs.com/package/@radix-ui/react-focus-scope/v/1.3.1) |
| `@radix-ui/react-id` | MIT | [License](/licenses/browser/radix-ui-number-LICENSE.txt) · [Source](https://www.npmjs.com/package/@radix-ui/react-id/v/1.1.4) |
| `@radix-ui/react-menu` | MIT | [License](/licenses/browser/radix-ui-number-LICENSE.txt) · [Source](https://www.npmjs.com/package/@radix-ui/react-menu/v/2.2.1) |
| `@radix-ui/react-popover` | MIT | [License](/licenses/browser/radix-ui-number-LICENSE.txt) · [Source](https://www.npmjs.com/package/@radix-ui/react-popover/v/1.3.1) |
| `@radix-ui/react-popper` | MIT | [License](/licenses/browser/radix-ui-number-LICENSE.txt) · [Source](https://www.npmjs.com/package/@radix-ui/react-popper/v/1.4.0) |
| `@radix-ui/react-portal` | MIT | [License](/licenses/browser/radix-ui-number-LICENSE.txt) · [Source](https://www.npmjs.com/package/@radix-ui/react-portal/v/1.2.0) |
| `@radix-ui/react-presence` | MIT | [License](/licenses/browser/radix-ui-number-LICENSE.txt) · [Source](https://www.npmjs.com/package/@radix-ui/react-presence/v/1.1.11) |
| `@radix-ui/react-primitive` | MIT | [License](/licenses/browser/radix-ui-number-LICENSE.txt) · [Source](https://www.npmjs.com/package/@radix-ui/react-primitive/v/2.2.0) |
| `@radix-ui/react-progress` | MIT | [License](/licenses/browser/radix-ui-number-LICENSE.txt) · [Source](https://www.npmjs.com/package/@radix-ui/react-progress/v/1.2.1) |
| `@radix-ui/react-radio-group` | MIT | [License](/licenses/browser/radix-ui-number-LICENSE.txt) · [Source](https://www.npmjs.com/package/@radix-ui/react-radio-group/v/1.5.1) |
| `@radix-ui/react-roving-focus` | MIT | [License](/licenses/browser/radix-ui-number-LICENSE.txt) · [Source](https://www.npmjs.com/package/@radix-ui/react-roving-focus/v/1.2.1) |
| `@radix-ui/react-scroll-area` | MIT | [License](/licenses/browser/radix-ui-number-LICENSE.txt) · [Source](https://www.npmjs.com/package/@radix-ui/react-scroll-area/v/1.4.0) |
| `@radix-ui/react-select` | MIT | [License](/licenses/browser/radix-ui-number-LICENSE.txt) · [Source](https://www.npmjs.com/package/@radix-ui/react-select/v/2.4.1) |
| `@radix-ui/react-slider` | MIT | [License](/licenses/browser/radix-ui-number-LICENSE.txt) · [Source](https://www.npmjs.com/package/@radix-ui/react-slider/v/1.6.1) |
| `@radix-ui/react-slot` | MIT | [License](/licenses/browser/radix-ui-number-LICENSE.txt) · [Source](https://www.npmjs.com/package/@radix-ui/react-slot/v/1.5.0) |
| `@radix-ui/react-tabs` | MIT | [License](/licenses/browser/radix-ui-number-LICENSE.txt) · [Source](https://www.npmjs.com/package/@radix-ui/react-tabs/v/1.2.1) |
| `@radix-ui/react-toggle` | MIT | [License](/licenses/browser/radix-ui-number-LICENSE.txt) · [Source](https://www.npmjs.com/package/@radix-ui/react-toggle/v/1.2.1) |
| `@radix-ui/react-tooltip` | MIT | [License](/licenses/browser/radix-ui-number-LICENSE.txt) · [Source](https://www.npmjs.com/package/@radix-ui/react-tooltip/v/1.4.1) |
| `@radix-ui/react-use-callback-ref` | MIT | [License](/licenses/browser/radix-ui-number-LICENSE.txt) · [Source](https://www.npmjs.com/package/@radix-ui/react-use-callback-ref/v/1.1.5) |
| `@radix-ui/react-use-controllable-state` | MIT | [License](/licenses/browser/radix-ui-number-LICENSE.txt) · [Source](https://www.npmjs.com/package/@radix-ui/react-use-controllable-state/v/1.3.0) |
| `@radix-ui/react-use-effect-event` | MIT | [License](/licenses/browser/radix-ui-number-LICENSE.txt) · [Source](https://www.npmjs.com/package/@radix-ui/react-use-effect-event/v/0.0.5) |
| `@radix-ui/react-use-is-hydrated` | MIT | [License](/licenses/browser/radix-ui-number-LICENSE.txt) · [Source](https://www.npmjs.com/package/@radix-ui/react-use-is-hydrated/v/0.1.3) |
| `@radix-ui/react-use-layout-effect` | MIT | [License](/licenses/browser/radix-ui-number-LICENSE.txt) · [Source](https://www.npmjs.com/package/@radix-ui/react-use-layout-effect/v/1.1.4) |
| `@radix-ui/react-use-size` | MIT | [License](/licenses/browser/radix-ui-number-LICENSE.txt) · [Source](https://www.npmjs.com/package/@radix-ui/react-use-size/v/1.1.5) |
| `@radix-ui/react-visually-hidden` | MIT | [License](/licenses/browser/radix-ui-number-LICENSE.txt) · [Source](https://www.npmjs.com/package/@radix-ui/react-visually-hidden/v/1.2.13) |
| `@swc/helpers` | Apache-2.0 | [License](/licenses/browser/swc-helpers-LICENSE.txt) · [Source](https://www.npmjs.com/package/@swc/helpers/v/0.5.23) |
| `@xmldom/xmldom` | MIT | [License](/licenses/pdf/xmldom-MIT.txt) · [Source](https://www.npmjs.com/package/@xmldom/xmldom/v/0.9.12) |
| `aria-hidden` | MIT | [License](/licenses/browser/aria-hidden-LICENSE.txt) · [Source](https://www.npmjs.com/package/aria-hidden/v/1.2.6) |
| `bidi-js` | MIT | [License](/licenses/browser/bidi-js-LICENSE.txt) · [Source](https://www.npmjs.com/package/bidi-js/v/1.1.0) |
| `class-variance-authority` | Apache-2.0 | [License](/licenses/browser/class-variance-authority-LICENSE.txt) · [Source](https://www.npmjs.com/package/class-variance-authority/v/0.7.1) |
| `clsx` | MIT | [License](/licenses/browser/clsx-LICENSE.txt) · [Source](https://www.npmjs.com/package/clsx/v/2.1.1) |
| `comlink` | Apache-2.0 | [License](/licenses/browser/comlink-LICENSE.txt) · [Source](https://www.npmjs.com/package/comlink/v/4.4.2) |
| `core-js` | MIT | [License](/licenses/browser/core-js-LICENSE.txt) · [Source](https://github.com/zloirock/core-js/tree/v3.38.1) |
| `docx` | MIT | [License](/licenses/pdf/docx-MIT.txt) · [Source](https://www.npmjs.com/package/docx/v/9.16.2) |
| `exifreader` | MPL-2.0 | [License](/licenses/browser/exifreader-LICENSE.txt) · [Source](https://www.npmjs.com/package/exifreader/v/4.55.1) |
| `xlsx` | Apache-2.0 | [License](/licenses/browser/xlsx-LICENSE.txt) · [Source](https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz) |
| `fflate` | MIT | [License](/licenses/browser/fflate-LICENSE.txt) · [Source](https://www.npmjs.com/package/fflate/v/0.8.3) |
| `get-nonce` | MIT | [License](/licenses/browser/get-nonce-LICENSE.txt) · [Source](https://www.npmjs.com/package/get-nonce/v/1.0.1) |
| `libheif-js` | LGPL-3.0 | [License](/licenses/browser/libheif-js-LICENSE.txt) · [Source](https://github.com/catdad-experiments/libheif-js/tree/d8ec4bc3bc5bf8055975577bccbbc7e1d7313c2d) |
| `libopus-wasm` | MIT | [License](/licenses/audio/libopus-wasm-MIT.txt) · [Source](https://www.npmjs.com/package/libopus-wasm/v/0.4.1) |
| `lucide-react` | ISC | [License](/licenses/browser/lucide-react-LICENSE.txt) · [Source](https://www.npmjs.com/package/lucide-react/v/1.80.0) |
| `mediabunny` | MPL-2.0 | [License](/licenses/audio/Mediabunny-MPL-2.0.txt) · [Source](https://www.npmjs.com/package/mediabunny/v/1.66.5) |
| `next` | MIT | [License](/licenses/browser/next-LICENSE.txt) · [Source](https://www.npmjs.com/package/next/v/16.4.6) |
| `onnxruntime-common` | MIT | [License](/licenses/ONNX-Runtime-MIT.txt) · [Source](https://www.npmjs.com/package/onnxruntime-common/v/1.25.1) |
| `onnxruntime-web` | MIT | [License](/licenses/ONNX-Runtime-MIT.txt) · [Source](https://www.npmjs.com/package/onnxruntime-web/v/1.25.1) |
| `pako` | (MIT AND Zlib) | [License](/licenses/browser/pako-LICENSE.txt) · [Source](https://www.npmjs.com/package/pako/v/1.0.11) |
| `pdf-lib` | MIT | [License](/licenses/pdf/pdf-lib-MIT.txt) · [Source](https://www.npmjs.com/package/pdf-lib/v/1.17.1) |
| `pdfjs-dist` | Apache-2.0 | [License](/licenses/pdf/PDF.js-Apache-2.0.txt) · [Source](https://www.npmjs.com/package/pdfjs-dist/v/6.5.438) |
| `process` | MIT | [License](/licenses/browser/process-LICENSE.txt) · [Source](https://github.com/vercel/next.js/tree/v16.4.6/packages/next/src/compiled/process) |
| `radix-ui` | MIT | [License](/licenses/browser/radix-ui-number-LICENSE.txt) · [Source](https://www.npmjs.com/package/radix-ui/v/1.8.1) |
| `react-dom` | MIT | [License](/licenses/browser/react-LICENSE.txt) · [Source](https://github.com/vercel/next.js/tree/v16.4.6/packages/next/src/compiled/react-dom) |
| `react-remove-scroll-bar` | MIT | [License](/licenses/browser/react-remove-scroll-bar-LICENSE.txt) · [Source](https://www.npmjs.com/package/react-remove-scroll-bar/v/2.3.8) |
| `react-remove-scroll` | MIT | [License](/licenses/browser/aria-hidden-LICENSE.txt) · [Source](https://www.npmjs.com/package/react-remove-scroll/v/2.7.2) |
| `react-server-dom-turbopack` | MIT | [License](/licenses/browser/react-LICENSE.txt) · [Source](https://github.com/vercel/next.js/tree/v16.4.6/packages/next/src/compiled/react-server-dom-turbopack) |
| `react-style-singleton` | MIT | [License](/licenses/browser/aria-hidden-LICENSE.txt) · [Source](https://www.npmjs.com/package/react-style-singleton/v/2.2.3) |
| `react` | MIT | [License](/licenses/browser/react-LICENSE.txt) · [Source](https://github.com/vercel/next.js/tree/v16.4.6/packages/next/src/compiled/react) |
| `regenerator-runtime` | MIT | [License](/licenses/browser/regenerator-runtime-LICENSE.txt) · [Source](https://www.npmjs.com/package/regenerator-runtime/v/0.13.11) |
| `scheduler` | MIT | [License](/licenses/browser/react-LICENSE.txt) · [Source](https://github.com/vercel/next.js/tree/v16.4.6/packages/next/src/compiled/scheduler) |
| `tailwind-merge` | MIT | [License](/licenses/browser/tailwind-merge-LICENSE.txt) · [Source](https://www.npmjs.com/package/tailwind-merge/v/3.7.1) |
| `tailwindcss` | MIT | [License](/licenses/browser/tailwindcss-LICENSE.txt) · [Source](https://www.npmjs.com/package/tailwindcss/v/4.3.5) |
| `tesseract.js-core` | Apache-2.0 | [License](/licenses/pdf/Tesseract-core-Apache-2.0.txt) · [Source](https://www.npmjs.com/package/tesseract.js-core/v/7.0.0) |
| `tesseract.js` | Apache-2.0 | [License](/licenses/pdf/Tesseract.js-Apache-2.0.txt) · [Source](https://www.npmjs.com/package/tesseract.js/v/7.0.0) |
| `tslib` | 0BSD | [License](/licenses/browser/tslib-LICENSE.txt) · [Source](https://www.npmjs.com/package/tslib/v/2.9.1) |
| `tw-animate-css` | MIT | [License](/licenses/browser/tw-animate-css-LICENSE.txt) · [Source](https://www.npmjs.com/package/tw-animate-css/v/1.4.0) |
| `use-callback-ref` | MIT | [License](/licenses/browser/aria-hidden-LICENSE.txt) · [Source](https://www.npmjs.com/package/use-callback-ref/v/1.3.3) |
| `use-sidecar` | MIT | [License](/licenses/browser/aria-hidden-LICENSE.txt) · [Source](https://www.npmjs.com/package/use-sidecar/v/1.1.3) |
| `wasm-feature-detect` | Apache-2.0 | [License](/licenses/pdf/wasm-feature-detect-Apache-2.0.txt) · [Source](https://www.npmjs.com/package/wasm-feature-detect/v/1.10.1) |

## Image codec dependencies

[Exact codec sources, additional notices, and replacement instructions](/licenses/browser/Image-codec-NOTICE.md)

| Component | License | Terms and source |
| --- | --- | --- |
| `libheif` | LGPL-3.0-or-later | [License](/licenses/browser/libheif-COPYING.txt) · [Source](https://github.com/strukturag/libheif/tree/413e2a87e6a70b3eccc3a3adc5801179dd2d9e00) |
| `libde265` | LGPL-3.0-or-later | [License](/licenses/browser/libde265-LGPL-3.0.txt) · [Source](https://github.com/strukturag/libde265/tree/v1.0.15) |
| `MozJPEG` | IJG, BSD-3-Clause and zlib | [License](/licenses/browser/mozjpeg-LICENSE.txt) · [Source](https://github.com/mozilla/mozjpeg/tree/v3.3.1) |
| `libwebp and SharpYUV` | BSD-3-Clause | [License](/licenses/browser/libwebp-COPYING.txt) · [Source](https://github.com/webmproject/libwebp/tree/d2e245ea9e959a5a79e1db0ed2085206947e98f2) |
| `libavif` | BSD-2-Clause | [License](/licenses/browser/libavif-LICENSE.txt) · [Source](https://github.com/AOMediaCodec/libavif/tree/v1.0.1) |
| `libaom` | BSD-2-Clause | [License](/licenses/browser/libaom-LICENSE.txt) · [Source](https://aomedia.googlesource.com/aom/+/refs/tags/v3.7.0) |
| `dav1d` | BSD-2-Clause | [License](/licenses/browser/dav1d-COPYING.txt) · [Source](https://github.com/videolan/dav1d/tree/1.4.3) |
| `Rust GIF decoder` | MIT OR Apache-2.0 | [License](/licenses/browser/gif-MIT.txt) · [Source](https://github.com/image-rs/image-gif/tree/v0.13.3) |
| `wasm-bindgen and js-sys` | MIT OR Apache-2.0 | [License](/licenses/browser/wasm-bindgen-MIT.txt) · [Source](https://github.com/wasm-bindgen/wasm-bindgen/tree/0.2.121) |
| `Rust codec dependency notices` | Multiple open-source terms | [License](/licenses/browser/Rust-codec-ThirdPartyNotices.txt) · [Source](https://crates.io/) |
