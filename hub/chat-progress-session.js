'use strict';
const {createHash} = require('node:crypto');

// A binding belongs to one resumable conversation. A matching report is proof
// that the provider saw the rule, even if a second prompt steers the same turn.
function sessionRule(hub, book, row, term, chat) {
  const terminal = row.channel === 'terminal';
  if (!terminal && !(row.channel === 'structured' && chat && row.agent !== 'local')) return;
  function scope() {
    if (!terminal && !chat.nativeId) return;
    const doc = hub.index?.get?.(terminal ? book.key : chat.nativeId);
    const context = terminal
      ? [term?.id, term?.startedAt || term?.meta?.spawnedAt, term?.meta?.model, term?.account]
      : [chat.nativeId, chat.model, chat.account];
    // Never persist account or native session details in the progress file.
    const key = ['smart-v1', row.channel, row.agent, doc?._smartReset || 0, ...context];
    return createHash('sha256').update(JSON.stringify(key)).digest('hex');
  }
  const key = scope();
  const last = key && book.rule?.key === key &&
    book.recent.find(item => item.requestId === book.rule.requestId);
  const reusable = last && (last.history.length || last.candidate || last.status === 'waiting' && last === row);
  const binding = book.rule = {requestId:row.requestId, key};
  // Long AGY terminal turns sometimes invent a new ID from a bare tag.
  const tag = terminal && row.agent === 'agy' ? 'agy-tag' : 'tag';
  return {
    mode:reusable ? tag : 'setup',
    // A new native conversation gets its ID during the first provider call.
    bindNative() { if (!terminal && chat.nativeId) binding.key = scope(); },
  };
}
module.exports = { sessionRule };
