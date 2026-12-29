import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import * as fs from 'fs';
import * as path from 'path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BOARD_URI,
  TOOLS,
  call,
  createBoard,
  createFolder,
  createSubfolder,
  refusal,
  startServer,
  type Board,
} from './server.js';

const CONFIG = { version: 4, idPrefix: 'TASK', nextId: 4 };
const FILES = {
  'BACKLOG.md': '# Backlog\n\n## TASK-001: Open\n**Priority:** P1\n\n---\n',
  'DONE.md':
    '# Done\n\n## TASK-002: Shipped\n**Priority:** P1\n\n---\n\n## TASK-003: Shipped too\n**Priority:** P1\n\n---\n',
};

describe('a server told its workspace by TASKPLANNER_WORKSPACE_ROOT', () => {
  let board: Board;
  let client: Client;

  beforeAll(async () => {
    board = createBoard(CONFIG, FILES);
    client = await startServer({
      env: { TASKPLANNER_WORKSPACE_ROOT: createSubfolder(board.root) },
    });
  });

  afterAll(() => client.close());

  it('finds the board above that folder without a workspace_root argument', async () => {
    const answer = await call(client, 'taskplanner_board_visual', { limit: 1 });

    expect(answer.workspaceRoot).toBe(board.root);
  });

  it('answers taskplanner_board without any argument', async () => {
    const answer = await call(client, 'taskplanner_board');

    expect(answer.text).toContain('## Done (2)');
  });

  // The board page's "show more" asks for this.
  it('returns every Done task when asked for completed states without a limit', async () => {
    const answer = await call(client, 'taskplanner_board_visual', {
      limit: null,
      include_completed: true,
    });

    const done = answer.board.states.find((state) => state.name === 'Done');
    expect(done).toMatchObject({ totalCount: 2, tasks: [{}, {}] });
  });

  // The variable names a real board, so a tool that looks further than its argument would find it.
  it.each(TOOLS)('%s refuses a workspace_root without a board and names it', async (tool) => {
    // Arrange
    const workspace_root = createFolder();
    const before = filesOf(board);

    // Act
    const reason = await refusal(client, tool, {
      workspace_root,
      task_id: 'TASK-001',
      title: 'Lost',
      target_state: 'Done',
    });

    // Assert
    expect(reason).toContain(workspace_root);
    expect(filesOf(board)).toEqual(before);
  });
});

describe('a server that is told nothing', () => {
  let client: Client;

  beforeEach(async () => {
    const { root } = createBoard(CONFIG, FILES);
    vi.stubEnv('TASKPLANNER_WORKSPACE_ROOT', root);
    vi.stubEnv('CLAUDE_PROJECT_DIR', root);
    vi.stubEnv('CURSOR_WORKSPACE_ROOT', root);
    vi.stubEnv('VSCODE_WORKSPACE_ROOT', root);
    vi.stubEnv('PWD', root);
    vi.stubEnv('INIT_CWD', root);
    client = await startServer();
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    await client.close();
  });

  // Every other test here relies on it: a variable leaking from this process would find a board and
  // hide a broken lookup.
  it('finds no board through the variables of the process that runs these tests', async () => {
    const reason = await refusal(client, 'taskplanner_board');

    expect(reason).toContain('.tasks');
  });

  it('finds the board above the workspace_root argument', async () => {
    // Arrange
    const board = createBoard(CONFIG, FILES);

    // Act
    const answer = await call(client, 'taskplanner_board_visual', {
      workspace_root: createSubfolder(board.root),
      limit: 1,
    });

    // Assert
    expect(answer.workspaceRoot).toBe(board.root);
  });

  it('lists the board page as a resource', async () => {
    const { resources } = await client.listResources();

    expect(resources.map((resource) => resource.uri)).toContain(BOARD_URI);
  });

  it('serves the board page from the installed package', async () => {
    const { contents } = await client.readResource({ uri: BOARD_URI });

    expect(contents[0]).toHaveProperty('text', expect.stringContaining('TaskPlanner Board'));
    expect(contents[0]).toHaveProperty('text', expect.stringContaining('workspace_root'));
  });
});

function filesOf({ tasksDir }: Board): Record<string, string> {
  const files = fs.readdirSync(tasksDir, { withFileTypes: true }).filter((entry) => entry.isFile());
  return Object.fromEntries(
    files.map(({ name }) => [name, fs.readFileSync(path.join(tasksDir, name), 'utf8')]),
  );
}
