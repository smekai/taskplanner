import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Priority } from '../../src/core/model/task.js';
import type { OpenedBoard } from '../../src/core/store/openBoard.js';
import { openBoard } from '../../src/core/store/openBoard.js';
import { buildBoardViewModel } from '../../src/core/view/boardViewModel.js';

describe('the board view model with only the counts of completed states', () => {
  let tasksDir: string;
  let board: OpenedBoard;

  beforeEach(() => {
    tasksDir = fs.mkdtempSync(path.join(os.tmpdir(), 'taskplanner-view-'));
    board = openBoard(tasksDir, { initialize: true });
    const task = { title: 'Shipped', priority: Priority.P2, tags: [], description: '' };
    board.taskStore.createTask(task, 'Done');
  });

  afterEach(() => {
    fs.rmSync(tasksDir, { recursive: true, force: true, maxRetries: 5 });
  });

  // The board in MCP hosts sends every task it gets to the model, so finished work stays out.
  it('counts finished tasks without listing them', () => {
    const { states } = view({ countCompletedOnly: true });

    expect(states.find(({ name }) => name === 'Done')).toMatchObject({ tasks: [], totalCount: 1 });
  });

  it('still lists the finished tasks a search finds', () => {
    const { states } = view({ countCompletedOnly: true, searchQuery: 'shipped' });

    expect(states.find(({ name }) => name === 'Done')?.tasks).toHaveLength(1);
  });

  function view(options: Parameters<typeof buildBoardViewModel>[2]) {
    return buildBoardViewModel(board.taskStore, board.configManager, options);
  }
});
