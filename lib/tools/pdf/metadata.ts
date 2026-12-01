export const PDF_METADATA_FIELDS = [
  { key: 'title', label: 'Title' },
  { key: 'author', label: 'Author' },
  { key: 'subject', label: 'Subject' },
  { key: 'keywords', label: 'Keywords' },
  { key: 'creator', label: 'Creator' },
  { key: 'producer', label: 'Producer' },
  { key: 'creationDate', label: 'Creation date', date: true },
  { key: 'modificationDate', label: 'Modification date', date: true },
] as const;

export type PdfMetadata = Record<typeof PDF_METADATA_FIELDS[number]['key'], string>;

export function emptyPdfMetadata(): PdfMetadata {
  return { title: '', author: '', subject: '', keywords: '', creator: '', producer: '', creationDate: '', modificationDate: '' };
}

export function parsePdfMetadataDate(value: string): Date | undefined {
  const match = /^(\d{4}-\d\d-\d\d)(T(?:[01]\d|2[0-3]):\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d))?$/.exec(value.trim());
  if (!match) return;
  const [, day, time = 'T00:00:00Z'] = match;
  const calendar = new Date(`${day}T00:00:00Z`);
  if (!Number.isFinite(calendar.getTime()) || calendar.toISOString().slice(0, 10) !== day) return;
  const date = new Date(day + time);
  const year = date.getUTCFullYear();
  if (year >= 1 && year <= 9999) return date;
}

export function validatePdfMetadata(value: PdfMetadata): string | undefined {
  for (const field of PDF_METADATA_FIELDS) {
    const text = value[field.key];
    if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/u.test(text)) {
      return `${field.label} contains an unsupported character.`;
    }
    if ('date' in field && text.trim() && !parsePdfMetadataDate(text)) {
      return `${field.label} must use YYYY-MM-DD or an ISO timestamp with a time zone.`;
    }
  }
}
