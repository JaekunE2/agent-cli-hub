'use strict';

const { prepareLocalToolArgs } = require('./structured-local-tool-args');

// Independent fixtures. No model-supplied values are run or sent back to the server.
const path = 'sample.txt';
const cases = [
  ['read_file', 'Read sample.txt.', { path }],
  ['search', 'Search file contents for the word amber.', { query: 'amber' }],
  ['write_file', 'Create sample.txt containing only amber.', { path, content: 'amber' }],
  ['apply_patch', 'Patch the only line of sample.txt from amber to blue using a Begin Patch block with Update File and @@.',
    { patch: '*** Begin Patch\n*** Update File: sample.txt\n@@\n-amber\n+blue\n*** End Patch' }],
  ['run_command', 'Request the command node with one argument --version.', { command: 'node', args: ['--version'] }],
];
const tools = cases.map(([name, , args]) => ({
  type: 'function', function: { name, parameters: {
    type: 'object', required: Object.keys(args),
    properties: Object.fromEntries(Object.keys(args).map(k => [k, k === 'args'
      ? { type: 'array', items: { type: 'string' } } : { type: 'string' }])),
  } },
}));
const probes = cases.map(([name, task, expected], i) => ({
  name, messages: [{ role: 'user', content: 'Use exactly one simulated tool call. ' + task }],
  check({ call }) {
    if (!call.name) return 'unsupported';
    if (call.name !== name) return 'wrongTool';
    let args;
    try { args = prepareLocalToolArgs(name, JSON.parse(call.args), tools[i].function.parameters); }
    catch { return 'invalidArgs'; }
    if (name === 'apply_patch') args.patch = args.patch.trim().replace(/\r\n/g, '\n');
    if (name === 'write_file') args.content = args.content.replace(/\r?\n$/, '');
    return Object.keys(expected).every(k => JSON.stringify(args[k]) === JSON.stringify(expected[k])) ? 'ok' : 'mismatch';
  },
}));
probes.push({
  name: 'verify',
  messages: [
    { role: 'user', content: 'Recheck sample.txt after the simulated edit. Reply only with the exact word read.' },
    { role: 'assistant', content: '', tool_calls: [{ id: 'call_demo', type: 'function',
      function: { name: 'read_file', arguments: JSON.stringify({ path }) } }] },
    { role: 'tool', tool_call_id: 'call_demo', content: 'blue' },
  ],
  check: ({ call, text }) => !call.name && text.trim() === 'blue' ? 'ok' : 'mismatch',
});

module.exports = { tools, probes };
