#!/usr/bin/env node
// A local copy of the worker with CV reading switched ON and the real Cloudflare AI behind it, for scripts/cv-test/run.mjs.
// Everything else (database, files) is a throwaway local copy in .wrangler/cv-test; only the AI call goes out to Cloudflare, and it
// counts against the shared free daily allowance (10,000 neurons; Parley's meeting transcripts use it too). CV_DEBUG lets the test choose the
// model and see the cost; it exists only here and is never set in production.
//   Terminal 1:  npm run cv-test:serve        Terminal 2:  node scripts/cv-test/run.mjs --url http://127.0.0.1:8788 --models <model>,<model>
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const state = '.wrangler/cv-test';
if (!existsSync(join(root, 'dist'))) { console.log('No dist/ yet: building once.'); if (spawnSync('npm', ['run', 'build'], { cwd: root, stdio: 'inherit' }).status !== 0) process.exit(1); }
if (!existsSync(join(root, '.dev.vars'))) writeFileSync(join(root, '.dev.vars'), `PORTFOLIO_ADMIN_KEY=${randomBytes(24).toString('base64url')}\n`, { mode: 0o600 });
if (spawnSync('npx', ['wrangler', 'd1', 'migrations', 'apply', 'portfolio-intake', '--local', '--persist-to', state], { cwd: root, stdio: 'inherit' }).status !== 0) process.exit(1);
console.log('Starting the CV test server on http://127.0.0.1:8788 (real AI, throwaway data). Ctrl+C to stop.');
spawn('npx', ['wrangler', 'dev', '--ip', '127.0.0.1', '--port', '8788', '--persist-to', state, '--var', 'CV_READING:on', '--var', 'CV_DEBUG:on'], { cwd: root, stdio: 'inherit' });
