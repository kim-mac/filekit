export type AudioTimeline = { start: number; length: number };
export type AudioSelection = readonly [number, number];

export const limit = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

export function timeAt(view: AudioTimeline, fraction: number) {
  return view.start + limit(fraction, 0, 1) * view.length;
}

export function zoomTimeline(view: AudioTimeline, duration: number, scale: number, from: number, to = from): AudioTimeline {
  const length = limit(view.length / scale, Math.min(.05, duration), duration);
  return { start: limit(timeAt(view, from) - limit(to, 0, 1) * length, 0, duration - length), length };
}

export function moveSelectionEdge(selection: AudioSelection, edge: 0 | 1, position: number, duration: number, sampleRate: number): AudioSelection {
  const frame = 1 / sampleRate;
  const start = limit(selection[0], 0, duration - frame);
  const end = limit(selection[1], start + frame, duration);
  return edge === 0 ? [limit(position, 0, end - frame), end] : [start, limit(position, start + frame, duration)];
}

const intervals = [.005, .01, .02, .05, .1, .2, .5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1200, 1800, 3600, 7200, 10800, 21600];

export function rulerTicks(view: AudioTimeline, target: number) {
  const minimum = view.length / target;
  const spacing = intervals.find(interval => interval >= minimum) ?? Math.ceil(minimum / 21600) * 21600;
  const first = Math.ceil(view.start / spacing - 1e-9);
  const last = Math.floor((view.start + view.length) / spacing + 1e-9);
  return Array.from({ length: Math.max(0, last - first + 1) }, (_, index) => Number(((first + index) * spacing).toFixed(3)));
}
