'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('node:http');
const { runLocal } = require('../structured-local');
const { createUnifiedVault } = require('../unified-vault');

test('local chat advertises tools and returns verified results through the model stream', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-llm-tool-flow-'));
  t.after(() => {
    assert.equal(path.dirname(root), path.resolve(os.tmpdir()));
    assert.match(path.basename(root), /^hub-llm-tool-flow-/);
    fs.rmSync(root, { recursive: true, force: true });
  });
  const cwd = path.join(root, 'workspace');
  fs.mkdirSync(cwd);
  const file = 'sample.txt', scratch = 'discard.txt';
  const filePath = path.join(cwd, file), scratchPath = path.join(cwd, scratch);
  fs.writeFileSync(filePath, 'original\n');
  fs.writeFileSync(scratchPath, 'delete only this fixture\n');
  const session = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000001';
  const commands = [
    ['list_dir', { path: '.' }, /sample\.txt/],
    ['open_folder', { path: '.' }, /sample\.txt/],
    ['print_tree', { path: '', recursive: true, depth: 1 }, /sample\.txt/],
    ['find', { query: 'sample' }, /sample\.txt/],
    ['glob', { pattern: '*.txt' }, /sample\.txt/],
    ['search', { query: 'original', directory: '', path: file }, /original/],
    ['file_info', { path: file }, /"kind":\s*"file"/],
    ['read_file', { path: file }, /original/],
    ['open_file', { path: file, line: '1', head: null }, /original/],
    ['read_files', { paths: [file] }, /original/],
    ['read_files', { paths: [file], max_lines: 200 }, /original/],
    ['close_file', {}, /"openHandle":\s*false/],
    ['make_dir', { path: 'added' }, /added/],
    ['write_file', { path: file, content: 'stage one\n' }, /sample\.txt/],
    ['edit_file', { path: file, old_text: 'stage one', new_text: 'stage two' }, /sample\.txt/],
    ['write_file', { path: file, content: 'stage one\n' }, /sample\.txt/],
    ['apply_patch', '*** Begin Patch\n*** Update File: sample.txt\n-stage one\n+verified\n*** End Patch\n', /"applied":\s*true/],
    ['run_command', { executable: process.execPath, arguments: ['-e', 'process.stdout.write(String(6 * 7))'] }, /"stdout":\s*"42/],
    ['exec', { command: process.execPath, args: ['-e', 'process.stdout.write(String(7 * 7))'] }, /did not approve/],
    ['delete_path', { path: scratch }, /did not approve/],
    ['delete_path', { path: scratch }, /"deleted":\s*true/],
    ['hub_status', {}, /Fixture session/],
    ['hub_search', { query: 'fixture' }, /"messageIndices"/],
    ['hub_log', { id: session }, /Fixture transcript/],
    ['read_vault_skill', { name: 'fixture' }, /Fixture skill/],
    ['list_mcp_tools', { server: 'fixture' }, /echo/],
    ['call_mcp_tool', { server: 'fixture', name: 'echo', arguments: { text: 'fixture result' } }, /fixture result/],
    ['mcp_', { text: 'discovered tool result' }, /discovered tool result/],
  ];
  let turn = 0, approvals = 0, lastError;
  const toolEnds = [];
  const output = (res, data) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(data)); };
  const sessionRow = { sessionId: session, cwd, agent: 'codex', title: 'Fixture session', hits: [{ i: 0 }] };
  const server = createServer(async (req, res) => {
    try {
      const route = new URL(req.url, 'http://localhost').pathname;
      if (route === '/api/transcript') return output(res, { cwd, messages: [{ role: 'assistant', text: 'Fixture transcript' }] });
      if (route === '/api/recent' || route === '/api/search') return output(res, { ready: true, sessions: [sessionRow] });
      let raw = '';
      for await (const part of req) raw += part;
      const request = JSON.parse(raw);
      if (route === '/mcp') {
        const { id, method, params } = request;
        if (id === undefined) return res.writeHead(202).end();
        const result = method === 'initialize' ? { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'fixture', version: '1' } }
          : method === 'tools/list' ? { tools: [{ name: 'echo', inputSchema: { type: 'object', properties: { text: { type: 'string' } } } }] }
            : { content: [{ type: 'text', text: params.arguments.text }] };
        return output(res, { jsonrpc: '2.0', id, result });
      }
      const index = turn++;
      if (index > 0) {
        const last = request.messages.at(-1), previous = commands[index - 1];
        assert.equal(last.tool_call_id, 'step_' + (index - 1));
        assert.match(last.content, previous[2], previous[0]);
        if (previous[0] === 'delete_path' && previous[2].source.includes('did not approve')) {
          assert.equal(fs.existsSync(scratchPath), true);
        }
      }
      const command = commands[index];
      const names = request.tools.map(tool => tool.function.name);
      const name = command?.[0] === 'mcp_' ? names.find(name => name.startsWith('mcp_')) : command?.[0];
      if (command) assert.ok(names.includes(name), command[0]);
      const modelName = name === 'hub_status' ? name + '<|channel|>commentary' : name;
      const delta = command ? { tool_calls: [{ index: 0, id: 'step_' + index,
        function: { name: modelName, arguments: typeof command[1] === 'string' ? command[1] : JSON.stringify(command[1]) } }] } : { content: 'Fixture verified.' };
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.end('data: ' + JSON.stringify({ choices: [{ delta, finish_reason: command ? 'tool_calls' : 'stop' }] }) + '\n\ndata: [DONE]');
    } catch (error) { lastError = error; res.writeHead(500).end(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const port = server.address().port, url = 'http://127.0.0.1:' + port;
  const vault = createUnifiedVault({ repoRoot: root, homeDir: root });
  vault.saveSkill({ name: 'fixture', content: 'Fixture skill', targets: ['local'] });
  vault.saveMcp({ name: 'fixture', url: url + '/mcp', targets: ['local'] });
  let final;
  const control = { stopped: () => false, onStop() {}, delta() {}, finishText(text) { final = text; }, fileResults() {},
    async ask() { return ['allow', 'deny', 'deny', 'allow', 'allow', 'allow'][approvals++]; },
    tool(name, state) { if (state !== 'running') toolEnds.push([name, state]); } };
  const chat = { cwd, account: 'fixture', messages: [{ role: 'user', text: 'Verify fixture tooling' }] };
  const result = await runLocal({ url, protocol: 'openai' }, chat, control, undefined, vault,
    { port, token: 'fixture-token', baseDir: root }).catch(error => { throw lastError || error; });
  assert.equal(result, 'done');
  assert.equal(final, 'Fixture verified.');
  assert.equal(approvals, 6);
  assert.equal(toolEnds.length, commands.length);
  assert.ok(toolEnds.some(([name, state]) => name === 'hub_status' && state === 'done'));
  assert.deepEqual(toolEnds.filter(([, state]) => state === 'failed').map(([name]) => name), ['exec', 'delete_path']);
  assert.equal(fs.readFileSync(filePath, 'utf8'), 'verified\n');
  assert.equal(fs.existsSync(scratchPath), false);
  assert.equal(fs.statSync(path.join(cwd, 'added')).isDirectory(), true);
});
