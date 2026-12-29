import * as fs from 'fs';
import { createRequire } from 'module';
import * as path from 'path';
import { describe, expect, inject, it, onTestFinished } from 'vitest';
import type * as coreLibrary from '../../../src/core/index.js';
import { npmCommand } from './npm.js';
import { PACKAGE, call, createBoard, resolveInstalled, startServer } from './server.js';

const BIN = 'taskplanner-mcp';

describe('the packed npm package', () => {
  it('ships the server, the library with its types, the board page and the licence', () => {
    expect(inject('packedFiles')).toEqual(
      expect.arrayContaining([
        'LICENSE',
        'package.json',
        'dist/mcp-server.js',
        'dist/index.js',
        'dist/index.d.ts',
        'ui/board/index.html',
      ]),
    );
  });

  it('resolves inside the fresh install, so these tests never run the working tree', () => {
    expect(resolveInstalled(`${PACKAGE}/mcp-server`)).toContain(inject('installDir'));
  });
});

describe(`the ${BIN} command`, () => {
  // npm publish drops a bin whose path starts with "./", while npm pack keeps it: the tarball these
  // tests install would work while the published package silently lost its command.
  it('has a path that npm publish keeps', () => {
    expect(declaredBin()).toMatch(/^(?!\.\/)./);
  });

  it('points at a file that is shipped', () => {
    expect(inject('packedFiles')).toContain(declaredBin());
  });

  it('is linked into node_modules/.bin', () => {
    const shims = fs.readdirSync(path.join(inject('installDir'), 'node_modules', '.bin'));

    expect(shims).toContain(BIN);
  });

  it('starts the server through npm exec', async () => {
    // Arrange
    const board = createBoard({ version: 4, idPrefix: 'TASK' });
    const client = await startServer(npmCommand(['exec', '--', BIN]));
    onTestFinished(() => client.close());

    // Act
    const answer = await call(client, 'taskplanner_board', { workspace_root: board.root });

    // Assert
    expect(answer.text).toContain('Backlog');
  });
});

describe('the library entry', () => {
  it('is the library, not the server', () => {
    expect(resolveInstalled(PACKAGE)).toMatch(/[\\/]dist[\\/]index\.js$/);
  });

  it('has type declarations beside it', () => {
    expect(fs.existsSync(resolveInstalled(PACKAGE).replace(/\.js$/, '.d.ts'))).toBe(true);
  });

  it.each(['parseTasks', 'serializeTask', 'TaskStore', 'FileStore', 'ConfigManager'])(
    'exports %s',
    (name) => {
      expect(installedLibrary()).toHaveProperty(name, expect.any(Function));
    },
  );

  it('parses a board file', () => {
    const { tasks } = installedLibrary().parseTasks(
      '# Backlog\n\n## TASK-001: Written by hand\n**Priority:** P1\n**Assignee:** owner\n\n---\n',
    );

    expect(tasks).toMatchObject([{ id: 'TASK-001', assignee: 'owner' }]);
  });
});

function declaredBin(): string | undefined {
  const manifest = JSON.parse(
    fs.readFileSync(resolveInstalled(`${PACKAGE}/package.json`), 'utf8'),
  ) as { bin?: Record<string, string> };
  return manifest.bin?.[BIN];
}

type TaskPlannerLibrary = typeof coreLibrary;

function installedLibrary(): TaskPlannerLibrary {
  return createRequire(__filename)(resolveInstalled(PACKAGE));
}
