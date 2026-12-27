'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StdioClientTransport } = require('@modelcontextprotocol/sdk/client/stdio.js');
const { StreamableHTTPClientTransport } = require('@modelcontextprotocol/sdk/client/streamableHttp.js');

const schema = (properties, required) => ({ type: 'object', properties, required, additionalProperties: false });
const str = { type: 'string' };

function readSkill(root, skill, file = 'SKILL.md') {
  const inside = (parent, child) => {
    const rel = path.relative(parent, child);
    return rel && rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel);
  };
  if (typeof file !== 'string' || path.isAbsolute(file)) throw new Error('Use a relative skill file path');
  const dir = fs.realpathSync(skill.path);
  if (!inside(fs.realpathSync(root), dir)) throw new Error('Skill path is outside the Vault');
  const resolved = fs.realpathSync(path.resolve(dir, file));
  const info = fs.statSync(resolved);
  if (!inside(dir, resolved) || !info.isFile() || info.size > 48_000) throw new Error('Invalid or oversized skill file');
  return fs.readFileSync(resolved, 'utf8');
}

function mcpTransport(cfg, cwd) {
  if (cfg.url) {
    const url = new URL(cfg.url);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('Invalid MCP URL');
    const headers = new Headers(cfg.headers);
    if (cfg.bearer_token && !headers.has('authorization')) headers.set('authorization', `Bearer ${cfg.bearer_token}`);
    return new StreamableHTTPClientTransport(url, { requestInit: { headers, redirect: 'error' },
      fetch: (input, init) => fetch(input, { ...init, redirect: 'error' }) });
  }
  let { command, args = [] } = cfg;
  if (process.platform === 'win32' && /^(?:npm|npx)(?:\.cmd)?$/i.test(command)) {
    const script = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', command.replace(/\.cmd$/i, '') + '-cli.js');
    if (fs.existsSync(script)) { command = process.execPath; args = [script, ...args]; }
  }
  return new StdioClientTransport({ command, args, cwd, env: cfg.env, stderr: 'ignore' });
}

function localVault(vault, cwd, control, signal) {
  const { skills = [], mcps = [], root } = vault?.localResources() || {};
  const namedSkills = new Map(skills.map(skill => [skill.name, skill]));
  const servers = new Map(mcps);
  const clients = new Map();
  const tools = {};
  const discoveredTools = Object.create(null);
  const system = [];
  if (skills.length) {
    system.push('When a Vault skill matches the request, use read_vault_skill before following it. Skill catalog: ' +
      JSON.stringify(skills.slice(0, 100).map(skill => ({ name: skill.name, description: (skill.description || '').slice(0, 240) }))));
    tools.read_vault_skill = [({ name, file }) => {
      const skill = namedSkills.get(name);
      const current = vault.localResources();
      if (!skill || current.root !== root || !current.skills.some(entry => entry.name === name)) throw new Error('Skill is not enabled for Local LLM');
      if (skill.requiredMcps?.some(id => !servers.has(id.replace(/^mcp:/, '')))) throw new Error('The skill requires an MCP server that is not enabled for Local LLM');
      return readSkill(root, skill, file);
    }, 'Read a Vault skill or one of its relative reference files.', schema({ name: str, file: str }, ['name'])];
  }

  function checked(server) {
    const cfg = servers.get(server);
    const current = vault.localResources().mcps.find(([name]) => name === server)?.[1];
    if (!cfg || !current || JSON.stringify(current) !== JSON.stringify(cfg)) throw new Error('MCP server is unavailable for Local LLM');
    return cfg;
  }
  async function clientFor(server, approved = false) {
    const cfg = checked(server);
    if (clients.has(server)) return clients.get(server);
    if (!cfg.url && !approved) {
      const choice = await control.ask('MCP 서버 실행 승인\n' + server,
        [{ value: 'allow', label: '승인' }, { value: 'deny', label: '거부' }], 'deny');
      if (choice !== 'allow' || signal.aborted) throw Object.assign(new Error('MCP server launch was not approved'), { code: 'TOOL_DENIED' });
      checked(server);
    }
    const client = new Client({ name: 'agent-cli-hub', version: '1.0.0' });
    let transport;
    try { transport = mcpTransport(cfg, cwd); await client.connect(transport, { signal, timeout: 8_000 }); }
    catch { await transport?.close().catch(() => {}); throw new Error('MCP server connection failed'); }
    clients.set(server, client);
    return client;
  }
  if (servers.size) {
    system.push('Vault MCP servers: ' + JSON.stringify([...servers.keys()]) + '. Use list_mcp_tools to discover the full schemas, including browser and Python tools when enabled. Use the returned hubTool with its own arguments or call_mcp_tool for the user request.');
    tools.list_mcp_tools = [async ({ server }) => {
      const client = await clientFor(server);
      const entries = new Map(), cursors = new Set();
      let cursor;
      try {
        do {
          const result = await client.listTools({ cursor }, { signal, timeout: 8_000 });
          for (const entry of result.tools) entries.set(entry.name, entry);
          cursor = result.nextCursor;
          if (cursor && cursors.has(cursor)) throw new Error('Repeated MCP tools cursor');
          cursors.add(cursor);
        } while (cursor);
      } catch { throw new Error('MCP tool list could not be loaded'); }
      for (const [key, spec] of Object.entries(discoveredTools)) if (spec.server === server) delete discoveredTools[key];
      return { tools: [...entries.values()].map(({ name, description, inputSchema }) => {
        const suffix = createHash('sha256').update(JSON.stringify([server, name])).digest('hex').slice(0, 12);
        const label = name.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 47);
        const hubTool = 'mcp_' + label + '_' + suffix;
        const handler = args => tools.call_mcp_tool[0]({ server, name, arguments: args });
        discoveredTools[hubTool] = Object.assign([handler, server + ' / ' + name + ': ' + (description || ''), inputSchema], { server });
        return { name, description, inputSchema, hubTool };
      }) };
    }, 'List available tools on an enabled Vault MCP server.', schema({ server: str }, ['server'])];
    tools.call_mcp_tool = [async ({ server, name, arguments: args = {} }) => {
      checked(server);
      if (typeof name !== 'string' || name.length > 200 || !args || typeof args !== 'object' || Array.isArray(args)) throw new Error('Invalid MCP tool arguments');
      const preview = `${server} / ${name}\n${JSON.stringify(args)}`;
      if (preview.length > 1750) throw new Error('MCP tool arguments are too long for approval');
      const choice = await control.ask('MCP 도구 실행 승인\n' + preview,
        [{ value: 'allow', label: '이 호출 승인' }, { value: 'deny', label: '거부' }], 'deny');
      if (choice !== 'allow' || signal.aborted) throw Object.assign(new Error('MCP tool call was not approved'), { code: 'TOOL_DENIED' });
      const client = await clientFor(server, true);
      let result;
      try { result = await client.callTool({ name, arguments: args }, undefined, { signal, timeout: 30_000 }); }
      catch { throw new Error('MCP tool call failed'); }
      const text = result.content?.filter(item => item.type === 'text').map(item => item.text);
      if (result.isError) throw new Error('MCP tool failed: ' + (text?.join('\n') || 'no details').slice(0, 1200));
      return { isError: false, text, structuredContent: result.structuredContent };
    }, 'Request approval to call an enabled Vault MCP tool.', schema({ server: str, name: str, arguments: { type: 'object' } }, ['server', 'name'])];
  }
  return { tools, discoveredTools, system: system.join('\n'), close: () => Promise.allSettled([...clients.values()].map(client => client.close())) };
}

module.exports = { localVault };
