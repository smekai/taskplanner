import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { registerBoardTool } from './tools/board.js';
import { registerBoardPage, registerBoardVisualTool } from './tools/boardVisual.js';
import { registerCreateTool } from './tools/create.js';
import { registerGetTool } from './tools/get.js';
import { registerListTool } from './tools/list.js';
import { registerMoveTool } from './tools/move.js';
import { registerRecordRunTool } from './tools/recordRun.js';
import { registerUpdateTool } from './tools/update.js';
import { workspaceBoardOpener } from './workspaceBoard.js';

const server = new McpServer({
  name: 'taskplanner',
  version: '3.1.56',
});

const openBoard = workspaceBoardOpener(server);
registerBoardTool(server, openBoard);
registerListTool(server, openBoard);
registerGetTool(server, openBoard);
registerCreateTool(server, openBoard);
registerMoveTool(server, openBoard);
registerUpdateTool(server, openBoard);
registerRecordRunTool(server, openBoard);
registerBoardPage(server);
registerBoardVisualTool(server, openBoard);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('TaskPlanner MCP server running on stdio');
}

main().catch((error: unknown) => {
  console.error('TaskPlanner MCP server failed to start:', error);
  process.exit(1);
});
