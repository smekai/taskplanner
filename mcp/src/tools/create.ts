import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { stateForNewTask } from '../../../src/core/model/state.js';
import { Priority } from '../../../src/core/model/task.js';
import { answer, refusal, structuredTask } from '../answers.js';
import {
  ADD_ANNOTATIONS,
  PRIORITY_INPUT,
  REPEATS_INPUT_DESCRIPTION,
  WORKSPACE_ROOT_INPUT,
  invalidFieldReason,
} from '../inputs.js';
import type { OpenWorkspaceBoard } from '../workspaceBoard.js';

const INPUT = {
  workspace_root: WORKSPACE_ROOT_INPUT,
  title: z.string().describe('Task title'),
  description: z.string().optional().describe('Task description in markdown'),
  priority: PRIORITY_INPUT.optional().describe('Priority level (default: P2)'),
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
};

function newTaskFields(
  fields: {
    title: string;
    description?: string | undefined;
    priority?: keyof typeof Priority | undefined;
    tags?: string[] | undefined;
    assignee?: string | undefined;
    epic?: string | undefined;
  },
  waitingUntil: string | undefined,
  schedule: string | undefined,
) {
  const { title, description = '', priority = Priority.P2, tags = [], assignee, epic } = fields;
  return {
    title,
    description,
    priority: Priority[priority],
    tags,
    ...(assignee === undefined ? {} : { assignee }),
    ...(epic === undefined ? {} : { epic }),
    ...(waitingUntil === undefined ? {} : { waitingUntil }),
    ...(schedule ? { repeats: schedule } : {}),
  };
}

export function registerCreateTool(server: McpServer, openBoard: OpenWorkspaceBoard): void {
  server.registerTool(
    'taskplanner_create',
    {
      description: 'Create a new task. Returns the created task with its auto-generated ID.',
      inputSchema: INPUT,
      annotations: ADD_ANNOTATIONS,
    },
    async ({ workspace_root, state, waiting_until, repeats, ...fields }) => {
      const schedule = repeats?.trim() || undefined;
      const waitingUntil = waiting_until?.trim() || undefined;
      const invalid = invalidFieldReason(schedule, waitingUntil);
      if (invalid) return refusal(invalid);

      const { taskStore } = await openBoard(workspace_root, { loadAllStates: false });
      const placement = stateForNewTask(taskStore.config.states, state, schedule);
      if ('error' in placement) return refusal(placement.error);

      const { name } = placement.state;
      const task = taskStore.createTask(newTaskFields(fields, waitingUntil, schedule), name);
      return answer(`Created ${task.id}: ${task.title} [${task.priority}] in ${name}`, {
        task: structuredTask(task, name),
      });
    },
  );
}
