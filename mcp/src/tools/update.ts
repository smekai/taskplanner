import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { Priority } from '../../../src/core/model/task.js';
import { answer, refusal, structuredTask, taskNotFound, withRecentRuns } from '../answers.js';
import {
  MODIFY_ANNOTATIONS,
  PRIORITY_INPUT,
  REPEATS_INPUT_DESCRIPTION,
  WORKSPACE_ROOT_INPUT,
  invalidFieldReason,
} from '../inputs.js';
import type { OpenWorkspaceBoard } from '../workspaceBoard.js';

const INPUT = {
  workspace_root: WORKSPACE_ROOT_INPUT,
  task_id: z.string().describe('Task ID to update'),
  title: z.string().optional().describe('New title'),
  description: z.string().optional().describe('New description'),
  priority: PRIORITY_INPUT.optional().describe('New priority'),
  tags: z.array(z.string()).optional().describe('New tags (replaces existing)'),
  assignee: z.string().optional().describe('New assignee'),
  epic: z.string().optional().describe('New epic or milestone'),
  waiting_until: z
    .string()
    .optional()
    .describe(
      'New ISO date (YYYY-MM-DD) before which this task cannot be started; an empty string removes it',
    ),
  repeats: z
    .string()
    .optional()
    .describe(
      `${REPEATS_INPUT_DESCRIPTION} An empty string removes the schedule; the last run and run history stay, and apply again when a schedule is set.`,
    ),
  plan: z.string().optional().describe('New or updated plan text'),
};

function updateChanges(
  texts: {
    title?: string | undefined;
    description?: string | undefined;
    tags?: string[] | undefined;
    assignee?: string | undefined;
    epic?: string | undefined;
    plan?: string | undefined;
  },
  priority: keyof typeof Priority | undefined,
  waitingUntil: string | undefined,
  schedule: string | undefined,
) {
  return {
    ...textChanges(texts),
    ...(priority === undefined ? {} : { priority: Priority[priority] }),
    ...(waitingUntil === undefined ? {} : { waitingUntil: waitingUntil || undefined }),
    ...(schedule === undefined ? {} : { repeats: schedule || undefined }),
  };
}

function textChanges(texts: {
  title?: string | undefined;
  description?: string | undefined;
  tags?: string[] | undefined;
  assignee?: string | undefined;
  epic?: string | undefined;
  plan?: string | undefined;
}) {
  return {
    ...(texts.title === undefined ? {} : { title: texts.title }),
    ...(texts.description === undefined ? {} : { description: texts.description }),
    ...(texts.tags === undefined ? {} : { tags: texts.tags }),
    ...(texts.assignee === undefined ? {} : { assignee: texts.assignee }),
    ...(texts.epic === undefined ? {} : { epic: texts.epic }),
    ...(texts.plan === undefined ? {} : { plan: texts.plan }),
  };
}

export function registerUpdateTool(server: McpServer, openBoard: OpenWorkspaceBoard): void {
  server.registerTool(
    'taskplanner_update',
    {
      description: 'Update fields of an existing task',
      inputSchema: INPUT,
      annotations: MODIFY_ANNOTATIONS,
    },
    async ({ workspace_root, task_id, waiting_until, repeats, priority, ...texts }) => {
      const schedule = repeats?.trim();
      const waitingUntil = waiting_until?.trim();
      const invalid = invalidFieldReason(schedule, waitingUntil);
      if (invalid) return refusal(invalid);

      const { taskStore } = await openBoard(workspace_root);
      const stateName = taskStore.findTask(task_id)?.stateName ?? 'Unknown';
      const updated = taskStore.updateTask(
        task_id,
        updateChanges(texts, priority, waitingUntil, schedule),
      );
      if (!updated) return taskNotFound(task_id);
      return answer(`Updated ${updated.id}: ${updated.title} [${updated.priority}]`, {
        task: structuredTask(withRecentRuns(updated), stateName),
      });
    },
  );
}
