'use strict';

const { randomUUID } = require('node:crypto');
const { noteReply } = require('./project-capacity');
const { guard } = require('./project-api-resume');

// A live tool question belongs to one in-memory request. Never persist an answer or replay it after restart.
function cancel(hub, prompt) {
  const held = prompt.held;
  delete prompt.held;
  prompt.view.id = randomUUID();
  noteReply(hub, held.link, held.runId, false);
}

function answer(hub, run, value) {
  const { chat, prompt } = run;
  const held = prompt.held;
  let resumed;
  try { resumed = guard(hub, chat, undefined, held); }
  catch (err) {
    if (err.code === 'PROJECT_CAPACITY' && !prompt.view.secret) {
      if (!held) {
        prompt.held = { at: Date.now(), scope: err.scope, link: err.link, runId: err.runId, value,
          view: { id: randomUUID(), queued: true, title: '답장 접수 · 빈자리 대기', buttons: [{ label: '답장 취소', value: 'cancel' }] } };
        noteReply(hub, err.link, err.runId, true);
      }
      return;
    }
    if (!held) throw err;
    // Discard the held value and show the original prompt if the project or attempt changed.
    return cancel(hub, prompt);
  }
  run.prompt = null;
  chat.status = 'working';
  prompt.resolve(value);
  resumed?.();
}

function resume(hub, run, publish) {
  const held = run?.prompt?.held;
  if (!held || run.stopping) return false;
  answer(hub, run, held.value);
  if (!run.prompt?.held) publish(run.chat);
  return true;
}

module.exports = { cancel, answer, resume };
