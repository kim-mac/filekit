# Image codec sources

## HEIF

FileKit loads libheif-js 1.23.5 on first HEIF decode from the standalone same-origin module `/workers/libheif.mjs`. The module contains libheif and libde265 under LGPL-3.0 terms. It can be replaced independently with a compatible module that exports the same default factory and decoder interface. The license permits modifications to these libraries and reverse engineering for debugging those modifications.

- [libheif-js LGPL-3.0](libheif-js-LICENSE.txt) and [exact source](https://github.com/catdad-experiments/libheif-js/tree/d8ec4bc3bc5bf8055975577bccbbc7e1d7313c2d)
- [libheif license](libheif-COPYING.txt) and [exact source](https://github.com/strukturag/libheif/tree/413e2a87e6a70b3eccc3a3adc5801179dd2d9e00)
- [libde265 license](libde265-LGPL-3.0.txt) and [source release 1.0.15](https://github.com/strukturag/libde265/tree/v1.0.15)
- [GPL-3.0 text incorporated by LGPL-3.0](GPL-3.0.txt)
- [Exact Emscripten build and flags](https://github.com/catdad-experiments/libheif-emscripten/blob/v1.23.5/.github/workflows/emscripten.yml)

To rebuild, use the pinned Emscripten workflow with the libheif submodule and libde265 release above. Run the pinned libheif-js `npm run fetch -- /path/to/libheif.tar.gz` build against the rebuilt archive. Use the resulting `libheif-wasm/libheif-bundle.mjs` as the replacement. When packaging an offline build, regenerate the service worker manifest with `node scripts/build-pwa.mjs` after replacing the file.

## Other WebAssembly codecs

- JPEG uses [MozJPEG 3.3.1](https://github.com/mozilla/mozjpeg/tree/v3.3.1). [License](mozjpeg-LICENSE.txt) and [IJG terms](mozjpeg-README.ijg.txt).
- WebP uses [libwebp](https://github.com/webmproject/libwebp/tree/d2e245ea9e959a5a79e1db0ed2085206947e98f2). [BSD terms](libwebp-COPYING.txt) and [patent grant](libwebp-PATENTS.txt).
- The published [jSquash AVIF build](https://github.com/jamsinclair/jSquash/blob/b7fa9ac9ec02f224847ad23d19d115f9e296a368/packages/avif/codec/Makefile) documents libavif 1.0.1, libaom 3.7.0 and [SharpYUV](https://github.com/webmproject/libwebp/tree/e2c85878f6a33f29948b43d3492d9cdaf801aa54). Its Makefile selects AOM for encoding and decoding. [libavif license](libavif-LICENSE.txt), [libaom license](libaom-LICENSE.txt), [libaom patent grant](libaom-PATENTS.txt), and [dav1d license for downstream AVIF builds that select it](dav1d-COPYING.txt).
- PNG and Oxipng use the [Squoosh PNG codec](https://github.com/jamsinclair/jSquash/tree/b7fa9ac9ec02f224847ad23d19d115f9e296a368/packages/png/codec) and the [Oxipng build](https://github.com/jamsinclair/jSquash/tree/68a7201e5b4d9703bf65670fb0284d16536dd145/packages/oxipng/codec). [PNG codec terms](jSquash-PNG-codec.txt) and [Oxipng codec terms](Oxipng-codec.txt).
- The [Discourse GIF build](https://github.com/discourse/jSquash/tree/345892e0e48b428d47875a5b5678fbcf58f2880e/packages/gif/codec) uses the Rust gif 0.13.3 crate. [MIT](gif-MIT.txt) and [Apache-2.0](gif-APACHE.txt). The Rust WASM bindings also ship under [MIT](wasm-bindgen-MIT.txt) or [Apache-2.0](wasm-bindgen-APACHE.txt).
- [Rust codec dependency notices](Rust-codec-ThirdPartyNotices.txt) include the terms from the pinned runtime crates used by the GIF, PNG, and Oxipng codec builds.
