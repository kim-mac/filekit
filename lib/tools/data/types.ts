export type Format = 'csv' | 'tsv' | 'xlsx' | 'json';
export type Tool = 'dedupe' | 'convert' | 'merge' | 'split';
export type Options = {
  compare: string; columns: number[]; keep: string; normalize: boolean;
  format: Format; headers: boolean; sheets: number[];
  files: number[]; source: boolean;
  by: string; count: number; column: number;
};
export const defaults: Options = {
  compare: 'all', columns: [], keep: 'first', normalize: true,
  format: 'xlsx', headers: true, sheets: [], files: [], source: false,
  by: 'rows', count: 1000, column: 0,
};
export type Cell = string | number | boolean | null;
export type Table = { columns: string[]; rows: Cell[][]; header: Cell[] | null };
export type View = { query: string; sort: number; desc: boolean };
export type FileInfo = { name: string; ext: string; encoding: string; sheets: string[]; rows: number };
export type Context = { columns: string[]; sheets: string[] };
