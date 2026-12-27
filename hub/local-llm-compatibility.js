'use strict';

const { tools, probes } = require('./local-llm-probes');

// Match the streamed chat/completions transport, without starting an agent.
async function inspect(response, check) {
  const call = { name: '', args: '' };
  let text = '', data = '';
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    data += chunk;
    if (data.length > 65536) return 'format';
    if (/(?:^|\n)data:\s*\[DONE\]\s*$/.test(data)) break;
  }
  let finished = false, seen = false;
  for (const line of data.split(/\r?\n/)) {
    if (!line.startsWith('data:')) continue;
    const part = line.slice(5).trim();
    if (part === '[DONE]') { finished = true; break; }
    const event = JSON.parse(part);
    if (!event || typeof event !== 'object') return 'format';
    if (event.error) return 'server';
    const choice = event.choices?.[0];
    if (!choice) continue;
    seen = true;
    if (choice.finish_reason === 'length') return 'length';
    if (choice.finish_reason) finished = true;
    const delta = choice.delta || {};
    if (delta.tool_calls != null && !Array.isArray(delta.tool_calls)) return 'format';
    if (delta.content != null && typeof delta.content !== 'string') return 'format';
    text += delta.content || '';
    for (const tool of delta.tool_calls || []) {
      if (!tool?.function || (tool.index ?? 0) !== 0 || (tool.type && tool.type !== 'function')) return 'format';
      call.name += tool.function.name || '';
      const args = tool.function.arguments;
      if (args != null) call.args += typeof args === 'string' ? args : JSON.stringify(args);
    }
  }
  return seen && finished ? check({ call, text }) : 'format';
}

module.exports = async function compatibility(endpoint, model, think, signal) {
  const budget = AbortSignal.timeout(60000);
  const reasoning_effort = think === false ? 'none' : think === true ? 'medium' : think;
  const steps = [];
  let stopped = false;
  for (const { name, messages, check } of probes) {
    const step = { name, status: 'skipped' };
    steps.push(step);
    if (stopped || signal.aborted) continue;
    const limit = AbortSignal.any([signal, budget, AbortSignal.timeout(15000)]);
    try {
      const response = await fetch(endpoint, {
        method: 'POST', redirect: 'error', signal: limit, headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ model, stream: true, max_tokens: 256, reasoning_effort, tools, messages }),
      });
      if (response.ok) step.status = await inspect(response, check);
      else {
        await response.body?.cancel();
        step.status = 'http';
        step.http = response.status;
      }
    } catch (error) {
      step.status = limit.aborted ? 'timeout' : error instanceof SyntaxError ? 'format' : 'connection';
    }
    stopped = ['http', 'connection', 'timeout', 'server'].includes(step.status);
  }
  return steps;
};
