import { describe, expect, it } from 'vitest';
import { moveSelectionEdge, rulerTicks, timeAt, zoomTimeline } from '../../components/workspace/audio/preview-view';
import { formatTime } from '../../lib/audio/settings';

describe('audio waveform timeline', () => {
  it('keeps the time below the pointer stable during a wheel zoom', () => {
    const zoomed = zoomTimeline({ start: 0, length: 20 }, 20, 2, .25);
    expect(zoomed).toEqual({ start: 2.5, length: 10 });
    expect(timeAt(zoomed, .25)).toBe(5);
  });

  it('follows a moving pinch center and stays inside the source', () => {
    const view = { start: 20, length: 10 };
    expect(zoomTimeline(view, 60, 2, .4, .8)).toEqual({ start: 20, length: 5 });
    expect(zoomTimeline(view, 60, .01, .2)).toEqual({ start: 0, length: 60 });
    expect(zoomTimeline({ start: 58, length: 2 }, 60, .5, .1).start).toBe(56);
  });

  it('keeps selection handles ordered and at least one frame apart', () => {
    expect(moveSelectionEdge([1, 2], 0, 2.4, 3, 10)).toEqual([1.9, 2]);
    expect(moveSelectionEdge([1, 2], 1, -.1, 3, 10)).toEqual([1, 1.1]);
    expect(moveSelectionEdge([1, 2], 1, 3.1, 3, 10)).toEqual([1, 3]);
  });

  it('uses readable ruler intervals at both detailed and hour-long zoom levels', () => {
    expect(rulerTicks({ start: 0, length: 3600 }, 4)).toEqual([0, 900, 1800, 2700, 3600]);
    expect(rulerTicks({ start: 1.02, length: .25 }, 5)).toEqual([1.05, 1.1, 1.15, 1.2, 1.25]);
    expect(formatTime(3723.086, 3)).toBe('1:02:03.086');
    expect(formatTime(59.9996, 3)).toBe('1:00.000');
    expect(formatTime(68, 0)).toBe('1:08');
  });
});
