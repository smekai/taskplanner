#!/usr/bin/env node
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const GUIDE_FILES = [
  'AGENTS.md',
  'CLAUDE.md',
  '.cursorrules',
  'CONTRIBUTING.md',
  'mcp/CLAUDE.md',
  'views/claude/CLAUDE.md',
  'views/codex/CLAUDE.md',
  'views/cursor/CLAUDE.md',
  'views/mcp-app/CLAUDE.md',
  'views/vscode/CLAUDE.md',
  '.claude/skills/code-quality/SKILL.md',
  '.claude/skills/pre-review/SKILL.md',
  '.cursor/rules/task-markdown.mdc',
];
const REPO_ROOTS = [
  'src',
  'mcp',
  'views',
  'test',
  'scripts',
  'docs',
  'plugins',
  'dist',
  'resources',
  'example',
  '.claude',
  '.cursor',
  '.githooks',
  '.github',
  '.tasks',
];
const NOT_REPO_PATHS = new Set(['.claude/rules']);
const BUILT_ROOTS = ['dist', 'mcp/dist', 'mcp/ui'];
const UNTRACKED_ROOTS = ['.tasks', ...BUILT_ROOTS];
const TICK = /`([^`\n]+)`/g;

function headerOf(text) {
  const marker = text.indexOf('<!-- TASKPLANNER:START -->');
  return (marker === -1 ? text : text.slice(0, marker)).trim();
}

function repoPath(token) {
  const cleaned = token.replace(/\/\*\*.*$/, '').replace(/\/\*.*$/, '').replace(/\/$/, '');
  if (!cleaned.includes('/') || cleaned.includes('://') || cleaned.includes('<') || cleaned.includes('$')) {
    return null;
  }
  if (cleaned.includes('{') || cleaned.includes('*') || cleaned.includes('~')) return null;
  const first = cleaned.split('/')[0];
  return REPO_ROOTS.includes(first) ? cleaned : null;
}

function pathExists(rel, guideFile) {
  const bases = [ROOT, path.dirname(path.join(ROOT, guideFile))];
  return bases.some((base) => {
    const full = path.join(base, rel);
    if (fs.existsSync(full)) return true;
    return ['.ts', '.js', '.md', '.json'].some((ext) => fs.existsSync(full + ext));
  });
}

const offenders = [];

const agents = fs.readFileSync(path.join(ROOT, 'AGENTS.md'), 'utf-8');
const claude = fs.readFileSync(path.join(ROOT, 'CLAUDE.md'), 'utf-8');
if (headerOf(agents) !== headerOf(claude)) {
  offenders.push('AGENTS.md and CLAUDE.md headers before the TaskPlanner block must be identical');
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
    if (!rel || NOT_REPO_PATHS.has(rel)) continue;
    if (UNTRACKED_ROOTS.some((root) => rel === root || rel.startsWith(`${root}/`))) continue;
    if (!pathExists(rel, guide)) offenders.push(`${guide}: path does not exist: ${rel}`);
  }
}

if (offenders.length === 0) {
  console.log('validate-guides: clean');
  process.exit(0);
}

console.error(`\nvalidate-guides: ${offenders.length} problem(s) in agent guides.\n`);
for (const line of offenders) console.error('  ' + line);
console.error(`
A guide is the first thing an agent reads. A path that does not exist, or two
headers that disagree, sends the agent to the wrong place. Fix the guide, or
rename the path so it matches the repository.
`);
process.exit(1);
