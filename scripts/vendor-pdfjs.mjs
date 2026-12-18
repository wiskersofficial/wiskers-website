#!/usr/bin/env node
// Copies Mozilla's PDF.js (Apache-2.0) browser build from node_modules into public/portfolio-creator/vendor/pdfjs/,
// so the form can read the text of a visitor's CV in their own browser. Nothing is loaded from another website.
// Run after changing the pdfjs-dist version in package.json:  npm run vendor:pdfjs   (then commit the three files it writes).
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const from = join(root, 'node_modules/pdfjs-dist');
const to = join(root, 'public/portfolio-creator/vendor/pdfjs');
mkdirSync(to, { recursive: true });
for (const [src, dst] of [['build/pdf.min.mjs', 'pdf.min.mjs'], ['build/pdf.worker.min.mjs', 'pdf.worker.min.mjs'], ['LICENSE', 'LICENSE']]) copyFileSync(join(from, src), join(to, dst));
const { version } = JSON.parse(readFileSync(join(from, 'package.json'), 'utf8'));
writeFileSync(join(to, 'VERSION'), `pdfjs-dist ${version} (Apache-2.0, https://github.com/mozilla/pdf.js)\nCopied by scripts/vendor-pdfjs.mjs. Do not edit these files: change the version in package.json and run npm run vendor:pdfjs.\n`);
console.log(`vendored pdfjs-dist ${version} into ${to}`);
