const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const rootFlag = args.indexOf('--root');
const ROOT = rootFlag === -1 ? path.join(__dirname, '..', '..') : path.resolve(args[rootFlag + 1]);
const SETTINGS_FILE = 'code-standard.json';
const BASELINE_FILE = 'code-standard-baseline.json';
const SKIPPED_FOLDERS = new Set(['node_modules', 'dist', 'test', 'tests', '__tests__']);
const SOURCE_RE = /(?<!\.d)(?<!\.(test|spec))\.tsx?$/;

function readJson(name, fallback) {
  const file = path.join(ROOT, name);
  if (!fs.existsSync(file) && fallback !== undefined) return fallback;
  return JSON.parse(fs.readFileSync(file, 'utf-8'));
}

const settings = readJson(SETTINGS_FILE);
const ts = require(settings.typescript ?? 'typescript');

function rel(file) {
  return path.relative(ROOT, file).replace(/\\/g, '/');
}

function isIgnored(file) {
  const name = rel(file);
  return (settings.ignore ?? []).some((entry) => name === entry || name.startsWith(`${entry}/`));
}

// An ignored folder stays in the result, so a root that only selects ignored folders still counts
// as matched, but it is never opened.
function foldersMatching(pattern) {
  let folders = [ROOT];
  for (const part of pattern.split('/')) {
    folders = folders.flatMap((folder) => {
      if (part !== '*') return [path.join(folder, part)].filter((next) => fs.existsSync(next));
      if (isIgnored(folder)) return [folder];
      return fs
        .readdirSync(folder, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && !SKIPPED_FOLDERS.has(entry.name))
        .map((entry) => path.join(folder, entry.name));
    });
  }
  return folders;
}

function filesIn(folder, found = []) {
  if (isIgnored(folder)) return found;
  for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
    const full = path.join(folder, entry.name);
    if (entry.isDirectory()) {
      if (!SKIPPED_FOLDERS.has(entry.name)) filesIn(full, found);
    } else if (SOURCE_RE.test(entry.name) && !isIgnored(full)) found.push(full);
  }
  return found;
}

function sourceFiles() {
  const files = settings.roots.flatMap((pattern) => {
    const folders = foldersMatching(pattern);
    if (folders.length === 0) throw new Error(`${SETTINGS_FILE}: no folder matches "${pattern}"`);
    return folders.flatMap((folder) => filesIn(folder));
  });
  return [...new Set(files)];
}

function parse(file) {
  const text = fs.readFileSync(file, 'utf-8');
  return ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
}

// The baseline holds how many old findings each file still has. It never grows: --update-baseline
// writes the first count of a check, and after that only lower ones.
function againstBaseline(check, findings) {
  const baseline = readJson(BASELINE_FILE, {});
  const known = baseline[check] ?? {};
  const byFile = new Map();
  for (const finding of findings) {
    byFile.set(finding.file, [...(byFile.get(finding.file) ?? []), finding]);
  }
  const count = (file) => byFile.get(file)?.length ?? 0;

  if (args.includes('--update-baseline')) {
    const isFirst = baseline[check] === undefined;
    const files = isFirst ? [...byFile.keys()] : Object.keys(known);
    const counts = files
      .sort()
      .map((file) => [file, isFirst ? count(file) : Math.min(known[file], count(file))])
      .filter(([, left]) => left > 0);
    baseline[check] = Object.fromEntries(counts);
    fs.writeFileSync(path.join(ROOT, BASELINE_FILE), `${JSON.stringify(baseline, null, 2)}\n`);
    return compare(byFile, baseline[check]);
  }
  return compare(byFile, known);
}

function compare(byFile, known) {
  const errors = [];
  for (const [file, found] of byFile) {
    const allowed = known[file] ?? 0;
    if (found.length <= allowed) continue;
    if (allowed > 0) {
      errors.push(
        `${file}: ${found.length} found, ${BASELINE_FILE} allows ${allowed}. All of them:`,
      );
    }
    errors.push(...found.map(({ line, text }) => `${file}:${line} ${text}`));
  }
  for (const [file, allowed] of Object.entries(known)) {
    const left = byFile.get(file)?.length ?? 0;
    if (left < allowed) {
      errors.push(
        `${file}: ${left} left, ${BASELINE_FILE} still allows ${allowed}. Run this script with --update-baseline.`,
      );
    }
  }
  const frozen = Object.values(known).reduce((sum, allowed) => sum + allowed, 0);
  return { errors, frozen };
}

module.exports = { ROOT, SETTINGS_FILE, againstBaseline, parse, rel, settings, sourceFiles, ts };
