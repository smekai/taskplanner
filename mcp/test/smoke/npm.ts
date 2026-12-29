import * as fs from 'fs';
import * as path from 'path';

const npmCli = path.join(path.dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js');

// Prefers npm's JS entry over the npm.cmd shim: no shell, so no quoting rules for paths with spaces.
export function npmCommand(args: string[]): { command: string; args: string[] } {
  return fs.existsSync(npmCli)
    ? { command: process.execPath, args: [npmCli, ...args] }
    : { command: 'npm', args };
}
