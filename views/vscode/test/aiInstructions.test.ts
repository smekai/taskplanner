import { describe, it, expect } from 'vitest';
import {
  addCodexMcpServer,
  MARKER_START,
  ATTRIBUTION_MARKER_START,
  contentHasTaskPlannerMarkers,
  generateAiInstructions,
  upsertMcpServerConfig,
  upsertMarkedSection,
  upsertReadmeAttribution,
} from '../src/ai/aiInstructions.js';
import { createDefaultConfig } from '../../../src/core/model/config.js';

describe('contentHasTaskPlannerMarkers', () => {
  it('returns false for empty or unrelated content', () => {
    expect(contentHasTaskPlannerMarkers('')).toBe(false);
    expect(contentHasTaskPlannerMarkers('# Hello')).toBe(false);
  });

  it('returns true when marker start is present', () => {
    expect(contentHasTaskPlannerMarkers(`x\n${MARKER_START}\ny`)).toBe(true);
  });
});

describe('upsertReadmeAttribution', () => {
  it('appends one managed attribution block and remains idempotent', () => {
    const initial = '# Project\n\nUser content.\n';
    const once = upsertReadmeAttribution(initial);
    const twice = upsertReadmeAttribution(once);

    expect(twice).toBe(once);
    expect(once).toContain('This project uses [TaskPlanner]');
    expect(once.split(ATTRIBUTION_MARKER_START)).toHaveLength(2);
    expect(once).toContain('User content.');
  });

  it('refreshes only an existing attribution block', () => {
    const existing = `before\n${ATTRIBUTION_MARKER_START}\nold text\n<!-- TASKPLANNER:ATTRIBUTION:END -->\nafter\n`;
    const updated = upsertReadmeAttribution(existing);

    expect(updated).toContain('before');
    expect(updated).toContain('after');
    expect(updated).not.toContain('old text');
  });
});

describe('generateAiInstructions', () => {
  it('lists states in order without reordering the config it was given', () => {
    const config = createDefaultConfig();
    config.states = [...config.states].reverse();
    const before = config.states.map((state) => state.name);

    const { claudeMd } = generateAiInstructions(config);

    expect(config.states.map((state) => state.name)).toEqual(before);
    const backlog = claudeMd.indexOf('**Backlog**');
    const done = claudeMd.indexOf('**Done**');
    expect(backlog).toBeGreaterThan(-1);
    expect(backlog).toBeLessThan(done);
  });

  it('includes WORK_LOG.md in structure and mandatory checklist', () => {
    const config = createDefaultConfig();
    config.aiPlanRequired = true;
    const { cursorRules } = generateAiInstructions(config);
    expect(cursorRules).toContain('WORK_LOG.md');
    expect(cursorRules).toContain('### Work Log');
    expect(cursorRules).toContain('**Work log:**');
  });

  it('returns the same workflow for AGENTS.md, CLAUDE.md, and Cursor rules', () => {
    const instructions = generateAiInstructions(createDefaultConfig());
    expect(instructions.agentsMd).toBe(instructions.claudeMd);
    expect(instructions.agentsMd).toBe(instructions.cursorRules);
  });

  it('says nothing about a Plan when aiPlanRequired is false', () => {
    const config = { ...createDefaultConfig(), aiPlanRequired: false };
    const { claudeMd } = generateAiInstructions(config);
    expect(claudeMd).not.toContain('### Plan');
    expect(claudeMd).not.toContain('Planning Requirement');
    // The checklist bullet used to survive the flag by deferring to the config file.
    expect(claudeMd).not.toContain('aiPlanRequired');
  });

  it('keeps the Plan requirement when aiPlanRequired is true', () => {
    const config = { ...createDefaultConfig(), aiPlanRequired: true };
    const { claudeMd } = generateAiInstructions(config);
    expect(claudeMd).toContain('### Planning Requirement');
    expect(claudeMd).toContain('- **Plan:** The `### Plan` block must exist');
    expect(claudeMd).toContain('trim `### Plan` to a done-summary');
  });

  it.each([
    'taskplanner_list',
    'taskplanner_board',
    'taskplanner_get',
    'taskplanner_create',
    'taskplanner_move',
    'taskplanner_update',
  ])('names the MCP tool %s', (tool) => {
    const { claudeMd } = generateAiInstructions(createDefaultConfig());

    expect(claudeMd).toContain(tool);
  });

  it('prefers the MCP tools over hand-editing', () => {
    const { claudeMd } = generateAiInstructions(createDefaultConfig());

    expect(claudeMd).toContain('do not hand-edit these files');
  });

  it('lists the Recurring state and the tool that records a run', () => {
    const { claudeMd } = generateAiInstructions(createDefaultConfig());

    expect(claudeMd).toContain('- **Recurring** → `RECURRING.md`');
    expect(claudeMd).toContain('`taskplanner_record_run`');
  });

  it('sends an agent without tools to the local run history, not to the tracked file', () => {
    const { claudeMd } = generateAiInstructions(createDefaultConfig());

    expect(claudeMd).toContain('- TASK-001 — YYYY-MM-DD HH:mm — one line');
    expect(claudeMd).toContain('`.tasks/local/RUNS.md`');
  });

  it('still requires the task to move, with hand-editing as the fallback', () => {
    const { claudeMd } = generateAiInstructions(createDefaultConfig());
    expect(claudeMd).toContain('must actually **move**');
    expect(claudeMd).toContain('otherwise cut the section');
    // The old wording made cut-and-paste the method rather than the fallback.
    expect(claudeMd).not.toContain('by cutting it from the source file and pasting it');
  });
});

describe('upsertMarkedSection', () => {
  it('preserves user-authored AGENTS.md content around the TaskPlanner block', () => {
    const existing = `# Team Guide\n\nKeep this introduction.\n\n${MARKER_START}\nold\n<!-- TASKPLANNER:END -->\n\n## Review\nKeep this ending.\n`;
    const updated = upsertMarkedSection(existing, '# Updated TaskPlanner workflow');

    expect(updated).toContain('Keep this introduction.');
    expect(updated).toContain('Keep this ending.');
    expect(updated).toContain('# Updated TaskPlanner workflow');
    expect(updated).not.toContain('\nold\n');
  });
});

describe('upsertMcpServerConfig', () => {
  it('creates a config when there is no file yet', () => {
    const result = upsertMcpServerConfig('');
    expect(result).not.toBeNull();
    const parsed = JSON.parse(result!);
    expect(parsed.mcpServers.taskplanner).toEqual({
      command: 'npx',
      args: ['-y', '@smekai/taskplanner'],
    });
  });

  it('carries no absolute path, since the file is committed and shared', () => {
    const result = upsertMcpServerConfig('')!;
    expect(result).not.toMatch(/[A-Za-z]:\\|\/Users\/|\/home\//);
  });

  it('preserves other servers and unknown top-level fields', () => {
    const existing = JSON.stringify({
      $schema: 'https://example.invalid/schema.json',
      mcpServers: { other: { command: 'node', args: ['other.js'] } },
    });
    const parsed = JSON.parse(upsertMcpServerConfig(existing)!);
    expect(parsed.mcpServers.other).toEqual({ command: 'node', args: ['other.js'] });
    expect(parsed.mcpServers.taskplanner).toBeDefined();
    expect(parsed.$schema).toBe('https://example.invalid/schema.json');
  });

  it('is idempotent', () => {
    const once = upsertMcpServerConfig('')!;
    expect(upsertMcpServerConfig(once)).toBe(once);
  });

  it('refuses to touch a file it cannot parse', () => {
    expect(upsertMcpServerConfig('{ not json')).toBeNull();
    expect(upsertMcpServerConfig('[1,2,3]')).toBeNull();
  });
});

describe('addCodexMcpServer', () => {
  const TABLE = `[mcp_servers.taskplanner]
command = "npx"
args = ["-y", "@smekai/taskplanner"]
`;

  it('creates a config when there is no file yet', () => {
    expect(addCodexMcpServer('')).toBe(TABLE);
  });

  it.each([
    ['settings and other servers', 'model = "x"\n\n[mcp_servers.docs]\ncommand = "docs"\n'],
    ['a server whose name only starts the same', '[mcp_servers.taskplanner-dev]\ncommand = "x"\n'],
    ['the server in a comment', '# [mcp_servers.taskplanner]\nmodel = "x"\n'],
    ['an empty parent table', '[mcp_servers]\n'],
    ['servers in dotted keys', 'mcp_servers.docs.command = "docs"\n'],
    [
      'the server in a multiline text',
      'developer_instructions = """\n[mcp_servers.taskplanner]\ncommand = "sample"\n"""\n',
    ],
    ['a number too big for JavaScript', 'limit = 9223372036854775807\n'],
  ])('adds the server after %s and keeps them as they are', (_case, existing) => {
    expect(addCodexMcpServer(existing)).toBe(`${existing}\n${TABLE}`);
  });

  it('starts on a new line after a file without a final one, in its own line endings', () => {
    expect(addCodexMcpServer('model = "x"\r\nsandbox = "y"')).toBe(
      `model = "x"\r\nsandbox = "y"\r\n\r\n${TABLE.replace(/\n/g, '\r\n')}`,
    );
  });

  it.each([
    ['plain', '[mcp_servers.taskplanner]\ncommand = "node"\nargs = ["mine.js"]\n'],
    ['quoted and spaced', '[ mcp_servers . "taskplanner" ]\nurl = "http://localhost"\n'],
    ['named with an escape', '[mcp_servers."task\\u0070lanner"]\ncommand = "my-wrapper"\n'],
    ['named only by a subtable', '[mcp_servers.taskplanner.env]\nA = "b"\n'],
    ['inline in the parent table', '[mcp_servers]\ntaskplanner = { command = "x" }\n'],
  ])('leaves a taskplanner server that is %s as the user set it up', (_case, existing) => {
    expect(addCodexMcpServer(existing)).toBe(existing);
  });

  // Codex does not start with an invalid config.
  it.each([
    ['servers in an inline table', 'mcp_servers = { docs = { command = "docs" } }\n'],
    ['servers in an array of tables', '[[mcp_servers]]\ncommand = "docs"\n'],
    ['a file that is already invalid', 'model = \n'],
  ])('refuses to extend %s', (_case, existing) => {
    expect(addCodexMcpServer(existing)).toBeNull();
  });
});
