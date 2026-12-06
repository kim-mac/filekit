export async function searchImageQuality<T extends { size: number }>(
  target: number,
  min: number,
  max: number,
  encode: (quality: number) => Promise<T>,
): Promise<T> {
  const minimum = await encode(min);
  if (minimum.size > target || min === max) return minimum;
  const maximum = await encode(max);
  if (maximum.size <= target) return maximum;

  let best = minimum;
  let low = min + 1;
  let high = max - 1;
  while (low <= high) {
    const quality = Math.floor((low + high) / 2);
    const candidate = await encode(quality);
    if (candidate.size <= target) {
      best = candidate;
      low = quality + 1;
    } else {
      high = quality - 1;
    }
  }
  return best;
}

export function chooseCompression<T extends { size: number }>(encoded: T, original: T | undefined, limit: number): T | undefined {
  if (original && original.size <= limit && original.size <= encoded.size) return original;
  if (encoded.size <= limit) return encoded;
}
