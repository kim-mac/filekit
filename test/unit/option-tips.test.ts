import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { expect, it } from 'vitest';
import type { OptionTipText } from '../../components/ui/option-tip';
import { audioTools } from '../../lib/tools/audio';
import { audioOptionTips } from '../../lib/tools/audio/option-tips';
import { imageTools } from '../../lib/tools/image';
import { imageOptionTips } from '../../lib/tools/image/option-tips';
import { pdfTools } from '../../lib/tools/pdf';
import { pdfOptionTips } from '../../lib/tools/pdf/option-tips';

const fieldComponents = new Set([
  'OptionField', 'OptionCheckbox', 'AudioSelect', 'AudioNumber', 'AudioCheck', 'TimeField',
  'ColorField', 'Choice', 'Field', 'Numeric', 'Colors', 'FilePicker', 'NumericField', 'VideoSelect', 'Check',
]);
const choiceComponents = new Set(['ChoiceGroup', 'RadioGroup', 'RadioGroupItem', 'Toggle']);
const nativeControls = new Set(['input', 'select', 'textarea', 'Select', 'Slider']);
const sources = [
  ...['image', 'audio', 'pdf', 'video'].flatMap(category => {
    const directory = join('lib', 'tools', category);
    return readdirSync(directory).filter(file => file.endsWith('.tsx')).map(file => join(directory, file));
  }),
  ...[
    'image-workspace.tsx', 'audio/audio-workspace.tsx', 'audio/audio-export-settings.tsx', 'pdf/pdf-workspace.tsx', 'pdf/embed-editor-properties.tsx',
    'pdf/embed-editor-session.tsx', 'pdf/password-dialog.tsx', 'pdf/pdf-signatures.tsx',
  ].map(file => join('components', 'workspace', file)),
];

// UI mechanics and generic field implementations. Options passed into a field
// implementation are checked at every call site, including conditional branches.
const nonOptions: Record<string, readonly string[]> = {
  'audio-workspace.tsx': ['aria-label="Audio and video files"'],
  'image-workspace.tsx': ['aria-label="Image files"', 'aria-label="Compare"', 'aria-pressed={viewport.'],
  'ocr-panel.tsx': ['<textarea id={textId} ref={textBox}'],
  'text-canvas.tsx': ['<textarea ref={editor}', 'aria-pressed={selected}'],
  'text-panel.tsx': ['aria-pressed={item.id === layer?.id}'],
  'pdf-workspace.tsx': ['aria-label="PDF and image files"', 'aria-pressed={currentView', 'pressed={multi}'],
  'embed-editor-session.tsx': ['aria-label="Page zoom"', 'aria-label="Search document text"'],
  'video/panels.tsx': ['aria-label={`${tip[0]} slider`}'],
};

function opening(node: ts.Node) {
  if (ts.isJsxElement(node)) return node.openingElement;
  if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) return node;
}

function tipLabel(node: ts.Node): boolean {
  const element = opening(node);
  return Boolean(element?.tagName.getText() === 'OptionLabel' && hasTip(element))
    || (ts.isJsxElement(node) && node.children.some(tipLabel));
}

function hasTip(node: ts.JsxOpeningLikeElement) {
  return node.attributes.properties.some(attribute => ts.isJsxAttribute(attribute)
    && attribute.name.getText() === 'tip' && Boolean(attribute.initializer));
}

function hasOneField(node: ts.Node) {
  let count = 0;
  function visit(child: ts.Node) {
    if (ts.isJsxOpeningElement(child) || ts.isJsxSelfClosingElement(child)) {
      const tag = child.tagName.getText();
      if (nativeControls.has(tag) || fieldComponents.has(tag)) count++;
    }
    ts.forEachChild(child, visit);
  }
  visit(node);
  return count === 1;
}

function alongsideTip(node: ts.Node, groupChoice: boolean) {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (!ts.isJsxElement(parent)) continue;
    const tag = parent.openingElement.tagName.getText();
    if (tag === 'OptionField' && hasTip(parent.openingElement)) {
      return parent.children.some(child => opening(child) === node);
    }
    if (parent.children.some(child => {
      const element = opening(child);
      if (!element) return false;
      const childTag = element.tagName.getText();
      return ((childTag === 'OptionLabel' && (groupChoice || hasOneField(parent)))
        || (groupChoice && tag === 'fieldset' && childTag === 'legend')
        || (!groupChoice && hasOneField(parent) && element.attributes.properties.some(attribute =>
          ts.isJsxAttribute(attribute) && attribute.initializer?.getText() === '"option-value-label"'))) && tipLabel(child);
    })) return true;
    if (['form', 'section', 'aside'].includes(tag)) break;
  }
  return false;
}

it('provides a category content group for every registered tool and its export panel', () => {
  for (const [tools, content] of [
    [imageTools, imageOptionTips], [pdfTools, pdfOptionTips], [audioTools, audioOptionTips],
  ] as const) {
    expect(Object.keys(content).sort()).toEqual([...tools.list().map(tool => tool.id), 'export'].sort());
    for (const tips of Object.values<Readonly<Record<string, OptionTipText>>>(content)) {
      for (const [label, explanation] of Object.values(tips)) {
        expect(label.trim()).not.toBe('');
        expect(explanation.trim()).not.toBe('');
      }
    }
  }
});

it('routes checkbox, number, file, range and select markup through shared controls in every tool module', () => {
  const rawControls: string[] = [];
  for (const category of ['image', 'audio', 'pdf', 'video']) {
    const directory = join('lib', 'tools', category);
    for (const name of readdirSync(directory).filter(file => file.endsWith('.tsx'))) {
      const file = join(directory, name);
      const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
      function visit(node: ts.Node) {
        if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
          const tag = node.tagName.getText();
          const type = node.attributes.properties.find(attribute =>
            ts.isJsxAttribute(attribute) && attribute.name.getText() === 'type');
          if (tag === 'select' || (['input', 'OptionInput'].includes(tag) &&
            type && ts.isJsxAttribute(type) && /^(["'])(checkbox|number|file|range)\1$/.test(type.initializer?.getText() ?? ''))) {
            const { line } = source.getLineAndCharacterOfPosition(node.getStart());
            rawControls.push(`${file}:${line + 1}`);
          }
        }
        ts.forEachChild(node, visit);
      }
      visit(source);
    }
  }
  expect(rawControls).toEqual([]);
});

it('requires a tip on every settings field in the category tools and export panels', () => {
  const missing: string[] = [];
  for (const file of sources) {
    const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    function visit(node: ts.Node) {
      if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
        const tag = node.tagName.getText();
        const exempt = Object.entries(nonOptions).some(([suffix, fragments]) =>
          file.replaceAll('\\', '/').endsWith(suffix) && fragments.some(fragment => node.getText().includes(fragment)));
        const pressedChoice = /^(button|Button)$/.test(tag) && node.attributes.properties.some(attribute =>
          ts.isJsxAttribute(attribute) && attribute.name.getText() === 'aria-pressed');
        const isChoice = choiceComponents.has(tag) || pressedChoice;
        const missingTip = !exempt && ((fieldComponents.has(tag) && !hasTip(node))
          || (isChoice && !alongsideTip(node, true))
          || (nativeControls.has(tag) && !alongsideTip(node, false)));
        if (missingTip) {
          const { line } = source.getLineAndCharacterOfPosition(node.getStart());
          missing.push(`${file}:${line + 1} <${tag}>`);
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  expect(missing).toEqual([]);
});
