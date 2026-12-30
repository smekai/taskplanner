#!/usr/bin/env node
const { SETTINGS_FILE, againstBaseline, parse, rel, sourceFiles, ts } = require('./project.cjs');

const DIRECTIVE_RE =
  /^\/[/*]\s*(eslint|ts-|@ts-|prettier-|c8 |v8 |istanbul|#!|<reference|@vite-ignore)/;
const JUSTIFIED_RE = /^\/[/*]+\s*WHY:\s*\S/;

function commentsIn(source) {
  const text = source.text;
  const byPosition = new Map();
  const collect = (ranges) => {
    for (const range of ranges ?? []) {
      byPosition.set(range.pos, {
        text: text.slice(range.pos, range.end).trim(),
        line: source.getLineAndCharacterOfPosition(range.pos).line + 1,
      });
    }
  };
  // Every token, not every node: a comment in an empty block or in JSX braces belongs to no node.
  const visit = (node) => {
    if (node.kind === ts.SyntaxKind.JsxText) return;
    const children = node.getChildren(source);
    if (children.length > 0) return children.forEach(visit);
    collect(ts.getLeadingCommentRanges(text, node.getFullStart()));
    collect(ts.getTrailingCommentRanges(text, node.getFullStart()));
  };
  visit(source);
  return [...byPosition.values()];
}

const comments = sourceFiles().flatMap((file) =>
  commentsIn(parse(file))
    .filter(({ text }) => !DIRECTIVE_RE.test(text))
    .map((comment) => ({ ...comment, file: rel(file) })),
);
const unjustified = comments.filter(({ text }) => !JUSTIFIED_RE.test(text));
const justified = comments.length - unjustified.length;
const { errors, frozen } = againstBaseline(
  'comments',
  unjustified.map(({ file, line, text }) => ({
    file,
    line,
    text: text.split('\n')[0].slice(0, 72),
  })),
);

if (errors.length === 0) {
  const notes = [
    ...(justified > 0 ? [`${justified} justified WHY: comment(s) allowed`] : []),
    ...(frozen > 0 ? [`${frozen} old comment(s) in the baseline`] : []),
  ];
  const note = notes.length > 0 ? ` (${notes.join('; ')})` : '';
  console.log(`check-comments: clean${note}`);
  process.exit(0);
}

console.error(`\ncheck-comments: comments in production code.\n`);
for (const line of errors) console.error('  ' + line);
console.error(`
A comment is a signal that the code is not clear enough yet. Rewrite it away:
name the function after the comment, extract the condition into a named
predicate, or split the branch out.

Comments are allowed in tests, outside the roots of ${SETTINGS_FILE}, and in machine directives
(eslint-disable, @ts-expect-error, prettier-ignore).

For the genuinely non-obvious case, prefix the comment with WHY: and give the
reason -- a workaround for an external bug, a deliberate deviation from an API
contract, or an output format that must match byte-for-byte.
`);
process.exit(1);
