import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

export function usePreviewVolume(audio: RefObject<HTMLAudioElement | null>) {
  const [volume, setVolume] = useState(100);
  const nativeVolume = useRef<boolean | undefined>(undefined);
  const graph = useRef<{ context: AudioContext; gain: GainNode }>(null);

  const syncVolume = useCallback((element: HTMLAudioElement) => {
    if (graph.current) {
      graph.current.gain.gain.value = volume / 100;
    } else {
      element.volume = volume / 100;
      element.muted = volume === 0;
    }
  }, [volume]);

  useEffect(() => {
    if (audio.current) syncVolume(audio.current);
  }, [audio, syncVolume]);

  useEffect(() => () => {
    const context = graph.current?.context;
    graph.current = null;
    if (context) void context.close().catch(() => {});
  }, []);

  const prepareVolume = useCallback((element: HTMLAudioElement) => {
    if (nativeVolume.current === undefined) {
      element.volume = .5;
      // Native audio sinks can round the requested gain before reporting it.
      nativeVolume.current = Math.abs(element.volume - .5) < .01;
      // iOS may reserve the element's volume control for the device buttons.
      // Route only playback through a gain node in that case.
      if (!nativeVolume.current && typeof AudioContext !== 'undefined') {
        let context: AudioContext | undefined;
        try {
          context = new AudioContext();
          const gain = context.createGain();
          gain.connect(context.destination);
          context.createMediaElementSource(element).connect(gain);
          element.muted = false;
          graph.current = { context, gain };
        } catch {
          if (context) void context.close().catch(() => {});
        }
      }
    }
    syncVolume(element);
    const context = graph.current?.context;
    if (context && context.state !== 'running') void context.resume().catch(() => {});
  }, [syncVolume]);

  return { volume, setVolume, syncVolume, prepareVolume };
}
