import * as path from 'path';
import * as fs from 'fs';
import { fileURLToPath } from 'url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { ConfigManager } from '../../src/core/config/configManager.js';
import { FileStore } from '../../src/core/store/fileStore.js';
import { TaskStore } from '../../src/core/store/taskStore.js';
import { MAX_RUNS, RUN_LOG_FILE } from '../../src/core/parser/runLog.js';
import { Task, Priority, isPriority } from '../../src/core/model/task.js';
import { COMPLETED_STATE_NAMES, isDueWork, stateForNewTask } from '../../src/core/model/state.js';
import { ParseIssue } from '../../src/core/model/parseResult.js';
import { buildBoardViewModel } from '../../src/core/view/boardViewModel.js';
import { renderBoardDigest } from '../../src/core/ai/boardDigest.js';
import { openBoard } from '../../src/core/store/openBoard.js';
import { isWaiting } from '../../src/core/util/time.js';
import { isValidCron } from '../../src/core/util/cron.js';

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

function candidateRoots(clientRoots: string[], explicitRoot?: string): string[] {
  const candidates = new Set<string>();
  const push = (value: string | undefined) => {
    if (!value || !value.trim()) return;
    candidates.add(path.resolve(value));
  };

  push(explicitRoot);
  push(process.env.TASKPLANNER_WORKSPACE_ROOT);
  push(process.env.CLAUDE_PROJECT_DIR);
  for (const root of clientRoots) push(root);
  push(process.cwd());
  push(process.env.CURSOR_WORKSPACE_ROOT);
  push(process.env.VSCODE_WORKSPACE_ROOT);
  push(process.env.PWD);
  push(process.env.INIT_CWD);
  push(path.resolve(__dirname, '..', '..'));

  try {
    const realDistDir = fs.realpathSync(__dirname);
    push(path.resolve(realDistDir, '..', '..'));
  } catch {
    // best-effort only
  }

  return Array.from(candidates);
}

async function readClientRoots(): Promise<string[]> {
  if (!server.server.getClientCapabilities()?.roots) return [];
  try {
    const result = await server.server.listRoots();
    return result.roots.flatMap((root) => {
      try {
        const url = new URL(root.uri);
        return url.protocol === 'file:' ? [fileURLToPath(url)] : [];
      } catch {
        return [];
      }
    });
  } catch {
    return [];
  }
}

async function findTasksDir(explicitRoot?: string): Promise<string> {
  const checked: string[] = [];
  for (const root of candidateRoots(await readClientRoots(), explicitRoot)) {
    checked.push(root);
    const resolved = findExistingTasksDir(root);
    if (resolved) return resolved;
  }
  throw new Error(
    `No .tasks/ directory found. Checked: ${checked.join(', ')}. ` +
      'Open a workspace with .tasks/ (or run "TaskPlanner: Initialize Project" first).',
  );
}

async function freshStore(
  explicitRoot?: string,
  loadAllStates = true,
): Promise<{
  taskStore: TaskStore;
  configManager: ConfigManager;
  fileStore: FileStore;
  workspaceRoot: string;
}> {
  const tasksDir = await findTasksDir(explicitRoot);
  const { configManager, fileStore, taskStore } = openBoard(tasksDir, { loadAllStates });
  for (const diagnostic of configManager.getDiagnostics()) {
    console.error(`TaskPlanner config: ${diagnostic.message}`);
  }
  return { taskStore, configManager, fileStore, workspaceRoot: path.dirname(tasksDir) };
}

interface BoardIssue {
  file: string;
  line: number;
  message: string;
  raw?: string;
}

function boardIssues(taskStore: TaskStore): { errors: BoardIssue[]; warnings: BoardIssue[] } {
  const flatten = <K extends 'errors' | 'warnings'>(
    groups: ({ fileName: string } & Record<K, ParseIssue[]>)[],
    key: K,
  ): BoardIssue[] =>
    groups.flatMap((group) => {
      const issues: ParseIssue[] = group[key];
      return issues.map((issue) => ({ file: group.fileName, ...issue }));
    });

  return {
    errors: flatten(taskStore.getErrors(), 'errors'),
    warnings: flatten(taskStore.getWarnings(), 'warnings'),
  };
}

function issueReport(issues: { errors: BoardIssue[]; warnings: BoardIssue[] }): string {
  const lines: string[] = [];
  for (const error of issues.errors) {
    lines.push(`ERROR ${error.file}:${error.line} ${error.message}`);
    if (error.raw) lines.push(error.raw);
  }
  for (const warning of issues.warnings) {
    lines.push(`WARNING ${warning.file}:${warning.line} ${warning.message}`);
  }
  if (lines.length === 0) return '';
  return `\n\nThe board did not read cleanly:\n${lines.join('\n')}`;
}

function formatTask(task: Task, stateName: string): string {
  const lines: string[] = [];
  lines.push(`## ${task.id}: ${task.title}`);
  const meta: string[] = [`Priority: ${task.priority}`, `Status: ${stateName}`];
  if (task.tags.length > 0) meta.push(`Tags: ${task.tags.join(', ')}`);
  if (task.epic) meta.push(`Epic: ${task.epic}`);
  if (task.assignee) meta.push(`Assignee: ${task.assignee}`);
  if (task.waitingUntil) {
    meta.push(
      `Waiting until: ${task.waitingUntil}${isWaiting(task.waitingUntil) ? ' (not startable yet)' : ''}`,
    );
  }
  if (task.repeats) {
    meta.push(`Repeats: ${task.repeats} UTC${isDueWork(task, stateName) ? ' (due)' : ''}`);
  }
  if (task.lastRun) meta.push(`Last run: ${task.lastRun}`);
  if (task.updatedAt) meta.push(`Updated: ${task.updatedAt}`);
  lines.push(meta.join(' | '));
  if (task.description.trim()) {
    lines.push('', task.description.trim());
  }
  if (task.plan?.trim()) {
    lines.push('', '### Plan', task.plan.trim());
  }
  if (task.runs && task.runs.length > 0) {
    lines.push('', '### Runs', ...task.runs.map((run) => `- ${run}`));
  }
  return lines.join('\n');
}

function structuredTask(task: Task, stateName: string): Record<string, unknown> {
  return {
    ...task,
    state: stateName,
    waiting: isWaiting(task.waitingUntil),
    ...(task.repeats ? { due: isDueWork(task, stateName) } : {}),
  };
}

const RECENT_RUNS = 7;

function withRecentRuns(task: Task): Task {
  return task.runs ? { ...task, runs: task.runs.slice(0, RECENT_RUNS) } : task;
}

const REPEATS_FORMAT =
  'a 5-field cron expression in UTC (minute hour day-of-month month day-of-week), such as "0 7 * * *", or one of @hourly, @daily, @weekly, @monthly, @yearly';

function invalidRepeats(repeats: string) {
  return {
    content: [{ type: 'text' as const, text: `Repeats "${repeats}" is not ${REPEATS_FORMAT}.` }],
    isError: true,
  };
}

const REPEATS_INPUT_DESCRIPTION = `Schedule that makes this a recurring task: ${REPEATS_FORMAT}. A recurring task never moves to Done; record each run with taskplanner_record_run.`;

const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

const CREATE_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false,
} as const;

const MODIFY_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: false,
  openWorldHint: false,
} as const;

const APPEND_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false,
} as const;

const WORKSPACE_ROOT_INPUT = z
  .string()
  .min(1)
  .optional()
  .describe(
    'Absolute path to the active repository workspace. Always pass the current workspace root when known; Codex launches plugin MCP servers from the plugin cache.',
  );

const server = new McpServer({
  name: 'taskplanner',
  version: '3.1.20',
});

server.registerTool(
  'taskplanner_board',
  {
    description: 'Get a board overview with task counts per state and optionally list all tasks',
    inputSchema: {
      workspace_root: WORKSPACE_ROOT_INPUT,
      include_tasks: z
        .boolean()
        .optional()
        .describe('If true, include full task listings per state (default: false)'),
    },
    annotations: READ_ONLY_ANNOTATIONS,
  },
  async ({ workspace_root, include_tasks }) => {
    const { taskStore } = await freshStore(workspace_root);
    const digestStates = taskStore.config.states.map((state) => {
      taskStore.ensureStateLoaded(state.name);
      return { name: state.name, tasks: taskStore.getTasksByState(state.name) };
    });
    const states = digestStates.map(({ name, tasks }) => ({
      name,
      count: tasks.length,
      ...(include_tasks ? { tasks: tasks.map((task) => structuredTask(withRecentRuns(task), name)) } : {}),
    }));

    const issues = boardIssues(taskStore);
    const digest = renderBoardDigest(digestStates, { includeTasks: include_tasks });
    return {
      content: [{ type: 'text', text: `${digest}${issueReport(issues)}` }],
      structuredContent: { states, includeTasks: include_tasks === true, ...issues },
    };
  },
);

server.registerTool(
  'taskplanner_list',
  {
    description: 'List tasks for a specific state or all states, with optional text query filter',
    inputSchema: {
      workspace_root: WORKSPACE_ROOT_INPUT,
      state: z
        .string()
        .optional()
        .describe(
          'State name to filter by (e.g. "Backlog", "Next", "In Progress", "Done", "Rejected"). Omit for all states.',
        ),
      query: z.string().optional().describe('Text query to filter tasks by ID, title, or assignee'),
      due: z
        .boolean()
        .optional()
        .describe(
          'If true, only recurring tasks whose schedule has fired since their last run (the ones to do now)',
        ),
    },
    annotations: READ_ONLY_ANNOTATIONS,
  },
  async ({ workspace_root, state, query, due }) => {
    const { taskStore } = await freshStore(workspace_root);
    const config = taskStore.config;
    const statesToList = state
      ? config.states.filter((s) => s.name.toLowerCase() === state.toLowerCase())
      : config.states;

    if (state && statesToList.length === 0) {
      const validNames = config.states.map((s) => s.name).join(', ');
      return {
        content: [
          {
            type: 'text',
            text: `Unknown state "${state}". Valid states: ${validNames}`,
          },
        ],
        isError: true,
      };
    }

    const lines: string[] = [];
    const structuredTasks: Record<string, unknown>[] = [];
    let totalCount = 0;

    for (const s of statesToList) {
      taskStore.ensureStateLoaded(s.name);
      let tasks = taskStore.getTasksByState(s.name);
      if (query) {
        const q = query.toLowerCase();
        tasks = tasks.filter(
          (t) =>
            t.id.toLowerCase().includes(q) ||
            t.title.toLowerCase().includes(q) ||
            (t.assignee && t.assignee.toLowerCase().includes(q)),
        );
      }
      if (due) {
        tasks = tasks.filter((t) => isDueWork(t, s.name));
      }
      if (tasks.length === 0) continue;

      lines.push(`## ${s.name} (${tasks.length})`);
      for (const task of tasks.map(withRecentRuns)) {
        lines.push(formatTask(task, s.name), '\n---');
        structuredTasks.push(structuredTask(task, s.name));
      }
      totalCount += tasks.length;
    }

    const issues = boardIssues(taskStore);
    if (totalCount === 0) {
      return {
        content: [
          { type: 'text', text: `No tasks found matching the criteria.${issueReport(issues)}` },
        ],
        structuredContent: {
          tasks: [],
          totalCount: 0,
          state: state ?? null,
          query: query ?? null,
          due: due === true,
          ...issues,
        },
      };
    }

    return {
      content: [
        {
          type: 'text',
          text: `${totalCount} task(s) found\n\n${lines.join('\n')}${issueReport(issues)}`,
        },
      ],
      structuredContent: {
        tasks: structuredTasks,
        totalCount,
        state: state ?? null,
        query: query ?? null,
        due: due === true,
        ...issues,
      },
    };
  },
);

server.registerTool(
  'taskplanner_get',
  {
    description: 'Get full details of a single task by its ID',
    inputSchema: {
      workspace_root: WORKSPACE_ROOT_INPUT,
      task_id: z.string().describe('Task ID (e.g. "TASK-001")'),
    },
    annotations: READ_ONLY_ANNOTATIONS,
  },
  async ({ workspace_root, task_id }) => {
    const { taskStore } = await freshStore(workspace_root);
    const found = taskStore.findTask(task_id);
    if (!found) {
      return {
        content: [{ type: 'text', text: `Task "${task_id}" not found.` }],
        isError: true,
      };
    }
    const issues = boardIssues(taskStore);
    return {
      content: [
        {
          type: 'text',
          text: `${formatTask(found.task, found.stateName)}${issueReport(issues)}`,
        },
      ],
      structuredContent: { task: structuredTask(found.task, found.stateName), ...issues },
    };
  },
);

server.registerTool(
  'taskplanner_create',
  {
    description: 'Create a new task. Returns the created task with its auto-generated ID.',
    inputSchema: {
      workspace_root: WORKSPACE_ROOT_INPUT,
      title: z.string().describe('Task title'),
      description: z.string().optional().describe('Task description in markdown'),
      priority: z
        .enum(['P0', 'P1', 'P2', 'P3', 'P4'])
        .optional()
        .describe('Priority level (default: P2)'),
      tags: z.array(z.string()).optional().describe('Tags for the task'),
      assignee: z.string().optional().describe('Assignee name'),
      epic: z.string().optional().describe('Epic or milestone this task belongs to'),
      waiting_until: z
        .string()
        .optional()
        .describe('ISO date (YYYY-MM-DD) before which this task cannot be started'),
      repeats: z.string().optional().describe(REPEATS_INPUT_DESCRIPTION),
      state: z
        .string()
        .optional()
        .describe('Target state (default: "Backlog", or "Recurring" when repeats is set)'),
    },
    annotations: CREATE_ANNOTATIONS,
  },
  async ({
    workspace_root,
    title,
    description,
    priority,
    tags,
    assignee,
    epic,
    waiting_until,
    repeats,
    state: targetState,
  }) => {
    const schedule = repeats?.trim() || undefined;
    if (schedule && !isValidCron(schedule)) return invalidRepeats(repeats ?? '');

    const { taskStore, configManager } = await freshStore(workspace_root, false);
    const placement = stateForNewTask(configManager.get().states, targetState, schedule);
    if ('error' in placement) {
      return { content: [{ type: 'text', text: placement.error }], isError: true };
    }
    const validState = placement.state;
    taskStore.reloadState(validState.name);

    const p = priority && isPriority(priority) ? (priority as Priority) : Priority.P2;
    const task = taskStore.createTask(
      {
        title,
        description: description || '',
        priority: p,
        tags: tags || [],
        assignee,
        epic,
        waitingUntil: waiting_until,
        ...(schedule ? { repeats: schedule } : {}),
      },
      validState.name,
    );

    return {
      content: [
        {
          type: 'text',
          text: `Created ${task.id}: ${task.title} [${task.priority}] in ${validState.name}`,
        },
      ],
      structuredContent: { task: structuredTask(task, validState.name) },
    };
  },
);

server.registerTool(
  'taskplanner_move',
  {
    description: 'Move a task to a different state (e.g. from Backlog to In Progress)',
    inputSchema: {
      workspace_root: WORKSPACE_ROOT_INPUT,
      task_id: z.string().describe('Task ID to move'),
      target_state: z
        .string()
        .describe('Target state name (e.g. "Backlog", "Next", "In Progress", "Done", "Rejected")'),
    },
    annotations: MODIFY_ANNOTATIONS,
  },
  async ({ workspace_root, task_id, target_state }) => {
    const { taskStore, configManager } = await freshStore(workspace_root);
    const validState = configManager
      .get()
      .states.find((s) => s.name.toLowerCase() === target_state.toLowerCase());
    if (!validState) {
      return {
        content: [{ type: 'text', text: `Unknown state "${target_state}".` }],
        isError: true,
      };
    }

    const result = taskStore.moveTask(task_id, validState.name);
    if (!result) {
      return {
        content: [{ type: 'text', text: `Task "${task_id}" not found.` }],
        isError: true,
      };
    }

    return {
      content: [
        {
          type: 'text',
          text: `Moved ${result.id}: ${result.title} → ${validState.name}`,
        },
      ],
      structuredContent: { task: structuredTask(withRecentRuns(result), validState.name) },
    };
  },
);

server.registerTool(
  'taskplanner_update',
  {
    description: 'Update fields of an existing task',
    inputSchema: {
      workspace_root: WORKSPACE_ROOT_INPUT,
      task_id: z.string().describe('Task ID to update'),
      title: z.string().optional().describe('New title'),
      description: z.string().optional().describe('New description'),
      priority: z.enum(['P0', 'P1', 'P2', 'P3', 'P4']).optional().describe('New priority'),
      tags: z.array(z.string()).optional().describe('New tags (replaces existing)'),
      assignee: z.string().optional().describe('New assignee'),
      epic: z.string().optional().describe('New epic or milestone'),
      waiting_until: z
        .string()
        .optional()
        .describe('New ISO date (YYYY-MM-DD) before which this task cannot be started'),
      repeats: z
        .string()
        .optional()
        .describe(
          `${REPEATS_INPUT_DESCRIPTION} An empty string removes the schedule; the last run and run history stay, and apply again when a schedule is set.`,
        ),
      plan: z.string().optional().describe('New or updated plan text'),
    },
    annotations: MODIFY_ANNOTATIONS,
  },
  async ({
    workspace_root,
    task_id,
    title,
    description,
    priority,
    tags,
    assignee,
    epic,
    waiting_until,
    repeats,
    plan,
  }) => {
    const schedule = repeats?.trim();
    if (schedule && !isValidCron(schedule)) return invalidRepeats(repeats ?? '');

    const { taskStore } = await freshStore(workspace_root);
    const existing = taskStore.findTask(task_id);
    const updates: Partial<Omit<Task, 'id'>> = {};
    if (title !== undefined) updates.title = title;
    if (description !== undefined) updates.description = description;
    if (priority !== undefined && isPriority(priority)) updates.priority = priority as Priority;
    if (tags !== undefined) updates.tags = tags;
    if (assignee !== undefined) updates.assignee = assignee;
    if (epic !== undefined) updates.epic = epic;
    if (waiting_until !== undefined) updates.waitingUntil = waiting_until;
    if (schedule !== undefined) updates.repeats = schedule || undefined;
    if (plan !== undefined) updates.plan = plan;

    const result = taskStore.updateTask(task_id, updates);
    if (!result) {
      return {
        content: [{ type: 'text', text: `Task "${task_id}" not found.` }],
        isError: true,
      };
    }

    return {
      content: [
        {
          type: 'text',
          text: `Updated ${result.id}: ${result.title} [${result.priority}]`,
        },
      ],
      structuredContent: {
        task: structuredTask(withRecentRuns(result), existing?.stateName ?? 'Unknown'),
      },
    };
  },
);

const VISIBLE_RUN_LOG_WARNING =
  `\n\nWARNING: git does not ignore .tasks/${RUN_LOG_FILE}, so every run shows up as a change. Tell the user. ` +
  `If git tracks the file, "git rm --cached .tasks/${RUN_LOG_FILE}" and a commit fix it and keep the file; ` +
  `otherwise a rule in a .gitignore includes it again and has to go.`;

server.registerTool(
  'taskplanner_record_run',
  {
    description:
      `Record one run of a recurring task after doing its work: sets its last run to now (UTC) and adds the result to its history, of which the last ${MAX_RUNS} are shown. The history is a local file that git ignores (.tasks/${RUN_LOG_FILE}), so a run leaves the working tree clean. Recurring tasks are never moved to Done.`,
    inputSchema: {
      workspace_root: WORKSPACE_ROOT_INPUT,
      task_id: z.string().describe('ID of a task that has a repeats schedule'),
      result: z
        .string()
        .optional()
        .describe('One-line outcome of this run, e.g. "all stores current, Open VSX behind"'),
    },
    annotations: APPEND_ANNOTATIONS,
  },
  async ({ workspace_root, task_id, result }) => {
    const { taskStore, fileStore } = await freshStore(workspace_root);
    const found = taskStore.findTask(task_id);
    if (!found) {
      return {
        content: [{ type: 'text', text: `Task "${task_id}" not found.` }],
        isError: true,
      };
    }
    if (!found.task.repeats) {
      return {
        content: [
          {
            type: 'text',
            text: `${found.task.id} has no schedule, so it has no runs to record. Give it one with taskplanner_update (repeats), or finish it with taskplanner_move.`,
          },
        ],
        isError: true,
      };
    }

    const recorded = taskStore.recordRun(found.task.id, result ?? '') ?? found.task;
    const isVisibleToGit = fileStore.runLog.isVisibleToGit();
    return {
      content: [
        {
          type: 'text',
          text: `Recorded a run of ${recorded.id}: ${recorded.title} at ${recorded.lastRun} UTC.${isVisibleToGit ? VISIBLE_RUN_LOG_WARNING : ''}`,
        },
      ],
      structuredContent: {
        task: structuredTask(withRecentRuns(recorded), found.stateName),
        isRunLogVisibleToGit: isVisibleToGit,
      },
    };
  },
);

const BOARD_RESOURCE_URI = 'ui://taskplanner/board';
const MCP_APP_MIME_TYPE = 'text/html;profile=mcp-app';
const LEGACY_UI_META_KEY = 'ui/resourceUri';

let cachedBoardHtml: string | null = null;
function readBoardHtml(): string {
  if (cachedBoardHtml) return cachedBoardHtml;
  const htmlPath = path.join(__dirname, '..', 'ui', 'board', 'index.html');
  cachedBoardHtml = fs.readFileSync(htmlPath, 'utf8');
  return cachedBoardHtml;
}

server.registerResource(
  'TaskPlanner Board',
  BOARD_RESOURCE_URI,
  {
    mimeType: MCP_APP_MIME_TYPE,
    description: 'Interactive kanban board for TaskPlanner tasks.',
  },
  async () => ({
    contents: [
      {
        uri: BOARD_RESOURCE_URI,
        mimeType: MCP_APP_MIME_TYPE,
        text: readBoardHtml(),
      },
    ],
  }),
);

server.registerTool(
  'taskplanner_board_visual',
  {
    title: 'Visual Task Board',
    description:
      'Show the interactive TaskPlanner board on hosts that render MCP Apps; the board also calls this tool to refresh. Without MCP Apps, use taskplanner_board.',
    inputSchema: {
      workspace_root: WORKSPACE_ROOT_INPUT,
      query: z.string().optional().describe('Optional text query to filter tasks'),
      include_completed: z
        .boolean()
        .optional()
        .describe('If true, force-load Done/Rejected states before building the board'),
      limit: z
        .number()
        .int()
        .positive()
        .nullable()
        .optional()
        .describe(
          'Per-state task limit. Omit for default, set null to disable cap and return all tasks.',
        ),
    },
    annotations: READ_ONLY_ANNOTATIONS,
    _meta: {
      ui: { resourceUri: BOARD_RESOURCE_URI },
      [LEGACY_UI_META_KEY]: BOARD_RESOURCE_URI,
    },
  },
  async ({ workspace_root, query, include_completed, limit }) => {
    const { taskStore, configManager, workspaceRoot } = await freshStore(workspace_root);
    if (include_completed) {
      COMPLETED_STATE_NAMES.forEach((name) => taskStore.ensureStateLoaded(name));
    }
    const viewModel = buildBoardViewModel(taskStore, configManager, {
      searchQuery: query,
      limit,
    });
    const totals = viewModel.states.map((s) => `${s.name}: ${s.totalCount}`).join(' | ');
    const issues = boardIssues(taskStore);
    return {
      content: [
        {
          type: 'text',
          text: `TaskPlanner board requested (${totals}). If no interactive view appears, call taskplanner_board.${issueReport(issues)}`,
        },
      ],
      structuredContent: {
        board: viewModel,
        workspaceRoot,
        renderMode: 'mcp-app',
        fallbackTool: 'taskplanner_board',
        ...issues,
      },
    };
  },
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('TaskPlanner MCP server running on stdio');
}

main().catch((e) => {
  console.error('TaskPlanner MCP server failed to start:', e);
  process.exit(1);
});
