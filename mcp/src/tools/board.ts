import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { renderBoardDigest } from '../../../src/core/ai/boardDigest.js';
import { answer, boardIssues, issueReport, structuredTask, withRecentRuns } from '../answers.js';
import { READ_ONLY_ANNOTATIONS, WORKSPACE_ROOT_INPUT } from '../inputs.js';
import type { OpenWorkspaceBoard } from '../workspaceBoard.js';

export function registerBoardTool(server: McpServer, openBoard: OpenWorkspaceBoard): void {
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
    async ({ workspace_root, include_tasks: includeTasks = false }) => {
      const { taskStore } = await openBoard(workspace_root);
      const digestStates = taskStore.config.states.map(({ name }) => ({
        name,
        tasks: taskStore.getTasksByState(name),
      }));
      const states = digestStates.map(({ name, tasks }) => ({
        name,
        count: tasks.length,
        ...(includeTasks
          ? { tasks: tasks.map((task) => structuredTask(withRecentRuns(task), name)) }
          : {}),
      }));
      const issues = boardIssues(taskStore);
      const digest = renderBoardDigest(digestStates, { includeTasks });
      return answer(`${digest}${issueReport(issues)}`, { states, includeTasks, ...issues });
    },
  );
}
