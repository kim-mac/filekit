import { ArrowRightLeft, CopyMinus, Merge, Split } from 'lucide-react';
import { OptionCheckbox, OptionField, OptionLabel } from '../../../components/ui/option-tip';
import { Checkbox } from '../../../components/ui/checkbox';
import { Select, SelectOption } from '../../../components/ui/select';
import { CategoryRegistry } from '../../core/registry';
import { defaults, type Context, type Options, type Tool } from './types';
import { tips } from './option-tips';

export function toggle(list: number[], i: number) {
  return list.includes(i) ? list.filter(n => n !== i) : [...list,i];
}

type Operation = { run: (tool: Tool, options: Options) => Promise<void> };
export const dataTools = new CategoryRegistry<Operation, Context>('data');
for (const [id,name,icon] of [
  ['dedupe','Remove duplicates',CopyMinus], ['convert','Convert',ArrowRightLeft],
  ['merge','Merge files',Merge], ['split','Split file',Split],
] as const) {
  dataTools.register<Options>({
    id, name, icon, category: 'data', defaultOptions: defaults,
    parseOptions: value => ({ ...defaults, ...value as Partial<Options> }),
    async apply(input, options) { await input.run(id,options); return input; },
    OptionsPanel({ value: o, context, onChange }) {
      function select(key: 'compare'|'keep'|'format'|'by'|'column', items: [string,string][]) {
        return <OptionField tip={tips[key]}>
          <Select value={String(o[key])} onValueChange={v => onChange({...o,[key]:key === 'column' ? Number(v) : v})}>
            {items.map(([value,label]) => <SelectOption key={value} value={value}>{label}</SelectOption>)}
          </Select>
        </OptionField>;
      }
      function check(key: 'normalize'|'headers'|'source') {
        return <OptionCheckbox role="switch" tip={tips[key]} checked={o[key]} onChange={e => onChange({...o,[key]:e.target.checked})} />;
      }
      function list(key: 'columns'|'sheets') {
        return <fieldset><legend><OptionLabel tip={tips[key]}/></legend>
          {context[key].map((label,i) => <label key={i} className="flex items-center gap-2">
            <Checkbox checked={o[key].includes(i)} disabled={key === 'sheets' && i === o.sheets[0]}
              onChange={() => onChange({...o,[key]:toggle(o[key],i)})}/>{label}
          </label>)}
        </fieldset>;
      }
      if (id === 'dedupe') return <>
        {select('compare',[['all','All columns'],['pick','Pick columns']])}
        {o.compare === 'pick' && list('columns')}
        {select('keep',[['first','First match'],['last','Last match']])}
        {check('normalize')}
      </>;
      if (id === 'convert') return <>
        {select('format',[['csv','CSV'],['xlsx','Excel (.xlsx)'],['json','JSON'],['tsv','TSV']])}
        {check('headers')}{context.sheets.length > 1 && list('sheets')}
      </>;
      if (id === 'merge') return <><OptionLabel tip={tips.files}/><p>Select incoming files below in order.</p>{check('source')}</>;
      return <>{select('by',[['rows','Row count'],['value','Column value']])}
        {o.by === 'rows' ? <OptionField tip={tips.count}><input type="number" min="1" value={o.count || ''}
          onChange={e => onChange({...o,count:Number(e.target.value)})}/></OptionField> :
          select('column',context.columns.map((label,i) => [String(i),label]))}</>;
    },
  });
}
