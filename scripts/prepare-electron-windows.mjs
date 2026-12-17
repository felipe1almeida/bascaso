import { cpSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { join } from 'node:path';

if (process.platform !== 'win32') throw new Error('Build Windows packages on Windows.');
const require = createRequire(import.meta.url);
const version = require('../package.json').devDependencies.electron.replace(/^[^0-9]*/, '');
const standalone = '.next/standalone';
for (const [source, dest] of [['public', 'public'], ['.next/static', '.next/static'], ['drizzle', 'drizzle']]) {
  cpSync(source, join(standalone, dest), { recursive: true });
}
const rebuild = require.resolve('@electron/rebuild/lib/cli.js');
const result = spawnSync(process.execPath, [rebuild, '-f', '--only', 'better-sqlite3', '--version', version, '--arch', process.arch], { stdio: 'inherit' });
if (result.error || result.status !== 0) throw result.error || new Error('Electron native module rebuild failed');
const relative = 'node_modules/better-sqlite3/build/Release/better_sqlite3.node';
mkdirSync(join(standalone, 'node_modules/better-sqlite3/build/Release'), { recursive: true });
cpSync(relative, join(standalone, relative));
