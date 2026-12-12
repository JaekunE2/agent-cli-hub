'use strict';
const { progressStore } = require('./chat-progress-store');
const { progressRun } = require('./chat-progress-run');
const { newRequest, settled, transition } = require('./chat-progress-state');
const { eligible, context, resolve } = require('./chat-progress-context');

function createChatProgress(hub) {
  const store = progressStore(hub);
  function view(input, enabled) {
    const target = resolve(hub,store,input);
    if (!target) return { available:false };
    const {key,term} = target;
    const book = store.get(key, enabled === true);
    if (book && enabled !== undefined && book.enabled !== enabled) {
      book.enabled = enabled;
      if (term) book.termId = String(term.id);
      try { store.save(book,true); }
      catch (error) { book.enabled = !enabled; throw error; }
    }
    const recent = book?.enabled ? book.recent.map(({candidate, source, ...item}) =>
      candidate && !settled(item) ? {...item, confirming:true} : item) : [];
    return {available:true, key, enabled:!!book?.enabled, recent, currentId:book?.enabled ? book.currentId : undefined, updatedAt:book?.updatedAt || 0};
  }
  function start({sessionId, term, agent, channel, source, continuation = false}) {
    const key = context(hub,store,term,sessionId);
    const book = store.get(key);
    if (!book || !eligible(hub,key,term)) return;
    if (term) book.termId = String(term.id);
    if (!book.enabled) {
      if (book.currentId) { book.currentId = null; store.save(book); }
      return;
    }
    if (continuation) {
      const prev = book.recent.find(item => item.channel === channel && !settled(item));
      if (!prev) return;
      const run = progressRun(book,prev,store.save);
      run.state('running');
      return run;
    }
    const row = newRequest(agent, channel, source);
    // A second Codex prompt can steer the same running turn. Only a confirmed
    // interruption is a stop. Bound unfinished records if the CLI has no transcript.
    if (channel === 'terminal') for (const [i,other] of book.recent.entries()) {
      if (other.channel === channel && !settled(other) && (agent !== 'codex' || i >= 14))
        transition(other,'unverified');
    }
    book.currentId = row.requestId;
    book.recent.unshift(row);
    store.save(book);
    return progressRun(book,row,store.save);
  }
  const terminal = require('./chat-progress-terminal')(hub,store,start);
  return { view, start, ...terminal, drop:store.drop };
}
module.exports = { createChatProgress };
