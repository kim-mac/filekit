export const tips = {
  compare: ['Compare by', 'Compare all columns for identical rows, or pick the fields that identify a record.'],
  columns: ['Columns', 'Choose one or more fields. All selected fields must match.'],
  keep: ['Keep', 'Keep the first matching row, or the last if newer records are at the bottom.'],
  normalize: ['Ignore case and extra spaces', 'Treat different capitalization and repeated spaces as equal. Turn off for exact matches.'],
  format: ['Output format', 'Choose Excel for workbooks, JSON for apps, or CSV or TSV for plain text.'],
  headers: ['First row is headers', 'Use the first row for column names. Turn off if it contains data.'],
  sheets: ['Which sheets', 'The active sheet is included. Select additional sheets for one workbook or a ZIP of separate files.'],
  files: ['Files to merge', 'Select files below in order. Each file contributes its active sheet.'],
  source: ['Add source column', 'Include the original file name on each row to track where it came from.'],
  by: ['Split by', 'Choose row count for even batches or column value to group related records.'],
  count: ['Rows per file', 'Set the maximum data rows in each part. Headers are repeated separately.'],
  column: ['Column', 'Choose a field to create one file for each distinct value.'],
} as const;
