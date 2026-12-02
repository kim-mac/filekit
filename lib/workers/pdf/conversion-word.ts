import {
  AlignmentType, Document, HeadingLevel, HorizontalPositionRelativeFrom, ImageRun, LevelFormat, LineRuleType, Packer,
  PageOrientation, Paragraph, Table, TableCell, TableRow, TextRun, TextWrappingType, VerticalPositionRelativeFrom, WidthType,
  type INumberingOptions, type ISectionOptions,
} from 'docx';
import { listContent, type Block, type Line, type TextRun as SourceRun } from './conversion-layout';

export interface WordPage {
  blocks: readonly Block[];
  width: number;
  height: number;
  image?: ArrayBuffer;
}

const pointsToPixels = 96 / 72;
const wordMaxPoints = 22 * 72;
const headings = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3];

const wordRuns = (runs: readonly SourceRun[], size?: number) => runs.map(run => new TextRun({
  text: run.text.replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, ''),
  bold: run.bold || undefined, italics: run.italic || undefined, rightToLeft: run.rtl || undefined,
  size: size === undefined ? undefined : Math.max(16, Math.min(144, Math.round(size * 2))),
}));

function continuesLine(line: Line, next: Block | undefined): next is Line {
  return next?.kind === 'line' && !line.heading && !next.heading && !line.list && !next.list &&
    Math.abs(next.left - line.left) < line.size * 0.65 && Math.abs(next.size - line.size) < 1 &&
    next.baseline > line.baseline && next.baseline - line.baseline <= line.size * 1.45;
}

function pageSize(width: number, height: number) {
  // docx swaps the arguments for landscape sections.
  const landscape = width > height;
  return {
    width: Math.round((landscape ? height : width) * 20), height: Math.round((landscape ? width : height) * 20),
    orientation: landscape ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT,
  };
}

function imageSection(page: WordPage): ISectionOptions {
  // Use a page-relative anchor so paragraph line metrics cannot overflow onto a blank page.
  const scale = Math.min(1, wordMaxPoints / Math.max(page.width, page.height));
  const width = page.width * scale;
  const height = page.height * scale;
  const image = new ImageRun({
    type: 'png', data: page.image!,
    transformation: { width: width * pointsToPixels, height: height * pointsToPixels },
    floating: {
      horizontalPosition: { relative: HorizontalPositionRelativeFrom.PAGE, offset: 0 },
      verticalPosition: { relative: VerticalPositionRelativeFrom.PAGE, offset: 0 },
      wrap: { type: TextWrappingType.NONE },
      behindDocument: true,
    },
  });
  return {
    properties: { page: { size: pageSize(width, height), margin: { top: 0, bottom: 0, left: 0, right: 0, header: 0, footer: 0 } } },
    children: [new Paragraph({ children: [image], spacing: { before: 0, after: 0, line: 20, lineRule: LineRuleType.EXACT } })],
  };
}

function wordTable(rows: SourceRun[][][]) {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: rows.map((row, index) => new TableRow({ tableHeader: index === 0, children: row.map(cell => new TableCell({
      children: [new Paragraph({ children: wordRuns(cell) })],
    })) })),
  });
}

export async function writeConversionWord(pages: readonly WordPage[], exact: boolean) {
  const config: INumberingOptions['config'][number][] = [];
  function editableChildren(blocks: readonly Block[], pageBreak: boolean) {
    const children: Array<Paragraph | Table> = [];
    let currentNumbering: { reference: string; next: number } | undefined;
    for (let index = 0; index < blocks.length; index++) {
      const block = blocks[index];
      const pageBreakBefore = pageBreak && children.length === 0;
      if (block.kind === 'table') {
        if (pageBreakBefore) children.push(new Paragraph({ pageBreakBefore, spacing: { after: 0, line: 20, lineRule: LineRuleType.EXACT } }));
        children.push(wordTable(block.rows));
        currentNumbering = undefined;
        continue;
      }
      if (block.kind === 'image') {
        if (!block.data) continue;
        const width = (block.box.right - block.box.left) * pointsToPixels;
        const height = (block.box.bottom - block.box.top) * pointsToPixels;
        const scale = Math.min(1, 600 / width, 800 / height);
        children.push(new Paragraph({ pageBreakBefore, children: [new ImageRun({ type: 'png', data: block.data,
          transformation: { width: width * scale, height: height * scale } })] }));
        currentNumbering = undefined;
        continue;
      }
      let numbering: { reference: string; level: number } | undefined;
      const start = block.list?.start;
      if (start === undefined) currentNumbering = undefined;
      else {
        if (!currentNumbering || currentNumbering.next !== start) {
          const reference = `pdf-list-${config.length}`;
          config.push({ reference, levels: [{ level: 0, format: LevelFormat.DECIMAL,
            text: '%1.', start, alignment: AlignmentType.START,
            style: { paragraph: { indent: { left: 720, hanging: 360 } } },
          }] });
          currentNumbering = { reference, next: start };
        }
        numbering = { reference: currentNumbering.reference, level: 0 };
        currentNumbering.next++;
      }
      const runs = [...listContent(block)];
      let previous = block;
      let next = blocks[index + 1];
      while (continuesLine(previous, next)) {
        const [first] = next.runs;
        if (first && !/\s$/u.test(runs.at(-1)?.text ?? '') && !/^\s/u.test(first.text)) runs.push({ text: ' ' });
        runs.push(...next.runs);
        previous = next;
        index++;
        next = blocks[index + 1];
      }
      const rtl = runs.filter(run => run.rtl).length > runs.length / 2;
      children.push(new Paragraph({
        pageBreakBefore, heading: block.heading ? headings[block.heading - 1] : undefined, bidirectional: rtl || undefined,
        bullet: block.list && start === undefined ? { level: 0 } : undefined, numbering,
        children: wordRuns(runs, block.size),
      }));
    }
    return children.length ? children : [new Paragraph({ pageBreakBefore: pageBreak })];
  }

  const sections = exact ? pages.flatMap(page => {
    const section = imageSection(page);
    return page.blocks.some(block => block.kind !== 'image') ? [section, { children: editableChildren(page.blocks, false) }] : [section];
  }) : [{ children: pages.flatMap((page, index) => editableChildren(page.blocks, index > 0)) }];
  const doc = new Document({ creator: 'FileKit', numbering: { config }, sections });
  return Packer.toBlob(doc);
}
