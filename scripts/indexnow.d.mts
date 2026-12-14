export function changedUrls(before: string, after: string, redirects: string): string[];
export function notifyIndexNow(urlList: string[], key: string, sha: string, wait?: (ms: number) => Promise<void>): Promise<void>;
