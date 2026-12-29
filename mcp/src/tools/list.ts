import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { matchesQuery } from '../../../src/core/filter/taskFilter.js';
import { isDueWork } from '../../../src/core/model/state.js';
import { Task } from '../../../src/core/model/task.js';
import {
  answer,
  boardIssues,
  formatTask,
  issueReport,
  refusal,
  structuredTask,
  withRecentRuns,
} from '../answers.js';
import { READ_ONLY_ANNOTATIONS, WORKSPACE_ROOT_INPUT } from '../inputs.js';
import type { OpenWorkspaceBoard } from '../workspaceBoard.js';

interface ListedState {
  name: string;
  tasks: Task[];
}

function listText(states: ListedState[], totalCount: number): string {
  if (totalCount === 0) return 'No tasks found matching the criteria.';
  const lines = states.flatMap(({ name, tasks }) => [
    `## ${name} (${tasks.length})`,
    ...tasks.flatMap((task) => [formatTask(task, name), '\n---']),
  ]);
  return `${totalCount} task(s) found\n\n${lines.join('\n')}`;
}

export function registerListTool(server: McpServer, openBoard: OpenWorkspaceBoard): void {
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
        query: z
          .string()
          .optional()
          .describe('Text to look for in the ID, title, assignee, tags or updated date'),
        due: z
          .boolean()
          .optional()
          .describe(
            'If true, only recurring tasks whose schedule has fired since their last run (the ones to do now)',
          ),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ workspace_root, state, query, due = false }) => {
      const { taskStore } = await openBoard(workspace_root);
      const { states } = taskStore.config;
      const wanted = states.filter(
        ({ name }) => !state || name.toLowerCase() === state.toLowerCase(),
      );
      if (wanted.length === 0) {
        const validNames = states.map(({ name }) => name).join(', ');
        return refusal(`Unknown state "${state}". Valid states: ${validNames}`);
      }

      const listed = wanted
        .map(({ name }) => ({
          name,
          tasks: taskStore
            .getTasksByState(name)
            .filter((task) => !query || matchesQuery(task, query))
            .filter((task) => !due || isDueWork(task, name))
            .map(withRecentRuns),
        }))
        .filter(({ tasks }) => tasks.length > 0);
      const tasks = listed.flatMap(({ name, tasks }) =>
        tasks.map((task) => structuredTask(task, name)),
      );
      const issues = boardIssues(taskStore);
      return answer(`${listText(listed, tasks.length)}${issueReport(issues)}`, {
        tasks,
        totalCount: tasks.length,
        state: state ?? null,
        query: query ?? null,
        due,
        ...issues,
      });
    },
  );
}
