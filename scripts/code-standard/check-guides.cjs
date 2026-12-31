#!/usr/bin/env node
const fs = require('fs');
const path = require('path');

const { ROOT, settings } = require('./project.cjs');

const {
  files: GUIDE_FILES,
  folders: REPO_FOLDERS,
  untracked = [],
  notPaths = [],
} = settings.guides;
const TICK = /`([^`\n]+)`/g;
const CODE = /^ *(```+|~~~+)[\s\S]*?^ *\1|(`+)(?!`)[\s\S]*?(?<!`)\2(?!`)/gm;
const QUOTE = /^ {0,3}(?:> ?)+/gm;
const LINK_START = /\]\(\s*/g;
const TITLE = /("(\\.|[^"\\])*"|'(\\.|[^'\\])*'|\((\\.|[^()\\])*\))/.source;
const LINK_END = new RegExp(`^\\s*${TITLE}?\\s*\\)`);
const DEFINITION_START = /^ {0,3}\[(?!\^)(?:\\.|[^[\]\\])+\]:[ \t]*(?:\r?\n[ \t]*)?/gm;
const DEFINITION_END = new RegExp(`^(\\s+${TITLE})?[ \\t\\r]*(\\n|$)`);
const NETWORK = /^([a-z][a-z\d+.-]*:|\/\/)/i;
const MANAGED_BLOCK = /<!-- TASKPLANNER:START -->[\s\S]*?<!-- TASKPLANNER:END -->/;

function ownRules(name) {
  const text = fs.readFileSync(path.join(ROOT, name), 'utf-8');
  return text.replace(MANAGED_BLOCK, '').replace(/\r\n/g, '\n').trim();
}

function repoPath(token) {
  const cleaned = token
    .replace(/\/\*\*.*$/, '')
    .replace(/\/\*.*$/, '')
    .replace(/\/$/, '');
  if (
    !cleaned.includes('/') ||
    cleaned.includes('://') ||
    cleaned.includes('<') ||
    cleaned.includes('$')
  ) {
    return null;
  }
  if (cleaned.includes('{') || cleaned.includes('*') || cleaned.includes('~')) return null;
  const first = cleaned.split('/')[0];
  return REPO_FOLDERS.includes(first) ? cleaned : null;
}

function pathExists(rel, guideFile) {
  const bases = [ROOT, path.dirname(path.join(ROOT, guideFile))];
  return bases.some((base) => {
    const full = path.join(base, rel);
    if (fs.existsSync(full)) return true;
    return ['.ts', '.js', '.md', '.json'].some((ext) => fs.existsSync(full + ext));
  });
}

function linkTarget(text, start, ending) {
  let end = start;
  let depth = 0;
  if (text[start] === '<') end = text.indexOf('>', start) + 1;
  else {
    while (end < text.length && !/\s/.test(text[end])) {
      if (text[end] === '(') depth++;
      if (text[end] === ')' && depth-- === 0) break;
      end += text[end] === '\\' ? 2 : 1;
    }
  }
  if (!ending.test(text.slice(end))) return null;
  return text
    .slice(start, end)
    .replace(/^<(.*)>$/, '$1')
    .replace(/\\([!-/:-@[-`{-~])/g, '$1');
}

function linkedFile(target) {
  if (NETWORK.test(target)) return null;
  return target.split(/[?#]/)[0].replace(/(%[\da-f]{2})+/gi, (escapes) => {
    try {
      return decodeURIComponent(escapes);
    } catch {
      return escapes;
    }
  });
}

const offenders = [];

const claudeRules = ownRules('CLAUDE.md');
if (claudeRules !== '@AGENTS.md' && claudeRules !== ownRules('AGENTS.md')) {
  offenders.push(
    'AGENTS.md and CLAUDE.md must say the same outside the TaskPlanner block, or CLAUDE.md must be "@AGENTS.md"',
  );
}

for (const guide of GUIDE_FILES) {
  const full = path.join(ROOT, guide);
  if (!fs.existsSync(full)) {
    offenders.push(`${guide}: guide file is missing`);
    continue;
  }
  const text = fs.readFileSync(full, 'utf-8');
  for (const match of text.matchAll(TICK)) {
    const rel = repoPath(match[1].trim());
    if (!rel || notPaths.includes(rel)) continue;
    if (untracked.some((root) => rel === root || rel.startsWith(`${root}/`))) continue;
    if (!pathExists(rel, guide)) offenders.push(`${guide}: path does not exist: ${rel}`);
  }
  const prose = text.replace(CODE, '').replace(QUOTE, '').replace(CODE, '');
  const targets = [
    [LINK_START, LINK_END],
    [DEFINITION_START, DEFINITION_END],
  ].flatMap(([start, ending]) =>
    [...prose.matchAll(start)].map((match) =>
      linkTarget(prose, match.index + match[0].length, ending),
    ),
  );
  for (const target of targets) {
    const linked = linkedFile(target ?? '');
    if (!linked) continue;
    if (!fs.existsSync(path.join(path.dirname(full), linked))) {
      offenders.push(`${guide}: link target does not exist: ${linked}`);
    }
  }
}

if (offenders.length === 0) {
  console.log('check-guides: clean');
  process.exit(0);
}

console.error(`\ncheck-guides: ${offenders.length} problem(s) in agent guides.\n`);
for (const line of offenders) console.error('  ' + line);
console.error(`
A guide is the first thing an agent reads. A path that does not exist, or two
headers that disagree, sends the agent to the wrong place. Fix the guide, or
rename the path so it matches the repository.
`);
process.exit(1);
