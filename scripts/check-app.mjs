import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const html = fs.readFileSync('index.htm', 'utf8');
const ids = [...html.matchAll(/\bid\s*=\s*["']([^"']+)["']/g)].map(m => m[1]);
const seen = new Set();
const duplicates = new Set();
for (const id of ids) { if (seen.has(id)) duplicates.add(id); seen.add(id); }
if (duplicates.size) {
  console.error('Duplicate HTML IDs:', [...duplicates].join(', '));
  process.exitCode = 1;
}
const refs = [...html.matchAll(/\bel\(\s*["']([^"']+)["']\s*\)/g)].map(m => m[1]);
const missing = [...new Set(refs.filter(id => !seen.has(id)))];
if (missing.length) {
  console.error('Missing literal el() targets:', missing.join(', '));
  process.exitCode = 1;
}
const blocks = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)];
let checked = 0;
for (const [ , attrs, source ] of blocks) {
  if (/\bsrc\s*=/.test(attrs) || !source.trim()) continue;
  if (/type\s*=\s*["']application\/(?:ld\+json|json)["']/i.test(attrs)) continue;
  const isModule = /type\s*=\s*["']module["']/i.test(attrs);
  const file = path.join(os.tmpdir(), 'vighnaharta-inline-' + checked + '.' + (isModule ? 'mjs' : 'js'));
  fs.writeFileSync(file, source);
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  fs.rmSync(file, { force: true });
  if (result.status !== 0) {
    console.error('JavaScript syntax error in inline script #' + (checked + 1) + ':');
    console.error(result.stderr || result.stdout);
    process.exitCode = 1;
  }
  checked++;
}
if (process.exitCode) process.exit(process.exitCode);
console.log('PASS: ' + ids.length + ' HTML IDs; no duplicates; ' + new Set(refs).size + ' literal el() targets resolve; ' + checked + ' inline scripts parse.');
