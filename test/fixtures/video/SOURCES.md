# Video fixtures

These fixtures contain FFmpeg-generated bars, a moving square, and sine tones. The clips and their fictional location metadata are dedicated to the public domain under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

Run `node test/fixtures/video/generate.mjs` with FFmpeg 7.1 or later and the libx264, libvpx-vp9, libopus, and AAC encoders. The script uses `ffmpeg` from `PATH` or the `FILEKIT_FFMPEG` executable path and generates every clip locally. Encoder versions can affect the compressed bytes.

| Fixture | Contents |
| --- | --- |
| `bars.mp4` | Six seconds of 320 × 180 H.264 video at 12 fps with AAC tone |
| `bars.webm` | The same generated inputs encoded as VP9 and Opus |
| `quadrants.webm` | Two seconds of red, green, blue, and yellow quadrants for pixel checks after cropping |
| `portrait.webm` | Two seconds of 120 × 200 VP9 at 8 fps with an Opus tone for the mixed-dimensions merge test |
| `quiet-stereo.wav` | Two seconds of low-volume 330 Hz and 660 Hz tones in separate channels for replacement and normalization |
| `bars.mov` | The MP4 tracks remuxed as QuickTime MOV |
| `rotated-portrait.mov` | The same coded frames with a 90° display matrix and 180 × 320 display dimensions |
| `variable-rate.mp4` | The same generated inputs with video sampled at 6 fps for the first three seconds and 12 fps thereafter |
| `location.mov` | The same coded frames and AAC track with a fictional ISO 6709 coordinate and title in QuickTime metadata |
| `long-30-min.webm` | Thirty minutes of 160 × 90 VP9 bars at 1 fps with no audio |
| `benchmark-1080p.mp4` | Sixty seconds of 1920 × 1080 H.264 bars with a moving square at 24 fps and AAC tone |
