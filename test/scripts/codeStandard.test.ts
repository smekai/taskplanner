import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { spawnSync } from 'child_process';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const scriptsDir = path.resolve(__dirname, '../../scripts/code-standard');
const BASELINE = 'code-standard-baseline.json';
const NANO = 'export function used(a: number) {\n  return half(a) + 1;\n}\n';
const HALF = 'function half(a: number) {\n  return a / 2;\n}\n';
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

  it('leave out an ignored path', () => {
    writeSettings({ ignore: ['src/vendor'] });
    write('src/vendor/a.ts', '// adds one\nexport const a = 1;\n');

    expect(run('check-comments')).toMatchObject({ status: 0 });
  });
});

describe('check-guides', () => {
  it.each([
    ['a path in backticks', 'See `src/gone.ts`.', 'path does not exist: src/gone.ts'],
    ['a link', 'See [the plan](docs/gone.md#steps).', 'link target does not exist: docs/gone.md'],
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

function chainOfMethods(className: string, names: string[]): string {
  const methods = names.map((name, index) => {
    const next = names[index + 1];
    return `  ${name}(): number {\n    ${next ? `return this.${next}();` : 'return 1;'}\n  }`;
  });
  return `export class ${className} {\n${methods.join('\n')}\n}\n`;
}
