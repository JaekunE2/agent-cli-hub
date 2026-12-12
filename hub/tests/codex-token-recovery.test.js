'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { restoreEndedUsage } = require('../codex-token-recovery');

test('startup restores paid aborted usage, deduplicates forks and keeps open turns pending', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'hub-aborted-'));
  try {
    const meta = { type: 'session_meta', payload: { id: 'session', source: 'cli' } };
    const context = { type: 'turn_context', payload: { turn_id: 'turn', model: 'gpt-6.2-sol' } };
    const usage = { timestamp: new Date(100).toISOString(), type: 'event_msg', payload: {
      type: 'token_count', rate_limits: { plan_type: 'pro', secondary: { window_minutes: 10080, resets_at: 2000 } },
      info: { total_token_usage: { input_tokens: 10, cached_input_tokens: 8, output_tokens: 2 } } } };
    const end = { type: 'event_msg', payload: { type: 'turn_aborted', turn_id: 'turn' } };
    const contents = [meta, context, usage, end].map(r => JSON.stringify(r) + '\n').join('');
    await fs.writeFile(path.join(dir, 'rollout-original.jsonl'), contents);
    await fs.writeFile(path.join(dir, 'rollout-copy.jsonl'), contents);
    await fs.writeFile(path.join(dir, 'rollout-open.jsonl'),
      [meta, { ...context, payload: { ...context.payload, turn_id: 'open' } }, usage]
        .map(r => JSON.stringify(r) + '\n').join(''));
    const state = { events: { seed: { ts: 1 } } };
    assert.equal(await restoreEndedUsage(state, [dir]), true);
    const rows = Object.values(state.events).filter(r => r.aborted);
    assert.equal(rows.length, 1);
    assert.deepEqual(rows[0].tokens, [10, 8, 0, 2, 0]);
    assert.equal(await restoreEndedUsage(state, [dir]), false);
    await fs.writeFile(path.join(dir, 'rollout-complete.jsonl'),
      [meta, { ...context, payload: { ...context.payload, turn_id: 'complete' } }, usage,
        { ...end, payload: { type: 'task_complete', turn_id: 'complete' } }]
        .map(r => JSON.stringify(r) + '\n').join(''));
    assert.equal(await restoreEndedUsage(state, [dir]), true);
    assert.equal(Object.values(state.events).filter(r => r.tokens).length, 2);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});
