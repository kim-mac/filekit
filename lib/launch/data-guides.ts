import type { Guide } from './task-guides';

const limits = 'Keep all open files within 25 MB and 2 million cells combined. Each table can have up to 250,000 data rows and 512 columns.';
const formulas = 'Excel formulas export as saved values. A cell without a saved result may be blank.';

export const dataGuides: Guide[] = [
  {
    slug: 'remove-duplicates-excel', task: 'Remove Duplicates in Excel', phrase: 'remove duplicates in Excel',
    workspace: { category: 'data', tool: 'dedupe' },
    detail: 'Find repeated rows in a worksheet or CSV and choose which copy to keep.',
    answer: 'Remove duplicates in Excel or CSV files by comparing whole rows or just the columns that identify a record. Review the rows marked Duplicate before you apply the change.',
    reasons: ['Count each order once after combining reports.', 'Keep the latest address for each customer when the newest entries come last.'],
    comparison: { columns: ['All columns', 'Pick columns'], rows: [
      ['Match', 'Every field agrees', 'Only the chosen fields agree'],
      ['Same ID, new address', 'Keep both rows', 'Keep one if comparing ID alone'],
      ['Best for', 'Repeated imports', 'One record per customer'],
    ] },
    steps: ['Open the Excel file or CSV and check the active table.', 'Choose the columns and which match to keep. Review the duplicate count.', 'Apply the removal and export the cleaned sheet or CSV.'],
    guide: {
      settings: ['Start with All columns and First match. Use Last match when updates appear below older records.', 'Turn off Ignore case and extra spaces for case-sensitive codes.'],
      troubleshooting: ['If two different people share a name, compare a second field such as email.', limits],
    },
    faq: [
      { question: 'Does sorting change which match comes first?', answer: 'No. The comparison uses the original row order, even when the preview is sorted.' },
      { question: 'Will the workbook keep its formulas?', answer: formulas + ' Save the cleaned table as a separate file.' },
    ],
  },
  {
    slug: 'csv-to-excel', task: 'CSV to Excel Converter', phrase: 'convert CSV to Excel',
    workspace: { category: 'data', tool: 'convert', format: 'xlsx' },
    detail: 'Turn delimited text into an XLSX worksheet and preserve leading zeros.',
    answer: 'Convert CSV to Excel with one column per field. FileKit reads CSV fields as text, so a product code such as 000031 keeps all six digits in the XLSX file.',
    reasons: ['Send a workbook that opens without a delimiter prompt.', 'Keep long account numbers and postal codes exactly as written.'],
    comparison: { columns: ['CSV', 'XLSX export'], rows: [
      ['Column boundaries', 'A separator between fields', 'Individual spreadsheet cells'],
      ['Product codes', 'An importer may guess a number', 'Stored as text'],
      ['Layout', 'Lines of text', 'One worksheet'],
    ] },
    steps: ['Open a CSV and check that each heading has its own column.', 'Leave Excel (.xlsx) selected and choose Apply to convert to XLSX.', 'Select Export XLSX and open the workbook to check a code with leading zeros.'],
    guide: {
      settings: ['Leave First row is headers on for a named header row.', 'Check the detected separator below the table before converting.'],
      troubleshooting: ['If quantities do not add up in Excel, convert just those cells from text to numbers there.', limits],
    },
    faq: [
      { question: 'Can I convert a semicolon-separated CSV to XLSX?', answer: 'Yes. The reader checks for commas, semicolons, tabs and pipes in the first record.' },
      { question: 'Will an equals sign start a calculation?', answer: 'CSV fields become text cells, including fields that begin with an equals sign.' },
    ],
  },
  {
    slug: 'xlsx-to-csv', task: 'XLSX to CSV Converter', phrase: 'convert XLSX to CSV',
    workspace: { category: 'data', tool: 'convert', format: 'csv' },
    detail: 'Save one Excel sheet per CSV or download several sheets together in a ZIP.',
    answer: 'Convert Excel to CSV by selecting the worksheet you need. Each CSV holds one table. If you select several sheets, FileKit puts one CSV per sheet in a single ZIP download.',
    reasons: ['Prepare one worksheet for a database import.', 'Keep monthly tabs separate when moving records into a text-based system.'],
    comparison: { columns: ['One sheet', 'Several sheets'], rows: [
      ['Selection', 'Active tab only', 'Active tab plus checked sheets'],
      ['Download', 'CSV', 'ZIP'],
      ['Import', 'Open the CSV directly', 'Extract and import each CSV'],
    ] },
    steps: ['Open the XLSX workbook and select a tab below the table.', 'With CSV selected, check any additional sheets under Which sheets.', 'Apply the conversion, then choose Export CSV or Export ZIP.'],
    guide: {
      settings: ['For one CSV, keep only the active sheet checked.', 'Check that the first line contains the headings your importer expects.'],
      troubleshooting: ['If calculated totals are missing, recalculate and save the source workbook before opening it again.', limits],
    },
    faq: [
      { question: 'Can I combine two tabs in the same CSV?', answer: 'Selecting two tabs produces two files. To stack their rows, extract the CSVs and use Merge files.' },
      { question: 'What happens to formulas and formatting?', answer: formulas + ' CSV has no colors, charts or cell styles.' },
    ],
  },
  {
    slug: 'json-to-csv', task: 'JSON to CSV Converter', phrase: 'convert JSON to CSV',
    workspace: { category: 'data', tool: 'convert', format: 'csv' },
    detail: 'Turn an array of objects into rows with a header for each property.',
    answer: 'Convert JSON to CSV by opening an array of objects. Each object becomes a row. A key that first appears halfway through the array still gets a column, with empty fields in earlier rows.',
    reasons: ['Inspect a list of records in a spreadsheet.', 'Make occasional fields visible alongside the fields every record shares.'],
    comparison: { columns: ['JSON input', 'CSV output'], rows: [
      ['Object', 'Named properties', 'One row under shared headers'],
      ['Missing property', 'Key omitted', 'Empty field'],
      ['Nested list', 'Array', 'JSON text in one field'],
    ] },
    steps: ['Open a JSON file containing an array of objects.', 'Check the column names in Convert and leave CSV selected.', 'Apply the conversion and choose Export CSV.'],
    guide: {
      settings: ['Use the generated headers so each value has a named field.', 'Check a record containing commas to see how its text fits in one cell.'],
      troubleshooting: ['If your file starts with a wrapper object, save the array inside it as a separate JSON file first.', limits],
    },
    faq: [
      { question: 'Will nested objects turn into extra columns?', answer: 'No. Each nested object stays together as JSON text in a single CSV field.' },
      { question: 'Can I distinguish null from an empty string in the CSV?', answer: 'Both export as empty fields. Keep the JSON source if that distinction matters.' },
    ],
  },
  {
    slug: 'csv-to-json', task: 'CSV to JSON Converter', phrase: 'convert CSV to JSON',
    workspace: { category: 'data', tool: 'convert', format: 'json' },
    detail: 'Use column headings as keys and save one object per data row.',
    answer: 'Convert CSV to JSON for an app that expects a single array of records. A CSV headed SKU, Store and Units produces an object with those three keys for each row.',
    reasons: ['Give each value a name so an app can look it up by key.', 'Preserve identifiers such as 007 as strings.'],
    comparison: { columns: ['Headers on', 'Headers off'], rows: [
      ['First record', 'Names the keys', 'Becomes the first object'],
      ['Key example', 'SKU', 'Column 1'],
      ['Use for', 'A labeled report', 'A file that starts with data'],
    ] },
    steps: ['Open your CSV and inspect the first row.', 'Set First row is headers to match your file and confirm JSON as the output format.', 'Apply the conversion and download the array with Export JSON.'],
    guide: {
      settings: ['Turn off First row is headers if the first line contains a record.', 'Use unique column names to get predictable property names.'],
      troubleshooting: ['If a key ends in _2, check the CSV for repeated headings.', limits],
    },
    faq: [
      { question: 'Will 42 become a JSON number?', answer: 'CSV values are read as text. The output contains the string “42”, so convert numeric fields in the receiving app if needed.' },
      { question: 'Does this produce JSON Lines?', answer: 'The result is one JSON array with square brackets around the objects. JSON Lines requires a separate object on each line.' },
    ],
  },
  {
    slug: 'json-to-excel', task: 'JSON to Excel Converter', phrase: 'convert JSON to Excel',
    workspace: { category: 'data', tool: 'convert', format: 'xlsx' },
    detail: 'Put JSON records into an XLSX sheet with named columns and numeric cells.',
    answer: 'Convert JSON to Excel to work with an array of objects in a worksheet. Numeric quantities become number cells, while quoted identifiers such as “0042” stay text.',
    reasons: ['Send a readable stock list to someone who works in Excel.', 'Keep numeric quantities ready for totals in the new workbook.'],
    comparison: { columns: ['JSON value', 'Excel cell'], rows: [
      ['Quantity', '42', 'Number'],
      ['Quoted code', '“0042”', 'Text with both zeros'],
      ['Missing field', 'No key', 'Blank cell'],
    ] },
    steps: ['Choose a JSON array with one object per record.', 'Review the property names and leave Excel (.xlsx) selected.', 'Apply the XLSX conversion and select Export XLSX.'],
    guide: {
      settings: ['Keep the generated key names as headings.', 'Compare a quantity with an identifier before saving. Quotation marks in the source determine which values are text.'],
      troubleshooting: ['For a separate column per nested property, move those properties to the top level in the source first.', limits],
    },
    faq: [
      { question: 'Does each object become a separate sheet?', answer: 'All objects in the array share a single worksheet. Each object occupies one row.' },
      { question: 'Can I open a list of plain numbers?', answer: 'Each item needs a key. For a list of prices, wrap each price in an object with a price property.' },
    ],
  },
  {
    slug: 'csv-viewer', task: 'CSV Viewer', phrase: 'open a CSV file',
    workspace: { category: 'data', tool: 'view' },
    detail: 'Search rows, sort columns and check the detected encoding and delimiter.',
    answer: 'Open a CSV file in the browser to see its rows and columns. The CSV viewer detects the encoding and delimiter, displays them below the table and lets you search or sort without changing the file.',
    reasons: ['Check accented names before importing a contact list.', 'Find a single order in a long report without scrolling through every row.'],
    comparison: { columns: ['Search rows', 'Sort a column'], rows: [
      ['Action', 'Enter part of a value', 'Select a column heading'],
      ['Visible rows', 'Only matching records', 'Same records in a new order'],
      ['Next step', 'Clear the search to see all rows', 'Select again to reverse the order'],
    ] },
    steps: ['Drop a CSV into the viewer and check the status below the table.', 'Select a column heading to sort the rows.', 'Type a value in Search rows and clear it when you finish.'],
    guide: {
      settings: ['The first record determines the separator. The viewer checks commas, semicolons, tabs and pipes.', 'It recognizes UTF-16 with a byte order mark, tries UTF-8 and falls back to Windows-1252.'],
      troubleshooting: ['If everything appears in one column, check that the first line uses the same separator as the records below it.', limits],
    },
    faq: [
      { question: 'Does search check every column?', answer: 'Yes. It looks for your text anywhere in a row and ignores capitalization.' },
      { question: 'Can I export just the search results?', answer: 'Search and sort affect the preview only. Export includes the full table in its original order unless you apply an edit.' },
    ],
  },
  {
    slug: 'excel-viewer', task: 'Excel Viewer', phrase: 'open an Excel workbook',
    workspace: { category: 'data', tool: 'view' },
    detail: 'Browse XLSX and XLS worksheets, switch tabs and inspect saved values.',
    answer: 'Use the XLSX viewer to open an Excel workbook and move between sheets using the tabs below the table. Check a total on one tab, then switch to another to look up the underlying records.',
    reasons: ['Read a workbook on a device without a spreadsheet app.', 'Check which worksheet holds the records you need before exporting.'],
    comparison: { columns: ['Workbook', 'Table preview'], rows: [
      ['Navigation', 'Named worksheets', 'Tabs for sheets with data'],
      ['Calculated cells', 'Can contain formulas', 'Saved results'],
      ['Appearance', 'Custom layout and charts', 'Rows and columns of values'],
    ] },
    steps: ['Open an XLSX or XLS file in the Excel viewer.', 'Select a sheet tab below the grid and check its row count.', 'Search the active sheet or select a heading to sort its values.'],
    guide: {
      settings: ['Choose the tab first. Changing sheets clears the current search and sort.', 'Leave all tools unselected to read the sheet without previewing edits.'],
      troubleshooting: ['If a tab is missing, check whether it contains any data. Empty sheets are skipped.', 'Workbooks must also fit within 128 MB of uncompressed ZIP contents. ' + limits],
    },
    faq: [
      { question: 'Does the viewer recalculate my workbook?', answer: 'No. ' + formulas },
      { question: 'What does Export XLSX include while viewing?', answer: 'It saves a table of values from the active sheet. Keep the source workbook for its other sheets, formulas, formatting and charts.' },
    ],
  },
  {
    slug: 'merge-csv-files', task: 'Merge CSV Files', phrase: 'merge CSV files',
    workspace: { category: 'data', tool: 'merge' },
    detail: 'Append rows in order and line up columns by header name.',
    answer: 'Combine CSV files into one table by choosing a base file and selecting the rest in order. FileKit matches columns by header name, so a City column can move from second to fourth place between files.',
    reasons: ['Stack weekly sales reports under one header row.', 'Track where each record came from with a source column.'],
    comparison: { columns: ['Matching headers', 'Different headers'], rows: [
      ['Column order', 'Follows the base file', 'Adds new names at the end'],
      ['Missing values', 'Fields line up by name', 'Missing fields stay blank'],
      ['Example', 'City maps to City', 'City and Town are separate'],
    ] },
    steps: ['Add two or more CSVs with the base file first.', 'In Files, select each additional file in the order you want its rows appended.', 'Check the combined row count, apply the merge and choose Export CSV.'],
    guide: {
      settings: ['Enable Add source column to keep each original filename beside its records.', 'Compare the header spelling in each file before merging.'],
      troubleshooting: ['If Apply is missing, select at least one incoming file below the table.', 'The combined table must also fit the row and column limits. ' + limits],
    },
    faq: [
      { question: 'Does merging join rows by customer ID?', answer: 'Merge files appends rows. Two rows with the same customer ID remain separate records.' },
      { question: 'Will repeated header lines appear in the middle?', answer: 'The first line of each file supplies column names. The result has a single header row.' },
    ],
  },
  {
    slug: 'split-csv', task: 'Split CSV by Row Count', phrase: 'split a CSV by row count',
    workspace: { category: 'data', tool: 'split' },
    detail: 'Divide a table into smaller CSVs with a header in every part.',
    answer: 'Split a CSV into batches by setting the maximum number of data rows per file. A 2,345-row table split at 1,000 produces two full files and a final file of 345 rows, all in one ZIP.',
    reasons: ['Stay within a row limit on each import.', 'Divide a review queue into batches without copying headers by hand.'],
    comparison: { columns: ['Row count', 'Column value'], rows: [
      ['Boundary', 'After a fixed number of records', 'One group per distinct value'],
      ['Part size', 'Capped at your row count', 'Depends on the group'],
      ['Example', '1,000 orders per file', 'One file per region'],
    ] },
    steps: ['Open the CSV with Split file selected.', 'Leave Row count selected and enter the maximum rows per file.', 'Review the number of parts, apply the split and choose Export ZIP.'],
    guide: {
      settings: ['Start with 1,000 rows per file. Each part repeats the header separately.', 'Use a smaller count if an importer includes the header in its row limit.'],
      troubleshooting: ['Increase the row count if the split would create more than 1,000 parts.', limits],
    },
    faq: [
      { question: 'Can I split by file size in megabytes?', answer: 'The count controls records. A batch with long descriptions can take more bytes than one with short codes.' },
      { question: 'Does a line break inside a quoted field start a new part?', answer: 'No. A quoted field can span lines. Its entire record stays together in one CSV.' },
    ],
  },
  {
    slug: 'xls-to-xlsx', task: 'XLS to XLSX Converter', phrase: 'convert XLS to XLSX',
    workspace: { category: 'data', tool: 'convert', format: 'xlsx' },
    detail: 'Move saved values from older Excel sheets into a modern workbook.',
    answer: 'Convert XLS to XLSX when you need the data from an older Excel file in a modern workbook. Select the sheets you want to carry over. Keep the original for formulas, macros and layout.',
    reasons: ['Prepare an old inventory list for an importer that requires XLSX.', 'Bring selected years of archived records into one workbook.'],
    comparison: { columns: ['Legacy XLS', 'New XLSX'], rows: [
      ['Storage', 'Binary workbook', 'Compressed XML workbook'],
      ['Sheets', 'Original tabs', 'Selected data sheets'],
      ['Calculations', 'May include formulas', 'Saved values only'],
    ] },
    steps: ['Open the XLS file and inspect the first sheet.', 'Confirm Excel (.xlsx) and check any additional sheets to include.', 'Apply the conversion, export XLSX and verify the tabs and totals in the copy.'],
    guide: {
      settings: ['Check Which sheets before applying. The active sheet is always included.', 'Compare a few dates and identifiers with the original because display formats can change.'],
      troubleshooting: ['If a file will not open, check that it is an Excel workbook. Renaming a text file to .xls does not convert it.', limits],
    },
    faq: [
      { question: 'Will my formulas still update?', answer: formulas + ' Recalculate the original first if its totals are out of date.' },
      { question: 'Can I use this for a workbook with macros?', answer: 'Use the copy for the table values only. Macros, charts and custom workbook styling do not carry over.' },
    ],
  },
];
