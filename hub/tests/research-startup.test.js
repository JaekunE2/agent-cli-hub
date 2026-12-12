'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const harness = require('../harness');

test('research kickoff uses checked delivery once even if submission is uncertain', async t => {
  const dir = path.join(__dirname, 'fixture-not-on-disk');
  t.mock.method(harness, 'lib', () => ({
    config: () => ({ projects_root: dir }),
    createProject: () => ({ dir, state: { project: 'fixture' } }),
  }));
  const sent = [], keys = [];
  const term = { id: '1', exited: null, proc: { write: data => keys.push(data) } };
  const research = require('../research')({
    createTerm: () => term,
    termInfo: t => ({ id: t.id }),
    dispatchPrompt: async (target, message) => {
      sent.push({ target, message });
      throw new Error('delivery uncertain');
    },
  });
  let status;
  await research.handle('/api/research/new', null, { method: 'POST' },
    async () => ({ name: 'test', direction: 'test' }), code => { status = code; });
  assert.equal(status, 200);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].target, term);
  assert.match(sent[0].message, /^\[KICKOFF\]/);
  assert.deepEqual(keys, []);
});
