'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createStructuredChat } = require('../structured-chat');
const { runProjectAutopilot } = require('../project-autopilot');

async function fixture(t, secret = false) {
  const cwd = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'live-question-'));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const answers = [];
  const hub = { baseDir: cwd, terms: new Map() };
  const chats = hub.structuredChat = createStructuredChat(hub, {
    accounts: () => [{ id: 'a' }],
    async run(chat, input, control) {
      answers.push(await control.ask('Name?', [], 'skip', [], secret));
      control.finishText('ok');
      return 'done';
    },
  });
  const chat = chats.load(chats.create({ cwd, agent: 'local', account: 'a' }).id);
  chats.send(chat, { revision: 0, text: 'run' });
  await new Promise(setImmediate);
  const other = { id: 'b', stage: 'doing' };
  const task = { id: 'a', stage: 'doing', reviewStatus: 'awaiting-input', lastRun: { apiChatId: chat.id } };
  let p = { id: 'p', autopilot: true, maxConcurrent: 1, tasks: [task, other] };
  hub.projects = { list: () => [p], save(next) { p = next; } };
  const view = () => chats.view(chat).prompt;
  const reply = value => chats.answer(chat, { promptId: view().id, value });
  const dispatch = () => runProjectAutopilot(hub, 'p');
  const finish = async () => { other.stage = 'done'; await dispatch(); };
  return { answers, chat, chats, view, reply, finish, task, dispatch };
}

test('a live answer can be cancelled and is dispatched exactly once on slot release', async t => {
  const f = await fixture(t);
  const queued = f.reply('first');
  assert.equal(queued.prompt.queued, true);
  assert.ok(!JSON.stringify(queued).includes('first'));
  await f.dispatch();
  assert.deepEqual(f.answers, []);
  f.reply('cancel');
  assert.equal(f.view().title, 'Name?');
  f.reply('second');
  await f.finish();
  await f.chats.wait(f.chat.id);
  assert.deepEqual(f.answers, ['second']);
});

test('a changed scope discards a held value and restores the live question', async t => {
  const f = await fixture(t);
  f.reply('old');
  f.task.detail = 'new';
  await f.finish();
  assert.deepEqual(f.answers, []);
  assert.equal(f.view().title, 'Name?');
  f.reply('new');
  await f.chats.wait(f.chat.id);
  assert.deepEqual(f.answers, ['new']);
});

test('secret fields never enter the slot queue', async t => {
  const f = await fixture(t, true);
  assert.throws(() => f.reply('private'), { code: 'PROJECT_CAPACITY' });
  await f.finish();
  assert.deepEqual(f.answers, []);
  f.reply('ok');
  await f.chats.wait(f.chat.id);
});
