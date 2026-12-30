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
const LINK = /\]\(([^()\s]+)\)/g;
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
  for (const [, target] of text.matchAll(LINK)) {
    const linked = target.split('#')[0];
    if (!linked || /^[a-z]+:/i.test(linked)) continue;
    if (!fs.existsSync(path.join(path.dirname(full), decodeURI(linked)))) {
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
