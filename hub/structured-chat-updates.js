'use strict';

const readNumber = value => /^\d+$/.test(value || '') ? Number(value) : -1;

function updateSince(view, query) {
  const { messages, partial, prompt, ...fields } = view;
  const after = readNumber(query.get('after'));
  const offset = readNumber(query.get('offset'));
  const messagesFrom = after >= 0 && after <= messages.length ? after : 0;
  const partialFrom = after === messages.length && offset >= 0 && offset <= partial.length ? offset : 0;
  const promptChanged = (query.get('prompt') || '') !== (prompt?.id || '');
  const append = messages.slice(messagesFrom);
  let completedFrom;
  // The first committed reply may already be visible as streaming text.
  if (fields.agent !== 'local' && messagesFrom === after && offset > 0 && append[0]?.role === 'assistant' && offset <= append[0].text.length) {
    completedFrom = offset;
    append[0] = { ...append[0], text: append[0].text.slice(offset) };
  }
  return {
    ...fields, changed: after !== messages.length || offset !== partial.length || query.get('status') !== fields.status ||
      (query.get('phase') || '') !== (fields.phase || '') || promptChanged ||
      Number(query.get('settingsRevision')) !== (fields.settingsRevision || 0) ||
      Number(query.get('toolSeq')) !== (fields.toolSeq || 0) ||
      (query.get('queue') || '') !== (fields.queue || []).map(item => item.id).join(','),
    messagesFrom, messages: append, ...(completedFrom ? { completedFrom } : {}),
    partialFrom, partial: partial.slice(partialFrom),
    ...(promptChanged ? { prompt: prompt || null } : {}),
  };
}

async function waitForChatUpdate(chats, chat, query, res) {
  const current = updateSince(chats.view(chat), query);
  if (current.changed || query.get('wait') !== '1') return current;
  if (res.destroyed) return null;
  return new Promise(resolve => {
    let flush;
    const finish = result => {
      clearTimeout(flush);
      clearTimeout(timeout);
      unsubscribe();
      res.off('close', onClose);
      resolve(result);
    };
    const onClose = () => finish(null);
    const timeout = setTimeout(() => finish(current), 20_000);
    timeout.unref?.();
    const unsubscribe = chats.subscribe(chat.id, next => {
      chat = next;
      flush ||= setTimeout(() => finish(updateSince(chats.view(chat), query)), 40);
    });
    res.once('close', onClose);
  });
}

module.exports = { updateSince, waitForChatUpdate };
