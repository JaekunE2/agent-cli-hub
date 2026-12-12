'use strict';

async function runApiReview(spec) {
  const { settings, baseDir, config } = spec.apiReview;
  const signal = AbortSignal.timeout(spec.options.timeoutMs);
  const prompt = spec.options.stdinText;
  let output = '';
  if (settings.agent === 'local') {
    const { localDirectTarget, runLocalDirect } = require('./structured-local-direct');
    const hub = { baseDir, config };
    const target = await localDirectTarget(hub, settings.serverId, settings.model, settings.effort);
    output = await runLocalDirect(hub, target, spec.options.cwd, prompt, signal, () => {}, true);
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
  const verdict = require('./project-autopilot').parseReviewVerdict(output.trim().replace(/^\x60\x60\x60(?:json)?\s*|\s*\x60\x60\x60$/gi, ''));
  return { verdict, agent: settings.agent, account: settings.account || settings.serverId || '' };
}

module.exports = { runApiReview };
