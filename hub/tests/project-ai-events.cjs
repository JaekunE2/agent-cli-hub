'use strict';

function evidence(stdout) {
  const agents = new Set(), completed = new Set();
  let input = 0, cached = 0, output = 0, usages = 0, answer = '', tools = 0;
  for (const line of stdout.split(/\r?\n/)) {
    if (!line.trim().startsWith('{')) continue;
    const event = JSON.parse(line);
    const item = event.item;
    if (event.type === 'turn.completed' && event.usage) {
      input += Number(event.usage.input_tokens || 0);
      cached += Number(event.usage.cached_input_tokens || 0);
      output += Number(event.usage.output_tokens || 0);
      usages++;
    }
    if (event.type !== 'item.completed' || !item) continue;
    if (item.type === 'agent_message') answer = item.text;
    if (['command_execution', 'mcp_tool_call', 'file_change', 'web_search'].includes(item.type)) tools++;
    if (item.type !== 'collab_tool_call' || item.status !== 'completed') continue;
    if (item.tool === 'spawn_agent') for (const id of item.receiver_thread_ids || []) {
      if (typeof id === 'string' && id && id !== item.sender_thread_id) agents.add(id);
    }
    for (const [id, result] of Object.entries(item.agents_states || {})) {
      if (result.status === 'completed') completed.add(id);
    }
  }
  return { answer, spawns: agents.size, confirmed: [...agents].filter(id => completed.has(id)).length, tools,
    tokens: usages ? { input, cached, output } : null };
}

function comparable(mode, runs) {
  if (runs.length !== (mode === 'parallel' ? 3 : 1) || runs.some(r => r.tools || r.error)) return false;
  return mode === 'native' ? runs[0].spawns === 3 && runs[0].confirmed === 3 : runs.every(r => !r.spawns);
}

module.exports = { evidence, comparable };
