#!/usr/bin/env node
// Runs the real worker on your own computer, with a throwaway local database and file store, so `npm run check:security -- --url ...`
// can attack it safely. Nothing here touches Cloudflare or any live data: it is all `--local`.
//   Terminal 1:  npm run security:serve
//   Terminal 2:  npm run check:security -- --url http://127.0.0.1:8787
// It makes a random admin key in .dev.vars (gitignored) the first time and never prints it.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const run = (cmd, args) => spawnSync(cmd, args, { cwd: root, stdio: 'inherit' }).status === 0;

if (!existsSync(join(root, 'dist'))) { console.log('No dist/ yet: building the site once (the worker serves it).'); if (!run('npm', ['run', 'build'])) process.exit(1); }
if (!existsSync(join(root, '.dev.vars'))) {
  writeFileSync(join(root, '.dev.vars'), `PORTFOLIO_ADMIN_KEY=${randomBytes(24).toString('base64url')}\n`, { mode: 0o600 });
  console.log('Made .dev.vars with a random local admin key (not shown, not committed).');
}
console.log('Creating the local database tables (safe to repeat).');
if (!run('npx', ['wrangler', 'd1', 'migrations', 'apply', 'portfolio-intake', '--local'])) process.exit(1);
console.log('Starting the worker on http://127.0.0.1:8787 ... press Ctrl+C to stop.');
spawn('npx', ['wrangler', 'dev', '--local', '--ip', '127.0.0.1', '--port', '8787'], { cwd: root, stdio: 'inherit' });
