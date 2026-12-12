'use strict';

async function runApiReview(spec) {
  const { settings, baseDir, config, conflict } = spec.apiReview;
  const signal = AbortSignal.timeout(spec.options.timeoutMs);
  const prompt = spec.options.stdinText;
  let output = '';
  if (settings.agent === 'local') {
    const { localDirectTarget, runLocalDirect } = require('./structured-local-direct');
    const hub = { baseDir, config };
    const target = await localDirectTarget(hub, settings.serverId, settings.model, settings.effort);
    output = await runLocalDirect(hub, target, spec.options.cwd, prompt, signal, () => {}, !conflict);
  } else {
    const status = await require('./structured-claude').runClaude(spec.options.env, {
      cwd: spec.options.cwd, agent: 'claude', account: 'api', model: settings.model, effort: settings.effort, planOnly: true,
    }, prompt, {
      stopped: () => signal.aborted,
      onStop: abort => signal.addEventListener('abort', abort, { once: true }),
      nativeId() {}, delta: text => { output += text; }, fallbackText: text => { output ||= text; },
      ask: async () => 'deny',
    });
    if (status === 'stopped') signal.throwIfAborted();
  }
  signal.throwIfAborted();
  const raw = output.trim().replace(/^\x60\x60\x60(?:json)?\s*|\s*\x60\x60\x60$/gi, '');
  if (conflict) {
    let answer;
    try { answer = JSON.parse(raw); } catch { throw new Error('충돌 해결 응답 형식이 올바르지 않습니다.'); }
    return require('./project-conflict-files').apply(spec.options.cwd, conflict, answer);
  }
  const verdict = require('./project-autopilot').parseReviewVerdict(raw);
  return { verdict, agent: settings.agent, account: settings.account || settings.serverId || '' };
}

module.exports = { runApiReview };
