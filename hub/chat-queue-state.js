'use strict';

function chatQueueState(term, entry = term.meta?.queuedChat?.[0]) {
  if (!entry) return '';
  if (entry.state) return entry.state;
  if (entry.sending) return term._queuedChatSubmitting ? 'submitting' : 'uncertain';
  return term.exited === null ? 'queued' : 'not-sent';
}

module.exports = { chatQueueState };
