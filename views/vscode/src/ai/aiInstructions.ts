import { parse, TomlError } from 'smol-toml';
import type { TaskPlannerConfig } from '../../../../src/core/model/config.js';

const MARKER_START = '<!-- TASKPLANNER:START -->';
const MARKER_END = '<!-- TASKPLANNER:END -->';
const ATTRIBUTION_MARKER_START = '<!-- TASKPLANNER:ATTRIBUTION:START -->';
const ATTRIBUTION_MARKER_END = '<!-- TASKPLANNER:ATTRIBUTION:END -->';
const ATTRIBUTION_TEXT =
  'This project uses [TaskPlanner](https://github.com/smekai/taskplanner) for task planning.';

export const MCP_SERVER_PACKAGE = '@smekai/taskplanner';
export const MCP_CONFIG_FILE = '.mcp.json';
export const CODEX_CONFIG_FILE = '.codex/config.toml';

export {
  MARKER_START,
  MARKER_END,
  ATTRIBUTION_MARKER_START,
  ATTRIBUTION_MARKER_END,
  ATTRIBUTION_TEXT,
};

export function contentHasTaskPlannerMarkers(content: string): boolean {
  return content.includes(MARKER_START);
}

export interface AiInstructions {
  claudeMd: string;
  cursorRules: string;
  agentsMd: string;
}

export function generateAiInstructions(config: TaskPlannerConfig): AiInstructions {
  const content = buildInstructionContent(config);
  return {
    claudeMd: content,
    cursorRules: content,
    agentsMd: content,
  };
}

function buildInstructionContent(config: TaskPlannerConfig): string {
  return [
    introduction(config),
    TOOLS_SECTION,
    workflowSection(config),
    RECURRING_SECTION,
    checklistSection(config),
    creatingSection(config),
    RULES_SECTION,
  ].join('');
}

function exampleId({ idPrefix }: TaskPlannerConfig): string {
  return `${idPrefix}-001`;
}

function stateList({ states }: TaskPlannerConfig): string {
  return [...states]
    .sort((a, b) => a.order - b.order)
    .map(({ name, fileName }) => `- **${name}** → \`${fileName}\``)
    .join('\n');
}

function introduction(config: TaskPlannerConfig): string {
  return `# TaskPlanner — AI Agent Instructions

Tasks live as markdown under \`.tasks/\`. Prefer the MCP tools over hand-editing whenever they are available.

## States

${stateList(config)}

- **Work Log** → \`WORK_LOG.md\` (optional; not a task state)
- Archived Done tasks may live under \`.tasks/archive/\` when \`archiveDoneAfterDays\` is set — grep there before concluding a task never existed.

## Format

\`\`\`markdown
## ${exampleId(config)}: Task title here
**Priority:** P1 | **Tags:** tag1, tag2

Description text in markdown.

---
\`\`\`

ID prefix: \`${config.idPrefix}\`. Priorities: ${config.priorities.join(', ')}.

`;
}

const TOOLS_SECTION = `## Tools

| Tool | Use for |
| --- | --- |
| \`taskplanner_list\` / \`taskplanner_board\` | Find work / board overview |
| \`taskplanner_get\` | Full task |
| \`taskplanner_create\` | Create (allocates ID) |
| \`taskplanner_move\` | Change state |
| \`taskplanner_update\` | Title, description, priority, tags, epic, assignee, waiting-until, schedule (\`repeats\`), plan |
| \`taskplanner_record_run\` | Record one run of a recurring task |

Check once per session whether the tools are available, and say which way you are working. **If they are available, do not hand-edit these files.** Instructions below that describe editing markdown are the fallback only.

If the TaskPlanner tools are not available, the host reads \`${MCP_CONFIG_FILE}\` (Codex: \`${CODEX_CONFIG_FILE}\`) and this repo has none, ask before adding a \`taskplanner\` server with \`npx -y ${MCP_SERVER_PACKAGE}\` (Setup menu can write it too). Humans may edit the markdown freely; agents with working tools must not — hand-edits desynchronise \`nextId\` and corrupt encodings.

`;

function workflowSteps({ aiPlanRequired }: TaskPlannerConfig): string[] {
  return [
    '**Pick** from Backlog/Next (highest priority, or as specified). Skip any task whose `**Waiting until:**` date has not arrived.',
    '**Move** to In Progress — `taskplanner_move`, otherwise cut the section from the source file and paste it into IN_PROGRESS.md.',
    ...(aiPlanRequired
      ? ['**Write a plan** — `### Plan` under the task heading (see below).']
      : []),
    '**Implement.**',
    `**Move** to Done — ${aiPlanRequired ? 'trim `### Plan` to a done-summary, ' : ''}append a short WORK_LOG entry if that file exists, and a CHANGELOG entry under \`## [Unreleased]\` if the project uses that rule.`,
  ];
}

function workflowSection(config: TaskPlannerConfig): string {
  const steps = workflowSteps(config).map((step, index) => `${index + 1}. ${step}`);
  return `## Workflow

${steps.join('\n')}
${config.aiPlanRequired ? PLANNING_SECTION : ''}${workLogSection(config)}
`;
}

const PLANNING_SECTION = `
### Planning Requirement

Before coding, add a short \`### Plan\` (3–7 bullets: changes, key files, risks) under the task in IN_PROGRESS.md. Write it **before** you start. When moving to Done, **trim \`### Plan\` to a done-summary** — keep the section.
`;

function workLogSection(config: TaskPlannerConfig): string {
  return `
### Work Log

If \`.tasks/WORK_LOG.md\` exists, append one short entry at the top when moving to Done:

\`\`\`markdown
## ${exampleId(config)} — YYYY-MM-DD
**What:** One-line summary.
**Decisions:** Key choices (skip if none).
**Outcome:** Result or follow-ups (skip if obvious).

---
\`\`\`

3–5 lines; skip empty fields.${config.aiPlanRequired ? " Detail belongs in the task's `### Plan`." : ''}
`;
}

const RECURRING_SECTION = `### Recurring tasks

A task with \`**Repeats:**\` (a cron schedule in UTC, e.g. \`0 7 * * *\`) is work that never finishes; it lives in the Recurring state. It is due when its schedule has fired since its last run; \`taskplanner_list\` with \`due: true\` lists those. To run one, do the work and record it with \`taskplanner_record_run\` and a one-line result. Never move it to In Progress or Done, and do not add a plan. TaskPlanner does not start runs itself; a scheduler does.

Runs are kept in \`.tasks/local/RUNS.md\`, which \`.tasks/.gitignore\` keeps out of git, so a run never changes a tracked file. A fresh clone or another worktree has no history, and its recurring tasks show as due. Without tools, the last run is the task's latest time in that file. Record a run by adding one line at the end, \`- TASK-001 — YYYY-MM-DD HH:mm — one line\` (UTC), and make sure \`.tasks/.gitignore\` has the line \`local/\`. A task that still has \`**Last run:**\` or \`### Runs\` comes from an older version: add those runs to the file the same way and delete them from the task.

`;

function checklistSection(config: TaskPlannerConfig): string {
  return `## Mandatory checklist

- **In Progress:** The task must actually **move** into IN_PROGRESS.md before substantive work — not only be described as moving. Use \`taskplanner_move\`; without it, cut the whole \`##\` section and its \`---\` by hand.
- **Done:** Move the task into DONE.md; add CHANGELOG under \`## [Unreleased]\` when the project uses that rule.
${config.aiPlanRequired ? '- **Plan:** The `### Plan` block must exist in IN_PROGRESS **before** coding, and should be **trimmed to a short done-summary** when you move the task to DONE.\n' : ''}- **Work log:** If WORK_LOG.md exists, one short entry at the top on Done.

`;
}

function creatingSection(config: TaskPlannerConfig): string {
  return `## Creating a task

Prefer \`taskplanner_create\` (it allocates the ID). Fallback without tools:

1. Read \`.tasks/config.json\` for \`nextId\` / \`idPrefix\`.
2. ID = \`{idPrefix}-{nextId padded to 3 digits}\` (e.g. \`${config.idPrefix}-015\`).
3. Increment \`nextId\` and save.
4. Write into BACKLOG.md (or the file the user names):

\`\`\`markdown
## ${exampleId(config)}: Task title
**Priority:** P2
**Tags:** tag1, tag2
**Updated:** YYYY-MM-DD HH:mm

Description.

---
\`\`\`

- Priority required (default P2). Optional \`**Waiting until:** YYYY-MM-DD\` for externally blocked work.
- Tags optional: ${config.tags.join(', ') || '(none configured)'}. Set **Updated**. Insert at the **${config.insertPosition}** after the \`# Heading\`. Order within a file carries no meaning — never reorder to match priority. End with \`---\`. Multiple creates: bump the ID each time.

`;
}

const RULES_SECTION = `## Rules

- Prefer tools over hand-edits. Do not change task IDs or touch tasks you are not working on.
- Keep \`---\` between tasks. Hand-moves: remove the whole section (including \`---\`) from the source; read/write UTF-8.
`;

interface Markers {
  start: string;
  end: string;
}

function upsertBetween({ start, end }: Markers, existing: string, text: string): string {
  const section = `${start}\n${text}\n${end}`;
  const from = existing.indexOf(start);
  const to = existing.indexOf(end);
  if (from !== -1 && to > from) {
    return `${existing.slice(0, from)}${section}${existing.slice(to + end.length)}`;
  }
  if (existing.length === 0) return `${section}\n`;
  return `${existing}${existing.endsWith('\n') ? '' : '\n'}\n${section}\n`;
}

export function upsertMarkedSection(existingContent: string, section: string): string {
  return upsertBetween({ start: MARKER_START, end: MARKER_END }, existingContent, section);
}

export function upsertReadmeAttribution(existingContent: string): string {
  const markers = { start: ATTRIBUTION_MARKER_START, end: ATTRIBUTION_MARKER_END };
  return upsertBetween(markers, existingContent, ATTRIBUTION_TEXT);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseJsonObject(text: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(text.trim() || '{}');
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function upsertMcpServerConfig(existingContent: string): string | null {
  const root = parseJsonObject(existingContent);
  if (!root) return null;
  const taskplanner = { command: 'npx', args: ['-y', MCP_SERVER_PACKAGE] };
  const servers =
    typeof root['mcpServers'] === 'object' &&
    root['mcpServers'] !== null &&
    !Array.isArray(root['mcpServers'])
      ? root['mcpServers']
      : {};
  const updated = { ...root, mcpServers: { ...servers, taskplanner } };
  return `${JSON.stringify(updated, null, 2)}\n`;
}

export function addCodexMcpServer(existingContent: string): string | null {
  try {
    const existingServers = parse(existingContent, { integersAsBigInt: 'asNeeded' })['mcp_servers'];
    if (typeof existingServers === 'object' && Object.hasOwn(existingServers, 'taskplanner')) {
      return existingContent;
    }
    const extended = appendTaskPlannerTable(existingContent);
    const extendedServers = parse(extended, { integersAsBigInt: 'asNeeded' })['mcp_servers'];
    return typeof extendedServers === 'object' && Object.hasOwn(extendedServers, 'taskplanner')
      ? extended
      : null;
  } catch (error) {
    if (error instanceof TomlError) return null;
    throw error;
  }
}

function appendTaskPlannerTable(existingContent: string): string {
  const lineEnding = existingContent.includes('\r\n') ? '\r\n' : '\n';
  const before = existingContent.trimEnd();
  const table = [
    '[mcp_servers.taskplanner]',
    'command = "npx"',
    `args = ["-y", "${MCP_SERVER_PACKAGE}"]`,
    '',
  ].join(lineEnding);
  return before ? `${before}${lineEnding}${lineEnding}${table}` : table;
}
