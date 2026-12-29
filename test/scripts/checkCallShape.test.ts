import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { spawnSync } from 'child_process';
import { afterEach, describe, expect, it } from 'vitest';

const scriptPath = path.resolve(__dirname, '../../scripts/check-call-shape.js');
const fixtureDirs: string[] = [];

function checkSource(source: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'call-shape-'));
  fixtureDirs.push(dir);
  fs.writeFileSync(path.join(dir, 'fixture.ts'), source);
  const run = spawnSync(process.execPath, [scriptPath, dir], { encoding: 'utf-8' });
  return { status: run.status, output: run.stdout + run.stderr };
}

function chainOfMethods(className: string, names: string[]): string {
  const methods = names.map((name, index) => {
    const next = names[index + 1];
    return `  ${name}(): number {\n    ${next ? `return this.${next}();` : 'return 1;'}\n  }`;
  });
  return `export class ${className} {\n${methods.join('\n')}\n}\n`;
}

afterEach(() => {
  for (const dir of fixtureDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('check-call-shape', () => {
  // Two classes in one file may name a method alike; a chain must not cross from one into the other.
  it('follows this.method() only inside the class that owns it', () => {
    const source =
      chainOfMethods('A', ['a', 'b', 'c', 'read']) + chainOfMethods('B', ['read', 'd', 'e', 'f']);

    const { status, output } = checkSource(source);

    expect(output).toContain('check-call-shape: clean');
    expect(status).toBe(0);
  });

  it('fails on a chain deeper than five inside one class', () => {
    const source = chainOfMethods('A', ['a', 'b', 'c', 'd', 'e', 'f', 'g']);

    const { status, output } = checkSource(source);

    expect(output).toContain('call chain is 6 deep');
    expect(status).toBe(1);
  });
});
