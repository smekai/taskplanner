import * as fs from 'fs';
import * as path from 'path';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { buildBoardViewModel } from '../../../src/core/view/boardViewModel.js';
import { answer, boardIssues, issueReport } from '../answers.js';
import { READ_ONLY_ANNOTATIONS, WORKSPACE_ROOT_INPUT } from '../inputs.js';
import type { OpenWorkspaceBoard } from '../workspaceBoard.js';

const BOARD_RESOURCE_URI = 'ui://taskplanner/board';
const MCP_APP_MIME_TYPE = 'text/html;profile=mcp-app';
const LEGACY_UI_META_KEY = 'ui/resourceUri';

let cachedBoardHtml: string | null = null;

function readBoardHtml(): string {
  cachedBoardHtml ??= fs.readFileSync(
    path.join(__dirname, '..', 'ui', 'board', 'index.html'),
    'utf8',
  );
  return cachedBoardHtml;
}

export function registerBoardPage(server: McpServer): void {
  server.registerResource(
    'TaskPlanner Board',
    BOARD_RESOURCE_URI,
    {
      mimeType: MCP_APP_MIME_TYPE,
      description: 'Interactive kanban board for TaskPlanner tasks.',
    },
    () => ({
      contents: [{ uri: BOARD_RESOURCE_URI, mimeType: MCP_APP_MIME_TYPE, text: readBoardHtml() }],
    }),
  );
}

const INPUT = {
  workspace_root: WORKSPACE_ROOT_INPUT,
  query: z.string().optional().describe('Optional text query to filter tasks'),
  include_completed: z
    .boolean()
    .optional()
    .describe('If true, include the tasks of Done and Rejected; otherwise only their counts'),
  limit: z
    .number()
    .int()
    .positive()
    .nullable()
    .optional()
    .describe(
      'Per-state task limit. Omit for default, set null to disable cap and return all tasks.',
    ),
};

export function registerBoardVisualTool(server: McpServer, openBoard: OpenWorkspaceBoard): void {
  server.registerTool(
    'taskplanner_board_visual',
    {
      title: 'Visual Task Board',
      description:
        'Show the interactive TaskPlanner board on hosts that render MCP Apps; the board also calls this tool to refresh. Without MCP Apps, use taskplanner_board.',
      inputSchema: INPUT,
      annotations: READ_ONLY_ANNOTATIONS,
      _meta: {
        ui: { resourceUri: BOARD_RESOURCE_URI },
        [LEGACY_UI_META_KEY]: BOARD_RESOURCE_URI,
      },
    },
    async ({ workspace_root, query, include_completed, limit }) => {
      const { taskStore, configManager, workspaceRoot } = await openBoard(workspace_root);
      const board = buildBoardViewModel(taskStore, configManager, {
        ...(query === undefined ? {} : { searchQuery: query }),
        ...(limit === undefined ? {} : { limit }),
        countCompletedOnly: !include_completed,
      });
      const totals = board.states.map(({ name, totalCount }) => `${name}: ${totalCount}`);
      const issues = boardIssues(taskStore);
      return answer(
        `TaskPlanner board requested (${totals.join(' | ')}). If no interactive view appears, call taskplanner_board.${issueReport(issues)}`,
        {
          board,
          workspaceRoot,
          renderMode: 'mcp-app',
          fallbackTool: 'taskplanner_board',
          ...issues,
        },
      );
    },
  );
}
