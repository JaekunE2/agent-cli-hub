'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { summarizeSessionTokens, formatTokCount } = require('../session-cost');

test('summarizeSessionTokens calculates cache hit ratio, cost estimate, and handles zero totals', () => {
  assert.equal(summarizeSessionTokens('claude', null), null);
  assert.equal(summarizeSessionTokens('claude', { total: 0 }), null);
  assert.equal(formatTokCount(950), '950');
  assert.equal(formatTokCount(12_400), '12K');
  assert.equal(formatTokCount(2_340_000), '2.3M');

  const claude = summarizeSessionTokens('claude', { input: 20_000, output: 10_000, cacheRead: 80_000, cacheWrite: 0 });
  assert.equal(claude.total, 110_000);
  assert.equal(claude.cacheHitPct, 80);
  assert.ok(claude.label.includes('110K 토큰'));
  assert.ok(claude.label.includes('캐시 80%'));
  assert.equal(claude.short,'110K');
  assert.doesNotMatch(claude.label + claude.detail, /\$|USD|추정 비용/);
  assert.ok(claude.estUsd > 0);

  const codex = summarizeSessionTokens('codex', { input: 100_000, output: 20_000, cacheRead: 0, cacheWrite: 0 });
  assert.equal(codex.cacheHitPct, 0);
  assert.ok(!codex.label.includes('캐시'));
});

test('expandSnippetVars substitutes built-in variables and keeps unknown placeholders intact', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'slash-actions.js'), 'utf8');
  const ctx = vm.createContext({ window: {}, console, Date, URLSearchParams });
  vm.runInContext(src, ctx);
  const out = ctx.window.expandSnippetVars('[{{date}}] {{folder}} ({{agent}}) {{session}} {{unknown}}', {
    cwd: 'D:\\Gitsource\\agent-cli-hub',
    agent: 'codex',
    session: 'Fix bug',
  });
  assert.ok(out.includes('agent-cli-hub'));
  assert.ok(out.includes('(codex)'));
  assert.ok(out.includes('Fix bug'));
  assert.ok(out.includes('{{unknown}}'));
  assert.ok(/^\[\d{4}-\d{2}-\d{2}\]/.test(out));
});
