import { limit, parse, save, table, tooLarge, unique } from './files';
import type { Format, Options, Table, Tool, View } from '../../tools/data/types';

type State = { data: Table; format: Format; sheets: number[]; split?: Options; label: string };
type Book = { info: Awaited<ReturnType<typeof parse>>['info']; histories: State[][]; active: number };
const current = (book: Book, index = book.active) => book.histories[index].at(-1)!;
const size = (data: Table) => (data.rows.length + 1) * data.columns.length;
const output = (state: State) => state.split || state.sheets.length > 1 && state.format !== 'xlsx' ? 'ZIP' : state.format.toUpperCase();

function partition(data: Table, options: Options, tags?: string[]) {
  const groups = new Map<string, Table>();
  if (options.by === 'rows' && (!Number.isInteger(options.count) || options.count < 1)) throw Error('Enter a positive whole number.');
  data.rows.forEach((row,i) => {
    const name = options.by === 'rows' ? 'Part ' + (1 + Math.floor(i / options.count)) : String(row[options.column] ?? '') || 'Blank';
    if (!groups.has(name)) groups.set(name, { ...data, rows: [] });
    if (groups.size > 1000) throw Error('Choose settings that create up to 1,000 parts.');
    groups.get(name)!.rows.push(row);
    if (tags) tags[i] = options.by === 'rows' ? name : name + '.' + options.format;
  });
  return [...groups].map(([name,data]) => ({ name, data }));
}

function preview(books: Book[], id: number, tool: Tool | null, o: Options) {
  const book = books[id], state = current(book);
  const { data, format } = state, n = data.rows.length;
  const tags: string[] = [];
  let display = data, next: State | undefined, summary = '', note = '', action = '';
  if (tool === 'dedupe') {
    const seen = new Set<string>();
    const indices = o.compare === 'all' ? data.columns.map((_,i) => i) : o.columns;
    if (!indices.length) note = 'Pick at least one column.';
    else {
      for (let j = 0; j < n; j++) {
        const i = o.keep === 'last' ? n-1-j : j;
        const key = JSON.stringify(indices.map(k => {
          const value = String(data.rows[i][k] ?? '');
          return o.normalize ? value.trim().replace(/\s+/g,' ').toLowerCase() : value;
        }));
        if (seen.has(key)) tags[i] = 'Duplicate';
        else seen.add(key);
      }
      const count = n - seen.size, label = count + (count === 1 ? ' duplicate' : ' duplicates');
      summary = n + ' → ' + seen.size + ' rows';
      note = count ? label + ' found' : 'No duplicates left with these settings.';
      if (count) {
        action = 'remove ' + label;
        next = { ...state, data: { ...data, rows: data.rows.filter((_,i) => !tags[i]) }, label: 'Removed ' + label };
      }
    }
  } else if (tool === 'merge') {
    const sources = [id, ...o.files].map(i => books[i]);
    const columns = [...new Set(sources.flatMap(b => current(b).data.columns))];
    const width = columns.length + Number(o.source);
    const count = sources.reduce((sum,b) => sum + current(b).data.rows.length, 0);
    if (width > 512 || count > 250000 || count * width > limit) throw Error(tooLarge);
    if (!o.files.length) note = 'Select incoming files below in the order to append them.';
    else {
      const rows = sources.flatMap((b,j) => {
        const source = current(b).data;
        const indices = columns.map(c => source.columns.indexOf(c));
        return source.rows.map(row => {
          tags.push(j ? b.info.name : '');
          const values = indices.map(i => row[i] ?? null);
          if (o.source) values.push(b.info.name);
          return values;
        });
      });
      const names = o.source ? unique([...columns,'Source']) : columns;
      display = { columns: names, rows, header: names };
      action = 'merge ' + sources.length + ' files';
      summary = n + ' + ' + (rows.length-n) + ' → ' + rows.length + ' rows';
      note = 'Columns matched by header name.';
      next = { ...state, data: display, label: 'Merged ' + sources.length + ' files' };
    }
  } else if (tool === 'convert') {
    const sheets = state.split ? [book.active] : o.sheets.length ? o.sheets : [book.active];
    if (!!data.header !== o.headers) display = table(data.header ? [data.header,...data.rows] : data.rows, o.headers);
    next = { ...state, data: display, sheets, format: o.format, label: 'Output ' + o.format.toUpperCase() };
    action = 'convert to ' + o.format.toUpperCase();
    summary = format.toUpperCase() + ' → ' + output(next);
    note = sheets.length + (sheets.length === 1 ? ' sheet' : ' sheets') + ' · ' + display.rows.length + ' rows on this sheet';
  } else if (tool === 'split') {
    const split = { ...o, format };
    const parts = partition(data, split, tags);
    summary = n + ' rows → ' + parts.length + ' files';
    note = parts.length ? format.toUpperCase() + ' files in a ZIP' : 'No rows to split.';
    if (parts.length) {
      action = 'split into ' + parts.length + ' files';
      next = { ...state, split, sheets: [book.active], label: 'Split ZIP' };
    }
  }
  return { display, next, tags, action, summary, note };
}

export class DataSession {
  private books: Book[] = [];
  private bytes = 0;
  private id = 0;
  private result?: ReturnType<typeof preview>;
  private order: number[] = [];

  async add(files: File[]) {
    const bytes = files.reduce((sum,f) => sum + f.size, this.bytes);
    if (bytes > 25_000_000) throw Error(tooLarge);
    const added: Book[] = [];
    let cells = this.books.flatMap(b => b.histories).reduce((n,h) => n + size(h[0].data),0);
    for (const file of files) {
      const { info, tables, format } = await parse(file);
      cells += tables.reduce((n,t) => n + size(t),0);
      if (cells > limit) throw Error(tooLarge);
      added.push({ info, active: 0, histories: tables.map((data,i) => [{ data, format, sheets: [i], label: 'Original' }]) });
    }
    this.bytes = bytes;
    this.books.push(...added);
    return this.books.map(b => b.info);
  }

  run(id: number, sheet: number, tool: Tool | null, options: Options, command?: 'apply' | 'undo') {
    const book = this.books[id];
    this.id = id;
    book.active = sheet;
    const history = book.histories[sheet];
    if (command === 'undo' && history.length > 1) history.pop();
    if (command === 'apply' && this.result?.next) {
      if (history.length > 100) throw Error('Up to 100 steps per sheet. Export the result to continue.');
      history.push(this.result.next);
    }
    // Keep the previous grid readable while invalid options are corrected.
    const state = current(book);
    const result = this.result = preview(this.books,id,tool,options);
    return { columns: result.display.columns, count: result.display.rows.length, output: output(state),
      steps: history.map(s => s.label), action: result.action, summary: result.summary, note: result.note,
      split: !!state.split, format: state.format, headers: !!state.data.header, sheets: state.sheets };
  }

  view({query,sort,desc}: View) {
    const rows = this.result!.display.rows;
    const match = query.toLowerCase();
    this.order = rows.map((_,i) => i);
    if (match) this.order = this.order.filter(i => rows[i].some(c => String(c ?? '').toLowerCase().includes(match)));
    if (sort >= 0) {
      const collator = new Intl.Collator(undefined,{ numeric: true });
      this.order.sort((a,b) => (desc ? -1 : 1) * collator.compare(String(rows[a][sort] ?? ''),String(rows[b][sort] ?? '')));
    }
    return this.order.length;
  }

  window(start: number) {
    const { display, tags } = this.result!;
    return this.order.slice(start,start+70).map(i => ({ i, cells: display.rows[i], tag: tags[i] }));
  }

  export() {
    const book = this.books[this.id], state = current(book);
    const parts = state.split ? partition(state.data,state.split) : state.sheets.map(i => {
      const data = current(book,i).data;
      return { name: book.info.sheets[i], data: !!data.header === !!state.data.header ? data :
        table(data.header ? [data.header,...data.rows] : data.rows, !!state.data.header) };
    });
    return save(parts,state.format,!!state.split);
  }
}
