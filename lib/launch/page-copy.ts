export type Question = { question: string; answer: string };
export type Steps = [string, string, string];
export type PairNotes = [reason: string, question: string, answer: string, settings?: string];
export type Comparison = {
  columns: [string, string];
  rows: [label: string, source: string, result: string][];
};

export type FormatCopy = {
  intro: string;
  detail: string;
  reasons: [string, string, string?];
  comparison: [[string, string], [string, string], [string, string]];
  steps: Steps;
  quality: string;
  question: Question;
};
