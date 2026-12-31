import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { spawnSync } from 'child_process';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const scriptsDir = path.resolve(__dirname, '../../scripts/code-standard');
const BASELINE = 'code-standard-baseline.json';
const NANO = 'export function used(a: number) {\n  return half(a) + 1;\n}\n';
const HALF = 'function half(a: number) {\n  return a / 2;\n}\n';
const LONG_CHAIN = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l'];
let repo: string;

beforeEach(() => {
  repo = fs.mkdtempSync(path.join(os.tmpdir(), 'code-standard-'));
  writeSettings({});
  write('AGENTS.md', '# Rules\n');
  write('CLAUDE.md', '# Rules\n');
});

afterEach(() => {
  fs.rmSync(repo, { recursive: true, force: true, maxRetries: 5 });
});

describe('check-call-shape', () => {
  // Two classes in one file may name a method alike; a chain must not cross from one into the other.
  it('follows this.method() only inside the class that owns it', () => {
    write(
      'src/a.ts',
      chainOfMethods('A', ['a', 'b', 'c', 'read']) + chainOfMethods('B', ['read', 'd', 'e', 'f']),
    );

    expect(run('check-call-shape')).toMatchObject({ status: 0 });
  });

  it('fails on a chain deeper than five inside one class', () => {
    write('src/a.ts', chainOfMethods('A', ['a', 'b', 'c', 'd', 'e', 'f', 'g']));

    const { status, output } = run('check-call-shape');

    expect(output).toContain('call chain is 6 deep');
    expect(status).toBe(1);
  });

  // Each case joins two chains of three calls, unless the shared name is told apart.
  it.each([
    ['a parameter', 'function c(read: () => number) {\n  return read();\n}\n'],
    ['a nested function', 'function c() {\n  const read = () => 1;\n  return read();\n}\n'],
  ])('does not follow %s into a function of the same name', (_other, c) => {
    const callers = chainOfFunctions(['a', 'b', 'c(() => 1)']);
    write('src/a.ts', callers + c + chainOfFunctions(['read', 'd', 'e', 'f', '1']));

    expect(run('check-call-shape').output).not.toContain('deep');
  });

  it('fails on a chain of functions deeper than five', () => {
    write('src/a.ts', chainOfFunctions(['a', 'b', 'c', 'd', 'e', 'f', 'g', '1']));

    const { status, output } = run('check-call-shape');

    expect(output).toContain('call chain is 6 deep (limit 5): a -> b -> c -> d -> e -> f -> g');
    expect(status).toBe(1);
  });

  it('only warns about a chain across files deeper than ten', () => {
    write('src/a.ts', `import { g } from './b.js';\n${chainOfFunctions(LONG_CHAIN.slice(0, 7))}`);
    write('src/b.ts', chainOfFunctions([...LONG_CHAIN.slice(6), '1']));

    const { status, output } = run('check-call-shape');

    expect(output).toContain('11 src/a.ts#a -> ');
    expect(output).toContain('src/a.ts#f -> src/b.ts#g');
    expect(status).toBe(0);
  });

  // An import means the exported function, wherever a nested one of the same name stands.
  it.each([
    ['above', (nested: string, chain: string) => nested + chain],
    ['below', (nested: string, chain: string) => chain + nested],
    [
      'above an export list',
      (nested: string, chain: string) =>
        `${nested}${chain.replace('export function g', 'function start')}export { start as g };\n`,
    ],
  ])('follows an import past a nested function of the same name %s it', (_place, arrange) => {
    const nested =
      'export function local() {\n  function g() {\n    return 1;\n  }\n  return g;\n}\n';
    write('src/a.ts', `import { g } from './b.js';\n${chainOfFunctions(LONG_CHAIN.slice(0, 7))}`);
    write('src/b.ts', arrange(nested, chainOfFunctions([...LONG_CHAIN.slice(6), '1'])));

    expect(run('check-call-shape').output).toContain('11 src/a.ts#a -> ');
  });

  it('does not follow a parameter into an import of the same name', () => {
    const f = 'export function f(g: () => number) {\n  return g();\n}\n';
    const imported = `import { g } from './b.js';\nexport const other = g;\n`;
    write('src/a.ts', imported + chainOfFunctions(LONG_CHAIN.slice(0, 6)) + f);
    write('src/b.ts', chainOfFunctions([...LONG_CHAIN.slice(6), '1']));

    expect(run('check-call-shape').output).not.toContain('cross-file');
  });

  it('accepts a deep chain that is a named exception of exactly that depth', () => {
    writeSettings({ callDepthExceptions: { 'src/a.ts': 6 } });
    write('src/a.ts', chainOfMethods('A', ['a', 'b', 'c', 'd', 'e', 'f', 'g']));

    expect(run('check-call-shape')).toMatchObject({ status: 0 });
  });

  it('fails when a chain got shorter than its exception, so the exception shrinks with it', () => {
    writeSettings({ callDepthExceptions: { 'src/a.ts': 7 } });
    write('src/a.ts', chainOfMethods('A', ['a', 'b', 'c', 'd', 'e', 'f', 'g']));

    const { status, output } = run('check-call-shape');

    expect(output).toContain('below its exception 7');
    expect(status).toBe(1);
  });

  it.each(['src/a.ts', 'src/a.tsx'])('fails on a nano-function in %s', (file) => {
    write(file, NANO + HALF);

    const { status, output } = run('check-call-shape');

    expect(output).toContain(`${file}:4 half is 1 line(s) and called 1 time(s)`);
    expect(status).toBe(1);
  });

  it('leaves a short component alone, because JSX uses it as a value', () => {
    write(
      'src/a.tsx',
      'export function Page() {\n  return <Title />;\n}\nfunction Title() {\n  return <h1>Hi</h1>;\n}\n',
    );

    expect(run('check-call-shape')).toMatchObject({ status: 0 });
  });

  const TRIM = 'function trim(s: string) {\n  return s.trim();\n}\n';

  it.each([
    ['a property', 'export const label = (s: string) => trim(s);\n'],
    ['a key', 'export const label = (s: string) => ({ trim: trim(s) });\n'],
    [
      'a parameter',
      'export const label = trim("a");\nexport const b = (trim: number) => [trim];\n',
    ],
  ])('does not take %s of the same name for a use of the function', (_other, uses) => {
    write('src/a.ts', TRIM + uses);

    const { status, output } = run('check-call-shape');

    expect(output).toContain('trim is 1 line(s) and called 1 time(s)');
    expect(status).toBe(1);
  });

  it.each([
    ['as an argument', 'export const one = trim("a");\nexport const all = ["b"].map(trim);\n'],
    ['in a shorthand property', 'export const one = trim("a");\nexport const tools = { trim };\n'],
    ['as the default export', 'export const one = trim("a");\nexport default trim;\n'],
    ['in an export list', 'export const one = trim("a");\nexport { trim };\n'],
  ])('leaves a function alone when it is passed on %s', (_place, uses) => {
    write('src/a.ts', TRIM + uses);

    expect(run('check-call-shape')).toMatchObject({ status: 0 });
  });

  it('leaves a handler alone when the settings name it', () => {
    writeSettings({ namedHandlers: ['half'] });
    write('src/a.ts', NANO + HALF);

    expect(run('check-call-shape')).toMatchObject({ status: 0 });
  });
});

describe('exemptReturnTypes', () => {
  const styleBuilder =
    'export const page = () => row(1);\nfunction row(gap: number): React.CSSProperties {\n  return { gap };\n}\n';

  it('leaves a function alone when it returns one of these types', () => {
    writeSettings({ exemptReturnTypes: ['CSSProperties'] });
    write('src/a.tsx', styleBuilder);

    expect(run('check-call-shape')).toMatchObject({ status: 0 });
  });

  it('is empty by default, so the same function fails', () => {
    write('src/a.tsx', styleBuilder);

    expect(run('check-call-shape')).toMatchObject({ status: 1 });
  });
});

describe('check-comments', () => {
  it.each([
    ['above a statement', 'src/a.ts', '// adds one\nexport const a = 1;\n'],
    ['in an empty block', 'src/a.ts', 'export function a() {\n  // nothing to do\n}\n'],
    ['in JSX', 'src/a.tsx', 'export const a = (\n  <p>\n    {/* title */}\n    Hi\n  </p>\n);\n'],
  ])('fails on a comment %s', (_place, file, source) => {
    write(file, source);

    expect(run('check-comments')).toMatchObject({ status: 1 });
  });

  it.each([
    ['a justified note', 'src/a.ts', '// WHY: the API counts from one\nexport const a = 1;\n'],
    ['a directive', 'src/a.ts', '// eslint-disable-next-line no-console\nconsole.log(1);\n'],
    ['text on the page', 'src/a.tsx', 'export const a = <p>// shown to the user</p>;\n'],
    ['a test beside the source', 'src/a.test.ts', '// explains the case\nexport const a = 1;\n'],
    ['a tests folder', 'src/tests/a.ts', '// explains the case\nexport const a = 1;\n'],
  ])('accepts %s', (_case, file, source) => {
    write(file, source);
    write('src/b.ts', 'export const b = 1;\n');

    expect(run('check-comments')).toMatchObject({ status: 0 });
  });
});

describe('the baseline', () => {
  const twoComments = '// one\nexport const a = 1;\n// two\nexport const b = 2;\n';

  it('freezes the findings a repository starts with', () => {
    write('src/a.ts', twoComments);
    run('check-comments', '--update-baseline');

    expect(run('check-comments')).toMatchObject({ status: 0 });
    expect(readBaseline()).toEqual({ comments: { 'src/a.ts': 2 } });
  });

  it('fails on a finding more than it holds', () => {
    writeBaseline({ comments: { 'src/a.ts': 1 } });
    write('src/a.ts', twoComments);

    const { status, output } = run('check-comments');

    expect(output).toContain('src/a.ts: 2 found');
    expect(status).toBe(1);
  });

  it('fails on a finding fewer than it holds, so a fixed one cannot come back', () => {
    writeBaseline({ comments: { 'src/a.ts': 3 } });
    write('src/a.ts', twoComments);

    const { status, output } = run('check-comments');

    expect(output).toContain('src/a.ts: 2 left');
    expect(status).toBe(1);
  });

  it('fails when a file it names is gone', () => {
    writeBaseline({ comments: { 'src/gone.ts': 1 } });
    write('src/a.ts', 'export const a = 1;\n');

    expect(run('check-comments')).toMatchObject({ status: 1 });
  });

  it('only shrinks on an update, and leaves the other checks as they are', () => {
    writeBaseline({
      nanoFunctions: { 'src/z.ts': 4 },
      comments: { 'src/a.ts': 1, 'src/b.ts': 5 },
    });
    write('src/a.ts', twoComments);
    write('src/b.ts', twoComments);
    write('src/c.ts', twoComments);

    const { status } = run('check-comments', '--update-baseline');

    expect(status).toBe(1);
    expect(readBaseline()).toEqual({
      nanoFunctions: { 'src/z.ts': 4 },
      comments: { 'src/a.ts': 1, 'src/b.ts': 2 },
    });
  });

  it('holds nano-functions as well', () => {
    write('src/a.ts', NANO + HALF);
    run('check-call-shape', '--update-baseline');

    expect(run('check-call-shape')).toMatchObject({ status: 0 });
    expect(readBaseline()).toEqual({ nanoFunctions: { 'src/a.ts': 1 } });
  });
});

describe('the settings', () => {
  it('read every folder a * stands for', () => {
    writeSettings({ roots: ['packages/*/src'] });
    write('packages/one/src/a.ts', 'export const a = 1;\n');
    write('packages/two/src/a.ts', '// adds one\nexport const a = 1;\n');

    const { status, output } = run('check-comments');

    expect(output).toContain('packages/two/src/a.ts:1');
    expect(status).toBe(1);
  });

  // Without this a renamed folder would turn the check off without a word.
  it('fail on a root that matches no folder', () => {
    writeSettings({ roots: ['gone'] });

    const { status, output } = run('check-comments');

    expect(output).toContain('no folder matches "gone"');
    expect(status).toBe(1);
  });

  it.each(['packages/one/src', 'packages/one'])(
    'leave out %s when a * selects it, and still read its neighbour',
    (ignored) => {
      writeSettings({ roots: ['packages/*/src'], ignore: [ignored] });
      write('packages/one/src/a.ts', '// adds one\nexport const a = 1;\n');
      write('packages/two/src/a.ts', '// adds one\nexport const a = 1;\n');

      const { status, output } = run('check-comments');

      expect(output).not.toContain('packages/one/src/a.ts');
      expect(output).toContain('packages/two/src/a.ts:1');
      expect(status).toBe(1);
    },
  );

  it.each([
    ['packages/*/src', 'packages/one/src'],
    ['packages/*/*', 'packages/one'],
    ['packages', 'packages/one'],
  ])('never open an ignored folder under %s', (root, ignored) => {
    writeSettings({ roots: [root], ignore: [ignored] });
    write('packages/one/src/a.ts', '// adds one\nexport const a = 1;\n');
    write('packages/two/src/a.ts', '// adds one\nexport const a = 1;\n');

    const { output } = runWithoutAccessTo(ignored, 'check-comments');

    expect(output).toContain('packages/two/src/a.ts:1');
    expect(output).not.toContain('EACCES');
  });

  it('fail on a root that matches nothing, also when a folder is ignored', () => {
    writeSettings({ roots: ['packages/*/gone'], ignore: ['packages/one'] });
    write('packages/one/src/a.ts', 'export const a = 1;\n');

    expect(run('check-comments').output).toContain('no folder matches "packages/*/gone"');
  });

  it.each(['packages/*/src', 'packages/*/*'])(
    'accept %s when all it selects is ignored',
    (root) => {
      writeSettings({ roots: ['src', root], ignore: ['packages/one'] });
      write('packages/one/src/a.ts', '// adds one\nexport const a = 1;\n');

      expect(run('check-comments')).toMatchObject({ status: 0 });
    },
  );

  it.each(['src/vendor', 'src/vendor/a.ts'])('leave out the ignored path %s', (ignored) => {
    writeSettings({ ignore: [ignored] });
    write('src/vendor/a.ts', '// adds one\nexport const a = 1;\n');

    expect(run('check-comments')).toMatchObject({ status: 0 });
  });
});

describe('check-guides', () => {
  it.each([
    ['a path in backticks', 'See `src/gone.ts`.', 'path does not exist: src/gone.ts'],
    ['a link', 'See [the plan](docs/gone.md#steps).', 'link target does not exist: docs/gone.md'],
    ['a link with a title', '[plan](docs/gone.md "details")', 'not exist: docs/gone.md'],
    ['a link with parentheses', '[plan](docs/gone(1).md)', 'not exist: docs/gone(1).md'],
    ['a link with an escape', '[plan](docs/gone\\(.md)', 'not exist: docs/gone(.md'],
    ['a link in angle brackets', '[plan](<docs/gone now.md>)', 'not exist: docs/gone now.md'],
    ['a link after a bad escape', '[a](docs/%ff.md) [b](docs/gone.md)', 'not exist: docs/gone.md'],
    ['a reference', '[plan][target]\n\n[target]: docs/gone.md', 'not exist: docs/gone.md'],
    ['a collapsed reference', '[plan][]\n\n[plan]: <docs/gone.md> "x"', 'not exist: docs/gone.md'],
    ['a shortcut reference', '[plan]\n\n[plan]:\n  docs/gone.md', 'not exist: docs/gone.md'],
    [
      'a quoted, wrapped reference',
      '> [p]\n>\n> [p]:\n>   docs/gone.md',
      'not exist: docs/gone.md',
    ],
    [
      'a link after a quoted example',
      '~~~\n> ~~~\n~~~\n[p](docs/gone.md)\n~~~\nx\n~~~',
      'not exist: docs/gone.md',
    ],
    ['a quoted reference', '> [plan]\n>\n> [plan]: docs/gone.md', 'not exist: docs/gone.md'],
  ])('fails on %s that does not exist', (_form, line, message) => {
    writeBothGuides(line);

    const { status, output } = run('check-guides');

    expect(output).toContain(message);
    expect(status).toBe(1);
  });

  it('accepts paths and links that exist, web addresses and anchors', () => {
    write('src/a.ts', 'export const a = 1;\n');
    writeBothGuides('`src/a.ts`, [a](src/a.ts), [web](https://example.test/x), [up](#rules)');

    expect(run('check-guides')).toMatchObject({ status: 0 });
  });

  it.each([
    ['a title', '[one](docs/one.md "details")'],
    ['a query and an anchor', '[one](docs/one.md?raw=1#part)'],
    ['parentheses', '[two](docs/two(1).md)'],
    ['escaped parentheses', '[two](docs/two\\(1\\).md)'],
    ['a space', '[three](<docs/three now.md>), [three](docs/three%20now.md)'],
    ['a percent sign', '[four](docs/100%.md)'],
    ['a network address', '[web](//example.test/docs)'],
    ['a reference', '[one][1]\n\n[1]: docs/one.md#part "details"'],
    ['a reference to the web', '[web]\n\n[web]: https://example.test/x'],
    ['a footnote', 'Text[^1]\n\n[^1]: gone'],
    ['a label before prose', '[note]: see the list'],
    ['a reference inside quoted code', '> ~~~md\n> [plan]: docs/gone.md\n> ~~~'],
    ['a reference inside code', '```md\n[plan]: docs/gone.md\n```'],
    ['brackets that are not a link', 'items[0](see the list)'],
    ['code that only looks like a link', '`run[0](gone)`\n\n```js\nrun[0](gone);\n```'],
  ])('accepts a link with %s', (_form, line) => {
    write('docs/one.md', '');
    write('docs/two(1).md', '');
    write('docs/three now.md', '');
    write('docs/100%.md', '');
    writeBothGuides(line);

    expect(run('check-guides')).toMatchObject({ status: 0 });
  });

  it('fails when the two guides differ', () => {
    write('CLAUDE.md', '# Other rules\n');

    expect(run('check-guides')).toMatchObject({ status: 1 });
  });

  it('compares the guides without the block TaskPlanner manages, wherever it stands', () => {
    const block = '<!-- TASKPLANNER:START -->\ntasks\n<!-- TASKPLANNER:END -->\n';
    write('AGENTS.md', `${block}\n# Rules\n`);

    expect(run('check-guides')).toMatchObject({ status: 0 });
  });

  it('accepts a CLAUDE.md that only imports AGENTS.md', () => {
    write('CLAUDE.md', '@AGENTS.md\n');

    expect(run('check-guides')).toMatchObject({ status: 0 });
  });
});

function write(file: string, content: string): void {
  const full = path.join(repo, file);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
}

function writeSettings(settings: object): void {
  fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
  const guides = { files: ['AGENTS.md', 'CLAUDE.md'], folders: ['src', 'docs'] };
  write('code-standard.json', JSON.stringify({ roots: ['src'], guides, ...settings }));
}

function writeBothGuides(line: string): void {
  write('AGENTS.md', `# Rules\n\n${line}\n`);
  write('CLAUDE.md', `# Rules\n\n${line}\n`);
}

function writeBaseline(baseline: object): void {
  write(BASELINE, JSON.stringify(baseline));
}

function readBaseline(): unknown {
  return JSON.parse(fs.readFileSync(path.join(repo, BASELINE), 'utf-8'));
}

function run(script: string, ...flags: string[]) {
  const args = [path.join(scriptsDir, `${script}.cjs`), '--root', repo, ...flags];
  const { status, stdout, stderr } = spawnSync(process.execPath, args, { encoding: 'utf-8' });
  return { status, output: stdout + stderr };
}

function runWithoutAccessTo(folder: string, script: string) {
  const denied = JSON.stringify(path.join(repo, folder));
  write(
    'deny.cjs',
    `const fs = require('fs');
const readdir = fs.readdirSync;
fs.readdirSync = (folder, ...rest) => {
  if (folder === ${denied}) throw new Error('EACCES: ' + folder);
  return readdir(folder, ...rest);
};
`,
  );
  const args = ['--require', path.join(repo, 'deny.cjs')];
  const command = [path.join(scriptsDir, `${script}.cjs`), '--root', repo];
  const { stdout, stderr } = spawnSync(process.execPath, [...args, ...command], {
    encoding: 'utf-8',
  });
  return { output: stdout + stderr };
}

// Each function calls the next; the last name is an expression, not a function.
function chainOfFunctions(names: string[]): string {
  return names
    .slice(0, -1)
    .map((name, index) => {
      const next = names[index + 1] ?? '1';
      const call = /^[a-z]+$/.test(next) ? `${next}()` : next;
      return `export function ${name}() {\n  return ${call};\n}\n`;
    })
    .join('');
}

function chainOfMethods(className: string, names: string[]): string {
  const methods = names.map((name, index) => {
    const next = names[index + 1];
    return `  ${name}(): number {\n    ${next ? `return this.${next}();` : 'return 1;'}\n  }`;
  });
  return `export class ${className} {\n${methods.join('\n')}\n}\n`;
}
