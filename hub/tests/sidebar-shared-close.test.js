const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const src = fs.readFileSync(require.resolve('../public/sidebar-ui.js'), 'utf8');
const close = src.slice(src.indexOf('function sharedTermHistory('), src.indexOf('window.confirmAndCloseTerm ='));
const sid = '01a24fa0-7017-75cc-bd02-410a1b464a46';
const original = { id: '1', agent: 'codex', sessionId: sid, exited: null };
const locked = { ...original, id: '2', startupBlock: 'conversation-lock' };

function setup(terms, accept = true) {
  const posts = [], notes = [];
  const ctx = {
    state: { terms, sel: {} }, termLabel: t => t.id,
    async confirmHubMessage(note) { notes.push(note); return accept; },
    async api(url, opts) {
      posts.push([url, opts?.body]);
      return { ok: true };
    },
    toast() {}, refreshOverview() {},
  };
  vm.runInNewContext(close, ctx);
  return { ctx, notes, posts };
}

test('locked resume closes only the selected terminal even when the owner is filtered out', async () => {
  for (const terms of [[original, locked], [locked]]) {
    const { ctx, posts, notes } = setup(terms);
    await ctx.confirmAndCloseTerm('2');
    assert.match(notes[0], /원본 대화는 유지/);
    assert.deepEqual(JSON.parse(JSON.stringify(posts)), [['/api/term/close', { id: '2', killChildren: false }]]);
  }
});

test('cancel keeps the locked terminal, shared history is never requested for deletion', async () => {
  const { ctx, posts } = setup([original, locked], false);
  await ctx.confirmAndCloseTerm('2');
  assert.equal(posts.length, 0);
  assert.equal(ctx.closedHistoryId(original), '');
  ctx.state.terms = [original, { ...locked, exited: 0 }];
  assert.equal(ctx.closedHistoryId(original), sid);
});
