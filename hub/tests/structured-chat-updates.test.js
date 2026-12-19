'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { updateSince, waitForChatUpdate } = require('../structured-chat-updates');

const query = fields => new URLSearchParams({
  after: 2, offset: 4, status: 'working', prompt: '', wait: '1', ...fields,
});
const history = [{ role: 'assistant', text: '오래된 응답' }, { role: 'user', text: '요청' }];
const view = fields => ({ id: 'session', revision: history.length, messages: history,
  partial: '시작한 ', status: 'working', ...fields });

test('incremental updates omit prior messages and already rendered text', () => {
  const update = updateSince(view({ partial: '시작한 답변' }), query());
  assert.deepEqual(update.messages, []);
  assert.equal(update.messagesFrom, 2);
  assert.equal(update.partial, '답변');
  assert.equal(update.partialFrom, 4);
  assert.equal(update.changed, true);
  assert.equal(updateSince(view(), query()).changed, false);
});

test('a finished turn sends only the remainder of already visible output and clears approvals', () => {
  const update = updateSince(view({
    revision: 3, messages: [...history, { role: 'assistant', text: '시작한 답변' }], partial: '', status: 'done',
  }), query({ prompt: 'approval' }));
  assert.deepEqual(update.messages, [{ role: 'assistant', text: '답변' }]);
  assert.equal(update.completedFrom, 4);
  assert.equal(update.partialFrom, 0);
  assert.equal(update.prompt, null);
  const fallback = updateSince(view(), query({ after: 100, offset: 100 }));
  assert.equal(fallback.messagesFrom, 0);
  assert.equal(fallback.partialFrom, 0);
  assert.deepEqual(fallback.messages, history);
});

test('a waiting request sends new data when published, coalesces bursts and unsubscribes', async () => {
  const notifications = new EventEmitter();
  const res = new EventEmitter();
  const chats = {
    view: current => current,
    subscribe(_id, fn) { notifications.on('change', fn); return () => notifications.off('change', fn); },
  };
  const pending = waitForChatUpdate(chats, view(), query(), res);
  notifications.emit('change', view({ partial: '시작한 답' }));
  notifications.emit('change', view({ partial: '시작한 답변' }));
  assert.equal((await pending).partial, '답변');
  assert.equal(notifications.listenerCount('change'), 0);
  const disconnected = waitForChatUpdate(chats, view(), query(), res);
  res.emit('close');
  assert.equal(await disconnected, null);
  assert.equal(notifications.listenerCount('change'), 0);
});
