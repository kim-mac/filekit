#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
tmp=$(mktemp -d)
trap 'rm -r "$tmp"' EXIT

ffmpeg -hide_banner -loglevel error -y -f lavfi -i 'sine=frequency=440:sample_rate=48000:duration=2' tone.wav
ffmpeg -hide_banner -loglevel error -y -f lavfi -i 'aevalsrc=0.2*sin(2*PI*330*t)|0.2*sin(2*PI*660*t):s=48000:d=2' stereo.wav

espeak-ng -v en-us -s 160 -w "$tmp/spoken.wav" 'File Kit processes your recording on this device.'
ffmpeg -hide_banner -loglevel error -y -i "$tmp/spoken.wav" -ar 48000 speech.wav
printf 'P3\n2 2\n255\n30 30 30 220 220 220 220 220 220 30 30 30\n' > "$tmp/cover.ppm"
ffmpeg -hide_banner -loglevel error -y -i speech.wav -i "$tmp/cover.ppm" -map 0:a:0 -map 1:v:0 -c:a libmp3lame -b:a 128k \
  -c:v png -disposition:v attached_pic -metadata title='Local recording' -metadata artist='FileKit' -metadata album='Test fixtures' speech.mp3
ffmpeg -hide_banner -loglevel error -y -i speech.wav -c:a aac -b:a 128k speech.m4a
ffmpeg -hide_banner -loglevel error -y -i speech.wav -c:a libopus -b:a 96k speech.ogg
ffmpeg -hide_banner -loglevel error -y -i speech.wav -c:a libopus -b:a 96k speech.webm
ffmpeg -hide_banner -loglevel error -y -i speech.wav -c:a flac speech.flac
ffmpeg -hide_banner -loglevel error -y -f lavfi -i 'color=c=gray:s=128x72:r=12' -i tone.wav \
  -c:v mpeg4 -c:a aac -shortest video.mp4
ffmpeg -hide_banner -loglevel error -y -f lavfi -i 'color=c=gray:s=128x72:r=12' -i tone.wav \
  -c:v mpeg4 -c:a aac -shortest video.mov
ffmpeg -hide_banner -loglevel error -y -f lavfi -i 'color=c=gray:s=128x72:r=12' -i tone.wav \
  -c:v libvpx-vp9 -c:a libopus -shortest video.webm
ffmpeg -hide_banner -loglevel error -y -i video.webm -c copy video.mkv
# A short tone at the front followed by silence makes the one-hour input compact.
ffmpeg -hide_banner -loglevel error -y -f lavfi -i 'sine=frequency=110:sample_rate=8000:duration=1' \
  -af apad=whole_dur=3600 -c:a flac hour.flac
