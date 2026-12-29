import * as fs from 'fs';
import { createRequire } from 'module';
import * as path from 'path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { expect, inject } from 'vitest';

export const PACKAGE = '@smekai/taskplanner';
export const BOARD_URI = 'ui://taskplanner/board';
export const TOOLS = [
  'taskplanner_board',
  'taskplanner_board_visual',
  'taskplanner_create',
  'taskplanner_get',
  'taskplanner_list',
  'taskplanner_move',
  'taskplanner_record_run',
  'taskplanner_update',
] as const;
export type Tool = (typeof TOOLS)[number];

export function resolveInstalled(request: string): string {
  return createRequire(path.join(inject('installDir'), 'package.json')).resolve(request);
}

interface Launch {
  command: string;
  args: string[];
  env?: Record<string, string>;
}

// The SDK's transport hands the server only PATH, HOME and the like, so no variable of this process
// can point it at a board; `env` is all it learns.
export async function startServer(launch: Partial<Launch> = {}): Promise<Client> {
  const client = new Client({ name: 'taskplanner-smoke-test', version: '1.0.0' });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [resolveInstalled(`${PACKAGE}/mcp-server`)],
      cwd: inject('installDir'),
      ...launch,
    }),
  );
  return client;
}

export interface TaskAnswer {
  id: string;
  title: string;
  state: string;
  description: string;
  assignee?: string;
  repeats?: string;
  due?: boolean;
  runs?: string[];
}

interface Issue {
  file?: string;
  message?: string;
  raw?: string;
}

type Answer = {
  task: TaskAnswer;
  tasks: TaskAnswer[];
  totalCount: number;
  errors: Issue[];
  workspaceRoot: string;
  isRunLogVisibleToGit: boolean;
  board: { states: { name: string; totalCount: number; tasks: TaskAnswer[] }[] };
};

export async function call(
  client: Client,
  name: Tool,
  args: Record<string, unknown> = {},
): Promise<Answer & { text: string }> {
  const { isError, text, structured } = await rawCall(client, name, args);
  expect(isError, `${name} failed: ${text}`).toBe(false);
  return { ...(structured as Answer), text };
}

export async function refusal(
  client: Client,
  name: Tool,
  args: Record<string, unknown> = {},
): Promise<string> {
  const { isError, text } = await rawCall(client, name, args);
  expect(isError, `${name} accepted ${JSON.stringify(args)}: ${text}`).toBe(true);
  return text;
}

async function rawCall(client: Client, name: Tool, args: Record<string, unknown>) {
  const result = (await client.callTool({ name, arguments: args })) as CallToolResult;
  const [first] = result.content;
  return {
    isError: result.isError ?? false,
    text: first?.type === 'text' ? first.text : '',
    structured: result.structuredContent,
  };
}

export interface Board {
  root: string;
  tasksDir: string;
  read: (fileName: string) => string;
}

export function createBoard(config: object, files: Record<string, string> = {}): Board {
  const root = createFolder();
  const tasksDir = path.join(root, '.tasks');
  fs.mkdirSync(tasksDir);
  const contents = { 'config.json': JSON.stringify(config), ...files };
  for (const [name, text] of Object.entries(contents)) {
    fs.writeFileSync(path.join(tasksDir, name), text);
  }
  return {
    root,
    tasksDir,
    read: (fileName) => fs.readFileSync(path.join(tasksDir, fileName), 'utf8'),
  };
}

// Removed with everything else when the run ends (installPackage.ts).
export function createFolder(): string {
  return fs.mkdtempSync(path.join(inject('boardsDir'), 'project-'));
}

export function createSubfolder(root: string): string {
  const folder = path.join(root, 'src', 'deep', 'nested');
  fs.mkdirSync(folder, { recursive: true });
  return folder;
}
