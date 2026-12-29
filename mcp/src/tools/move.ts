import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { answer, refusal, structuredTask, taskNotFound, withRecentRuns } from '../answers.js';
import { MODIFY_ANNOTATIONS, WORKSPACE_ROOT_INPUT } from '../inputs.js';
import type { OpenWorkspaceBoard } from '../workspaceBoard.js';

export function registerMoveTool(server: McpServer, openBoard: OpenWorkspaceBoard): void {
  server.registerTool(
    'taskplanner_move',
    {
      description: 'Move a task to a different state (e.g. from Backlog to In Progress)',
      inputSchema: {
        workspace_root: WORKSPACE_ROOT_INPUT,
        task_id: z.string().describe('Task ID to move'),
        target_state: z
          .string()
          .describe(
            'Target state name (e.g. "Backlog", "Next", "In Progress", "Done", "Rejected")',
          ),
      },
      annotations: MODIFY_ANNOTATIONS,
    },
    async ({ workspace_root, task_id, target_state }) => {
      const { taskStore } = await openBoard(workspace_root);
      const target = taskStore.config.states.find(
        ({ name }) => name.toLowerCase() === target_state.toLowerCase(),
      );
      if (!target) return refusal(`Unknown state "${target_state}".`);

      const moved = taskStore.moveTask(task_id, target.name);
      if (!moved) return taskNotFound(task_id);
      return answer(`Moved ${moved.id}: ${moved.title} → ${target.name}`, {
        task: structuredTask(withRecentRuns(moved), target.name),
      });
    },
  );
}
