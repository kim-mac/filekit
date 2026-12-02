export const ocrLanguages = {
  eng: 'English',
  spa: 'Spanish',
  fra: 'French',
  deu: 'German',
  por: 'Portuguese',
  hin: 'Hindi',
  chi_sim: 'Chinese (Simplified)',
  jpn: 'Japanese',
  ara: 'Arabic',
} as const;

export interface OcrOptions {
  quality: 'auto' | 'fast' | 'accurate';
  language: keyof typeof ocrLanguages;
  alsoEnglish: boolean;
  allPages: boolean;
}

export interface ConversionOptions {
  format: 'txt' | 'md' | 'docx';
  pageBreaks: boolean;
  wordMode: 'editable' | 'exact';
  exactText: boolean;
  allowMissing: boolean;
}

export const ocrQuality = (quality: OcrOptions['quality'], mobile: boolean) =>
  quality === 'auto' ? (mobile ? 'fast' : 'accurate') : quality;
