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
| [YuNet ONNX weights](https://github.com/ShiqiYu/libfacedetection.train/blob/a61a428929148171b488f024b5d6774f93cdbc13/tasks/task1/onnx/yunet.onnx) | MIT, Shiqi Yu and upstream contributors. [Original license](https://github.com/ShiqiYu/libfacedetection.train/blob/a61a428929148171b488f024b5d6774f93cdbc13/LICENSE), [distributed copy](public/face-models/YuNet-MIT.txt). |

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
| [PDF.js 6.5.438](https://github.com/mozilla/pdf.js) | Apache-2.0, Mozilla and PDF.js contributors. The bundled CMaps, Foxit and Liberation fonts, color profiles, and WASM decoders ship with their upstream notices in the corresponding `/workers/pdf/` directories. |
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

## Interface font

[Inter 4.1](https://github.com/rsms/inter/tree/e3a3d4c57d5ecc01453a575621882a384c1995a3) is copyright The Inter Project Authors and distributed under the SIL Open Font License 1.1. FileKit serves the authors’ variable WOFF2 from its own origin. [License](licenses/inter/Inter-OFL.txt)

## Interface components and image export

| Component | License and attribution |
| --- | --- |
| [shadcn/ui](https://github.com/shadcn-ui/ui/tree/main/apps/v4/registry/new-york-v4/ui) | MIT, Copyright (c) 2023 shadcn. Tailwind v4 components are copied into the application and adapted for FileKit. [License](licenses/shadcn/MIT.txt) |
| [ImageMagick WASM 0.0.46](https://github.com/dlemstra/magick-wasm) | Apache-2.0, Dirk Lemstra and contributors. The worker uses the 32-bit WASM distribution. [License](licenses/magick-wasm/LICENSE) · [Bundled libraries and notices](licenses/magick-wasm/NOTICE) |
| [jSquash Oxipng 2.3.0](https://github.com/jamsinclair/jSquash/tree/main/packages/oxipng) | Apache-2.0, Google and jSquash contributors. The worker uses the single-threaded WASM distribution to encode optimized PNGs. [Distributed license](/licenses/jSquash-Oxipng-Apache-2.0.txt). |
