'use strict';

const TOOLS = [
  {
    name: 'dot_status',
    description: 'Check ChatGPT Dots setup status, accounts, and relay state.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'dot_messages',
    description: 'Read recent messages from the active ChatGPT Dot thread.',
    inputSchema: {
      type: 'object',
      properties: {
        dotId: { type: 'string', description: 'Optional Dot ID' },
        limit: { type: 'number', description: 'Number of messages (1-30, default 10)' },
        fresh: { type: 'boolean', description: 'Fetch fresh messages from cloud (default true)' },
      },
    },
  },
  {
    name: 'dot_send',
    description: 'Send a message to the ChatGPT Dot thread.',
    inputSchema: {
      type: 'object',
      required: ['message'],
      properties: {
        message: { type: 'string', description: 'Message content to send to Dot' },
        dotId: { type: 'string', description: 'Optional Dot ID' },
        includeHubSessions: { type: 'boolean', description: 'Include open Hub sessions list (default false)' },
      },
    },
  },
  {
    name: 'dot_relay_status',
    description: 'Get Dots <-> Pickle background relay status, threads, and recent events.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'pickle_list',
    description: 'List Pickle tasks and current status.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'pickle_show',
    description: 'Show full details and messages of a Pickle task (e.g. P5).',
    inputSchema: {
      type: 'object',
      required: ['id'],
      properties: { id: { type: 'string', description: 'Pickle task ID such as P5' } },
    },
  },
  {
    name: 'pickle_add',
    description: 'Create a new Pickle web task.',
    inputSchema: {
      type: 'object',
      required: ['text'],
      properties: {
        title: { type: 'string', description: 'Short task title' },
        text: { type: 'string', description: 'Detailed task instruction' },
      },
    },
  },
  {
    name: 'pickle_say',
    description: 'Send a follow-up message to an existing Pickle task.',
    inputSchema: {
      type: 'object',
      required: ['id', 'text'],
      properties: {
        id: { type: 'string', description: 'Pickle task ID such as P5' },
        text: { type: 'string', description: 'Follow-up message text' },
      },
    },
  },
];

function createMcpHandler({ hubCall, getRelayStatus }) {
  const execTool = async (name, args = {}) => {
    if (name === 'dot_status') {
      const [st, relay] = await Promise.all([
        hubCall('/api/dots/status', { method: 'GET' }),
        Promise.resolve(getRelayStatus()),
      ]);
      return { dots: st, relay };
    }
    if (name === 'dot_messages') {
      const limit = Math.min(30, Math.max(1, Number(args.limit || 10) || 10));
      return hubCall('/api/dots/messages', {
        method: 'POST',
        body: { ...(args.dotId ? { dotId: String(args.dotId) } : {}), limit, fresh: args.fresh !== false },
      });
    }
    if (name === 'dot_send') {
      const message = String(args.message || '').trim();
      if (!message) throw new Error('message is required');
      return hubCall('/api/dots/send', {
        method: 'POST',
        body: {
          ...(args.dotId ? { dotId: String(args.dotId) } : {}),
          message,
          includeHubSessions: args.includeHubSessions === true,
        },
      });
    }
    if (name === 'dot_relay_status') {
      return getRelayStatus();
    }
    if (name === 'pickle_list') {
      const r = await hubCall('/api/plugins/pickle', { method: 'GET' });
      return { items: (r.items || []).map((x) => ({ id: x.id, title: x.title, status: x.status, updatedAt: x.updatedAt, messageCount: (x.messages || []).length })) };
    }
    if (name === 'pickle_show') {
      const id = String(args.id || '').trim().toUpperCase();
      if (!id) throw new Error('id is required');
      return hubCall(`/api/plugins/pickle/show/${encodeURIComponent(id)}`, { method: 'GET' });
    }
    if (name === 'pickle_add') {
      const text = String(args.text || '').trim();
      if (!text) throw new Error('text is required');
      return hubCall('/api/plugins/pickle/add', {
        method: 'POST',
        body: { title: String(args.title || text.split('\n')[0].slice(0, 60)), text, by: 'hub' },
      });
    }
    if (name === 'pickle_say') {
      const id = String(args.id || '').trim().toUpperCase();
      const text = String(args.text || '').trim();
      if (!id || !text) throw new Error('id and text are required');
      return hubCall('/api/plugins/pickle/say', { method: 'POST', body: { id, text, by: 'hub' } });
    }
    throw new Error(`Unknown tool: ${name}`);
  };

  return async function handleJsonRpc(msg) {
    if (!msg || typeof msg !== 'object') {
      return { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } };
    }
    const { id, method, params } = msg;
    // JSON-RPC notifications have no id
    if (id === undefined && String(method || '').startsWith('notifications/')) return null;

    try {
      if (method === 'initialize') {
        return {
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: '2025-03-26',
            capabilities: { tools: {} },
            serverInfo: { name: 'hub-shared-dots-mcp', version: '1.0.0' },
          },
        };
      }
      if (method === 'ping') {
        return { jsonrpc: '2.0', id, result: {} };
      }
      if (method === 'tools/list') {
        return { jsonrpc: '2.0', id, result: { tools: TOOLS } };
      }
      if (method === 'tools/call') {
        const toolName = String(params?.name || '');
        const toolArgs = params?.arguments && typeof params.arguments === 'object' ? params.arguments : {};
        const data = await execTool(toolName, toolArgs);
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
          },
        };
      }
      return { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } };
    } catch (err) {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          isError: true,
          content: [{ type: 'text', text: `Error: ${err.message}` }],
        },
      };
    }
  };
}

function createSequentialThinkingMcpHandler({ sessionTtlMs = 2 * 3600_000 } = {}) {
  const crypto = require('node:crypto');
  const sessions = new Map(); // sid -> { thoughts: [], branches: {}, lastAt: number }

  const sweep = () => {
    const cutoff = Date.now() - sessionTtlMs;
    for (const [sid, st] of sessions.entries()) {
      if (st.lastAt < cutoff) sessions.delete(sid);
    }
  };

  const getSession = (sid) => {
    sweep();
    const key = sid || crypto.randomUUID();
    let st = sessions.get(key);
    if (!st) {
      st = { thoughts: [], branches: {}, lastAt: Date.now() };
      sessions.set(key, st);
    }
    st.lastAt = Date.now();
    return { sid: key, st };
  };

  const SEQ_TOOL = {
    name: 'sequentialthinking',
    description: 'Dynamic, reflective sequential thinking with per-session isolated thought history.',
    inputSchema: {
      type: 'object',
      required: ['thought', 'nextThoughtNeeded', 'thoughtNumber', 'totalThoughts'],
      properties: {
        thought: { type: 'string' },
        nextThoughtNeeded: { type: 'boolean' },
        thoughtNumber: { type: 'integer', minimum: 1 },
        totalThoughts: { type: 'integer', minimum: 1 },
        isRevision: { type: 'boolean' },
        revisesThought: { type: 'integer', minimum: 1 },
        branchFromThought: { type: 'integer', minimum: 1 },
        branchId: { type: 'string' },
        needsMoreThoughts: { type: 'boolean' },
      },
    },
  };

  async function handleSeqRpc(msg, incomingSessionId = '') {
    if (!msg || typeof msg !== 'object') {
      return { sessionId: incomingSessionId, body: { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } } };
    }
    const { id, method, params } = msg;
    const sid = incomingSessionId || crypto.randomUUID();
    if (id === undefined && String(method || '').startsWith('notifications/')) return { sessionId: sid, body: null };

    // Lazy allocation: initialize/ping/tools-list allocate 0 bytes in sessions Map until tools/call is actually requested
    if (method === 'initialize') {
      return {
        sessionId: sid,
        body: {
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: '2025-03-26',
            capabilities: { tools: {} },
            serverInfo: { name: 'hub-shared-sequential-thinking', version: '1.0.0' },
          },
        },
      };
    }
    if (method === 'ping') return { sessionId: sid, body: { jsonrpc: '2.0', id, result: {} } };
    if (method === 'tools/list') return { sessionId: sid, body: { jsonrpc: '2.0', id, result: { tools: [SEQ_TOOL] } } };
    if (method === 'tools/call') {
      const { st } = getSession(sid);
      const a = params?.arguments && typeof params.arguments === 'object' ? params.arguments : {};
      const thoughtNumber = Math.max(1, Number(a.thoughtNumber || 1));
      const totalThoughts = Math.max(thoughtNumber, Number(a.totalThoughts || thoughtNumber));
      const entry = {
        thought: String(a.thought || ''),
        thoughtNumber,
        totalThoughts,
        nextThoughtNeeded: Boolean(a.nextThoughtNeeded),
        ...(a.isRevision ? { isRevision: true, revisesThought: a.revisesThought } : {}),
        ...(a.branchId ? { branchId: String(a.branchId), branchFromThought: a.branchFromThought } : {}),
      };
      st.thoughts.push(entry);
      if (st.thoughts.length > 200) st.thoughts = st.thoughts.slice(-200);
      if (entry.branchId) {
        st.branches[entry.branchId] = st.branches[entry.branchId] || [];
        st.branches[entry.branchId].push(entry);
      }
      return {
        sessionId: sid,
        body: {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{
              type: 'text',
              text: JSON.stringify({
                sessionId: sid,
                thoughtNumber,
                totalThoughts,
                nextThoughtNeeded: entry.nextThoughtNeeded,
                branches: Object.keys(st.branches),
                thoughtHistoryLength: st.thoughts.length,
              }),
            }],
          },
        },
      };
    }
    return { sessionId: sid, body: { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } } };
  }
  handleSeqRpc.activeSessionCount = () => sessions.size;
  return handleSeqRpc;
}

module.exports = { TOOLS, createMcpHandler, createSequentialThinkingMcpHandler };
