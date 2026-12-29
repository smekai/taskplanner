import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import type { TestProject } from 'vitest/node';
import { npmCommand } from './npm.js';

declare module 'vitest' {
  interface ProvidedContext {
    installDir: string;
    boardsDir: string;
    packedFiles: string[];
  }
}

const packageDir = path.resolve(__dirname, '..', '..');

// Packs mcp/ and installs the tarball into an empty folder, so the tests see what npm users get.
export default function installPackage(project: TestProject): () => void {
  if (!fs.existsSync(path.join(packageDir, 'dist', 'mcp-server.js'))) {
    throw new Error('mcp/dist/mcp-server.js is missing. Run "npm run build" first.');
  }
  const temp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'taskplanner-mcp-smoke-')));
  const remove = () =>
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  try {
    const packDir = createFolder(temp, 'pack');
    const installDir = createFolder(temp, 'install');
    const boardsDir = createFolder(temp, 'boards');

    const answer = npm(['pack', '--json', '--pack-destination', packDir], packageDir);
    const [packed] = JSON.parse(answer.slice(answer.indexOf('['))) as [PackedArchive];
    fs.writeFileSync(path.join(installDir, 'package.json'), '{"name":"smoke","private":true}');
    const flags = ['--no-audit', '--no-fund', '--no-package-lock', '--loglevel=error'];
    npm(['install', path.join(packDir, packed.filename), ...flags], installDir);

    project.provide('installDir', installDir);
    project.provide('boardsDir', boardsDir);
    project.provide(
      'packedFiles',
      packed.files.map((file) => file.path.replace(/\\/g, '/')),
    );
    return remove;
  } catch (error) {
    remove();
    throw error;
  }
}

interface PackedArchive {
  filename: string;
  files: { path: string }[];
}

function createFolder(parent: string, name: string): string {
  const folder = path.join(parent, name);
  fs.mkdirSync(folder);
  return folder;
}

function npm(args: string[], cwd: string): string {
  const { command, args: argv } = npmCommand(args);
  const shell = command === 'npm' && process.platform === 'win32';
  return execFileSync(command, argv, { cwd, shell, encoding: 'utf8' });
}
