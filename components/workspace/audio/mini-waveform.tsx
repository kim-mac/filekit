import { useEffect, useRef } from 'react';

export function MiniWaveform({ peaks, selected }: { peaks: Float32Array; selected: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext('2d');
    if (!element || !context) return;
    const { width, height } = element;
    const draw = () => {
      context.clearRect(0, 0, width, height);
      context.fillStyle = getComputedStyle(element).color;
      const center = height / 2;
      const step = 2 * width / peaks.length;
      for (let bin = 0; bin < peaks.length / 2; bin++) {
        const top = center * (1 - Math.min(1, peaks[bin * 2 + 1]));
        const bottom = center * (1 - Math.max(-1, peaks[bin * 2]));
        context.fillRect(bin * step, top, step * .65, Math.max(1, bottom - top));
      }
    };
    const theme = window.matchMedia('(prefers-color-scheme: dark)');
    draw();
    theme.addEventListener('change', draw);
    return () => theme.removeEventListener('change', draw);
  }, [peaks, selected]);

  return <canvas ref={canvas} className="audio-file-waveform" width={320} height={40} aria-hidden="true" />;
}
