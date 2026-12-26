'use strict';
const { unresolved } = require('./chat-progress-state');

async function runWithProgress(hub, service, run, prompt, control) {
  const { chat } = run;
  const { id, origin } = chat.messages.at(-1);
  const continuation = origin?.startsWith('codex-question:');
  if (origin && !continuation) return service.run(chat,prompt,control);
  const job = hub.chatProgress?.start({sessionId:chat.id,agent:chat.agent,channel:'structured',source:id,continuation,chat});
  if (!job) return service.run(chat,prompt,control);
  run.progress = job;
  const checks = [];
  const emit = text => { if (text) control.delta(text); };
  const boundary = () => emit(job.end());
  job.state('running');
  try {
    return await service.run(chat,chat.agent === 'local' ? prompt : job.append(prompt),{
      ...control, boundary,
      progressInstruction: job.instruction,
      delta(text) { if (typeof text === 'string') emit(job.write(text)); },
      finishText(text) { boundary(); control.finishText(job.clean(text)); },
      fallbackText(text) { boundary(); control.fallbackText(job.clean(text)); },
      check(command,failed) { checks.push({command,failed}); job.check?.(command,failed); },
      tool(...args) { boundary(); control.tool(...args); },
      async ask(title,buttons,...args) {
        boundary();
        job.state(buttons.length ? 'approval' : 'waiting');
        try { return await control.ask(title,buttons,...args); }
        finally { if (!control.stopped()) job.state('running'); }
      },
    });
  } finally {
    job.bindNative?.();
    boundary();
    run.checksFailed = unresolved(checks);
  }
}

function finishProgress(run, text) {
  const {chat,progress} = run;
  if (!progress) return;
  progress.state(chat.status, {
    final: !!text?.trim(), unresolved: run.checksFailed || unresolved(run.tools),
    wait: chat.pendingQuestions?.length ? 'waiting' : undefined,
  });
}
module.exports = { runWithProgress, finishProgress };
