#!/usr/bin/env bash
set -euo pipefail

# Use Emscripten 4.0.21 and an unmodified FFmpeg checkout at
# 60a2818f76dcd1fee3155b1791304af104a0fc1b. See /licenses/audio/NOTICE.md.
vendor="$(cd "$(dirname "$0")" && pwd)"
ffmpeg="$(cd "${1:?Path to the pinned FFmpeg source tree is required}" && pwd)"
cd "$ffmpeg"
emconfigure ./configure \
  --target-os=none --arch=x86_32 --enable-cross-compile \
  --disable-asm --disable-x86asm --disable-inline-asm --disable-programs \
  --disable-doc --disable-debug --disable-all --disable-everything \
  --disable-autodetect --disable-pthreads --disable-runtime-cpudetect \
  --disable-network --disable-gpl --disable-version3 --disable-nonfree \
  --enable-avcodec --enable-swresample --enable-decoder=aac,mp3float,flac,opus,vorbis \
  --cc=emcc --cxx=em++ --ar=emar --ranlib=emranlib --extra-cflags=-Oz --extra-ldflags=-Oz
emmake make -j"${NPROC:-8}"

emcc "$vendor/decoder.c" libavcodec/libavcodec.a libswresample/libswresample.a libavutil/libavutil.a \
  -I"$ffmpeg" --no-entry -Oz -s MODULARIZE=1 -s EXPORT_ES6=1 -s SINGLE_FILE=1 \
  -s ALLOW_MEMORY_GROWTH=1 -s MAXIMUM_MEMORY=268435456 -s ENVIRONMENT=web,worker \
  -s FILESYSTEM=0 -s MALLOC=emmalloc -s EXPORTED_RUNTIME_METHODS=cwrap,HEAPU8,HEAPF32 \
  -s EXPORTED_FUNCTIONS=_malloc,_free -o "$vendor/decoder.mjs"
