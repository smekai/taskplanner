/**
 * Headless smoke test for the TaskPlanner npm package (stdio).
 *
 * Packs mcp/, installs the tarball into an empty temporary directory, and exercises
 * the published artifact there: both workspace-root paths, the tool set and annotations, the board
 * resource, the Assignee round-trip, the bin mapping, and the library entry.
 *
 * Usage: node scripts/smoke-test-mcp-server.js
 * Set TASKPLANNER_MCP_SERVER_PATH to test a bundle in place, skipping pack/install.
 */
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const repoRoot = path.join(__dirname, '..');
const packageDir = path.join(repoRoot, 'mcp');
const packageName = require(path.join(packageDir, 'package.json')).name;
const npmCli = path.join(path.dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js');
const BOARD_URI = 'ui://taskplanner/board';
const SCRATCH_TASK_ID = 'SMOKE-001';
const BIN_NAME = 'taskplanner-mcp';

function fail(message) {
  console.error(`[mcp-smoke] ERROR: ${message}`);
  process.exit(1);
}

function expect(condition, message) {
  if (!condition) fail(message);
}

function log(message) {
  console.log(`[mcp-smoke] ${message}`);
}

// ── stdio JSON-RPC client ───────────────────────────────

class McpClient {
  constructor(proc, label) {
    this.proc = proc;
    this.label = label;
    this.nextId = 1;
    this.pending = new Map();
    this.buffer = '';

    proc.stderr.on('data', (chunk) => {
      const text = chunk.toString('utf8').trim();
      if (text) console.error(`[mcp-smoke] (${label}) stderr: ${text}`);
    });

    proc.stdout.on('data', (chunk) => {
      this.buffer += chunk.toString('utf8');
      let index;
      while ((index = this.buffer.indexOf('\n')) !== -1) {
        const line = this.buffer.slice(0, index).trim();
        this.buffer = this.buffer.slice(index + 1);
        if (line) this.handle(JSON.parse(line));
      }
    });
  }

  handle(message) {
    // Inbound requests share the id space with ours, so answer rather than fall through.
    if (message.method && message.id !== undefined) {
      const error = { code: -32601, message: `Unsupported request: ${message.method}` };
      return this.send({ jsonrpc: '2.0', id: message.id, error });
    }
    const entry = this.pending.get(message.id);
    if (!entry) return;
    this.pending.delete(message.id);
    clearTimeout(entry.timer);
    if (message.error) entry.reject(new Error(message.error.message ?? 'request failed'));
    else entry.resolve(message.result);
  }

  send(payload) {
    this.proc.stdin.write(`${JSON.stringify(payload)}\n`);
  }

  request(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Timed out waiting for ${method} (${this.label}).`));
      }, 20000);
      this.pending.set(id, { resolve, reject, timer });
      this.send({ jsonrpc: '2.0', id, method, params });
    });
  }

  async callTool(name, args) {
    const result = await this.request('tools/call', { name, arguments: args });
    expect(!result.isError, `${name} failed (${this.label}): ${result.content?.[0]?.text}`);
    return result;
  }

  /** Resolves once the child has actually exited — Windows keeps the bundle locked until then. */
  close() {
    for (const entry of this.pending.values()) clearTimeout(entry.timer);
    this.pending.clear();
    if (this.proc.exitCode !== null || this.proc.signalCode !== null) return Promise.resolve();
    return new Promise((resolve) => {
      this.proc.once('exit', resolve);
      this.proc.kill();
      setTimeout(resolve, 5000).unref();
    });
  }
}

/** Strips confounding roots so a pass proves the variable under test is what located .tasks/. */
function childEnv(extra) {
  const env = { ...process.env };
  const confounders = ['TASKPLANNER_WORKSPACE_ROOT', 'CURSOR_WORKSPACE_ROOT'];
  for (const key of [...confounders, 'VSCODE_WORKSPACE_ROOT', 'PWD', 'INIT_CWD']) delete env[key];
  return { ...env, ...extra };
}

/** Initializes a server child, runs the checks against it, and always waits for it to exit. */
async function withServer({ command = process.execPath, args, cwd, env = {}, shell, label }, run) {
  const proc = spawn(command, args, { cwd, env: childEnv(env), stdio: 'pipe', shell });
  const client = new McpClient(proc, label);
  try {
    await client.request('initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'taskplanner-smoke-test', version: '1.0.0' },
    });
    client.send({ jsonrpc: '2.0', method: 'notifications/initialized', params: {} });
    return await run(client);
  } finally {
    await client.close();
  }
}

// ── publish the package into a throwaway install ────────

/** Prefers npm's JS entry over the npm.cmd shim: no shell, no .cmd quoting rules. */
function npmSpawn(args) {
  const direct = fs.existsSync(npmCli);
  return {
    command: direct ? process.execPath : 'npm',
    args: direct ? [npmCli, ...args] : args,
    shell: !direct && process.platform === 'win32',
  };
}

function npm(args, options) {
  const { command, args: argv, shell } = npmSpawn(args);
  const result = spawnSync(command, argv, { encoding: 'utf8', shell, ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`npm ${args.join(' ')} exited ${result.status}\n${result.stderr || ''}`);
  }
  return result.stdout;
}

const REQUIRED_PACKED_FILES = [
  'LICENSE',
  'package.json',
  'dist/mcp-server.js',
  'dist/index.js',
  'dist/index.d.ts',
  'ui/board/index.html',
];

function installPublishedPackage(tempRoot) {
  const packDir = path.join(tempRoot, 'pack');
  const installDir = path.join(tempRoot, 'install');
  fs.mkdirSync(packDir, { recursive: true });
  fs.mkdirSync(installDir, { recursive: true });

  const packJson = npm(['pack', '--json', '--pack-destination', packDir], { cwd: packageDir });
  const packed = JSON.parse(packJson.slice(packJson.indexOf('[')))[0];
  const packedPaths = (packed.files || []).map((file) => file.path.replace(/\\/g, '/'));
  for (const required of REQUIRED_PACKED_FILES) {
    expect(packedPaths.includes(required), `Tarball is missing ${required}; run "npm run build".`);
  }
  log(`packed ${packed.filename} (${packedPaths.length} files).`);

  const manifest = { name: 'taskplanner-mcp-smoke', version: '1.0.0', private: true };
  fs.writeFileSync(path.join(installDir, 'package.json'), JSON.stringify(manifest));
  const tarball = path.join(packDir, packed.filename);
  const flags = ['--no-audit', '--no-fund', '--no-package-lock', '--loglevel=error'];
  npm(['install', tarball, ...flags], { cwd: installDir });

  const serverPath = require.resolve(`${packageName}/mcp-server`, { paths: [installDir] });
  const inside = serverPath.startsWith(fs.realpathSync(installDir));
  expect(inside, `Resolved ${serverPath}, outside the fresh install at ${installDir}.`);
  log(`installed ${packageName} and resolved ${path.relative(installDir, serverPath)}.`);
  return { serverPath, installDir };
}

// ── a scratch repository written the way a consumer writes one ──

function createScratchWorkspace(tempRoot) {
  const root = path.join(tempRoot, 'scratch-repo');
  const tasksDir = path.join(root, '.tasks');
  const nested = path.join(root, 'src', 'deep', 'nested');
  fs.mkdirSync(tasksDir, { recursive: true });
  fs.mkdirSync(nested, { recursive: true });

  const states = ['Backlog', 'Next', 'In Progress', 'Done', 'Rejected'].map((name, order) => ({
    name,
    fileName: `${name.replace(' ', '_').toUpperCase()}.md`,
    order,
  }));
  const write = (file, body) => fs.writeFileSync(path.join(tasksDir, file), body);

  const priorities = ['P0', 'P1', 'P2', 'P3', 'P4'];
  const config = { version: 2, idPrefix: 'SMOKE', nextId: 2, states, priorities };
  write('config.json', JSON.stringify({ ...config, insertPosition: 'top' }, null, 2));

  // **Assignee:** on its own line, the way a consumer's own writer emits it.
  write(
    'BACKLOG.md',
    [
      '# Backlog',
      '',
      `## ${SCRATCH_TASK_ID}: Assignee round-trip`,
      '**Priority:** P1',
      '**Tags:** smoke',
      '**Assignee:** owner',
      '',
      'Written directly to markdown, not through the MCP tools.',
      '',
      '---',
      '',
    ].join('\n'),
  );
  for (const state of states.slice(1)) write(state.fileName, `# ${state.name}\n\n`);

  return { root, tasksDir, nested };
}

// ── assertions ──────────────────────────────────────────

const EXPECTED_TOOLS = [
  'create',
  'update',
  'move',
  'record_run',
  'board',
  'list',
  'get',
  'board_visual',
];
const READ_ONLY_TOOLS = ['board', 'list', 'get', 'board_visual'];
const MODIFYING_TOOLS = ['move', 'update'];
const tool = (suffix) => `taskplanner_${suffix}`;

function checkTools(tools) {
  const byName = new Map(tools.map((entry) => [entry.name, entry]));
  const names = tools.map((entry) => entry.name).sort();
  const expected = EXPECTED_TOOLS.map(tool).sort();
  expect(
    JSON.stringify(names) === JSON.stringify(expected),
    `tools/list returned ${names.join(', ')}; expected exactly ${expected.join(', ')}.`,
  );
  for (const suffix of EXPECTED_TOOLS) {
    const entry = byName.get(tool(suffix));
    expect(entry, `Missing tool: ${tool(suffix)}`);
    const root = entry.inputSchema?.properties?.workspace_root;
    expect(root, `${tool(suffix)} is missing the workspace_root input.`);
  }

  const meta = byName.get(tool('board_visual'))?._meta || {};
  const uri = meta.ui?.resourceUri ?? meta['ui/resourceUri'];
  expect(uri === BOARD_URI, `${tool('board_visual')} is missing MCP App UI metadata.`);

  for (const suffix of READ_ONLY_TOOLS) {
    const hints = byName.get(tool(suffix))?.annotations;
    const ok = hints?.readOnlyHint === true && hints?.openWorldHint === false;
    expect(ok, `${tool(suffix)} is missing read-only/closed-world annotations.`);
  }
  for (const suffix of MODIFYING_TOOLS) {
    const hints = byName.get(tool(suffix))?.annotations;
    const ok = hints?.readOnlyHint === false && hints?.destructiveHint === true;
    expect(ok, `${tool(suffix)} is missing modifying/destructive annotations.`);
  }
  const appendHints = byName.get(tool('record_run'))?.annotations;
  expect(
    appendHints?.readOnlyHint === false && appendHints?.destructiveHint === false,
    `${tool('record_run')} must be marked as writing but not destructive.`,
  );
  log(`tools/list OK (${tools.length} tools).`);
}

/** Case 1: TASKPLANNER_WORKSPACE_ROOT, pointed at a subdirectory so a pass proves the walk up. */
function checkEnvVarRoot(serverPath, installDir) {
  const nestedRepoDir = path.join(repoRoot, 'mcp', 'src');
  const env = { TASKPLANNER_WORKSPACE_ROOT: nestedRepoDir };
  return withServer({ args: [serverPath], cwd: installDir, env, label: 'env-var' }, async (c) => {
    checkTools((await c.request('tools/list')).tools || []);

    const resources = (await c.request('resources/list')).resources || [];
    expect(
      resources.some((resource) => resource.uri === BOARD_URI),
      `Board resource ${BOARD_URI} not listed.`,
    );
    const html = (await c.request('resources/read', { uri: BOARD_URI })).contents?.[0]?.text || '';
    expect(
      html.includes('TaskPlanner Board'),
      'Board HTML did not load from the installed package.',
    );
    expect(html.includes('workspace_root'), 'Board HTML does not propagate workspace_root.');
    log('board resource HTML OK (loaded via __dirname from the installed package).');

    // No workspace_root argument: the environment variable is the only thing that can answer.
    const board = await c.callTool(tool('board'), {});
    expect(board.content?.[0]?.text, 'taskplanner_board returned no content.');

    const data = await c.callTool(tool('board_visual'), { limit: 1 });
    expect(data.structuredContent?.board, 'taskplanner_board_visual returned no structured board.');
    const resolved = path.resolve(data.structuredContent.workspaceRoot || '');
    expect(
      resolved === path.resolve(repoRoot),
      `env var resolved to ${resolved}, not ${repoRoot}.`,
    );
    log('TASKPLANNER_WORKSPACE_ROOT OK (walked up from a subdirectory to .tasks/).');

    // The board app's "show more" refresh: every task, completed states included.
    const all = await c.callTool(tool('board_visual'), { limit: null, include_completed: true });
    const done = all.structuredContent?.board?.states?.find((state) => state.name === 'Done');
    expect(
      done && done.totalCount > 1 && done.tasks.length === done.totalCount,
      'taskplanner_board_visual with limit null and include_completed did not return every Done task.',
    );
    log(`board_visual refresh OK (all ${done.totalCount} Done tasks with limit null).`);
  });
}

/** Case 2: no environment variable, so the workspace_root argument does all the work. */
function checkToolInputRootAndAssignee(serverPath, installDir, scratch) {
  const workspace_root = scratch.nested;
  const task = { workspace_root, task_id: SCRATCH_TASK_ID };
  const assignee = (result) => result.structuredContent?.task?.assignee;

  return withServer({ args: [serverPath], cwd: installDir, label: 'tool-input' }, async (c) => {
    const board = await c.callTool(tool('board_visual'), { workspace_root, limit: 1 });
    const resolved = path.resolve(board.structuredContent?.workspaceRoot || '');
    const expected = fs.realpathSync(scratch.root);
    expect(resolved === expected, `workspace_root resolved to ${resolved}, not ${expected}.`);
    log('workspace_root tool input OK (fresh install, empty cwd, nested root).');

    const before = await c.callTool(tool('get'), task);
    expect(assignee(before) === 'owner', `Assignee read back as ${assignee(before)}, not "owner".`);
    const moved = await c.callTool(tool('move'), { ...task, target_state: 'In Progress' });
    expect(assignee(moved) === 'owner', 'taskplanner_move dropped the assignee from its response.');
    const after = await c.callTool(tool('get'), task);
    expect(assignee(after) === 'owner', 'Assignee did not survive taskplanner_move.');

    const read = (file) => fs.readFileSync(path.join(scratch.tasksDir, file), 'utf8');
    expect(read('IN_PROGRESS.md').includes('**Assignee:** owner'), 'Markdown lost the assignee.');
    expect(!read('BACKLOG.md').includes(SCRATCH_TASK_ID), 'Moved task is still in BACKLOG.md.');
    log('Assignee round-trip OK (markdown → get → move → get → markdown).');
  });
}

/** The environment variable names a real board, so a tool that looks further than its argument finds one. */
function checkRefusedRoot(serverPath, installDir, tempRoot, scratch) {
  const workspace_root = path.join(tempRoot, 'no-board');
  fs.mkdirSync(workspace_root);
  const env = { TASKPLANNER_WORKSPACE_ROOT: scratch.root };
  const boardFiles = () =>
    fs
      .readdirSync(scratch.tasksDir)
      .filter((name) => fs.statSync(path.join(scratch.tasksDir, name)).isFile())
      .map((name) => [name, fs.readFileSync(path.join(scratch.tasksDir, name), 'utf8')]);
  const before = JSON.stringify(boardFiles());

  return withServer({ args: [serverPath], cwd: installDir, env, label: 'no-board' }, async (c) => {
    const { tools } = await c.request('tools/list');
    const args = { workspace_root, task_id: SCRATCH_TASK_ID, title: 'Lost', target_state: 'Done' };
    for (const { name } of tools) {
      const result = await c.request('tools/call', { name, arguments: args });
      expect(
        result.isError && result.content?.[0]?.text.includes(workspace_root),
        `${name} did not refuse a workspace_root without a board: ${JSON.stringify(result)}`,
      );
    }
    expect(JSON.stringify(boardFiles()) === before, 'A refused call changed another board.');
    log(`refused workspace_root OK (${tools.length} tools, the other board untouched).`);
  });
}

/** Reads the bin mapping the manifest declares; hardcoding it would pass with `bin` deleted. */
function checkBinLauncher(installDir, scratch) {
  const manifestPath = require.resolve(`${packageName}/package.json`, { paths: [installDir] });
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const declared =
    typeof manifest.bin === 'string' ? { [manifest.name]: manifest.bin } : manifest.bin;
  const target = (declared || {})[BIN_NAME];
  expect(target, `Package declares no "${BIN_NAME}" bin (bin: ${JSON.stringify(manifest.bin)}).`);

  const targetPath = path.resolve(path.dirname(manifestPath), target);
  expect(fs.existsSync(targetPath), `bin "${BIN_NAME}" points at ${target}, which is not shipped.`);
  // npm publish drops a bin whose path starts with "./", while npm pack keeps it — so the tarball
  // this test installs would still work while the published package silently lost its bin.
  expect(
    !target.startsWith('./'),
    `bin "${BIN_NAME}" starts with "./"; npm publish would drop it.`,
  );
  const shimDir = path.join(installDir, 'node_modules', '.bin');
  const shims = fs.existsSync(shimDir) ? fs.readdirSync(shimDir) : [];
  const installed = shims.some((e) => e === BIN_NAME || e.startsWith(`${BIN_NAME}.`));
  expect(installed, `npm installed no ${BIN_NAME} shim in node_modules/.bin.`);

  return withServer(
    { ...npmSpawn(['exec', '--', BIN_NAME]), cwd: installDir, label: 'npm exec' },
    async (c) => {
      await c.callTool(tool('board'), { workspace_root: scratch.root });
      log(`bin OK (package.json bin → ${target}, launched via npm exec).`);
    },
  );
}

/** A board that fails to parse reads as a board with fewer tasks unless the tools say otherwise. */
async function checkDiagnostics(serverPath, installDir, tempRoot) {
  const workspace_root = path.join(tempRoot, 'broken-board');
  const tasksDir = path.join(workspace_root, '.tasks');
  fs.mkdirSync(tasksDir, { recursive: true });
  fs.writeFileSync(path.join(tasksDir, 'config.json'), JSON.stringify({
    version: 3,
    idPrefix: 'TASK',
    nextId: 4,
    states: [{ name: 'Backlog', fileName: 'BACKLOG.md', order: 0 }],
    priorities: ['P0', 'P1', 'P2', 'P3', 'P4'],
  }));
  fs.writeFileSync(path.join(tasksDir, 'BACKLOG.md'), [
    '# Backlog',
    '',
    '## TASK-001: Readable',
    '**Priority:** P1',
    '',
    '---',
    '',
    '## TASK 002: a space where the dash belongs',
    '**Priority:** P0',
    '',
    'Work that matters.',
    '',
    '---',
    '',
    '## TASK-003: Unreadable priority',
    '**Priority:** Critical',
    '',
    '---',
    '',
  ].join('\n'));

  await withServer({ args: [serverPath], cwd: installDir, label: 'diagnostics' }, async (c) => {
    const listed = await c.callTool(tool('list'), { workspace_root });
    const { errors, warnings, totalCount } = listed.structuredContent;

    expect(totalCount === 2, `Expected the two readable tasks, got ${totalCount}.`);
    expect(Array.isArray(errors), "taskplanner_list returned no errors array.");
    expect(errors.length === 2, `Expected two errors, got ${JSON.stringify(errors)}.`);

    const broken = errors.find((issue) => (issue.raw || '').includes('TASK 002'));
    expect(broken, 'The unreadable heading was not reported.');
    expect(broken.raw.includes('Work that matters.'), 'The error did not carry the section text.');
    expect(broken.file === 'BACKLOG.md', `Error named ${broken.file}, not the file it came from.`);

    const priority = errors.find((issue) => (issue.message || '').includes('Critical'));
    expect(priority, 'An unreadable priority was not reported.');

    const text = listed.content[0].text;
    expect(text.includes('did not read cleanly'), 'The text response hid the errors.');
    expect(text.includes('TASK 002'), 'The text response did not name the broken section.');

    const board = await c.callTool(tool('board'), { workspace_root });
    expect(board.structuredContent.errors.length === 2, 'taskplanner_board hid the errors.');

    log(`diagnostics OK (${errors.length} errors, ${warnings.length} warnings, raw text carried).`);
  });
}

async function checkCounterAllocation(serverPath, installDir, tempRoot) {
  const workspace_root = path.join(tempRoot, 'counter-board');
  const tasksDir = path.join(workspace_root, '.tasks');
  fs.mkdirSync(tasksDir, { recursive: true });
  const configPath = path.join(tasksDir, 'config.json');
  const original = JSON.stringify({
    version: 1,
    idPrefix: 'TASK',
    nextId: 1,
    sortBy: 'priority',
    states: [{ name: 'Backlog', fileName: 'BACKLOG.md', order: 0 }],
  });
  fs.writeFileSync(configPath, original);
  fs.writeFileSync(
    path.join(tasksDir, 'BACKLOG.md'),
    '# Backlog\r\n\r\n## TASK-001: Existing\r\n**Priority:** P1\r\n\r\n---\r\n',
  );
  await withServer({ args: [serverPath], cwd: installDir, label: 'counter' }, async (c) => {
    const listed = await c.callTool(tool('list'), { workspace_root });
    expect(listed.structuredContent.totalCount === 1, 'CRLF task was not listed.');
    expect(fs.readFileSync(configPath, 'utf8') === original, 'A read rewrote legacy config.');
    await c.callTool(tool('move'), {
      workspace_root,
      task_id: 'TASK-001',
      target_state: 'Rejected',
    });
    const migrated = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    expect(
      migrated.nextId === 2 && migrated.version === 4,
      'Move did not persist the observed ID and migration.',
    );
    expect(migrated.sortBy === undefined, 'Move retained the legacy sort setting.');
    const blockedState = path.join(tasksDir, 'UNREADABLE.md');
    fs.mkdirSync(blockedState);
    migrated.states.push({ name: 'Unrelated', fileName: 'UNREADABLE.md', order: 5 });
    fs.writeFileSync(configPath, JSON.stringify(migrated));
    const created = await c.callTool(tool('create'), {
      workspace_root,
      title: 'New',
      state: 'backlog',
    });
    expect(created.structuredContent.task.id === 'TASK-002', 'Create reused the Rejected task ID.');
    expect(
      fs.readFileSync(path.join(tasksDir, 'REJECTED.md'), 'utf8').includes('TASK-001'),
      'Create changed the rejected task.',
    );
    log(
      'Counter OK (read-only CRLF read, migrated move, targeted create without unrelated reads).',
    );
  });
}

async function checkRecurring(serverPath, installDir, tempRoot) {
  const workspace_root = path.join(tempRoot, 'recurring-board');
  const tasksDir = path.join(workspace_root, '.tasks');
  fs.mkdirSync(tasksDir, { recursive: true });
  // A 3.0 board: the Recurring state has to come from the migration, not from this fixture.
  fs.writeFileSync(path.join(tasksDir, 'config.json'), JSON.stringify({
    version: 3,
    idPrefix: 'TASK',
    nextId: 1,
    states: [
      { name: 'Backlog', fileName: 'BACKLOG.md', order: 0 },
      { name: 'Done', fileName: 'DONE.md', order: 1 },
    ],
  }));
  fs.writeFileSync(path.join(tasksDir, 'BACKLOG.md'), '# Backlog\n\n');
  const read = (name) => fs.readFileSync(path.join(tasksDir, name), 'utf8');
  const raw = (c, suffix, args) =>
    c.request('tools/call', { name: tool(suffix), arguments: { workspace_root, ...args } });

  await withServer({ args: [serverPath], cwd: installDir, label: 'recurring' }, async (c) => {
    const refused = await raw(c, 'create', { title: 'Bad', repeats: 'every morning' });
    expect(refused.isError, 'create accepted "every morning" as a schedule.');
    const undated = await raw(c, 'create', { title: 'Bad', waiting_until: 'next week' });
    expect(undated.isError, 'create accepted "next week" as a date.');
    const unscheduled = await raw(c, 'create', { title: 'No schedule', state: 'Recurring' });
    expect(unscheduled.isError, 'create put a task without a schedule into Recurring.');

    const created = await c.callTool(tool('create'), {
      workspace_root,
      title: 'Daily store watch',
      repeats: '0 7 * * *',
    });
    const { task } = created.structuredContent;
    expect(task.state === 'Recurring', `A task with repeats landed in ${task.state}.`);
    expect(task.due === true, 'A recurring task that never ran is not due.');
    expect(read('RECURRING.md').includes('**Repeats:** 0 7 * * *'), 'RECURRING.md lacks Repeats.');

    const dueBefore = await c.callTool(tool('list'), { workspace_root, due: true });
    expect(dueBefore.structuredContent.totalCount === 1, 'list due:true missed the due task.');

    const recorded = await c.callTool(tool('record_run'), {
      workspace_root,
      task_id: task.id,
      result: 'all stores current',
    });
    const after = recorded.structuredContent.task;
    expect(after.due === false, 'The task is still due right after a run.');
    expect(after.runs?.[0]?.endsWith('— all stores current'), `Runs: ${JSON.stringify(after.runs)}`);
    expect(!/Last run|### Runs/.test(read('RECURRING.md')), 'A run was written to RECURRING.md.');
    expect(read('.gitignore') === 'local/\n', `.tasks/.gitignore holds: ${read('.gitignore')}`);
    expect(
      recorded.structuredContent.isRunLogVisibleToGit === false,
      'record_run reports the run log as visible to git outside a repository.',
    );

    const dueAfter = await c.callTool(tool('list'), { workspace_root, due: true });
    expect(dueAfter.structuredContent.totalCount === 0, 'list due:true still lists a run task.');

    const stopped = await c.callTool(tool('create'), {
      workspace_root,
      title: 'Stopped watch',
      repeats: '@daily',
    });
    const task_id = stopped.structuredContent.task.id;
    const finished = await raw(c, 'move', { task_id, target_state: 'Done' });
    expect(finished.isError, 'move put a recurring task into Done.');
    await c.callTool(tool('move'), { workspace_root, task_id, target_state: 'Rejected' });
    const dueWithRejected = await c.callTool(tool('list'), { workspace_root, due: true });
    expect(
      dueWithRejected.structuredContent.totalCount === 0,
      'list due:true counts a task in Rejected.',
    );

    await c.callTool(tool('create'), {
      workspace_root,
      title: 'Watch from next year',
      repeats: '@daily',
      waiting_until: '2999-01-01',
    });
    const dueWhileWaiting = await c.callTool(tool('list'), { workspace_root, due: true });
    expect(
      dueWhileWaiting.structuredContent.totalCount === 0,
      'list due:true lists a task whose waiting date has not arrived.',
    );

    const plain = await c.callTool(tool('create'), {
      workspace_root,
      title: 'One-off',
      tags: ['searchable'],
    });
    const byTag = await c.callTool(tool('list'), { workspace_root, query: 'searchable' });
    expect(byTag.structuredContent.totalCount === 1, 'list does not search tags.');
    const notRecurring = await raw(c, 'record_run', { task_id: plain.structuredContent.task.id });
    expect(notRecurring.isError, 'record_run accepted a task without a schedule.');

    await c.callTool(tool('update'), { workspace_root, task_id: task.id, repeats: '' });
    const cleared = (await c.callTool(tool('get'), { workspace_root, task_id: task.id }))
      .structuredContent.task;
    expect(cleared.repeats === undefined, 'repeats "" did not clear it.');
    expect(cleared.runs?.length === 1, `History lost after clearing: ${JSON.stringify(cleared)}`);
    expect(!cleared.description.includes('### Runs'), 'History came back as description text.');

    await c.callTool(tool('update'), { workspace_root, task_id: task.id, repeats: '0 7 * * *' });
    const restored = (await c.callTool(tool('get'), { workspace_root, task_id: task.id }))
      .structuredContent.task;
    expect(restored.repeats === '0 7 * * *', 'The schedule could not be set again.');
    expect(restored.runs?.length === 1, 'History did not survive restoring the schedule.');

    log('recurring OK (migrated state, due, record_run, due filter, refusals, clearing and restoring with history).');
  });
  await checkParallelRuns(serverPath, installDir, workspace_root);
}

const PARALLEL_SERVERS = 3;
const RUNS_PER_SERVER = 12;

/** Each agent has its own server process, so nothing but the append-only run log keeps their runs apart. */
async function checkParallelRuns(serverPath, installDir, workspace_root) {
  const server = { args: [serverPath], cwd: installDir };
  const task_id = await withServer({ ...server, label: 'parallel-setup' }, async (c) => {
    const created = await c.callTool(tool('create'), {
      workspace_root,
      title: 'Watched by several agents',
      repeats: '@hourly',
    });
    return created.structuredContent.task.id;
  });

  const recordAll = (agent) =>
    withServer({ ...server, label: `parallel-${agent}` }, async (c) => {
      for (let run = 0; run < RUNS_PER_SERVER; run++) {
        await c.callTool(tool('record_run'), { workspace_root, task_id, result: `${agent}/${run}` });
      }
    });
  await Promise.all(Array.from({ length: PARALLEL_SERVERS }, (_, agent) => recordAll(agent)));

  const { runs } = await withServer({ ...server, label: 'parallel-check' }, async (c) => {
    const listed = await c.callTool(tool('list'), { workspace_root, query: task_id });
    expect(
      listed.structuredContent.tasks[0].runs.length === 7,
      'list prints more than the 7 latest runs of a task.',
    );
    return (await c.callTool(tool('get'), { workspace_root, task_id })).structuredContent.task;
  });
  const expected = PARALLEL_SERVERS * RUNS_PER_SERVER;
  expect(
    new Set(runs.map((run) => run.split(' — ')[1])).size === expected,
    `Parallel record_run calls kept ${runs.length} of ${expected} runs.`,
  );
  log(`parallel runs OK (${expected} runs from ${PARALLEL_SERVERS} servers, none lost).`);
}

const CREATES_PER_SERVER = 15;

/** Every server rewrites BACKLOG.md and the counter in config.json; the lock keeps one from undoing another. */
async function checkParallelCreates(serverPath, installDir, tempRoot) {
  const workspace_root = path.join(tempRoot, 'parallel-board');
  const tasksDir = path.join(workspace_root, '.tasks');
  fs.mkdirSync(tasksDir, { recursive: true });
  fs.writeFileSync(path.join(tasksDir, 'config.json'), JSON.stringify({ version: 4, idPrefix: 'ISO' }));

  const createAll = (agent) =>
    withServer({ args: [serverPath], cwd: installDir, label: `create-${agent}` }, async (c) => {
      for (let task = 0; task < CREATES_PER_SERVER; task++) {
        await c.callTool(tool('create'), { workspace_root, title: `${agent}/${task}` });
      }
    });
  await Promise.all(Array.from({ length: PARALLEL_SERVERS }, (_, agent) => createAll(agent)));

  const expected = PARALLEL_SERVERS * CREATES_PER_SERVER;
  const headings = fs.readFileSync(path.join(tasksDir, 'BACKLOG.md'), 'utf8').match(/^## ISO-\d+/gm);
  expect(
    new Set(headings).size === expected,
    `Parallel creates kept ${new Set(headings).size} of ${expected} tasks.`,
  );
  expect(!fs.existsSync(path.join(tasksDir, '.write-lock')), 'A write lock was left behind.');
  log(`parallel creates OK (${expected} tasks from ${PARALLEL_SERVERS} servers, none lost).`);
}

const LIBRARY_EXPORTS = ['parseTasks', 'serializeTask', 'TaskStore', 'FileStore', 'ConfigManager'];

function checkLibraryEntry(installDir, scratch) {
  const libraryPath = require.resolve(packageName, { paths: [installDir] });
  const isLibrary = /[\\/]dist[\\/]index\.js$/.test(libraryPath);
  expect(isLibrary, `"." resolved to ${libraryPath}; expected the library at dist/index.js.`);

  const taskplanner = require(libraryPath);
  for (const name of LIBRARY_EXPORTS) {
    expect(taskplanner[name], `Library entry does not export ${name}.`);
  }

  const markdown = fs.readFileSync(path.join(scratch.tasksDir, 'IN_PROGRESS.md'), 'utf8');
  const parsed = taskplanner.parseTasks(markdown).tasks.find((t) => t.id === SCRATCH_TASK_ID);
  expect(parsed, `Library parseTasks did not find ${SCRATCH_TASK_ID} in IN_PROGRESS.md.`);
  expect(parsed.assignee === 'owner', `Library read assignee as ${parsed.assignee}, not "owner".`);

  const types = path.join(path.dirname(libraryPath), 'index.d.ts');
  expect(fs.existsSync(types), `Library entry has no type declarations at ${types}.`);
  log('library entry OK (require, no server started, same parser, types present).');
}

// ── main ────────────────────────────────────────────────

async function main() {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'taskplanner-mcp-smoke-'));
  const inPlace = process.env.TASKPLANNER_MCP_SERVER_PATH;

  try {
    let serverPath;
    let installDir;
    if (inPlace) {
      serverPath = path.resolve(inPlace);
      installDir = path.join(tempRoot, 'install');
      fs.mkdirSync(installDir, { recursive: true });
      log(`TASKPLANNER_MCP_SERVER_PATH set — testing ${serverPath} without packing.`);
    } else {
      ({ serverPath, installDir } = installPublishedPackage(tempRoot));
    }

    const scratch = createScratchWorkspace(tempRoot);
    await checkEnvVarRoot(serverPath, installDir);
    await checkToolInputRootAndAssignee(serverPath, installDir, scratch);
    await checkRefusedRoot(serverPath, installDir, tempRoot, scratch);
    await checkCounterAllocation(serverPath, installDir, tempRoot);
    await checkDiagnostics(serverPath, installDir, tempRoot);
    await checkRecurring(serverPath, installDir, tempRoot);
    await checkParallelCreates(serverPath, installDir, tempRoot);
    if (!inPlace) {
      await checkBinLauncher(installDir, scratch);
      checkLibraryEntry(installDir, scratch);
    }
    log('Smoke test passed.');
  } finally {
    // Best-effort: a just-killed child can still hold the bundle open on Windows.
    try {
      fs.rmSync(tempRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch (error) {
      console.warn(`[mcp-smoke] could not remove ${tempRoot}: ${error.message}`);
    }
  }
}

main().catch((error) => fail(error.stack || error.message || String(error)));
