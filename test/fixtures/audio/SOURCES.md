# Audio fixtures

All recordings and images in this directory are synthetic and dedicated to the public domain under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

Run `bash test/fixtures/audio/generate.sh` with FFmpeg 6.1.1 and eSpeak NG 1.51 to regenerate them. The script uses an original sentence for speech synthesis, an original checkerboard for cover art, generated tones, and blank video frames. The generation tools run offline in the development environment. Only their outputs are fixture files.

- `tone.wav` contains two seconds of 440 Hz mono audio. `stereo.wav` has a different tone in each channel.
- `speech.*` contains the same synthesized speech in PCM, MP3, AAC, Opus, and FLAC. The MP3 includes title, artist, album, and embedded PNG cover art.
- `video.*` contains a solid gray frame and the tone track in MP4, MOV, WebM, and MKV.
- `hour.flac` contains one second of tone and 3,599 seconds of silence at 8 kHz mono.
