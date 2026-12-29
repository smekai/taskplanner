import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openBoard } from '../../src/core/store/openBoard.js';

const DONE = `# Done

## TASK-099: First
**Priority:** P3

---

## TASK-100: Second
**Priority:** P4

---
`;

describe('opening a board', () => {
  let tasksDir: string;

  beforeEach(() => {
    tasksDir = fs.mkdtempSync(path.join(os.tmpdir(), 'taskplanner-open-'));
    openBoard(tasksDir, { initialize: true });
    fs.writeFileSync(path.join(tasksDir, 'DONE.md'), DONE);
  });

  afterEach(() => {
    fs.rmSync(tasksDir, { recursive: true, force: true, maxRetries: 5 });
  });

  it('reads every state, completed ones too', () => {
    const { taskStore } = openBoard(tasksDir);

    expect(taskStore.getTasksByState('Done')).toHaveLength(2);
  });

  it('reads the same with reloadAsync, which VS Code uses', async () => {
    const { taskStore } = openBoard(tasksDir, { loadAllStates: false });

    await taskStore.reloadAsync();

    expect(taskStore.getTasksByState('Done')).toHaveLength(2);
  });

  describe('without reading its states', () => {
    // Public API of the npm package: a consumer may still ask before it reads.
    it('says a completed state is unread until it is loaded', () => {
      const { taskStore } = openBoard(tasksDir, { loadAllStates: false });
      expect(taskStore.isStateDeferredUnloaded('Done')).toBe(true);

      taskStore.ensureStateLoaded('Done');

      expect(taskStore.isStateDeferredUnloaded('Done')).toBe(false);
      expect(taskStore.getStateDisplayCounts().get('Done')).toBe(2);
    });

    it('still finds a task, whatever state it is in', () => {
      const { taskStore } = openBoard(tasksDir, { loadAllStates: false });

      expect(taskStore.findTask('TASK-099')).toMatchObject({ stateName: 'Done' });
    });
  });
});
