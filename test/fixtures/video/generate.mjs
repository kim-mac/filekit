import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('.', import.meta.url));
const executable = process.env.FILEKIT_FFMPEG || 'ffmpeg';
const duration = 6;
const movingBars = `testsrc2=size=320x180:rate=12:duration=${duration}`;
const tone = `sine=frequency=440:sample_rate=48000:duration=${duration}`;
const mp4 = [
  '-c:v', 'libx264', '-preset', 'fast', '-profile:v', 'baseline', '-pix_fmt', 'yuv420p',
  '-threads', '2', '-g', '24', '-keyint_min', '24', '-sc_threshold', '0',
  '-crf', '26', '-c:a', 'aac', '-b:a', '64k', '-movflags', '+faststart',
];
const webm = [
  '-c:v', 'libvpx-vp9', '-threads', '2', '-deadline', 'good', '-cpu-used', '3',
  '-g', '24', '-b:v', '0', '-crf', '34', '-pix_fmt', 'yuv420p', '-c:a', 'libopus', '-b:a', '48k',
];

function ffmpeg(...args) {
  const outcome = spawnSync(executable, ['-nostdin', '-hide_banner', '-loglevel', 'error', '-y', ...args], {
    cwd,
    stdio: 'inherit',
    timeout: 300_000,
  });
  if (outcome.error) throw outcome.error;
  if (outcome.status !== 0) throw new Error(`FFmpeg failed while generating ${args.at(-1)}.`);
  console.log(`Generated ${args.at(-1)}`);
}

const videoAndAudio = ['-f', 'lavfi', '-i', movingBars, '-f', 'lavfi', '-i', tone];
ffmpeg(...videoAndAudio, ...mp4, 'bars.mp4');
ffmpeg(...videoAndAudio, ...webm, 'bars.webm');
ffmpeg('-f', 'lavfi', '-i', 'color=red:size=320x180:rate=12:duration=2',
  '-vf', 'drawbox=x=160:y=0:w=160:h=90:c=lime:t=fill,drawbox=x=0:y=90:w=160:h=90:c=blue:t=fill,drawbox=x=160:y=90:w=160:h=90:c=yellow:t=fill',
  ...webm, '-an', 'quadrants.webm');
ffmpeg('-f', 'lavfi', '-i', 'testsrc2=size=120x200:rate=8:duration=2',
  '-f', 'lavfi', '-i', 'sine=frequency=660:sample_rate=48000:duration=2', ...webm, 'portrait.webm');
ffmpeg('-f', 'lavfi', '-i', 'aevalsrc=0.025*sin(2*PI*330*t)|0.025*sin(2*PI*660*t):s=8000:d=2', 'quiet-stereo.wav');
ffmpeg('-i', 'bars.mp4', '-c', 'copy', '-movflags', '+faststart', 'bars.mov');
ffmpeg('-display_rotation:v:0', '90', '-i', 'bars.mp4', '-c', 'copy', '-movflags', '+faststart', 'rotated-portrait.mov');
ffmpeg(...videoAndAudio, '-vf', "select='if(lt(t,3),not(mod(n,2)),1)'", '-fps_mode', 'vfr', ...mp4, 'variable-rate.mp4');
ffmpeg(
  '-i', 'bars.mp4', '-c', 'copy', '-movflags', '+faststart+use_metadata_tags',
  '-metadata', 'com.apple.quicktime.location.ISO6709=+10.1250-020.2500+003.0/',
  '-metadata', 'location=+10.1250-020.2500+003.0/',
  '-metadata', 'title=FileKit synthetic camera location', 'location.mov',
);

ffmpeg(
  '-f', 'lavfi', '-i', 'smptebars=size=160x90:rate=1:duration=1800',
  ...webm, '-g', '15', '-an', 'long-30-min.webm',
);

ffmpeg(
  '-f', 'lavfi', '-i', 'smptehdbars=size=1920x1080:rate=24:duration=60',
  '-f', 'lavfi', '-i', 'color=white:size=80x80:rate=24:duration=60',
  '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=60',
  '-filter_complex_threads', '2',
  '-filter_complex', "[0:v][1:v]overlay=x='mod(t*77,1840)':y=380:shortest=1[v]",
  '-map', '[v]', '-map', '2:a', ...mp4, '-g', '96', 'benchmark-1080p.mp4',
);
