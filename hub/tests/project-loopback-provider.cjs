'use strict';

const http = require('node:http');
const files = ['alpha.txt', 'beta.txt', 'gamma.txt'];

module.exports = async function provider(writers = ['write']) {
  // Hold every writer until all three are connected. Each writer must call the real file tool.
  const calls = [], pending = new Map(), held = [], seen = new Set();
  const respond = (res, delta) => {
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const finish_reason = delta.tool_calls ? 'tool_calls' : 'stop';
    res.end('data: ' + JSON.stringify({ choices: [{ delta, finish_reason }] }) + '\n\ndata: [DONE]\n\n');
  };
  const tool = (name, args) => ({ tool_calls: [{ id: 'fixture', index: 0, type: 'function',
    function: { name, arguments: JSON.stringify(args) } }] });
  const server = http.createServer(async (req, res) => {
    if (!req.url.endsWith('/chat/completions')) return res.writeHead(404).end();
    let raw = '';
    for await (const part of req) raw += part;
    const { model, messages } = JSON.parse(raw);
    const text = messages.find(m => m.role === 'user').content;
    const file = files.find(f => text.includes(f));
    const reply = messages.at(-1).role === 'tool' && messages.at(-1).content;
    calls.push([model, file, !!reply]);
    if (model === 'plan') {
      const tasks = files.map(f => ({ title: f, detail: 'Create ' + f, kind: 'dev', after: [],
        writePaths: [f], checks: ['[' + f + '] Check name'] }));
      return respond(res, { content: JSON.stringify({ tasks }) });
    }
    if (model === 'check') {
      if (!reply) return respond(res, tool('read_files', { paths: [file] }));
      const verdict = reply.includes('verified-' + file) ? 'APPROVE' : 'UNVERIFIED';
      const reason = 'read back ' + file;
      if (verdict === 'APPROVE') seen.add(file);
      return respond(res, { content: JSON.stringify({ verdict, reason, checks: [{ id: 1, verdict, reason }] }) });
    }
    if (!file || !writers.includes(model)) return res.writeHead(400).end();
    if (reply) return held.push(res);
    pending.set(file, res);
    if (pending.size === 3) for (const [path, r] of pending) {
      respond(r, tool('write_file', { path, content: writers.length === 1 ? 'verified-' + path : path }));
    }
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  return { files, calls, seen, held, pending, url: 'http://127.0.0.1:' + server.address().port,
    finish() { held.forEach(r => respond(r, { content: 'Files implemented.' })); },
    close() { server.close(); server.closeAllConnections(); } };
};
