import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { call, createBoard, refusal, startServer, type Board, type TaskAnswer } from './server.js';

const EVERY_MORNING = '0 7 * * *';

let client: Client;
let board: Board;

beforeAll(async () => {
  client = await startServer();
});

afterAll(() => client.close());

// A 3.0 board: the Recurring state has to come from the migration, not from this fixture.
beforeEach(() => {
  board = createBoard({
    version: 3,
    idPrefix: 'TASK',
    nextId: 1,
    states: [
      { name: 'Backlog', fileName: 'BACKLOG.md', order: 0 },
      { name: 'Done', fileName: 'DONE.md', order: 1 },
    ],
  });
});

describe('creating a recurring task', () => {
  it.each([
    ['a schedule in words', { repeats: 'every morning' }],
    ['a waiting date in words', { waiting_until: 'next week' }],
    ['the Recurring state without a schedule', { state: 'Recurring' }],
  ])('refuses %s', async (_, fields) => {
    await refusal(client, 'taskplanner_create', inBoard({ title: 'Bad', ...fields }));

    const { totalCount } = await call(client, 'taskplanner_list', inBoard({}));
    expect(totalCount).toBe(0);
  });

  it('puts it into Recurring, due until its first run', async () => {
    const { task } = await call(
      client,
      'taskplanner_create',
      inBoard({ title: 'Store watch', repeats: EVERY_MORNING }),
    );

    expect(task).toMatchObject({ state: 'Recurring', due: true });
    expect(board.read('RECURRING.md')).toContain(`**Repeats:** ${EVERY_MORNING}`);
  });
});

describe('the list of due tasks', () => {
  it('has a task that never ran', async () => {
    const { id } = await createRecurring();

    expect(await listDue()).toEqual([id]);
  });

  it('leaves out a task that has just run', async () => {
    const { id } = await createRecurring();
    await recordRun(id);

    expect(await listDue()).toEqual([]);
  });

  it('leaves out a task whose waiting date has not arrived', async () => {
    await createRecurring({ waiting_until: '2999-01-01' });

    expect(await listDue()).toEqual([]);
  });

  it('leaves out a rejected task', async () => {
    const { id: task_id } = await createRecurring();
    await call(client, 'taskplanner_move', inBoard({ task_id, target_state: 'Rejected' }));

    expect(await listDue()).toEqual([]);
  });
});

describe('recording a run', () => {
  it('keeps the run out of the board file and out of git', async () => {
    // Arrange
    const { id: task_id } = await createRecurring();

    // Act
    const answer = await call(
      client,
      'taskplanner_record_run',
      inBoard({ task_id, result: 'all stores current' }),
    );

    // Assert
    expect(answer.task.due).toBe(false);
    expect(answer.task.runs).toEqual([expect.stringMatching(/ — all stores current$/)]);
    expect(answer.isRunLogVisibleToGit).toBe(false);
    expect(board.read('RECURRING.md')).not.toMatch(/Last run|### Runs/);
    expect(board.read('.gitignore')).toBe('local/\n');
  });

  it('is refused for a task without a schedule', async () => {
    const { task } = await call(client, 'taskplanner_create', inBoard({ title: 'One-off' }));

    const reason = await refusal(client, 'taskplanner_record_run', inBoard({ task_id: task.id }));

    expect(reason).toContain(task.id);
  });
});

it('a recurring task cannot be moved to Done', async () => {
  // Arrange
  const { id: task_id } = await createRecurring();

  // Act
  await refusal(client, 'taskplanner_move', inBoard({ task_id, target_state: 'Done' }));

  // Assert
  expect(await getTask(task_id)).toMatchObject({ state: 'Recurring' });
});

describe('the schedule of a task that has run', () => {
  let task_id: string;

  beforeEach(async () => {
    task_id = (await createRecurring()).id;
    await recordRun(task_id);
  });

  it('can be cleared, and the history stays history', async () => {
    // Act
    await call(client, 'taskplanner_update', inBoard({ task_id, repeats: '' }));

    // Assert
    const task = await getTask(task_id);
    expect(task).not.toHaveProperty('repeats');
    expect(task.runs).toHaveLength(1);
    expect(task.description).not.toContain('### Runs');
  });

  it('can be set again with the history still there', async () => {
    // Arrange
    await call(client, 'taskplanner_update', inBoard({ task_id, repeats: '' }));

    // Act
    await call(client, 'taskplanner_update', inBoard({ task_id, repeats: EVERY_MORNING }));

    // Assert
    const task = await getTask(task_id);
    expect(task.repeats).toBe(EVERY_MORNING);
    expect(task.runs).toHaveLength(1);
  });
});

function inBoard(fields: Record<string, unknown>): Record<string, unknown> {
  return { workspace_root: board.root, ...fields };
}

async function createRecurring(fields: Record<string, unknown> = {}): Promise<TaskAnswer> {
  const args = inBoard({ title: 'Watch', repeats: '@daily', ...fields });
  return (await call(client, 'taskplanner_create', args)).task;
}

async function recordRun(task_id: string): Promise<void> {
  await call(client, 'taskplanner_record_run', inBoard({ task_id, result: 'ok' }));
}

async function getTask(task_id: string): Promise<TaskAnswer> {
  return (await call(client, 'taskplanner_get', inBoard({ task_id }))).task;
}

async function listDue(): Promise<string[]> {
  const { tasks } = await call(client, 'taskplanner_list', inBoard({ due: true }));
  return tasks.map((task) => task.id);
}
