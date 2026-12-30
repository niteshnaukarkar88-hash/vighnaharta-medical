import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../index.htm', import.meta.url), 'utf8');

test('HTML document boundaries contain real line breaks, not visible escaped newline text', () => {
  assert.match(html, /<meta name="theme-color"[^>]*>\s*<meta name="posthog-project-token"/);
  assert.match(html, /<meta name="posthog-api-host"[^>]*>\s*<title>/);
  assert.match(html, /<script type="module" src="\.\/posthog-monitoring\.js"><\/script>\s*<\/body><\/html>\s*$/);
  assert.doesNotMatch(html, /<meta name="theme-color"[^>]*>\\n/);
  assert.doesNotMatch(html, /posthog-monitoring\.js"><\/script>\\n<\/body>/);
});

test('mobile content has clearance below the fixed bottom navigation dock', () => {
  assert.match(html, /body\[data-signed-in=true\] main\s*\{[^}]*padding-bottom:calc\(132px \+ env\(safe-area-inset-bottom\)\)/);
});

test('final mobile reference fix preserves extra clearance above the fixed dock', () => {
  const block = html.match(/<style id="vighnaharta-mobile-reference-fix-v2">([\s\S]*?)<\/style>/);
  assert.ok(block, 'mobile reference fix style block exists');
  assert.match(block[1], /body\[data-signed-in=true\] main\s*\{[^}]*padding-bottom:calc\(132px \+ env\(safe-area-inset-bottom\)\)/);
});

test('mobile dashboard adds its own clearance above the fixed bottom dock', () => {
  const marker = '<style id="vighnaharta-mobile-dock-clearance-v1">';
  const start = html.indexOf(marker);
  assert.notEqual(start, -1, 'mobile dashboard dock-clearance style block exists');
  const end = html.indexOf('</style>', start);
  assert.notEqual(end, -1, 'mobile dashboard dock-clearance style block closes');
  const block = html.slice(start, end);
  assert.ok(block.includes('#dashboard-panel.reference-dashboard'), 'dashboard clearance selector exists');
  assert.ok(block.includes('padding-bottom:calc(88px + env(safe-area-inset-bottom))'));
});
