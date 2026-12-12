'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const projectLeader = require('../project-leader');

test('a Cursor project must select a supported planner before sending its first prompt', async () => {
  const project = { id: 'p', agent: 'cursor', tasks: [] };
  const request = { projectId: 'p', id: 'a'.repeat(32), prompt: 'plan it' };
  let settings = null;
  const calls = [];
  const store = {
    list: () => [project], leaderTurns: () => [], leaderSettings: () => settings,
    saveLeaderSettings: (_, next) => { settings = next; },
    saveLeaderTurn() {},
  };
  const leader = projectLeader(store, async (_p, _v, _prompt, _context, effective) => {
    calls.push(effective);
    return { intent: 'answer', reply: 'ok', tasks: [] };
  });

  assert.equal((await leader('GET', request)).effectiveAgent, '');
  assert.equal((await leader('POST', request)).status, 400);
  assert.deepEqual(calls, []);
  const api = { agent: 'local', model: 'demo', serverId: 'fixture', effort: 'auto' };
  assert.equal((await leader('PUT', { ...request, settings: api })).effectiveAgent, 'local');
  assert.equal((await leader('POST', request)).turn.state, 'answered');
  assert.deepEqual(calls, [api]);
  assert.equal(project.agent, 'cursor');
  assert.equal((await leader('PUT', { ...request, settings: null })).effectiveAgent, '');
  assert.equal((await leader('POST', request)).status, 400);
  assert.equal(calls.length, 1);
});
