import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import * as fs from 'fs';
import * as path from 'path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { BOARD_URI, TOOLS, call, createBoard, startServer, type Board } from './server.js';

const PRIORITIES = ['P0', 'P1', 'P2', 'P3', 'P4'];
const BACKLOG = { name: 'Backlog', fileName: 'BACKLOG.md', order: 0 };

let client: Client;

beforeAll(async () => {
  client = await startServer();
});

afterAll(() => client.close());

describe('the tool list', () => {
  it('has exactly the TaskPlanner tools', async () => {
    const { tools } = await client.listTools();

    expect(tools.map((tool) => tool.name).sort()).toEqual([...TOOLS]);
  });

  it.each(TOOLS)('%s takes a workspace_root', async (name) => {
    const tool = await describeTool(name);

    expect(tool?.inputSchema.properties).toHaveProperty('workspace_root');
  });

  it('ties taskplanner_board_visual to the board page', async () => {
    const tool = await describeTool('taskplanner_board_visual');

    expect(tool?._meta).toMatchObject({ ui: { resourceUri: BOARD_URI } });
  });

  it.each(['taskplanner_board', 'taskplanner_list', 'taskplanner_get', 'taskplanner_board_visual'])(
    'marks %s as read-only',
    async (name) => {
      const tool = await describeTool(name);

      expect(tool?.annotations).toMatchObject({ readOnlyHint: true, openWorldHint: false });
    },
  );

  it.each(['taskplanner_move', 'taskplanner_update'])(
    'marks %s as changing what is there',
    async (name) => {
      const tool = await describeTool(name);

      expect(tool?.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: true });
    },
  );

  it('marks taskplanner_record_run as writing without destroying', async () => {
    const tool = await describeTool('taskplanner_record_run');

    expect(tool?.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: false });
  });
});

describe('a task written into the markdown by hand', () => {
  const task_id = 'SMOKE-001';
  let board: Board;

  beforeEach(() => {
    board = createBoard(
      { version: 2, idPrefix: 'SMOKE', nextId: 2, priorities: PRIORITIES, insertPosition: 'top' },
      {
        'BACKLOG.md':
          '# Backlog\n\n## SMOKE-001: By hand\n**Priority:** P1\n**Tags:** searchable\n**Assignee:** owner\n\nBody.\n\n---\n',
      },
    );
  });

  it('is read with its assignee', async () => {
    const { task } = await call(client, 'taskplanner_get', { workspace_root: board.root, task_id });

    expect(task.assignee).toBe('owner');
  });

  it('is found by its tag', async () => {
    const { tasks } = await call(client, 'taskplanner_list', {
      workspace_root: board.root,
      query: 'searchable',
    });

    expect(tasks.map((task) => task.id)).toEqual([task_id]);
  });

  it('keeps its assignee when it moves to another state', async () => {
    // Act
    const { task } = await call(client, 'taskplanner_move', {
      workspace_root: board.root,
      task_id,
      target_state: 'In Progress',
    });

    // Assert
    expect(task).toMatchObject({ state: 'In Progress', assignee: 'owner' });
    expect(board.read('IN_PROGRESS.md')).toContain('**Assignee:** owner');
    expect(board.read('BACKLOG.md')).not.toContain(task_id);
  });
});

// A board that fails to parse reads as a board with fewer tasks unless the tools say otherwise.
describe('a board with sections that cannot be read', () => {
  let workspace_root: string;

  beforeEach(() => {
    workspace_root = createBoard(
      { version: 3, idPrefix: 'TASK', nextId: 4, states: [BACKLOG], priorities: PRIORITIES },
      {
        'BACKLOG.md': [
          '# Backlog',
          '## TASK-001: Readable\n**Priority:** P1',
          '---',
          '## TASK 002: a space where the dash belongs\n**Priority:** P0',
          'Work that matters.',
          '---',
          '## TASK-003: Unreadable priority\n**Priority:** Critical',
          '---\n',
        ].join('\n\n'),
      },
    ).root;
  });

  it('is listed with the readable tasks and one error for each problem', async () => {
    const { totalCount, errors } = await call(client, 'taskplanner_list', { workspace_root });

    expect(totalCount).toBe(2);
    expect(errors).toHaveLength(2);
    expect(errors).toContainEqual(
      expect.objectContaining({ message: expect.stringContaining('Critical') }),
    );
  });

  it('gives the file and the whole text of a section it could not read', async () => {
    const { errors } = await call(client, 'taskplanner_list', { workspace_root });

    const broken = errors.find((issue) => issue.raw?.includes('TASK 002'));
    expect(broken).toMatchObject({
      file: 'BACKLOG.md',
      raw: expect.stringContaining('Work that matters.'),
    });
  });

  it('names the problem in the text answer too, for hosts that show only text', async () => {
    const { text } = await call(client, 'taskplanner_list', { workspace_root });

    expect(text).toContain('TASK 002');
  });

  it('is reported by taskplanner_board as well', async () => {
    const { errors } = await call(client, 'taskplanner_board', { workspace_root });

    expect(errors).toHaveLength(2);
  });
});

describe('a board from an old version, with CRLF line endings', () => {
  const task_id = 'TASK-001';
  let board: Board;

  beforeEach(() => {
    board = createBoard(
      { version: 1, idPrefix: 'TASK', nextId: 1, sortBy: 'priority', states: [BACKLOG] },
      { 'BACKLOG.md': '# Backlog\r\n\r\n## TASK-001: Existing\r\n**Priority:** P1\r\n\r\n---\r\n' },
    );
  });

  it('is read without rewriting its config', async () => {
    // Arrange
    const before = board.read('config.json');

    // Act
    const { totalCount } = await call(client, 'taskplanner_list', { workspace_root: board.root });

    // Assert
    expect(totalCount).toBe(1);
    expect(board.read('config.json')).toBe(before);
  });

  it('is migrated by the first change, which also saves the ID it saw', async () => {
    // Act
    await call(client, 'taskplanner_move', {
      workspace_root: board.root,
      task_id,
      target_state: 'Rejected',
    });

    // Assert
    const config = JSON.parse(board.read('config.json'));
    expect(config).toMatchObject({ version: 4, nextId: 2 });
    expect(config).not.toHaveProperty('sortBy');
  });
});

it('gives a new task an ID no rejected task has, even beside a state it cannot read', async () => {
  // Arrange
  const states = [
    BACKLOG,
    { name: 'Rejected', fileName: 'REJECTED.md', order: 1 },
    { name: 'Unrelated', fileName: 'UNREADABLE.md', order: 2 },
  ];
  const rejected = '# Rejected\n\n## TASK-001: Turned down\n**Priority:** P1\n\n---\n';
  const board = createBoard(
    { version: 4, idPrefix: 'TASK', nextId: 1, states },
    { 'REJECTED.md': rejected },
  );
  fs.mkdirSync(path.join(board.tasksDir, 'UNREADABLE.md'));

  // Act
  const { task } = await call(client, 'taskplanner_create', {
    workspace_root: board.root,
    title: 'New',
    state: 'backlog',
  });

  // Assert
  expect(task.id).toBe('TASK-002');
  expect(board.read('REJECTED.md')).toBe(rejected);
});

async function describeTool(name: string) {
  const { tools } = await client.listTools();
  return tools.find((tool) => tool.name === name);
}
