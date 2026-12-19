'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const sync = require('../codex-account-config');

const header = '[hooks.state."plugin@source:hooks/file.json:user_prompt_submit:0:0"]';
const block = (id, content, extra = '') => [
  header, 'trusted_hash = "sha256:'+id.repeat(64)+'"',
  'trusted_content_hash = "sha256:'+content.repeat(64)+'"', extra
].join('\n');
const shared = 'model = "gpt-6.3-astra"\n';

test('Codex account refresh retains its own plugin digest without changing shared settings', () => {
  for (const extra of ['', 'enabled = false\n']) {
    const main = shared+block('a','b',extra);
    const local = 'model = "old"\n'+block('a','c',extra).replaceAll('\n','\r\n');
    const next = sync(main,local);
    assert.equal(next,shared+block('a','c',extra));
    assert.equal(sync(main,next),next);
  }
});

test('no digest reuse across hook, decision or command changes', () => {
  const main = shared+block('a','b');
  for (const other of ['',block('b','c'),block('a','c','enabled = false\n'),
    block('a','c').replace('plugin@source','other@source'),
    block('a','c')+block('a','d'),block('a','c').replace('sha256:','invalid:')])
    assert.equal(sync(main,other),main);
});
