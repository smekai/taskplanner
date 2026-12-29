import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  answer,
  boardIssues,
  formatTask,
  issueReport,
  structuredTask,
  taskNotFound,
} from '../answers.js';
import { READ_ONLY_ANNOTATIONS, WORKSPACE_ROOT_INPUT } from '../inputs.js';
import type { OpenWorkspaceBoard } from '../workspaceBoard.js';

export function registerGetTool(server: McpServer, openBoard: OpenWorkspaceBoard): void {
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
      const { taskStore } = await openBoard(workspace_root);
      const found = taskStore.findTask(task_id);
      if (!found) return taskNotFound(task_id);

      const { task, stateName } = found;
      const issues = boardIssues(taskStore);
      return answer(`${formatTask(task, stateName)}${issueReport(issues)}`, {
        task: structuredTask(task, stateName),
        ...issues,
      });
    },
  );
}
