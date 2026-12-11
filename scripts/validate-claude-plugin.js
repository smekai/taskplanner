/**
 * Validates the Claude Code plugins: the skills-only directory package in
 * views/claude/plugin, and the full plugin in views/claude/full (mod, MCP server,
 * board). Needs a `claude` CLI new enough to load mods for the full checks
 * (set CLAUDE_BIN to use one that is not on PATH). CI has no Claude CLI, so it
 * runs only the directory rules (`--static`); `release:check` runs everything.
 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const MIN_VERSION = [2, 1, 287];
const root = path.resolve(__dirname, '..');
const directoryPluginDir = path.join('views', 'claude', 'plugin');
const fullPluginDir = path.join('views', 'claude', 'full');
const kitTest = path.join('views', 'claude', 'mod', 'test', 'pane.test.ts');
const claude = process.env.CLAUDE_BIN || 'claude';

const SUBMITTED_NAME = 'taskplanner';
const DIRECTORY_FILE_LIMIT = 256 * 1024;
const DIRECTORY_FILE_COUNT_LIMIT = 512;
const SOURCE_FILE = /\.(ts|tsx|mts|cts)$/;
const DEVELOPMENT_FILE = /(^|\/)tsconfig[^/]*\.json$|\.(test|spec)\.[cm]?[jt]sx?$|(^|\/)(tests?|__tests__)\//;
const MOD_MODULE = './register.js';
const GIT_LINK_MODES = new Set(['120000', '160000']);
const AGENT_NOTE = /(^|\/)(CLAUDE|CLAUDE\.local|AGENTS)\.md$|(^|\/)\.claude\/rules\//;
const DIRECTORY_ACCEPTED_FILE = /\.(md|txt|json|ya?ml|png|jpe?g|gif|webp|ico)$/i;
const FULL_ACCEPTED_FILE = /\.(md|txt|json|ya?ml|png|jpe?g|gif|webp|ico|js|html)$/i;
const PACKAGE_LAUNCHER = /\b(npx|bunx|uvx|pnpm dlx|yarn dlx|pipx run)\b/;
const DIRECTORY_FLAGGED_TEXT =
  /@smekai\/taskplanner|claude mcp add|mcpServers|\bnpm\b|\$[A-Z_]{2,}|\$\{|https?:\/\/|\bwww\.|[\w.+-]+@[\w-]+\.\w+|\b[\w-]+\.(?:com|org|net|io|dev|ai|app)\b|(?:^|[\s`'"(/])(?:CLAUDE|AGENTS)\.md\b|\.cursorrules|\.mcp\.json|settings(?:\.local)?\.json|\binstall|\bdownload|\bmarketplace|\bSessionStart\b|--allowedTools/i;
const MANIFEST_FOLDER_PATH = /(?:^|[\s"(])\.[\w-]+\//;
const PLUGIN_ROOT_VARIABLE = '${CLAUDE_PLUGIN_ROOT}';
const UNFOLLOWABLE_COMMAND = /[$`*]|\.\./;
const ONE_LINE_REGISTRATION = /^\s*on\((["'])[\w.:*!-]+\1,( \{[^{}]*\},)? \w+\)(\.catch\(\w+\))?;$/;
const README_MIN_WORDS = 40;

function run(args, { quiet = false } = {}) {
  const result = spawnSync(claude, args, {
    cwd: root,
    encoding: 'utf8',
    shell: process.platform === 'win32' && !process.env.CLAUDE_BIN,
    stdio: quiet ? 'pipe' : 'inherit',
  });
  if (result.error) {
    console.error(`[claude-plugin] ERROR: could not run "${claude}": ${result.error.message}`);
    process.exit(1);
  }
  return result;
}

function isAtLeast(version, minimum) {
  for (let index = 0; index < minimum.length; index += 1) {
    if (version[index] !== minimum[index]) return version[index] > minimum[index];
  }
  return true;
}

function shippedFiles(pluginDir) {
  const listed = spawnSync(
    'git',
    ['ls-files', '--cached', '--others', '--exclude-standard', '--', pluginDir],
    { cwd: root, encoding: 'utf8' },
  );
  if (listed.status !== 0) throw new Error(`git ls-files failed: ${listed.stderr}`);
  return listed.stdout
    .split('\n')
    .filter(Boolean)
    .filter((file) => fs.existsSync(path.join(root, file)))
    .map((file) => file.slice(pluginDir.length + 1).replaceAll('\\', '/'));
}

function trackedLinks(pluginDir) {
  const listed = spawnSync('git', ['ls-files', '--stage', '--', pluginDir], { cwd: root, encoding: 'utf8' });
  if (listed.status !== 0) throw new Error(`git ls-files failed: ${listed.stderr}`);
  return listed.stdout
    .split('\n')
    .filter((line) => GIT_LINK_MODES.has(line.split(' ')[0]))
    .map((line) => line.split('\t')[1].slice(pluginDir.length + 1));
}

function checkShippedFiles(failures, pluginDir, acceptedFile, { allowScripts }) {
  for (const file of trackedLinks(pluginDir)) {
    failures.push(`${pluginDir}/${file} is a symlink or submodule in Git; the directory refuses links in the plugin folder.`);
  }
  const files = shippedFiles(pluginDir);
  if (files.length > DIRECTORY_FILE_COUNT_LIMIT) {
    failures.push(`${pluginDir} holds ${files.length} files; the directory accepts ${DIRECTORY_FILE_COUNT_LIMIT}.`);
  }
  for (const file of files) {
    const stats = fs.lstatSync(path.join(root, pluginDir, file));
    if (stats.isSymbolicLink()) {
      failures.push(`${pluginDir}/${file} is a symlink; the directory refuses links in the plugin folder.`);
    }
    if (stats.size >= DIRECTORY_FILE_LIMIT) {
      failures.push(`${pluginDir}/${file} is ${stats.size} bytes; the directory refuses files of 256 KiB or more.`);
    }
    if (SOURCE_FILE.test(file) || DEVELOPMENT_FILE.test(file) || AGENT_NOTE.test(file)) {
      failures.push(`${pluginDir}/${file} ships in the plugin folder; keep sources, tests, configs and agent notes outside it.`);
    } else if (!acceptedFile.test(file)) {
      failures.push(
        allowScripts
          ? `${pluginDir}/${file} is a file type the directory doesn't accept; it takes Markdown, text, JSON, YAML and images, and .js and .html from Verified organizations.`
          : `${pluginDir}/${file} is a file type the directory package can't ship; keep only Markdown, text, JSON, YAML and images.`,
      );
    }
    if (file.endsWith('.md') && PACKAGE_LAUNCHER.test(fs.readFileSync(path.join(root, pluginDir, file), 'utf8'))) {
      failures.push(`${pluginDir}/${file} shows a download-and-run command (npx and the like); name the package without a command.`);
    }
    if (file.startsWith('bin/')) {
      failures.push(`${pluginDir}/${file} is in a top-level bin/ folder; claude.ai and Cowork refuse to install such a plugin.`);
    }
  }
}

function commandStrings(value, key = '') {
  if (typeof value === 'string') return ['command', 'args', 'modules'].includes(key) ? [value] : [];
  if (Array.isArray(value)) return value.flatMap((item) => commandStrings(item, key));
  if (value && typeof value === 'object') {
    return Object.entries(value).flatMap(([childKey, child]) => commandStrings(child, childKey));
  }
  return [];
}

function readPluginJson(pluginDir, ...segments) {
  return JSON.parse(fs.readFileSync(path.join(root, pluginDir, ...segments), 'utf8'));
}

function wordsOutsideCode(markdown) {
  return markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]*`/g, ' ')
    .match(/[A-Za-z0-9]+(?:'[A-Za-z0-9]+)?/g)?.length ?? 0;
}

function directoryScannedText(file) {
  return fs.readFileSync(path.join(root, directoryPluginDir, file), 'utf8');
}

function checkDirectoryPackage(failures) {
  checkShippedFiles(failures, directoryPluginDir, DIRECTORY_ACCEPTED_FILE, { allowScripts: false });
  const manifest = readPluginJson(directoryPluginDir, '.claude-plugin', 'plugin.json');
  if (manifest.name !== SUBMITTED_NAME) {
    failures.push(
      `${directoryPluginDir}/.claude-plugin/plugin.json names the plugin "${manifest.name}"; the directory submission is bound to "${SUBMITTED_NAME}".`,
    );
  }
  if (manifest.mcpServers) {
    failures.push(
      `${directoryPluginDir}/.claude-plugin/plugin.json declares mcpServers; the directory package must stay skills-only until the organization is Verified.`,
    );
  }
  for (const file of shippedFiles(directoryPluginDir).filter((name) => /\.(md|json)$/.test(name))) {
    const text = directoryScannedText(file);
    const flagged = DIRECTORY_FLAGGED_TEXT.exec(text);
    if (flagged) {
      failures.push(
        `${directoryPluginDir}/${file} has "${flagged[0].trim()}"; the portal's text check refuses install steps, commands, variables, web addresses, and names of agent or settings files in the directory package. No file there holds a link, not even plugin.json's homepage.`,
      );
    }
    if (file === '.claude-plugin/plugin.json') {
      const folderPath = MANIFEST_FOLDER_PATH.exec(text);
      if (folderPath) {
        failures.push(
          `${directoryPluginDir}/${file} has "${folderPath[0].trim()}"; the manifest folder-path rule refuses a path like .tasks/ in plugin.json.`,
        );
      }
    }
  }
  if (fs.existsSync(path.join(root, directoryPluginDir, 'hooks'))) {
    failures.push(`${directoryPluginDir}/hooks must not ship in the directory package.`);
  }
  if (fs.existsSync(path.join(root, directoryPluginDir, 'dist'))) {
    failures.push(`${directoryPluginDir}/dist must not ship in the directory package.`);
  }
  if (fs.existsSync(path.join(root, directoryPluginDir, 'ui'))) {
    failures.push(`${directoryPluginDir}/ui must not ship in the directory package.`);
  }
  const readmePath = path.join(root, directoryPluginDir, 'README.md');
  if (!fs.existsSync(readmePath)) {
    failures.push(`${directoryPluginDir}/README.md is missing.`);
  } else {
    const words = wordsOutsideCode(fs.readFileSync(readmePath, 'utf8'));
    if (words < README_MIN_WORDS) {
      failures.push(`${directoryPluginDir}/README.md has ${words} words outside code blocks; need at least ${README_MIN_WORDS}.`);
    }
  }
  const icon = path.join(root, directoryPluginDir, '.claude-plugin', 'icon.png');
  if (!fs.existsSync(icon)) {
    failures.push(`${directoryPluginDir}/.claude-plugin/icon.png is missing; the directory needs a square PNG of 512-2048 px.`);
  } else {
    const png = fs.readFileSync(icon);
    const width = png.readUInt32BE(16);
    const height = png.readUInt32BE(20);
    if (width !== height || width < 512 || width > 2048 || png.length >= 2 * 1024 * 1024) {
      failures.push(`${directoryPluginDir}/.claude-plugin/icon.png is ${width}x${height}, ${png.length} bytes; need square 512-2048 px under 2 MB.`);
    }
  }
}

function checkRegistrations(failures, bundle) {
  for (const line of bundle.split(/\r?\n/)) {
    if (/\bon\(/.test(line) && !ONE_LINE_REGISTRATION.test(line)) {
      failures.push(`${fullPluginDir}/hooks/register.js has a registration the directory cannot follow: "${line.trim()}".`);
    }
  }
}

function checkFullPlugin(failures) {
  checkShippedFiles(failures, fullPluginDir, FULL_ACCEPTED_FILE, { allowScripts: true });
  const manifest = readPluginJson(fullPluginDir, '.claude-plugin', 'plugin.json');
  if (manifest.name !== SUBMITTED_NAME) {
    failures.push(
      `${fullPluginDir}/.claude-plugin/plugin.json names the plugin "${manifest.name}"; keep it "${SUBMITTED_NAME}" so /taskplanner:board keeps working.`,
    );
  }
  if (!manifest.mcpServers?.taskplanner) {
    failures.push(`${fullPluginDir}/.claude-plugin/plugin.json must declare mcpServers.taskplanner.`);
  }
  const hooks = readPluginJson(fullPluginDir, 'hooks', 'hooks.json');
  const modules = Array.isArray(hooks.modules) ? hooks.modules : [];
  if (!modules.includes(MOD_MODULE)) {
    failures.push(`${fullPluginDir}/hooks/hooks.json doesn't load the mod; its modules must list "${MOD_MODULE}".`);
  }
  for (const module of modules) {
    if (!fs.existsSync(path.join(root, fullPluginDir, 'hooks', module))) {
      failures.push(`${fullPluginDir}/hooks/hooks.json loads "${module}", which isn't in the plugin's hooks/ folder.`);
    }
  }
  for (const command of [...commandStrings(manifest), ...commandStrings(hooks)]) {
    if (UNFOLLOWABLE_COMMAND.test(command.replaceAll(PLUGIN_ROOT_VARIABLE, ''))) {
      failures.push(
        `"${command}" in a command or module path uses a variable other than ${PLUGIN_ROOT_VARIABLE}, a substitution, a wildcard or "..", which the directory can't follow.`,
      );
    }
  }
  const bundle = fs.readFileSync(path.join(root, fullPluginDir, 'hooks', 'register.js'), 'utf8');
  checkRegistrations(failures, bundle);
  if (/["']tool\.check["']/.test(bundle)) {
    failures.push(`${fullPluginDir}/hooks/register.js registers a tool.check hook; the directory blocks a mod that decides permissions.`);
  }
  for (const call of bundle.matchAll(/\$\.mcp\.call\(\s*\w+\s*,\s*([^,]+),/g)) {
    if (!/^["'][\w-]+["']$/.test(call[1].trim())) {
      failures.push(`${fullPluginDir}/hooks/register.js calls an MCP tool by a computed name (${call[1].trim()}); use a literal.`);
    }
  }
  const server = fs.readFileSync(path.join(root, fullPluginDir, 'dist', 'mcp-server.js'), 'utf8');
  for (const [marker, meaning] of [
    ['ajv-validator', "ajv's remote schema URL"],
    ['new Function', 'runtime code generation'],
  ]) {
    if (server.includes(marker)) {
      failures.push(`${fullPluginDir}/dist/mcp-server.js contains ${meaning} ("${marker}"); esbuild.js's ajv stub no longer applies.`);
    }
  }
  const icon = path.join(root, fullPluginDir, '.claude-plugin', 'icon.png');
  if (!fs.existsSync(icon)) {
    failures.push(`${fullPluginDir}/.claude-plugin/icon.png is missing.`);
  }
}

function checkDirectoryRules() {
  const failures = [];
  checkDirectoryPackage(failures);
  checkFullPlugin(failures);
  for (const failure of failures) console.error(`[claude-plugin] ERROR: ${failure}`);
  if (failures.length > 0) process.exit(1);
  console.log(
    '[claude-plugin] Directory rules hold: skills-only package in views/claude/plugin with no flagged text, full plugin in views/claude/full, file types, sizes, hooks, command paths, one-line registrations, no permission hook, literal MCP tool names, no ajv in the server, listing icon.',
  );
}

function runKitTest() {
  const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'taskplanner-claude-kit-'));
  try {
    fs.cpSync(path.join(root, fullPluginDir), copy, {
      recursive: true,
      filter: (source) => !/[\\/]\.claude-plugin[\\/]types([\\/]|$)/.test(source),
    });
    fs.mkdirSync(path.join(copy, 'tests'), { recursive: true });
    fs.copyFileSync(path.join(root, kitTest), path.join(copy, 'tests', path.basename(kitTest)));
    return run(['plugin', 'test', copy]);
  } finally {
    fs.rmSync(copy, { recursive: true, force: true, maxRetries: 5 });
  }
}

function main() {
  checkDirectoryRules();
  if (process.argv.includes('--static')) return;
  const probe = run(['--version'], { quiet: true });
  const match = /(\d+)\.(\d+)\.(\d+)/.exec(probe.stdout || '');
  if (probe.status !== 0 || !match) {
    console.error(
      `[claude-plugin] ERROR: "${claude} --version" failed; install Claude Code or set CLAUDE_BIN.`,
    );
    process.exit(1);
  }
  const version = match.slice(1).map(Number);
  if (!isAtLeast(version, MIN_VERSION)) {
    console.error(
      `[claude-plugin] ERROR: Claude Code ${version.join('.')} cannot load mods; ` +
        `need ${MIN_VERSION.join('.')} or later (claude update).`,
    );
    process.exit(1);
  }

  const steps = [
    ['plugin validate --strict (full)', () => run(['plugin', 'validate', '--strict', fullPluginDir])],
    ['plugin validate --strict (directory)', () => run(['plugin', 'validate', '--strict', directoryPluginDir])],
    ['plugin validate .', () => run(['plugin', 'validate', '.'])],
    [`plugin test (with ${kitTest})`, runKitTest],
  ];
  for (const [label, step] of steps) {
    console.log(`[claude-plugin] claude ${label}`);
    const result = step();
    if (result.status !== 0) {
      console.error(`[claude-plugin] ERROR: "claude ${label}" failed.`);
      process.exit(result.status || 1);
    }
  }
  console.log(
    `[claude-plugin] Plugin, marketplace and mod tests pass on Claude Code ${version.join('.')}.`,
  );
}

main();
