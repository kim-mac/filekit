export const areas: Record<'image' | 'pdf' | 'audio' | 'video' | 'pages', string[]>;
export function specPath(name: string): string;
export function affectedSpecs(files: Iterable<string>): string[];
export function gitPaths(...args: string[]): string[];
