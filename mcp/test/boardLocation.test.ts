import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fallbackRoots, findTasksDirFor, findTasksDirInAnyOf } from '../src/boardLocation.js';

describe('finding the board', () => {
  let temp: string;
  let project: string;
  let otherProject: string;

  beforeEach(() => {
    temp = fs.mkdtempSync(path.join(os.tmpdir(), 'taskplanner-location-'));
    project = folder('project');
    otherProject = folder('other-project');
    setUpBoard(project);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5 });
  });

  describe('for an explicit workspace_root', () => {
    it('opens the board of the project', () => {
      expect(findTasksDirFor(project)).toBe(path.join(project, '.tasks'));
    });

    it('opens the board of the project from a folder inside it', () => {
      expect(findTasksDirFor(folder('project/src/deep'))).toBe(path.join(project, '.tasks'));
    });

    // The variable names a real board, so any fallback at all would find it.
    it('refuses a project without a board, naming it, even when another board is at hand', () => {
      vi.stubEnv('TASKPLANNER_WORKSPACE_ROOT', project);

      expect(() => findTasksDirFor(otherProject)).toThrow(otherProject);
    });

    // A removed worktree inside a repository would otherwise resolve to the repository's board.
    it('refuses a folder that does not exist, even inside a project with a board', () => {
      const removed = path.join(project, 'worktrees', 'removed');

      expect(() => findTasksDirFor(removed)).toThrow(removed);
    });
  });

  describe('without a workspace_root', () => {
    it('prefers the environment variable to the roots of the client', () => {
      setUpBoard(otherProject);
      vi.stubEnv('TASKPLANNER_WORKSPACE_ROOT', project);

      expect(findTasksDirInAnyOf(fallbackRoots([otherProject]))).toBe(path.join(project, '.tasks'));
    });

    it('goes on to the next root when one has no board', () => {
      vi.stubEnv('TASKPLANNER_WORKSPACE_ROOT', otherProject);
      vi.stubEnv('CLAUDE_PROJECT_DIR', '');

      expect(findTasksDirInAnyOf(fallbackRoots([project]))).toBe(path.join(project, '.tasks'));
    });

    it('names every root it checked when none has a board', () => {
      expect(() => findTasksDirInAnyOf([otherProject, temp])).toThrow(`${otherProject}, ${temp}`);
    });
  });

  function folder(name: string): string {
    const created = path.join(temp, name);
    fs.mkdirSync(created, { recursive: true });
    return created;
  }

  function setUpBoard(root: string): void {
    fs.mkdirSync(path.join(root, '.tasks'));
    fs.writeFileSync(path.join(root, '.tasks', 'config.json'), '{}');
  }
});
