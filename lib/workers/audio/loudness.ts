import type { AudioStream } from '../../audio/types';

type FilterCoefficients = readonly [b0: number, b1: number, b2: number, a1: number, a2: number];

function biquad([b0, b1, b2, a1, a2]: FilterCoefficients) {
  let z1 = 0;
  let z2 = 0;
  return (sample: number) => {
    const output = b0 * sample + z1;
    z1 = b1 * sample - a1 * output + z2;
    z2 = b2 * sample - a2 * output;
    return output;
  };
}

// BS.1770-5 Annex 1 K-weighting. Derive the two 48 kHz reference filters at
// the audio's native sample rate via the bilinear transform.
function kWeighting(sampleRate: number) {
  const shelfK = Math.tan(Math.PI * Math.min(1681.974450955533, sampleRate * 0.45) / sampleRate);
  const shelfQ = 0.7071752369554196;
  const highGain = 10 ** (3.999843853973347 / 20);
  const halfGain = highGain ** 0.4996667741545416;
  const shelfDivisor = 1 + shelfK / shelfQ + shelfK ** 2;
  const shelf = biquad([
    (highGain + halfGain * shelfK / shelfQ + shelfK ** 2) / shelfDivisor,
    2 * (shelfK ** 2 - highGain) / shelfDivisor,
    (highGain - halfGain * shelfK / shelfQ + shelfK ** 2) / shelfDivisor,
    2 * (shelfK ** 2 - 1) / shelfDivisor,
    (1 - shelfK / shelfQ + shelfK ** 2) / shelfDivisor,
  ]);
  const highPassK = Math.tan(Math.PI * Math.min(38.13547087602444, sampleRate * 0.45) / sampleRate);
  const highPassQ = 0.5003270373238773;
  const highPassDivisor = 1 + highPassK / highPassQ + highPassK ** 2;
  const highPass = biquad([
    1, -2, 1,
    2 * (highPassK ** 2 - 1) / highPassDivisor,
    (1 - highPassK / highPassQ + highPassK ** 2) / highPassDivisor,
  ]);
  return (sample: number) => highPass(shelf(sample));
}

const loudnessOffset = -0.691;
const absoluteGate = -70;
const binsPerLu = 100;
const minimumBin = -960 * binsPerLu;
const maximumBin = 800 * binsPerLu;
const binCount = maximumBin - minimumBin + 1;

function toLoudness(energy: number) {
  return loudnessOffset + 10 * Math.log10(energy);
}

function channelWeight(channel: number, channels: number) {
  // Conventional PCM speaker order: front L/R/C, optional LFE, surrounds.
  if (channels === 4) return channel < 2 ? 1 : 1.41;
  if (channels === 5) return channel < 3 ? 1 : 1.41;
  if (channels >= 6) return channel < 3 ? 1 : channel === 3 ? 0 : 1.41;
  return 1;
}

/**
 * Keep energy sums in 0.01 LU bins, including blocks below the absolute
 * gate. A gain change moves the absolute gate in source coordinates, so
 * previously excluded blocks can affect the measured output loudness.
 */
class LoudnessGate {
  // Bound storage independently of duration, across the usable Float32 signal range.
  private readonly counts = new Uint32Array(binCount + 1);
  private readonly energies = new Float64Array(binCount + 1);
  private first = binCount;
  private last = -1;

  add(energy: number) {
    if (!(energy > 0) || !Number.isFinite(energy)) return;
    const bin = Math.round(toLoudness(energy) * binsPerLu);
    const index = Math.min(binCount - 1, Math.max(0, bin - minimumBin));
    this.counts[index]++;
    this.energies[index] += energy;
    this.first = Math.min(this.first, index);
    this.last = Math.max(this.last, index);
  }

  summarize() {
    for (let index = this.last - 1; index >= this.first; index--) {
      this.counts[index] += this.counts[index + 1];
      this.energies[index] += this.energies[index + 1];
    }
  }

  private firstAbove(threshold: number) {
    const cutoff = Math.floor(threshold * binsPerLu) + 1 - minimumBin;
    return Math.min(this.last + 1, Math.max(this.first, cutoff));
  }

  private loudnessAbove(absoluteIndex: number) {
    if (!this.counts[absoluteIndex]) return -Infinity;
    const absoluteMean = this.energies[absoluteIndex] / this.counts[absoluteIndex];
    const relativeIndex = this.firstAbove(toLoudness(absoluteMean) - 10);
    const index = Math.max(absoluteIndex, relativeIndex);
    return toLoudness(this.energies[index] / this.counts[index]);
  }

  integrated() {
    return this.loudnessAbove(this.firstAbove(absoluteGate));
  }

  gainTo(target: number) {
    // Evaluate each distinct absolute-gated set. Within that set the
    // integrated level rises linearly with gain, so there is one candidate.
    // A bin entering the gate can lower the measured level, which rules
    // out binary search over gain. Checking the loudest bins first finds
    // the smallest gain that reaches the target.
    for (let index = this.last; index >= this.first; index--) {
      if (this.counts[index] === this.counts[index + 1]) continue;
      const gain = target - this.loudnessAbove(index);
      if (this.counts[this.firstAbove(absoluteGate - gain)] === this.counts[index]) return gain;
    }
    return 0;
  }
}

export async function measureAudio(
  stream: AudioStream,
  onProgress?: (fraction: number) => void,
  { peakOnly = false, targetLoudness }: { peakOnly?: boolean; targetLoudness?: number } = {},
) {
  const hop = Math.max(1, Math.round(stream.sampleRate * 0.1));
  const gate = peakOnly ? undefined : new LoudnessGate();
  const weights = gate ? Array.from({ length: stream.channels }, (_, channel) => channelWeight(channel, stream.channels)) : [];
  const filters = weights.map(() => kWeighting(stream.sampleRate));
  const hops = new Float64Array(4); // 400 ms blocks with a 100 ms hop.
  let hopIndex = 0;
  let hopFrames = 0;
  let hopEnergy = 0;
  let frames = 0;
  let peak = 0;
  for await (const chunk of stream.chunks()) {
    if (gate) {
      for (let index = 0; index < chunk[0].length; index++) {
        for (let channel = 0; channel < chunk.length; channel++) {
          const sample = chunk[channel][index];
          peak = Math.max(peak, Math.abs(sample));
          if (weights[channel]) {
            const weighted = filters[channel](sample);
            hopEnergy += weights[channel] * weighted * weighted;
          }
        }
        if (++hopFrames === hop) {
          hops[hopIndex % hops.length] = hopEnergy;
          if (++hopIndex >= hops.length) {
            const blockEnergy = hops[0] + hops[1] + hops[2] + hops[3];
            gate.add(blockEnergy / (hop * hops.length));
          }
          hopFrames = 0;
          hopEnergy = 0;
        }
      }
    } else {
      for (const channel of chunk) for (const sample of channel) peak = Math.max(peak, Math.abs(sample));
    }
    frames += chunk[0].length;
    onProgress?.(Math.min(1, frames / stream.frames));
  }
  if (gate && hopIndex < hops.length && frames) {
    // A shorter clip has no full gating block. Use its available mean square.
    gate.add((hops[0] + hops[1] + hops[2] + hopEnergy) / frames);
  }
  gate?.summarize();
  return {
    peak,
    loudness: gate?.integrated() ?? -Infinity,
    normalizationGainDb: targetLoudness === undefined ? 0 : gate?.gainTo(targetLoudness) ?? 0,
  };
}
