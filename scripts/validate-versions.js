const fs = require('fs');
const path = require('path');

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function fail(message) {
  console.error(`[versions] ERROR: ${message}`);
  process.exitCode = 1;
}

function main() {
  const root = path.resolve(__dirname, '..');
  const pluginRoot = (host) =>
    host === 'claude' ? path.join(root, 'views', 'claude', 'plugin') : path.join(root, 'views', host);
  const claudeFullRoot = path.join(root, 'views', 'claude', 'full');
  const mcpBundleRoots = [
    ['Claude full plugin', claudeFullRoot],
    ['Cursor plugin', path.join(root, 'views', 'cursor')],
    ['Codex plugin', path.join(root, 'views', 'codex')],
  ];
  const skillRoots = [
    ['Claude directory', pluginRoot('claude')],
    ['Claude full', claudeFullRoot],
    ['Cursor', pluginRoot('cursor')],
    ['Codex', pluginRoot('codex')],
  ];
  const manifest = (host) => readJson(path.join(pluginRoot(host), `.${host}-plugin`, 'plugin.json'));
  const pkg = readJson(path.join(root, 'package.json'));
  const lock = readJson(path.join(root, 'package-lock.json'));
  const mcpPackage = readJson(path.join(root, 'mcp', 'package.json'));
  const expected = pkg.version;

  const versions = [
    ['package-lock.json', lock.version],
    ['package-lock.json root package', lock.packages?.['']?.version],
    ['Cursor plugin manifest', manifest('cursor').version],
    ['Codex plugin manifest', manifest('codex').version?.split('+')[0]],
    ['Claude directory plugin manifest', manifest('claude').version],
    [
      'Claude full plugin manifest',
      readJson(path.join(claudeFullRoot, '.claude-plugin', 'plugin.json')).version,
    ],
    [`npm package ${mcpPackage.name}`, mcpPackage.version],
  ];
  for (const [label, actual] of versions) {
    if (actual !== expected) fail(`${label} is ${actual}; expected ${expected}.`);
  }

  const mcpSource = fs.readFileSync(path.join(root, 'mcp', 'src', 'server.ts'), 'utf8');
  const mcpVersion = /version: '([^']+)',/.exec(mcpSource)?.[1];
  if (mcpVersion !== expected) fail(`MCP server is ${mcpVersion}; expected ${expected}.`);

  const mcpPackageBundlePath = path.join(root, 'mcp', 'dist', 'mcp-server.js');
  const hasPackageBundle = fs.existsSync(mcpPackageBundlePath);
  if (!hasPackageBundle) {
    fail(`${mcpPackage.name} has no built bundle; run "npm run build" first.`);
  }

  for (const [label, bundleRoot] of mcpBundleRoots) {
    const bundlePath = path.join(bundleRoot, 'dist', 'mcp-server.js');
    const bundle = fs.readFileSync(bundlePath, 'utf8');
    const bundleVersion = /name:"taskplanner",version:"([^"]+)"/.exec(bundle)?.[1];
    if (bundleVersion !== expected) {
      fail(`${label}'s bundled MCP server is ${bundleVersion}; expected ${expected}.`);
    }
    if (hasPackageBundle && !fs.readFileSync(mcpPackageBundlePath).equals(Buffer.from(bundle))) {
      fail(`${label}'s MCP bundle differs from ${mcpPackage.name}'s; rebuild to resync.`);
    }
  }

  for (const [label, skillRoot] of skillRoots) {
    for (const skillName of ['taskplanner', 'initialize-taskplanner', 'update-taskplanner']) {
      const skillPath = path.join(skillRoot, 'skills', skillName, 'SKILL.md');
      const skill = fs.readFileSync(skillPath, 'utf8');
      const marker = /<!-- TASKPLANNER:VERSION:([^ >]+) -->/.exec(skill)?.[1];
      if (marker !== expected) fail(`${label} ${skillName} skill is ${marker}; expected ${expected}.`);
      const embedded = skill.match(/\b\d+\.\d+\.\d+\b/g) ?? [];
      if (embedded.length !== 1) {
        fail(`${label} ${skillName} skill names a version ${embedded.length} times; keep only its marker.`);
      }
    }
  }

  const submission = readJson(path.join(pluginRoot('codex'), '.codex-plugin', 'submission.json'));
  if (submission.version !== expected) {
    fail(`Codex submission is ${submission.version}; expected ${expected}.`);
  }

  const projectConfig = readJson(path.join(root, '.tasks', 'config.json'));
  if (projectConfig.taskplannerVersion !== expected) {
    fail(
      `Repository taskplannerVersion is ${projectConfig.taskplannerVersion}; expected ${expected}.`,
    );
  }

  if (!process.exitCode) console.log(`[versions] All version markers match ${expected}.`);
}

main();
