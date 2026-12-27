'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { evidence, comparable } = require('./project-ai-events.cjs');
const { score, expected, names } = require('./project-ai-cases.cjs');

test('native comparison requires three distinct completed receivers and clean top-level activity', () => {
  const completed = item => JSON.stringify({ type: 'item.completed', item });
  const claim = completed({ type: 'agent_message', text: 'three agents finished' });
  const spawn = ids => completed({ type: 'collab_tool_call', tool: 'spawn_agent', status: 'completed',
    sender_thread_id: 'main', receiver_thread_ids: ids });
  const done = ids => completed({ type: 'collab_tool_call', tool: 'wait', status: 'completed',
    agents_states: Object.fromEntries(ids.map(id => [id, { status: 'completed' }])) });
  const incomplete = [claim, spawn(['main', 'a', 'b', 'b']), spawn(['c']), done(['a', 'b', 'd'])].join('\n');
  assert.equal(comparable('native', [evidence(claim)]), false);
  assert.equal(comparable('native', [evidence(incomplete)]), false);
  const record = [incomplete, done(['c']), JSON.stringify({ type: 'turn.completed',
    usage: { input_tokens: 51, cached_input_tokens: 10, output_tokens: 9 } })].join('\n');
  const run = evidence(record);
  assert.deepEqual(run.tokens, { input: 51, cached: 10, output: 9 });
  assert.equal(comparable('native', [run]), true);
  assert.equal(comparable('solo', [run]), false);
  assert.equal(comparable('native', [evidence(record + '\n' + completed({ type: 'command_execution' }))]), false);
  assert.equal(comparable('parallel', [evidence(claim), evidence(claim), run]), false);
});

test('same strict answer key for individual and grouped responses', () => {
  const good = Object.fromEntries(names.map(n => [n, JSON.parse(expected(n))]));
  assert.equal(Object.keys(score(JSON.stringify(good), names)).length, 3);
  assert.deepEqual(score('invalid', names), {});
  assert.deepEqual(score(JSON.stringify({ ...good, extra: 2 }), names), {});
  delete good[names[0]];
  assert.deepEqual(score(JSON.stringify(good), names), {});
  assert.deepEqual(score('{"beta.txt":[3,9,1]}', ['beta.txt']), { 'beta.txt': '[3,9,1]' });
});
