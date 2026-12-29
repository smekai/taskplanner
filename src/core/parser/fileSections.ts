import { isSectionSeparatorLine, taskHeadingIdOf } from './grammar.js';

export interface RawSection {
  kind: 'task' | 'text';
  id?: string;
  raw: string;
  line: number;
}

interface LineSpan {
  text: string;
  start: number;
  end: number;
}

function lineSpans(content: string): LineSpan[] {
  const spans: LineSpan[] = [];
  let start = 0;
  while (start < content.length) {
    const brk = content.indexOf('\n', start);
    const stop = brk === -1 ? content.length : brk;
    spans.push({
      text: content.slice(start, stop).replace(/\r$/, ''),
      start,
      end: brk === -1 ? content.length : brk + 1,
    });
    if (brk === -1) break;
    start = brk + 1;
  }
  return spans;
}

function sectionEnd(spans: LineSpan[], from: number): number {
  for (let i = from; i < spans.length; i++) {
    const text = spans[i]?.text ?? '';
    if (isSectionSeparatorLine(text)) return i + 1;
    if (i > from && taskHeadingIdOf(text) !== undefined) return i;
  }
  return spans.length;
}

function textSection(content: string, spans: LineSpan[], from: number, to: number): RawSection {
  return {
    kind: 'text',
    raw: content.slice(spans[from]?.start ?? content.length, spans[to - 1]?.end ?? content.length),
    line: from + 1,
  };
}

function taskSection(content: string, spans: LineSpan[], from: number, to: number): RawSection {
  return {
    kind: 'task',
    raw: content.slice(spans[from]?.start ?? content.length, spans[to - 1]?.end ?? content.length),
    line: from + 1,
  };
}

export function splitSections(content: string): RawSection[] {
  const spans = lineSpans(content);
  const sections: RawSection[] = [];

  let at = 0;
  let textFrom = 0;

  while (at < spans.length) {
    const id = taskHeadingIdOf(spans[at]?.text ?? '');
    if (id === undefined) {
      at++;
      continue;
    }
    if (at > textFrom) sections.push(textSection(content, spans, textFrom, at));
    const end = sectionEnd(spans, at);
    sections.push({ ...taskSection(content, spans, at, end), id });
    at = end;
    textFrom = end;
  }
  if (spans.length > textFrom) sections.push(textSection(content, spans, textFrom, spans.length));

  return sections;
}
