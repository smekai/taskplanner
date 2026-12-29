import * as path from 'path';
import { fileURLToPath } from 'url';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { OpenedBoard } from '../../src/core/store/openBoard.js';
import { openBoard } from '../../src/core/store/openBoard.js';
import { fallbackRoots, findTasksDirFor, findTasksDirInAnyOf } from './boardLocation.js';

export interface WorkspaceBoard extends OpenedBoard {
  workspaceRoot: string;
}

interface OpenOptions {
  loadAllStates?: boolean;
}

export type OpenWorkspaceBoard = (
  explicitRoot: string | undefined,
  options?: OpenOptions,
) => Promise<WorkspaceBoard>;

function localPathsOf(uri: string): string[] {
  try {
    const url = new URL(uri);
    return url.protocol === 'file:' ? [fileURLToPath(url)] : [];
  } catch {
    return [];
  }
}

async function readClientRoots({ server }: McpServer): Promise<string[]> {
  if (!server.getClientCapabilities()?.roots) return [];
  try {
    const { roots } = await server.listRoots();
    return roots.flatMap(({ uri }) => localPathsOf(uri));
  } catch {
    return [];
  }
}

export function workspaceBoardOpener(server: McpServer): OpenWorkspaceBoard {
  return async (explicitRoot, { loadAllStates = true } = {}) => {
    const tasksDir =
      explicitRoot === undefined
        ? findTasksDirInAnyOf(fallbackRoots(await readClientRoots(server)))
        : findTasksDirFor(explicitRoot);
    const board = openBoard(tasksDir, { loadAllStates });
    for (const { message } of board.configManager.getDiagnostics()) {
      console.error(`TaskPlanner config: ${message}`);
    }
    return { ...board, workspaceRoot: path.dirname(tasksDir) };
  };
}
