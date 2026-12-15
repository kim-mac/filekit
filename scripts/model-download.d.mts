type Pin = { bytes: number; sha256: string };
type Asset = Pin & { filename: string; file: string; sources: string[][]; supplied?: string };
export function background(tier: string): Asset;
export function ocrPack(repo: string, revision: string, code: string, asset: Pin): Asset;
export function acquire(asset: Asset, options?: { wait?: (delay: number) => Promise<void>; publishing?: boolean }): Promise<string>;
