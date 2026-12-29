import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import * as fs from 'fs';
import * as path from 'path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { call, createBoard, startServer, type Board, type Tool } from './server.js';

const SERVERS = 3;
const RUNS_PER_SERVER = 12;
const CREATES_PER_SERVER = 15;

// Each agent has its own server process, so only what is on disk keeps their work apart.
describe('several servers on one board', () => {
  let clients: Client[];
  let board: Board;

  beforeAll(async () => {
    clients = await Promise.all(Array.from({ length: SERVERS }, () => startServer()));
  });

  afterAll(() => Promise.all(clients.map((client) => client.close())));

  beforeEach(() => {
    board = createBoard({ version: 4, idPrefix: 'TASK' });
  });

  it('keep every run they record at once', async () => {
    // Arrange
    const task_id = await createRecurring(clients[0]!, board);

    // Act
    await fromEveryServer(clients, RUNS_PER_SERVER, 'taskplanner_record_run', (label) => ({
      workspace_root: board.root,
      task_id,
      result: label,
    }));

    // Assert
    const { task } = await call(clients[0]!, 'taskplanner_get', {
      workspace_root: board.root,
      task_id,
    });
    const results = task.runs?.map((run) => run.split(' — ')[1]);
    expect(new Set(results).size).toBe(SERVERS * RUNS_PER_SERVER);
  });

  // Each of them rewrites BACKLOG.md and the counter in config.json; the lock keeps one from undoing
  // another.
  it('keep every task they create at once, each with its own ID, and leave no lock', async () => {
    // Act
    await fromEveryServer(clients, CREATES_PER_SERVER, 'taskplanner_create', (label) => ({
      workspace_root: board.root,
      title: label,
    }));

    // Assert
    const headings = board.read('BACKLOG.md').match(/^## TASK-\d+/gm);
    expect(new Set(headings).size).toBe(SERVERS * CREATES_PER_SERVER);
    expect(fs.existsSync(path.join(board.tasksDir, '.write-lock'))).toBe(false);
  });

  it('list only the 7 latest runs of a task', async () => {
    // Arrange
    const task_id = await createRecurring(clients[0]!, board);
    await fromEveryServer(clients, 3, 'taskplanner_record_run', (label) => ({
      workspace_root: board.root,
      task_id,
      result: label,
    }));

    // Act
    const { tasks } = await call(clients[0]!, 'taskplanner_list', { workspace_root: board.root });

    // Assert
    expect(tasks[0]?.runs).toHaveLength(7);
  });
});

async function createRecurring(client: Client, { root }: Board): Promise<string> {
  const { task } = await call(client, 'taskplanner_create', {
    workspace_root: root,
    title: 'Watched by several agents',
    repeats: '@hourly',
  });
  return task.id;
}

async function fromEveryServer(
  clients: Client[],
  callsPerServer: number,
  tool: Tool,
  argsFor: (label: string) => Record<string, unknown>,
): Promise<void> {
  await Promise.all(
    clients.map(async (client, server) => {
      for (let index = 0; index < callsPerServer; index++) {
        await call(client, tool, argsFor(`${server}/${index}`));
      }
    }),
  );
}
