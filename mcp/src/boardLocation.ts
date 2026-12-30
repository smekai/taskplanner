import * as fs from 'fs';
import * as path from 'path';

function findExistingTasksDir(rootDir: string): string | null {
  let current = path.resolve(rootDir);
  let previous = '';
  while (current !== previous) {
    const tasksDir = path.join(current, '.tasks');
    if (fs.existsSync(path.join(tasksDir, 'config.json'))) return tasksDir;
    previous = current;
    current = path.dirname(current);
  }
  return null;
}

export function fallbackRoots(clientRoots: string[]): string[] {
  const candidates = new Set<string>();
  const push = (value: string | undefined) => {
    if (!value || !value.trim()) return;
    candidates.add(path.resolve(value));
  };

  push(process.env['TASKPLANNER_WORKSPACE_ROOT']);
  push(process.env['CLAUDE_PROJECT_DIR']);
  for (const root of clientRoots) push(root);
  push(process.cwd());
  push(process.env['CURSOR_WORKSPACE_ROOT']);
  push(process.env['VSCODE_WORKSPACE_ROOT']);
  push(process.env['PWD']);
  push(process.env['INIT_CWD']);
  push(path.resolve(__dirname, '..', '..'));

  try {
    const realDistDir = fs.realpathSync(__dirname);
    push(path.resolve(realDistDir, '..', '..'));
  } catch {
    // WHY: the unresolved folder is already a candidate, so a link that cannot be read loses nothing.
  }

  return Array.from(candidates);
}

export function findTasksDirFor(explicitRoot: string): string {
  const root = path.resolve(explicitRoot);
  if (!(fs.statSync(root, { throwIfNoEntry: false })?.isDirectory() ?? false)) {
    throw new Error(
      `workspace_root ${root} is not an existing folder, so no board was opened. Pass the absolute path of the project.`,
    );
  }
  const tasksDir = findExistingTasksDir(root);
  if (tasksDir) return tasksDir;
  throw new Error(
    `No TaskPlanner board in ${root} or above it, and no other board was opened. ` +
      'Pass the project that has .tasks/ as workspace_root, or set up a board in this one: ' +
      'run "TaskPlanner: Initialize Project" in VS Code or Cursor, or the initialize-taskplanner skill.',
  );
}

export function findTasksDirInAnyOf(roots: string[]): string {
  for (const root of roots) {
    const tasksDir = findExistingTasksDir(root);
    if (tasksDir) return tasksDir;
  }
  throw new Error(
    `No .tasks/ directory found. Checked: ${roots.join(', ')}. ` +
      'Open a workspace with .tasks/ (or run "TaskPlanner: Initialize Project" first).',
  );
}
