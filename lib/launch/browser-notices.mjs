export function browserNotices(markdown) {
  const row = /^\| `([^`]+)` \| ([^|]+) \| \[License\]\((\/licenses\/[^)]+)\) · \[Source\]\((https:\/\/[^)]+)\) \|\r?$/gm;
  return [...markdown.matchAll(row)].map(([, name, terms, license, source]) => ({ name, terms, license, source }));
}
