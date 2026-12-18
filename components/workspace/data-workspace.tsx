'use client';

import { trackExport } from '@/lib/analytics/client';

import { useEffect, useRef, useState } from 'react';
import { wrap, type Remote } from 'comlink';
import { ArrowDown, ArrowUp, Download, PanelRight, Plus, Table2, Undo2 } from 'lucide-react';
import type { LaunchProps } from '../../lib/launch/workspace-launch';
import { dataTools, toggle } from '../../lib/tools/data';
import { defaults, type FileInfo, type Options, type Tool, type View } from '../../lib/tools/data/types';
import type { DataSession } from '../../lib/workers/data/engine';
import { startEngineWorker } from '../../lib/workers/start-engine-worker';
import { Button } from '../ui/button';
import { Tooltip, TooltipTrigger, TooltipContent } from '../ui/tooltip';
import { Card } from '../ui/card';
import { Notice } from '../ui/notice';
import { WorkspaceShell } from './workspace-shell';

type Result = ReturnType<DataSession['run']>;
const initialView = { query:'', sort:-1, desc:false };
const mobile = () => matchMedia('(width < 840px)').matches;

function Grid({ api, result, view, change, tool }: {
  api: Remote<DataSession>; result: Result; view: View; change: (v:View) => void; tool: Tool | null;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [start,setStart] = useState(0);
  const [total,setTotal] = useState(0);
  const [page,setPage] = useState<{start:number; rows:ReturnType<DataSession['window']>}>({start:0,rows:[]});
  useEffect(() => {
    let active = true;
    ref.current!.scrollTop = 0;
    setStart(0);
    void api.view(view).then(n => { if (active) setTotal(n); });
    return () => { active = false; };
  },[api,view,result]);
  useEffect(() => {
    let active = true;
    void api.window(start).then(rows => { if (active) setPage({start,rows}); });
    return () => { active = false; };
  },[api,view,result,start]);
  const spacer = (n:number) => n > 0 && <tr aria-hidden><td colSpan={result.columns.length+2} style={{height:n*36,padding:0,border:0}}/></tr>;
  return <div className="data-scroll" ref={ref} tabIndex={0} onScroll={e => {
    setStart(Math.max(0, Math.floor(e.currentTarget.scrollTop/720)*20 - 10));
  }}>
    <table aria-label="Data preview" aria-rowcount={total+1}>
      <thead><tr><th>#</th>{result.columns.map((label,i) => <th key={i}
        aria-sort={view.sort === i ? view.desc ? 'descending' : 'ascending' : 'none'}>
        <button title={label} onClick={() => change({...view,sort:i,desc:view.sort === i && !view.desc})}>
          {label}{view.sort === i && (view.desc ? <ArrowDown size={14}/> : <ArrowUp size={14}/>)}
        </button>
      </th>)}<th>Status</th></tr></thead>
      <tbody>{spacer(page.start)}
        {page.rows.map(({i,cells,tag},j) => <tr key={i} aria-rowindex={page.start+j+2} data-mark={tag ? tool : undefined}>
          <td>{i+1}</td>{result.columns.map((_,k) => {
            const value = String(cells[k] ?? '');
            return <td key={k} title={value} data-number={!!value.trim() && Number.isFinite(Number(value))}>{value}</td>;
          })}<td title={tag}>{tag && <span className="data-chip">{tag}</span>}</td>
        </tr>)}
        {spacer(total-page.start-page.rows.length)}
      </tbody>
    </table>
    {!total && <p className="p-4">No matching rows.</p>}
  </div>;
}

export function DataWorkspace({ embedded, tool: preset = 'dedupe', format }: LaunchProps<'data'>) {
  const input = useRef<HTMLInputElement>(null);
  const worker = useRef<Worker | null>(null);
  const api = useRef<Remote<DataSession> | null>(null);
  const [files,setFiles] = useState<FileInfo[]>([]);
  const [id,setId] = useState(0);
  const [sheets,setSheets] = useState<number[]>([]);
  const [tool,setTool] = useState<Tool | null>(preset === 'view' ? null : preset);
  const target = useRef(format);
  const [options,setOptions] = useState(defaults);
  const [result,setResult] = useState<Result>();
  const [view,setView] = useState<View>(initialView);
  const [open,setOpen] = useState(true);
  const [busy,setBusy] = useState('');
  const [error,setError] = useState('');
  const [valid,setValid] = useState(false);
  const file = files[id], sheet = sheets[id] ?? 0;
  const plugin = tool && dataTools.get(tool);
  const panel = useRef<HTMLElement>(null);
  const version = useRef(0);
  useEffect(() => {
    if (!embedded) {
      const params = new URLSearchParams(location.search);
      const launch = params.get('tool'), to = params.get('to');
      if (launch === 'view') setTool(null);
      else if (dataTools.list().some(t => t.id === launch)) setTool(launch as Tool);
      if (launch === 'convert' && (to === 'csv' || to === 'xlsx' || to === 'json' || to === 'tsv')) target.current = to;
    }
    const media = matchMedia('(width < 840px)');
    const resize = () => setOpen(!media.matches);
    resize();
    const key = (e:KeyboardEvent) => {
      if (e.ctrlKey && e.key === '.') { e.preventDefault(); setOpen(v => !v); }
      if (e.key === 'Escape' && mobile()) setOpen(false);
    };
    const outside = (e:PointerEvent) => {
      if (mobile() && e.target instanceof Element && !panel.current?.contains(e.target) &&
        !e.target.closest('.select-menu,.option-tip-content,.data-toggle')) setOpen(false);
    };
    media.addEventListener('change',resize);
    document.addEventListener('keydown',key);
    document.addEventListener('pointerdown',outside);
    return () => {
      media.removeEventListener('change',resize);
      document.removeEventListener('keydown',key);
      document.removeEventListener('pointerdown',outside);
      worker.current?.terminate();
    };
  },[embedded]);

  async function refresh(nextTool: Tool | null, next: Options, index=id, tab=sheet, command?: 'apply'|'undo') {
    const request = ++version.current;
    setTool(nextTool); setOptions(next); setValid(false); setError(''); setBusy('Preparing preview…');
    try {
      const update = async (name: Tool | null, settings: Options) => {
        const r = await api.current!.run(index,tab,name,settings,command);
        if (request !== version.current) return;
        setResult(r); setValid(true);
      };
      if (nextTool) await dataTools.get(nextTool).apply({ run:update },next);
      else await update(null,next);
    } catch (e) {
      if (request === version.current) setError((e as Error).message);
    } finally { if (request === version.current) setBusy(''); }
  }

  async function add(incoming: File[], selected = tool) {
    if (!incoming.length || busy) return;
    setBusy('Reading files…'); setError('');
    try {
      if (!api.current) {
        worker.current = await startEngineWorker('/workers/data.worker.js','Data');
        api.current = wrap<DataSession>(worker.current);
      }
      const all = await api.current.add(incoming);
      setFiles(all);
      if (!files.length) {
        const format = selected === 'convert' && target.current ? target.current :
          all[0].ext.startsWith('xls') ? 'csv' : 'xlsx';
        await refresh(selected,{...defaults,format,sheets:[0]},0,0);
      }
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(''); }
  }

  function pick(next: Tool | null) {
    setTool(next); setOpen(!!next); input.current?.click();
  }
  function choose(next: Tool) {
    setOpen(true);
    void refresh(next,{...defaults, sheets:[sheet], headers:result?.headers ?? true,
      format:result?.format === 'xlsx' ? 'csv' : 'xlsx'});
  }
  function select(index:number,tab:number) {
    setId(index); setSheets(old => { const copy = old.slice(); copy[index] = tab; return copy; });
    setView(initialView);
    const format = tool === 'convert' && target.current ? options.format :
      files[index].ext.startsWith('xls') ? 'csv' : 'xlsx';
    void refresh(tool,{...defaults,sheets:[tab],format},index,tab);
  }
  async function download() {
    setBusy('Creating download…');
    try {
      const blob = await api.current!.export();
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = file.name.replace(/\.[^.]+$/,'') + '-edited.' + result!.output.toLowerCase();
      link.click();
      trackExport('data', tool ?? 'view', file.name, link.download);
      setTimeout(() => URL.revokeObjectURL(link.href),60000);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(''); }
  }
  const label = open ? 'Hide side panel' : 'Show side panel';
  const control = <Tooltip><TooltipTrigger asChild>
    <Button className="data-toggle" variant="ghost" size="icon" aria-label={label} onClick={() => setOpen(!open)}><PanelRight/></Button>
  </TooltipTrigger><TooltipContent>{label} (Ctrl+.)</TooltipContent></Tooltip>;
  const change = (value:unknown) => void refresh(tool,value as Options);
  const commit = (command:'apply'|'undo') => {
    if (mobile() || tool !== 'dedupe') setOpen(false);
    setView(initialView);
    const active = tool === 'dedupe' ? tool : null;
    void refresh(active,active ? options : defaults,id,sheet,command);
  };
  return <WorkspaceShell embedded={embedded} title="Data" icon={Table2} picker={null} locked={!!busy} onFiles={add}
    description="Clean, convert and combine CSV, Excel and JSON. Files never leave your device.">
    <input aria-label="Add data files" ref={input} type="file" hidden multiple accept=".csv,.tsv,.xlsx,.xls,.json"
      onChange={e => { void add(Array.from(e.target.files ?? [])); e.target.value = ''; }}/>
    {error && (!open || !result) && <Notice variant="error" onDismiss={() => setError('')}>{error}</Notice>}
    <div role="status" className={busy ? 'data-progress' : 'hidden'}>{busy}</div>
    {!file || !result ? <Card className="workspace-card">
      <div className="data-empty">
        <Table2 size={36}/><h2>Drop CSV, Excel or JSON files here</h2>
        <p>CSV, TSV, XLSX, XLS or JSON · Up to 25 MB total</p>
        <Button disabled={!!busy} onClick={() => pick(tool)}><Plus/>Add files</Button>
        <div className="flex flex-wrap justify-center gap-2">
          <Button variant="outline" onClick={() => pick('dedupe')}>Remove duplicates</Button>
          <Button variant="outline" onClick={() => pick('convert')}>Convert CSV ↔ Excel</Button>
          <Button variant="outline" onClick={() => pick(null)}>View a file</Button>
        </div>
      </div>
    </Card> : <>
      <Card className="workspace-card data-main">
        <div className="data-row data-toolbar">
          <div className="data-tabs">{dataTools.list().map(t => <Button key={t.id} variant="ghost" aria-pressed={tool===t.id}
            onClick={() => choose(t.id as Tool)}>{t.name}</Button>)}</div>
          <div className="flex items-center gap-2">
            <input type="search" placeholder="Search rows" aria-label="Search rows" value={view.query}
              onChange={e => setView({...view,query:e.target.value})}/>
            {!open && control}
            <Button disabled={!!busy || !valid} onClick={download}><Download/>Export {result.output}</Button>
          </div>
        </div>
        <div className="data-row data-steps">
          <div className="data-tabs"><strong>Steps:</strong>{result.steps.map((step,i) => <span key={i}>
            {i > 0 && '→ '}<span className="data-chip">{step}</span></span>)}</div>
          {result.steps.length > 1 ? <Button variant="ghost" disabled={!!busy} onClick={() => commit('undo')}><Undo2/>Undo last step</Button> :
            <span>Each tool previews first. Choose Apply to add it here, then use the next tool.</span>}
        </div>
        <div className="data-body">
          <Grid api={api.current!} result={result} view={view} change={setView} tool={tool}/>
          {open && <aside ref={panel} className="workspace-context" data-sheet-open="true" aria-label="Tool options">
            <div className="panel-heading"><h2>{plugin?.name ?? 'Tool options'}</h2>{control}</div>
            {plugin ? <div className="option-fields"><plugin.OptionsPanel value={options} context={{columns:result.columns,sheets:result.split ? [] : file.sheets}}
              onChange={change} onApply={() => commit('apply')}/></div> : <p>Choose a tool to preview the next step.</p>}
            {error && <Notice variant="error">{error}</Notice>}
            {valid && plugin && <div className="data-summary" aria-live="polite">
              <strong>{result.summary}</strong>{result.note}
            </div>}
            {valid && result.action && <Button className="data-apply" disabled={!!busy} onClick={() => commit('apply')}>Apply: {result.action}</Button>}
          </aside>}
        </div>
        <div className="data-row data-status">
          <div className="data-tabs">{file.ext.startsWith('xls') && file.sheets.map((name,i) =>
            <Button variant="ghost" key={i} aria-pressed={i===sheet} onClick={() => select(id,i)}>{name}</Button>)}</div>
          <span>{result.count} rows · {result.columns.length} columns · {file.encoding} · {result.output}</span>
        </div>
      </Card>
      <Card className="workspace-card">
        <div className="panel-heading"><h2>Files <span className="file-count">{files.length}</span></h2><Button variant="outline" className="border-dashed"
          disabled={!!busy} onClick={() => input.current?.click()}><Plus/>Add files</Button></div>
        <div className="data-files">{files.map((f,i) => {
          const order = options.files.indexOf(i);
          return <button key={i} title={f.name} aria-pressed={id===i || order>=0} onClick={() => {
            if (tool !== 'merge') select(i,sheets[i] ?? 0);
            else if (i !== id) change({...options,files:toggle(options.files,i)});
          }}>
            <span className="data-chip">{f.ext.toUpperCase()}</span>
            <span><strong>{f.name}</strong>{tool==='merge' && (i===id ? 'Base · ' : order>=0 ? '#' + (order+2) + ' · ' : '')}
              {f.ext.startsWith('xls') ? f.sheets.length + ' sheets' : f.rows + ' rows'}</span>
          </button>;
        })}</div>
        {files.some(f => f.ext.startsWith('xls')) && <Notice variant="warning">Formulas export as saved values. Cells without saved results may be blank.</Notice>}
      </Card>
    </>}
  </WorkspaceShell>;
}
